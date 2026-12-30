import Link from "next/link";
import type { DashboardData } from "@/lib/dashboard/load";
import type { financials } from "@/lib/dashboard/metrics";
import type { Period } from "@/lib/dashboard/period";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";
import { percent } from "./overview";

export function ExpenseSummary({ report, period, data, currency }: {
  report: ReturnType<typeof financials>; period: Period; data: DashboardData; currency: string;
}) {
  const places = new Map(data.locations.map((place) => [place.id, place.name]));
  const categories = report.breakdown.filter((row) => row.total > 0);
  const increases = report.breakdown.filter((row) => row.increase !== null);
  const money = (amount: number) => formatCurrency(amount, currency);
  return (
    <section className="rounded-[12px] border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="font-semibold">Utilities and operating expenses</h2>
        <Link href="/expenses" className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">Manage bills →</Link>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <p className="tabular mb-3 text-sm text-ink-muted">
            {report.current.expenseShare === null ? "No sales to compare" : percent(report.current.expenseShare) + " of sales"}
            {period.location ? " · Shared costs excluded" : " · " + money(report.assigned) + " assigned · " + money(report.shared) + " shared"}
          </p>
          {categories.length ? (
            <table className="tabular w-full text-sm">
              <thead className="sr-only"><tr><th>Category</th><th>Cost</th></tr></thead>
              <tbody>
                {categories.map(({ name, total }) => (
                  <tr key={name}>
                    <th scope="row" className="w-full break-words py-2 text-left font-normal [overflow-wrap:anywhere]">
                      {name}
                      <div className="mt-1 h-1.5 rounded-full bg-mist">
                        <div className="h-full rounded-full bg-accent" style={{ width: total / categories[0]!.total * 100 + "%" }} />
                      </div>
                    </th>
                    <td className="pl-4 text-right font-medium">{money(total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm">No expenses in this period.</p>}
          {increases.length > 0 && <div className="mt-3 rounded-[6px] bg-warn-soft p-3 text-sm">
            <h3 className="font-semibold">Spending increases</h3>
            <p className="mb-1 text-ink-muted">{formatShortDate(period.month)} – {formatShortDate(period.end)} vs. the previous full month</p>
            {increases.map((row) => <p key={row.name} className="tabular break-words">{row.name} +{percent(row.increase)}</p>)}
          </div>}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Recurring bills due in the next 7 days or overdue</h3>
          {!data.due.length && <p className="mt-3 text-sm text-ink-muted">No unpaid repeats due soon.</p>}
          <ul className="tabular max-h-72 divide-y divide-border overflow-y-auto text-sm">
            {data.due.map((row, index) => {
              const due = row.due_date!;
              return (
                <li key={index} className="flex flex-wrap justify-between gap-x-4 py-3">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{row.expense_categories.name}</p>
                    <p className="text-ink-muted">{row.location_id ? places.get(row.location_id) : "Shared"}</p>
                  </div>
                  <div className="ml-auto text-right">
                    <p>{money(row.amount)}</p>
                    <p className={due < period.today ? "font-medium text-danger" : "text-ink-muted"}>
                      {due < period.today ? "Overdue · " : "Due "}{formatShortDate(due)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
