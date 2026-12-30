import Decimal from "decimal.js";
import { costBreakdown } from "@/lib/inventory/costing";
import { daysUntilExpiry, isLowStock } from "@/lib/inventory/ledger";
import type { DashboardData } from "./load";
import { shiftDay, type Period } from "./period";

const zero = new Decimal(0);
const empty = () => ({ sales: zero, cogs: zero as Decimal | null, waste: zero as Decimal | null, expenses: zero });
type Totals = ReturnType<typeof empty>;

function summarize({ sales, cogs, waste, expenses }: Totals) {
  const gross = cogs && waste ? sales.minus(cogs).minus(waste) : null;
  const net = gross?.minus(expenses) ?? null;
  const percent = (amount: Decimal | null) => amount && sales.gt(0) ? amount.div(sales).times(100).toNumber() : null;
  return {
    sales: sales.toNumber(), cogs: cogs?.toNumber() ?? null, waste: waste?.toNumber() ?? null,
    expenses: expenses.toNumber(), gross: gross?.toNumber() ?? null, grossMargin: percent(gross),
    net: net?.toNumber() ?? null, netMargin: percent(net), expenseShare: percent(expenses),
  };
}

export type Summary = ReturnType<typeof summarize>;
export type TrendPoint = { start: string; end: string; values: Summary };

export function financials(data: DashboardData, period: Period) {
  const { start, end, previous, days } = period;
  const current = empty();
  const prior = empty();
  const branches = new Map(data.locations.map((place) => [place.id, empty()]));
  const span = Math.ceil(days / 60);
  const buckets = Array.from({ length: Math.ceil(days / span) }, empty);
  const categories = new Map<string, { total: Decimal; month: Decimal; last: Decimal }>();
  const sources = new Map<string, { quantity: Decimal; cost: Decimal | null }>();
  let unposted = 0;
  let shared = zero;

  function groups(date: string, location: string | null) {
    if (date < previous || date > end) return [];
    if (date < start) return [prior];
    const bucket = buckets[Math.floor(daysUntilExpiry(date, start) / span)]!;
    const branch = location && branches.get(location);
    return branch ? [current, bucket, branch] : [current, bucket];
  }

  for (const row of data.receipts) {
    if (row.business_date >= start && !row.stock_posted_at) unposted++;
    for (const group of groups(row.business_date, row.location_id)) {
      group.sales = group.sales.plus(row.total_amount);
      group.cogs = row.total_cogs == null ? null : group.cogs?.plus(row.total_cogs) ?? null;
    }
  }

  for (const row of data.waste) {
    const loss = row.stock_transaction_costs?.total_cost_impact;
    for (const group of groups(row.date, row.location_id)) {
      group.waste = loss == null ? null : group.waste?.minus(loss) ?? null;
    }
    if (row.date < start) continue;
    const source = sources.get(row.item_id) ?? { quantity: zero, cost: zero };
    source.quantity = source.quantity.minus(row.qty_delta_base);
    source.cost = loss == null ? null : source.cost?.minus(loss) ?? null;
    sources.set(row.item_id, source);
  }

  for (const row of data.expenses) {
    const date = row.expense_date;
    for (const group of groups(date, row.location_id)) group.expenses = group.expenses.plus(row.amount);
    const name = row.expense_categories.name;
    const category = categories.get(name) ?? { total: zero, month: zero, last: zero };
    if (date >= start) {
      category.total = category.total.plus(row.amount);
      if (!row.location_id) shared = shared.plus(row.amount);
    }
    if (date >= period.month) category.month = category.month.plus(row.amount);
    else if (date >= period.previousMonth) category.last = category.last.plus(row.amount);
    categories.set(name, category);
  }

  const trend = buckets.map((values, i) => ({
    start: shiftDay(start, span * i), end: shiftDay(start, Math.min(days, span * (i + 1)) - 1),
    values: summarize(values),
  }));
  const breakdown = Array.from(categories, ([name, { total, month, last }]) => ({
    name, total: total.toNumber(),
    increase: last.gt(0) && month.gt(last) ? month.minus(last).div(last).times(100).toNumber() : null,
  })).sort((a, b) => b.total - a.total);
  const waste = Array.from(sources, ([id, source]) => ({
    id, quantity: source.quantity.toNumber(), cost: source.cost?.toNumber() ?? null,
  })).sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1));

  return {
    current: summarize(current), prior: summarize(prior), trend, unposted, breakdown, waste,
    shared: shared.toNumber(), assigned: current.expenses.minus(shared).toNumber(),
    branches: data.locations.map((place) => ({ ...place, values: summarize(branches.get(place.id)!) })),
  };
}

export function performance(lines: DashboardData["lines"]) {
  // Keep historical units separate if a product's base unit changed.
  const rows = new Map<string, { name: string; unit: string; qty: Decimal; sales: Decimal; cost: Decimal | null }>();
  for (const line of lines) {
    const key = line.item_id + ":" + line.base_unit;
    const row = rows.get(key) ?? { name: line.item_name, unit: line.base_unit, qty: zero, sales: zero, cost: zero };
    row.qty = row.qty.plus(line.qty_base);
    row.sales = row.sales.plus(line.line_amount);
    row.cost = line.line_cogs == null ? null : row.cost?.plus(line.line_cogs) ?? null;
    rows.set(key, row);
  }
  const items = Array.from(rows, ([key, row]) => {
    const profit = row.cost && row.sales.minus(row.cost);
    return {
      key, name: row.name, unit: row.unit, qty: row.qty.toNumber(), profit: profit?.toNumber() ?? null,
      margin: profit && row.sales.gt(0) ? profit.div(row.sales).times(100).toNumber() : null,
    };
  });
  return {
    missing: items.filter((row) => row.profit === null),
    sellers: items.sort((a, b) => b.qty - a.qty).slice(0, 5),
    profitable: items.filter((row) => row.profit !== null).sort((a, b) => b.profit! - a.profit!).slice(0, 5),
    thin: items.filter((row) => row.margin !== null).sort((a, b) => a.margin! - b.margin!).slice(0, 5),
  };
}

export function stockHealth(data: DashboardData, location: string) {
  const places = new Map(data.locations.filter((p) => (location ? p.id === location : p.is_active)).map((p) => [p.id, p.name]));
  const catalog = new Map(data.catalog.map((item) => [item.id, item]));
  const recipes = new Map(data.recipes.map((recipe) => [recipe.output_id, recipe]));
  const prices = new Map(data.pricing.map((price) => [price.item_id, price]));
  const stock = new Map(data.stock.map((row) => [row.item_id + row.location_id, row.qty_base]));
  const low = [];
  const missing = [];
  let value = zero;
  for (const item of data.catalog) {
    if (!item.is_active) continue;
    let total = zero;
    for (const [id, place] of places) {
      const qty = stock.get(item.id + id) ?? 0;
      if (isLowStock(qty, item.low_stock_threshold)) low.push({ item, place, qty });
      total = total.plus(qty);
    }
    if (total.isZero()) continue;
    const { unitCost } = costBreakdown(item.id, recipes, prices);
    if (unitCost === null) missing.push(item.name);
    else value = value.plus(unitCost.times(total));
  }
  const expiring = data.expiring.filter((row) => places.has(row.location_id) && catalog.get(row.item_id)?.is_active);
  return { low: low.sort((a, b) => a.qty - b.qty), missing, value: value.toNumber(), expiring, places, catalog };
}
