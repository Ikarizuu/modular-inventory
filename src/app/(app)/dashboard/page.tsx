import Link from "next/link";
import { ExpenseSummary } from "@/components/dashboard/expenses";
import { Filters } from "@/components/dashboard/filters";
import { ItemPerformance, Operations } from "@/components/dashboard/operations";
import { Indicators, Locations } from "@/components/dashboard/overview";
import { PosPanel } from "@/components/dashboard/pos-insights";
import { Trend } from "@/components/dashboard/trend";
import { requireOwner } from "@/lib/auth/roles";
import { loadDashboard } from "@/lib/dashboard/load";
import { financials, performance } from "@/lib/dashboard/metrics";
import { reportPeriod, shiftDay, type Filters as Params } from "@/lib/dashboard/period";
import { posInsights } from "@/lib/dashboard/pos";
import { businessDate, formatShortDate } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Profit and sales" };

function Problem({ children }: { children: string }) {
  return <div role="alert">
    <p className="text-danger">{children}</p>
    <Link href="/dashboard" className="inline-flex min-h-11 items-center font-medium text-accent">Reset dashboard</Link>
  </div>;
}

function interval(start: string, end: string) {
  return start === end ? formatShortDate(start) : formatShortDate(start) + " – " + formatShortDate(end);
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireOwner();
  const settings = await getBusinessSettings();
  if (!settings) return <Problem>Could not load business settings. Refresh to try again.</Problem>;
  const { modules, timezone, currency_code: currency } = settings;
  const period = reportPeriod(await searchParams, businessDate(timezone));
  if (!period) return <Problem>Choose a valid location and date range ending today or earlier.</Problem>;
  const data = await loadDashboard(period, settings);
  if (!data) return <Problem>Could not load the full dashboard. Refresh before using the totals.</Problem>;
  const { location, range, start, end, today } = period;
  const branch = data.locations.find((place) => place.id === location);
  if (location && !branch) return <Problem>Choose an existing location.</Problem>;
  const key = [range, start, end, location].join("/");
  const report = financials(data, period);
  const items = performance(data.lines);
  const { current, prior } = report;
  const missing = current.cogs === null || current.waste === null;
  const previousMissing = prior.cogs === null || prior.waste === null;
  const otherCurrency = data.receipts.some((receipt) => receipt.currency_code !== currency);
  const pos = modules.pos && !otherCurrency ? posInsights(data.receipts, period, timezone) : null;
  const missingWaste = report.waste.filter((row) => row.cost === null);
  const names = new Map(data.catalog.map((item) => [item.id, item.name]));

  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-2xl font-semibold tracking-tight">Profit and sales</h1>
        <p className="text-sm text-ink-muted">{currency} · {timezone}</p>
      </div>
      <Filters period={period} locations={data.locations} />
      <div key={key} className="content-enter mt-4 space-y-4">
        <p className="tabular break-words text-sm text-ink-muted">
          <strong className="font-semibold text-ink">{branch?.name ?? (data.locations.length === 1 ? data.locations[0]!.name : "All locations")} · {interval(start, end)}</strong>
          {" compared with "}{interval(period.previous, shiftDay(start, -1))}
        </p>
        {otherCurrency ? <p role="alert" className="rounded-[6px] bg-warn-soft p-4">
          Sales in these periods use a different currency. Choose dates and a location that match {currency} to compare totals.
        </p> : (
          <>
            {(missing || previousMissing || report.unposted > 0) && (
              <div role="status" className="space-y-1 break-words rounded-[6px] bg-warn-soft p-4 text-sm">
                {missing && <p className="font-semibold">Profit is unavailable where recorded costs are missing.</p>}
                {items.missing.length > 0 && <p>Check costs{modules.recipes && " or recipes"} for {items.missing.map((row) => row.name).join(", ")}. Changes affect future sales only.</p>}
                {missingWaste.length > 0 && <p>Missing waste costs for {missingWaste.map(({ id }) => names.get(id)).join(", ")}.</p>}
                {previousMissing && <p>The previous period has missing costs. Some comparisons are unavailable.</p>}
                {report.unposted > 0 && <p>Sales included without a stock deduction · {report.unposted}</p>}
                {modules.cost_margin && <Link href="/inventory/costing" className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">Review costs →</Link>}
              </div>
            )}
            <Indicators report={report} settings={settings} pos={pos} />
            <Trend points={report.trend} currency={currency} expenses={modules.expenses} waste={modules.waste} />
            {!location && data.locations.length > 1 && <Locations report={report} settings={settings} />}
          </>
        )}
        {modules.pos && <PosPanel insights={pos} period={period} data={data} currency={currency} timezone={timezone} />}
        {!otherCurrency && modules.expenses && <ExpenseSummary report={report} period={period} data={data} currency={currency} />}
        {!otherCurrency && <ItemPerformance items={items} currency={currency} />}
        <Operations data={data} report={report} settings={settings} location={location} today={today} />
      </div>
    </section>
  );
}
