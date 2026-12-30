import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/lib/auth/roles";
import { TX_TYPE_LABELS } from "@/lib/inventory/ledger";
import type { BatchBalance, MovementMode, StockItem, StockLocation } from "@/lib/inventory/movements";
import { formatSignedQtyDelta } from "@/lib/inventory/units";
import { createClient } from "@/lib/supabase/server";
import { formatTimestamp } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import type { StockTransaction } from "@/types/database";
import { MovementForm } from "./movement-form";

type RecentMovement = Pick<StockTransaction,
  "id" | "item_id" | "location_id" | "tx_type" | "qty_delta_base" | "created_at" | "note"
> & { items: Pick<StockItem, "name" | "base_unit"> };

// Walk the entire result so a large catalog cannot silently hide stock.
async function loadRows<T>(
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

export async function MovementPage({ mode }: { mode: MovementMode }) {
  const [context, settings] = await Promise.all([requireActiveUser(), getBusinessSettings()]);
  if (!settings?.modules[mode]) redirect("/inventory");

  const transfer = mode === "transfers";
  const supabase = await createClient();
  const [places, items, balances, history] = await Promise.all([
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
    supabase.from("stock_transactions")
      .select("id, item_id, location_id, tx_type, qty_delta_base, created_at, note, items!inner(name, base_unit)")
      .in("tx_type", transfer ? ["transfer_in", "transfer_out"] : ["waste"])
      .order("created_at", { ascending: false }).limit(20).returns<RecentMovement[]>(),
  ]);

  const locations = (places.data ?? []).filter((place) =>
    context.isOwner || context.locationIds.includes(place.id)
  );
  const names = new Map(locations.map((place) => [place.id, place.name]));
  const stock = balances?.filter((row) => names.has(row.location_id));
  const ids = new Set(stock?.map((row) => row.item_id));
  const available = items?.filter((item) => ids.has(item.id));

  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">
          {transfer ? "Stock transfers" : "Waste"}
        </h1>
        <p className="text-ink-muted">
          {transfer ? "Move stock between locations." : "Record stock lost, spoiled or used internally."}
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-[12px] border border-border bg-surface p-4 sm:p-6">
          {places.error || !stock || !available ? (
            <p role="alert" className="text-danger">Could not load stock. Refresh the page to try again.</p>
          ) : locations.length < (transfer ? 2 : 1) ? (
            <p>{transfer ? "Transfers need two active locations." : "You need an active location."}{" "}
              {context.isOwner ? "Check your locations." : "Ask the owner to check your assignments."}
            </p>
          ) : (
            <MovementForm mode={mode} locations={locations} items={available} balances={stock}
              conversions={settings.modules.unit_conversions} />
          )}
        </div>

        <section className="min-w-0">
          <h2 className="border-b border-border-strong pb-3 text-base font-semibold">
            {transfer ? "Recent transfers" : "Recent waste"}
          </h2>
          {history.error ? (
            <p role="alert" className="py-4 text-danger">Could not load recent activity.</p>
          ) : !history.data.length ? (
            <p className="py-4 text-ink-muted">
              {transfer ? "No transfers recorded yet." : "No waste logged yet."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {history.data.map((row) => (
                <li key={row.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link href={`/inventory/${row.item_id}`} className="break-words font-semibold hover:text-accent">
                      {row.items.name}
                    </Link>
                    <span className={`tabular shrink-0 text-right font-semibold ${
                      transfer ? (row.qty_delta_base > 0 ? "text-accent" : "text-ink") : "text-danger"
                    }`}>
                      {formatSignedQtyDelta(row.qty_delta_base, row.items.base_unit, 4)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs font-medium text-ink-muted">
                    <span>{TX_TYPE_LABELS[row.tx_type]} at {names.get(row.location_id) ?? "inactive location"}</span>
                    <time className="tabular" dateTime={row.created_at}>
                      {formatTimestamp(row.created_at, settings.timezone)}
                    </time>
                  </div>
                  {row.note && <p className="mt-1 break-words">{row.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
