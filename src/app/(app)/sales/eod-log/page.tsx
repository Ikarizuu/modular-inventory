import Link from "next/link";
import { redirect } from "next/navigation";
import { EndOfDayForm } from "@/components/sales/end-of-day-form";
import { requireActiveUser } from "@/lib/auth/roles";
import { loadRows } from "@/lib/inventory/batch-stock";
import type { StockLocation } from "@/lib/inventory/movements";
import { formatQty } from "@/lib/inventory/units";
import { closingTime, paymentLabels, type SaleProduct } from "@/lib/sales/eod";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import { isAvailable } from "@/modules/registry";
import type { Sale, SaleItem } from "@/types/database";

export const metadata = { title: "End-of-day sales" };

type RecentSale = Pick<Sale, "id" | "business_date" | "payment_method" | "currency_code" | "total_amount" | "total_cogs" | "stock_posted_at">
  & {
    locations: { name: string };
    sale_items: Pick<SaleItem, "item_name" | "base_unit" | "qty_base" | "line_amount" | "line_cogs">[];
  };

export default async function SalesLogPage() {
  const [context, settings] = await Promise.all([requireActiveUser(), getBusinessSettings()]);
  if (!isAvailable("eod_sales_log") || !settings?.modules.eod_sales_log) redirect("/inventory");

  const client = await createClient();
  const fields = context.isOwner ? "id, name, sku, base_unit, selling_price" : "id, name, sku, base_unit";
  const [places, items, history] = await Promise.all([
    loadRows<StockLocation>((start, end) => client.from("locations").select("id, name")
      .eq("is_active", true).order("sort_order").order("name").order("id").range(start, end)),
    loadRows<SaleProduct>((start, end) => client.from("eod_catalog").select(fields)
      .order("name").order("id").range(start, end).returns<SaleProduct[]>()),
    context.isOwner ? client.from("sales")
      .select(`id, business_date, payment_method, currency_code, total_amount, total_cogs, stock_posted_at,
        locations!inner(name), sale_items(item_name, base_unit, qty_base, line_amount, line_cogs)`)
      .eq("source", "eod_log").order("business_date", { ascending: false })
      .order("created_at", { ascending: false }).limit(10).returns<RecentSale[]>() : null,
  ]);
  const locations = places?.filter((place) => context.isOwner || context.locationIds.includes(place.id));

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">End-of-day sales</h1>
        <p className="mt-1 text-ink-muted">Enter quantities sold for one location. Each business day can be closed once.</p>
        {settings.modules.pos && <p className="mt-2 font-medium">Exclude orders recorded in POS. Those sales have already deducted stock.</p>}
      </header>
      {!locations || !items ? (
        <p role="alert" className="text-danger">Could not load the sales catalog. Refresh to try again.</p>
      ) : !locations.length ? (
        <p>{context.isOwner ? "Add an active location in Settings." : "Ask the owner to assign you to an active location."}</p>
      ) : !items.length ? (
        <p>{context.isOwner ? "Set a selling price for at least one active item." : "Ask the owner to set up items for sale."}</p>
      ) : (
        <EndOfDayForm locations={locations} items={items} timezone={settings.timezone}
          initialTime={closingTime(settings.timezone)} currency={context.isOwner ? settings.currency_code : null} />
      )}
      {context.isOwner && settings.modules.cost_margin && (
        <Link href="/inventory/costing" className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">
          Manage selling prices
        </Link>
      )}
      {history && (
        <section>
          <h2 className="border-b border-border-strong pb-3 font-semibold">Recent closes</h2>
          {history.error ? <p role="alert" className="mt-3 text-danger">Could not load recent closes.</p>
            : !history.data.length ? <p className="mt-3 text-ink-muted">No sales logged yet.</p> : (
              <ul className="divide-y divide-border">
                {history.data.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{entry.locations.name}</p>
                      <p className="text-sm text-ink-muted">
                        <time dateTime={entry.business_date}>{formatShortDate(entry.business_date)}</time>
                        {entry.payment_method && " / " + paymentLabels[entry.payment_method]}
                      </p>
                    </div>
                    <div className="tabular text-right">
                      <p className="font-semibold">{formatCurrency(entry.total_amount, entry.currency_code, 4)}</p>
                      {!entry.stock_posted_at ? <span className="rounded-[6px] bg-warn-soft px-2 py-1 text-sm">Stock not posted</span>
                        : entry.total_cogs === null ? <span className="rounded-[6px] bg-warn-soft px-2 py-1 text-sm">Missing costs</span>
                        : <p className="text-sm text-ink-muted">Cost of goods {formatCurrency(entry.total_cogs, entry.currency_code, 4)}</p>}
                    </div>
                    <details className="w-full">
                      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-accent">
                        View {entry.sale_items.length} sold {entry.sale_items.length === 1 ? "item" : "items"}
                      </summary>
                      <p className="break-all text-sm text-ink-muted">Receipt {entry.id}</p>
                      <ul className="mt-2 divide-y divide-border rounded-[12px] border border-border bg-surface">
                        {entry.sale_items.map((line, index) => (
                          <li key={index} className="flex flex-wrap items-center justify-between gap-2 p-3">
                            <div className="min-w-0 break-words">
                              <p className="font-medium">{line.item_name}</p>
                              <p className="tabular text-sm text-ink-muted">{formatQty(line.qty_base, line.base_unit, 4)}</p>
                            </div>
                            <div className="tabular text-right">
                              <p>{formatCurrency(line.line_amount, entry.currency_code, 4)}</p>
                              <p className="text-sm text-ink-muted">{line.line_cogs === null
                                ? "Cost unavailable" : "Cost " + formatCurrency(line.line_cogs, entry.currency_code, 4)}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
    </section>
  );
}
