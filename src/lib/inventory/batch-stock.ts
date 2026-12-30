import type { AccessContext } from "@/lib/auth/roles";
import type { createClient } from "@/lib/supabase/server";
import type { BatchBalance, StockItem, StockLocation } from "./movements";

// Walk the entire result so a large catalog cannot silently hide stock.
export async function loadRows<T>(
  fetchPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + 499);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export async function loadBatchStock(
  supabase: Awaited<ReturnType<typeof createClient>>,
  context: AccessContext,
) {
  const [places, items, balances] = await Promise.all([
    supabase.from("locations").select("id, name").eq("is_active", true)
      .order("sort_order").order("name").returns<StockLocation[]>(),
    loadRows<StockItem>((start, end) =>
      supabase.from("items").select("id, name, sku, base_unit, purchase_unit, conversion_factor")
        .eq("is_active", true).order("name").order("id").range(start, end).returns<StockItem[]>()
    ),
    loadRows<BatchBalance>((start, end) =>
      supabase.from("stock_by_batch").select("item_id, location_id, batch_code, expires_at, qty_base")
        .order("location_id").order("item_id").order("expires_at", { nullsFirst: false })
        .order("batch_code").range(start, end).returns<BatchBalance[]>()
    ),
  ]);

  const locations = (places.data ?? []).filter((place) =>
    context.isOwner || context.locationIds.includes(place.id)
  );
  const names = new Map(locations.map((place) => [place.id, place.name]));
  const stock = balances?.filter((row) => names.has(row.location_id));
  const ids = new Set(stock?.map((row) => row.item_id));
  const available = items?.filter((item) => ids.has(item.id));
  return { locations, stock, items, available, error: places.error };
}
