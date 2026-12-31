import Decimal from "decimal.js";
import type { Sale, SalePaymentMethod } from "@/types/database";
import type { Period } from "./period";

export type Order = Pick<Sale, "id" | "sold_at" | "location_id" | "payment_method" | "currency_code" | "total_amount">;
type Receipt = Order & Pick<Sale, "source" | "business_date">;
type ReportScope = Pick<Period, "start" | "end" | "previous" | "location">;

const totals = () => ({ orders: 0, amount: new Decimal(0) });

function summary({ orders, amount }: ReturnType<typeof totals>) {
  return { orders, average: orders ? amount.div(orders).toNumber() : null };
}

// Each receipt is one order. Manual closes contribute only to the shared financials.
export function posInsights(receipts: Receipt[], period: ReportScope, timezone: string) {
  const current = totals();
  const prior = totals();
  const hours = Array<number>(24).fill(0);
  const methods = new Map<SalePaymentMethod | null, ReturnType<typeof totals>>();
  const clock = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" });
  for (const row of receipts) {
    if (row.source !== "pos" || (period.location && row.location_id !== period.location)
      || row.business_date < period.previous || row.business_date > period.end) continue;
    const group = row.business_date < period.start ? prior : current;
    group.orders++;
    group.amount = group.amount.plus(row.total_amount);
    if (group === prior) continue;

    const hour = Number(clock.format(new Date(row.sold_at)));
    hours[hour] = hours[hour]! + 1;
    const entry = methods.get(row.payment_method) ?? totals();
    entry.orders++;
    entry.amount = entry.amount.plus(row.total_amount);
    methods.set(row.payment_method, entry);
  }
  const payments = Array.from(methods, ([method, { orders, amount }]) => ({
    method, orders, amount: amount.toNumber(), share: orders / current.orders * 100,
  })).sort((a, b) => b.orders - a.orders || b.amount - a.amount);
  return { current: summary(current), prior: summary(prior), hours, payments };
}

export type PosInsights = ReturnType<typeof posInsights>;

export const feedLimit = 8;

export function todayOrders(receipts: Receipt[], today: string) {
  const rows = receipts.filter((row) => row.source === "pos" && row.business_date === today);
  rows.sort((a, b) => Date.parse(b.sold_at) - Date.parse(a.sold_at) || b.id.localeCompare(a.id));
  return { count: rows.length, orders: rows.slice(0, feedLimit) };
}
