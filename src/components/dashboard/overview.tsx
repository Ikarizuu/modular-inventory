import type { financials, Summary } from "@/lib/dashboard/metrics";
import type { PosInsights } from "@/lib/dashboard/pos";
import { formatCurrency } from "@/lib/utils/currency";
import type { BusinessSettings } from "@/types/database";

export function percent(value: number | null) {
  return value === null ? "—" : value.toFixed(1) + "%";
}

type Report = ReturnType<typeof financials>;
type Props = { report: Report; settings: BusinessSettings };

export function Indicators({ report, settings, pos }: Props & { pos: PosInsights | null }) {
  const { modules, currency_code: currency } = settings;
  const current = { ...report.current, ...pos?.current };
  const prior = { ...report.prior, ...pos?.prior };
  const metrics: [keyof typeof current, string][] = [["sales", "Total sales"]];
  if (pos) metrics.push(["orders", "POS orders"], ["average", "Average POS order"]);
  metrics.push(["cogs", "Cost of goods sold"]);
  if (modules.waste) metrics.push(["waste", "Waste cost"]);
  if (modules.expenses) metrics.push(["expenses", "Expenses"]);
  metrics.push(["gross", "Estimated gross profit"], ["grossMargin", "Gross margin"]);
  if (modules.expenses) metrics.push(["net", "Estimated net profit"], ["netMargin", "Net margin"]);

  return (
    <dl className={"grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-border bg-border " +
      ([5, 6, 9].includes(metrics.length) ? "md:grid-cols-3" : "md:grid-cols-4")}>
      {metrics.map(([key, label]) => {
        const amount = current[key] ?? null;
        const before = prior[key] ?? null;
        const margin = key.endsWith("Margin");
        const headline = key === (modules.expenses ? "net" : "gross");
        const format = (value: number) => key === "orders" ? value.toLocaleString("en-US") : formatCurrency(value, currency);
        const delta = amount !== null && before !== null ? amount - before : null;
        const change = delta === null ? "No comparison" : delta === 0 ? "No change"
          : (delta > 0 ? "+" : "−") + (margin ? Math.abs(delta).toFixed(1) + " pts" : format(Math.abs(delta)));
        return (
          <div key={key} className={"flex min-w-0 flex-col justify-between gap-1 px-3 py-4 xl:px-5 " +
            (key === "sales" && metrics.length % 2 ? (metrics.length === 9 ? "col-span-2 md:col-span-1 " : "col-span-2 ") : "") +
            (metrics.length === 10 && (key === "sales" || headline) ? "md:col-span-2 " : "") +
            (headline ? "bg-accent-soft" : "bg-surface")}>
            <dt className="text-sm font-medium text-ink-muted">{label}</dt>
            <dd className={"tabular break-words text-right font-semibold " + (headline ? "text-2xl sm:text-[28px] " : "text-lg sm:text-xl ") +
              (amount !== null && amount < 0 ? "text-danger" : headline ? "text-accent" : "")}>
              {margin ? percent(amount) : amount === null ? (key === "average" ? "No orders" : "Unknown") : format(amount)}
            </dd>
            <dd className="tabular break-words text-right text-xs font-medium text-ink-muted">{change}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Locations({ report, settings }: Props) {
  const { modules, currency_code: currency } = settings;
  const columns: [keyof Summary, string][] = [["sales", "Sales"]];
  if (modules.waste) columns.push(["waste", "Waste"]);
  if (modules.expenses) columns.push(["expenses", "Expenses"]);
  columns.push(modules.expenses ? ["net", "Net profit"] : ["gross", "Gross profit"]);
  return (
    <section className="rounded-[12px] border border-border bg-surface p-4 sm:p-5">
      <h2 className="font-semibold">Location comparison</h2>
      <table className="tabular mt-3 block w-full text-sm md:table">
        <thead className="hidden text-right text-ink-muted md:table-header-group">
          <tr><th className="pb-2 text-left font-medium">Location</th>
            {columns.map(([key, label]) => <th key={key} className="pb-2 pl-3 font-medium">{label}</th>)}</tr>
        </thead>
        <tbody className="block md:table-row-group">
          {report.branches.map(({ id, name, is_active, values }) => (
            <tr key={id} className="block border-t border-border py-3 md:table-row">
              <th scope="row" className="block break-words py-1 text-left font-medium md:table-cell md:py-3">{name}{!is_active && " (archived)"}</th>
              {columns.map(([key, label]) => {
                const amount = values[key];
                return <td key={key} className="flex justify-between gap-2 py-1 text-right md:table-cell md:pl-3">
                  <span className="text-ink-muted md:hidden">{label}</span>
                  <span className="min-w-0 break-words">{amount === null ? "Unknown" : formatCurrency(amount, currency)}</span>
                </td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {modules.expenses && <p className="mt-2 text-sm text-ink-muted">Branch results exclude {formatCurrency(report.shared, currency)} in shared expenses.</p>}
    </section>
  );
}
