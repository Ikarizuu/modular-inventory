import Link from "next/link";
import type { ReactNode } from "react";
import type { DashboardData } from "@/lib/dashboard/load";
import { stockHealth, type financials, type performance } from "@/lib/dashboard/metrics";
import { formatQty } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate, formatTimestamp } from "@/lib/utils/dates";
import type { BusinessSettings } from "@/types/database";
import { percent } from "./overview";

const panel = "min-w-0 rounded-[12px] border border-border bg-surface p-4 sm:p-5";
const list = "tabular mt-2 divide-y divide-border text-sm";
const link = "inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline";

function Row({ name, detail, children }: { name: string; detail?: string; children: ReactNode }) {
  return <li className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
    <div className="min-w-0 break-words">
      <p>{name}</p>
      {detail && <p className="text-xs font-medium text-ink-muted">{detail}</p>}
    </div>
    <div className="ml-auto min-w-0 break-words text-right font-medium">{children}</div>
  </li>;
}

export function ItemPerformance({ items, currency }: { items: ReturnType<typeof performance>; currency: string }) {
  const columns = [
    { title: "Best sellers", rows: items.sellers, value: (row: typeof items.sellers[number]) => formatQty(row.qty, row.unit, 4) },
    { title: "Highest profit", rows: items.profitable, value: (row: typeof items.sellers[number]) => formatCurrency(row.profit!, currency) },
    { title: "Lowest margin", rows: items.thin, value: (row: typeof items.sellers[number]) => percent(row.margin) },
  ];
  return (
    <section className={panel}>
      <h2 className="font-semibold">Item performance</h2>
      {!items.sellers.length ? <p className="mt-2 text-sm text-ink-muted">No items sold in this period.</p> : (
        <>
          <p className="mt-1 text-sm text-ink-muted">Item profit uses sales less recorded cost of goods. Rankings include up to five items each.</p>
          <div className="mt-5 grid gap-x-6 gap-y-4 md:grid-cols-3">
            {columns.map(({ title, rows, value }) => (
              <div className="min-w-0" key={title}>
                <h3 className="text-sm font-semibold">{title}</h3>
                {!rows.length && <p className="mt-2 text-sm text-ink-muted">No estimates available.</p>}
                <ol className={list}>
                  {rows.map((row) => <Row key={row.key} name={row.name}>{value(row)}</Row>)}
                </ol>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function Operations({ data, report, settings, location, today }: {
  data: DashboardData; report: ReturnType<typeof financials>; settings: BusinessSettings; location: string; today: string;
}) {
  const { modules, currency_code, timezone } = settings;
  const health = stockHealth(data, location);
  const places = new Map(data.locations.map((place) => [place.id, place.name]));
  const money = (amount: number) => formatCurrency(amount, currency_code);
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 className="font-semibold">Stock on hand today</h2>
          <Link href="/inventory" className={link}>Inventory →</Link>
        </div>
        <div className="tabular flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border pb-3 text-sm">
          <p>{health.missing.length ? "Value of priced stock" : "Inventory value"}</p>
          <p className="text-lg font-semibold">{money(health.value)}</p>
        </div>
        {health.missing.length > 0 && <p className="mt-3 break-words rounded-[6px] bg-warn-soft p-3 text-sm">
          Missing costs excluded from stock value for {health.missing.join(", ")}.
        </p>}
        <h3 className="mt-4 text-sm font-semibold">Needs restocking ({health.low.length})</h3>
        {!health.low.length && <p className="mt-2 text-sm text-ink-muted">No low stock at the selected locations.</p>}
        <ul className={list + " max-h-72 overflow-y-auto"}>
          {health.low.map(({ item, place, qty }) => (
            <Row key={item.id + place} name={item.name} detail={place}>
              {qty <= 0 ? <span className="text-danger">Out of stock</span> : formatQty(qty, item.base_unit, 4)}
              {item.low_stock_threshold > 0 && <p className="text-xs text-ink-muted">Threshold {formatQty(item.low_stock_threshold, item.base_unit, 4)}</p>}
            </Row>
          ))}
        </ul>
        {modules.expiration && (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 border-t border-border pt-2">
              <h3 className="text-sm font-semibold">Expired or expiring within 7 days</h3>
              <Link href="/inventory/expiring" className={link}>Batches →</Link>
            </div>
            {!health.expiring.length && <p className="mt-1 text-sm text-ink-muted">No batches need attention.</p>}
            <ul className={list + " max-h-64 overflow-y-auto"}>
              {health.expiring.map((batch, index) => {
                const item = health.catalog.get(batch.item_id)!;
                const expired = batch.expires_at! < today;
                return <Row key={index} name={item.name} detail={[places.get(batch.location_id), batch.batch_code].filter(Boolean).join(" · ")}>
                  {formatQty(batch.qty_base, item.base_unit, 4)}
                  <p className={"text-xs " + (expired ? "text-danger" : "text-ink-muted")}>
                    {expired ? "Expired " : "Expires "}{formatShortDate(batch.expires_at!)}
                  </p>
                </Row>;
              })}
            </ul>
          </>
        )}
      </section>

      <div className="grid min-w-0 gap-4">
        {modules.waste && <section className={panel}>
          <h2 className="font-semibold">Largest waste costs this period</h2>
          {!report.waste.length && <p className="mt-2 text-sm text-ink-muted">No waste recorded.</p>}
          <ul className={list}>
            {report.waste.slice(0, 5).map(({ id, quantity, cost }) => {
              const item = health.catalog.get(id);
              return <Row key={id} name={item?.name ?? "Archived item"} detail={formatQty(quantity, item?.base_unit ?? "", 4)}>
                {cost === null ? "Unknown" : money(cost)}
              </Row>;
            })}
          </ul>
        </section>}
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 className="font-semibold">Latest staff activity</h2>
            <Link href="/audit-logs" className={link}>Audit log →</Link>
          </div>
          {!data.activity.length && <p className="mt-1 text-sm text-ink-muted">No staff activity recorded.</p>}
          <ol className={list}>
            {data.activity.map((row, index) => (
              <li className="break-words py-3" key={index}>
                <p><strong className="font-semibold">{row.actor_name_snapshot || row.profiles.full_name}</strong> · {row.summary_public}</p>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  {row.location_id && places.get(row.location_id) + " · "}{formatTimestamp(row.created_at, timezone)}
                </p>
              </li>
            ))}
          </ol>
          {modules.sheets_sync && <div className="mt-3 border-t border-border pt-2">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <h3 className="font-semibold">Google Sheets</h3>
              <Link href="/settings/sheets-sync" className={link}>Manage connection →</Link>
            </div>
            <p className="break-words text-sm text-ink-muted">{data.sheetStatus}</p>
          </div>}
        </section>
      </div>
    </div>
  );
}
