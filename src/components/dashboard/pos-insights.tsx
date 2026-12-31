import Link from "next/link";
import type { DashboardData } from "@/lib/dashboard/load";
import type { Period } from "@/lib/dashboard/period";
import type { PosInsights } from "@/lib/dashboard/pos";
import { paymentLabels } from "@/lib/sales/eod";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";
import { OrderHours } from "./order-hours";
import { OrderWatch } from "./order-watch";
import { percent } from "./overview";

export function PosPanel({ insights, period, data, currency, timezone }: {
  insights: PosInsights | null; period: Period; data: DashboardData; currency: string; timezone: string;
}) {
  const { today, location } = period;
  const { feed } = data;
  const places = new Map(data.locations.map((place) => [place.id, place.name]));
  const clock = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });

  return (
    <section className="rounded-[12px] border border-border bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="font-semibold">Point of sale</h2>
        <Link href="/pos" className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">
          Open register
        </Link>
      </header>
      {insights && (insights.current.orders ? (
        <div className="mt-2 grid gap-6 md:grid-cols-2">
          <OrderHours hours={insights.hours} />
          <div className="min-w-0">
            <h3 className="font-semibold">Payment methods</h3>
            <p className="mt-1 text-sm text-ink-muted">Share of POS orders in the selected period</p>
            <table className="tabular mt-2 block w-full text-sm sm:table">
              <thead className="sr-only text-right text-xs font-medium text-ink-muted sm:not-sr-only">
                <tr>
                  <th className="text-left font-medium">Method</th>
                  <th className="font-medium">Orders</th>
                  <th className="font-medium">Share</th>
                  <th className="font-medium">Sales</th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group">
                {insights.payments.map(({ method, orders, share, amount }) => (
                  <tr key={method ?? "unknown"} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2 text-right sm:table-row">
                    <th scope="row" className="row-span-2 self-center break-words text-left font-medium sm:w-full sm:py-2">
                      {method ? paymentLabels[method] : "Unspecified"}
                      <div className="mt-1 h-1.5 rounded-full bg-mist">
                        <div className="h-full rounded-full bg-accent" style={{ width: share + "%" }} />
                      </div>
                    </th>
                    <td className="hidden pl-3 sm:table-cell">{orders.toLocaleString("en-US")}</td>
                    <td className="text-ink-muted sm:pl-3 sm:text-ink">
                      <span className="sm:hidden">{orders.toLocaleString("en-US")} {orders === 1 ? "order" : "orders"} ({percent(share)})</span>
                      <span className="hidden sm:inline">{percent(share)}</span>
                    </td>
                    <td className="font-medium sm:pl-3">{formatCurrency(amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : <p className="py-2 text-sm text-ink-muted">No POS orders in this period. Try a different date range or location.</p>)}

      <div className="mt-5 border-t border-border pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Today’s POS orders</h3>
          <OrderWatch count={feed?.count ?? null} location={location} today={today} timezone={timezone} />
        </div>
        <p className="tabular mt-1 text-sm text-ink-muted">
          {formatShortDate(today)} in {timezone}
          {feed && feed.count > feed.orders.length && " (latest " + feed.orders.length + " of " + feed.count.toLocaleString("en-US") + ")"}
        </p>
        {!feed ? <p role="alert" className="mt-3 text-danger">Could not load today’s orders. Refresh to try again.</p>
          : !feed.orders.length ? <p className="mt-3 text-sm text-ink-muted">Orders will appear here as you record them at the register.</p>
          : <ol className="tabular mt-2 max-h-72 divide-y divide-border overflow-y-auto pr-2 text-sm [scrollbar-width:thin]">
            {feed.orders.map((order) => (
              <li key={order.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 md:grid-cols-[6rem_7rem_minmax(0,1fr)_6rem_minmax(7rem,auto)]">
                <time dateTime={order.sold_at}>{clock.format(new Date(order.sold_at))}</time>
                <span className="text-right text-ink-muted md:text-left">#{order.id.slice(0, 8)}</span>
                <span className="min-w-0 break-words font-medium">{places.get(order.location_id)}</span>
                <span className="text-right text-ink-muted md:text-left">{order.payment_method ? paymentLabels[order.payment_method] : "Unspecified"}</span>
                <span className="col-span-2 text-right font-semibold md:col-span-1">
                  {formatCurrency(order.total_amount, order.currency_code, 4)}
                </span>
              </li>
            ))}
          </ol>}
      </div>
    </section>
  );
}
