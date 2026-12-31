import { itemPhotos } from "@/lib/inventory/photos";
import { InventoryWorkspace } from "@/components/inventory/inventory-workspace";
import { requireActiveUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import { loadRows } from "@/lib/inventory/batch-stock";
import type { Item, StockOnHand } from "@/types/database";

export default async function InventoryPage() {
  const supabase = await createClient();
  const [itemsResult, stockResult, categoriesResult, locationsResult, fieldsResult, context, settings, photos] = await Promise.all([
    loadRows<Item>((start, end) => supabase.from("items").select("*").eq("is_active", true)
      .order("name").order("id").range(start, end).returns<Item[]>()),
    loadRows<Pick<StockOnHand, "item_id" | "location_id" | "qty_base">>((start, end) =>
      supabase.from("stock_on_hand").select("item_id, location_id, qty_base")
        .order("item_id").order("location_id").range(start, end)),
    supabase.from("categories").select("id, name").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("locations").select("*").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("custom_field_definitions").select("*").eq("is_active", true).eq("entity_type", "item").order("sort_order"),
    requireActiveUser(), getBusinessSettings(), itemPhotos(supabase),
  ]);
  if (!itemsResult || !stockResult || locationsResult.error || categoriesResult.error || fieldsResult.error || !settings) {
    return <p role="alert" className="text-danger">Could not load inventory. Refresh to try again.</p>;
  }
  const locations = (locationsResult.data ?? []).filter((location) => context.isOwner || context.locationIds.includes(location.id));
  const permitted = new Set(locations.map((location) => location.id));
  const byItem = new Map<string, Record<string, number>>();
  for (const row of stockResult) {
    if (!permitted.has(row.location_id)) continue;
    const stock = byItem.get(row.item_id) ?? {};
    stock[row.location_id] = Number(row.qty_base);
    byItem.set(row.item_id, stock);
  }
  const items = itemsResult.map((item) => ({ ...item, photo: photos[item.id], byLocation: byItem.get(item.id) ?? {} }));
  return <InventoryWorkspace items={items} categories={categoriesResult.data ?? []} locations={locations}
    fields={fieldsResult.data ?? []} isOwner={context.isOwner} conversions={settings.modules.unit_conversions}
    expiration={settings.modules.expiration} recipes={settings.modules.recipes}
    prep={settings.modules.recipes && settings.modules.prep_batches} costing={context.isOwner && settings.modules.cost_margin} />;
}
