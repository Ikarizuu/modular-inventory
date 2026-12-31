import { itemPhotos } from "@/lib/inventory/photos";
import { notFound } from "next/navigation";
import { EditItemButton, ItemDetailHeader, StockInForm } from "@/components/inventory/inventory-workspace";
import { requireActiveUser } from "@/lib/auth/roles";
import { formatDualQty } from "@/lib/inventory/units";
import { stockStatus, TX_TYPE_LABELS } from "@/lib/inventory/ledger";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import { formatShortDate, formatTimestamp } from "@/lib/utils/dates";
import type { StockTransaction } from "@/types/database";

export default async function InventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [context, settings, { data: item }, photos] = await Promise.all([
    requireActiveUser(), getBusinessSettings(), supabase.from("items").select("*").eq("id", id).maybeSingle(),
    itemPhotos(supabase, id),
  ]);
  const expiration = !!settings?.modules.expiration;
  const conversions = !!settings?.modules.unit_conversions;
  if (!item) notFound();
  const purchaseUnit = conversions ? item.purchase_unit : null;
  const [stockResult, historyResult, categoriesResult, locationsResult, priceResult, editCategoriesResult, fieldsResult] = await Promise.all([
    supabase.from("stock_on_hand").select("location_id, qty_base, last_movement_at").eq("item_id", id),
    supabase.from("stock_transactions").select("*").eq("item_id", id).order("created_at", { ascending: false }).limit(40),
    item.category_id ? supabase.from("categories").select("name").eq("id", item.category_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("locations").select("id, name, is_active").order("sort_order").order("name"),
    context.isOwner ? supabase.from("item_pricing").select("cost_per_base_unit").eq("item_id", id).maybeSingle() : Promise.resolve({ data: null }),
    context.isOwner ? supabase.from("categories").select("id, name").eq("is_active", true).order("sort_order").order("name") : Promise.resolve({ data: [], error: null }),
    supabase.from("custom_field_definitions").select("*").eq("is_active", true).eq("entity_type", "item").order("sort_order"),
  ]);
  if (!settings || stockResult.error || locationsResult.error || fieldsResult.error || editCategoriesResult.error) {
    return <p role="alert" className="text-danger">Could not load item details. Refresh to try again.</p>;
  }
  const assigned = locationsResult.data.filter((location) => context.isOwner || context.locationIds.includes(location.id));
  const locations = assigned.filter((location) => location.is_active);
  const locationNames = new Map(assigned.map((location) => [
    location.id, location.is_active ? location.name : location.name + " (archived)",
  ]));
  const activeIds = new Set(locations.map((location) => location.id));
  const visibleStocks = stockResult.data.filter((row) => activeIds.has(row.location_id));
  const visibleHistory = ((historyResult.data ?? []) as StockTransaction[]).filter((row) => context.isOwner || context.locationIds.includes(row.location_id));
  const details = fieldsResult.data.filter((field) => {
    const value = item.custom_fields[field.field_key];
    return value != null && value !== "";
  });
  const total = visibleStocks.reduce((sum, row) => sum + Number(row.qty_base), 0);
  return <section className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><ItemDetailHeader item={{ ...item, photo: photos[id] }} category={categoriesResult.data?.name ?? null} isOwner={context.isOwner} price={priceResult.data ?? null} currency={settings.currency_code} costing={settings.modules.cost_margin} />{context.isOwner && <EditItemButton conversions={conversions} item={{ ...item, photo: photos[id] }} categories={editCategoriesResult.data ?? []} fields={fieldsResult.data ?? []} />}</div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        <section className="rounded-panel border border-border bg-surface p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Stock on hand</h2><p className="mt-1 text-sm text-ink-muted">{formatDualQty(total, item.base_unit, purchaseUnit, Number(item.conversion_factor))} across available locations</p></div><div className="text-right"><p className="text-xs text-ink-muted">Low stock alert</p><p className="tabular font-semibold">{formatDualQty(Number(item.low_stock_threshold), item.base_unit, purchaseUnit, Number(item.conversion_factor))}</p></div></div>
          <div className="mt-4 divide-y divide-border">
            {locations.map((location) => {
              const qty = Number(visibleStocks.find((row) => row.location_id === location.id)?.qty_base ?? 0);
              const state = stockStatus(qty, Number(item.low_stock_threshold));
              return (
                <div key={location.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0 break-words">
                    <p>{location.name}</p>
                    {state !== "ok" && (
                      <p className={`text-xs font-semibold ${state === "out" ? "text-danger" : "text-warn"}`}>
                        {state === "out" ? "Out of stock" : "Low stock"}
                      </p>
                    )}
                  </div>
                  <span className="tabular font-semibold">
                    {formatDualQty(qty, item.base_unit, purchaseUnit, Number(item.conversion_factor))}
                  </span>
                </div>
              );
            })}
            {!locations.length && <p className="py-4 text-ink-muted">No locations are assigned to your account.</p>}
          </div>
        </section>
        <section className="overflow-hidden rounded-[12px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-4"><h2 className="font-semibold">Recent activity</h2></div>
          {visibleHistory.length ? (
            <div className="divide-y divide-border">
              {visibleHistory.map((tx) => (
                <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{TX_TYPE_LABELS[tx.tx_type]}</p>
                    <p className="text-xs font-medium text-ink-muted">{locationNames.get(tx.location_id) ?? "Location"}</p>
                    {expiration && (tx.batch_code || tx.expires_at) && (
                      <p className="tabular text-xs font-medium text-ink-muted">
                        {[tx.batch_code && `Batch ${tx.batch_code}`,
                          tx.expires_at && `Expiration date ${formatShortDate(tx.expires_at)}`].filter(Boolean).join(" / ")}
                      </p>
                    )}
                    {tx.note && <p className="text-ink-muted">{tx.note}</p>}
                  </div>
                  <div className="text-right">
                    <p className={`tabular font-semibold ${tx.qty_delta_base < 0 ? "text-ink" : "text-accent"}`}>
                      {tx.qty_delta_base > 0 ? "+" : ""}
                      {formatDualQty(tx.qty_delta_base, item.base_unit, purchaseUnit, Number(item.conversion_factor))}
                    </p>
                    <time className="tabular text-xs font-medium text-ink-muted" dateTime={tx.created_at}>
                      {formatTimestamp(tx.created_at, settings?.timezone)}
                    </time>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="px-5 py-8 text-ink-muted">No stock activity has been recorded.</p>}
        </section>
      </div>
      <aside className="space-y-4">
        <StockInForm item={item} locations={locations} expiration={expiration} conversions={conversions} />
        {details.length > 0 && (
          <section className="rounded-panel border border-border bg-surface p-4">
            <h2 className="font-semibold">Additional details</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {details.map((field) => {
                const value = item.custom_fields[field.field_key];
                return (
                  <div key={field.id} className="flex justify-between gap-4 break-words">
                    <dt className="min-w-0 text-ink-muted">{field.label}</dt>
                    <dd className="min-w-0 text-right font-medium">
                      {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        )}
      </aside>
    </div>
  </section>;
}
