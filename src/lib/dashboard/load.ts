import { loadRows } from "@/lib/inventory/batch-stock";
import type { Pricing } from "@/lib/inventory/costing";
import type { BatchBalance } from "@/lib/inventory/movements";
import { loadRecipes } from "@/lib/inventory/recipes";
import { getSheetLink, getSheetRuns, runLabel } from "@/lib/sheets/connection";
import { createClient } from "@/lib/supabase/server";
import { businessDate, formatTimestamp } from "@/lib/utils/dates";
import type { AuditLog, BusinessSettings, Expense, Item, Location, Sale, SaleItem, StockOnHand, StockTransaction } from "@/types/database";
import { shiftDay, type Period } from "./period";
import { feedLimit, todayOrders, type Order } from "./pos";

type Receipt = Order & Pick<Sale, "source" | "business_date" | "total_cogs" | "stock_posted_at">;
type Line = Pick<SaleItem, "item_id" | "item_name" | "base_unit" | "qty_base" | "line_amount" | "line_cogs">;
type Loss = Pick<StockTransaction, "created_at" | "location_id" | "item_id" | "qty_delta_base"> &
  { stock_transaction_costs: { total_cost_impact: number } | null };
type Bill = Pick<Expense, "amount" | "location_id" | "expense_date" | "due_date"> & { expense_categories: { name: string } };
type Product = Pick<Item, "id" | "name" | "base_unit" | "is_active" | "low_stock_threshold">;
type Activity = Pick<AuditLog, "summary_public" | "location_id" | "created_at" | "actor_name_snapshot"> &
  { profiles: { full_name: string } };

export type Place = Pick<Location, "id" | "name" | "is_active">;
export type DashboardData = NonNullable<Awaited<ReturnType<typeof loadDashboard>>>;

// Called after requireOwner. Keep all ledger reads under the signed-in user's RLS.
export async function loadDashboard(period: Period, settings: BusinessSettings) {
  const client = await createClient();
  const { modules, timezone } = settings;
  const { location, previous, previousMonth, start, end, soon } = period;
  const scope = location ? { location_id: location } : {};
  const bills = () => client.from("expenses")
    .select("amount, location_id, expense_date, due_date, expense_categories(name)")
    .eq("is_void", false).match(scope);

  const [locations, receipts, lines, losses, expenses, due, catalog, stock, expiring, pricing, recipes, activity, sheets, recent] =
    await Promise.all([
      loadRows<Place>((a, b) => client.from("locations").select("id, name, is_active")
        .order("sort_order").order("name").order("id").range(a, b)),
      loadRows<Receipt>((a, b) => client.from("sales")
        .select("id, source, sold_at, payment_method, business_date, location_id, currency_code, total_amount, total_cogs, stock_posted_at")
        .match(scope).gte("business_date", previous).lte("business_date", end)
        .order("business_date").order("id").range(a, b)),
      loadRows<Line>((a, b) => {
        const query = client.from("sale_items")
          .select("item_id, item_name, base_unit, qty_base, line_amount, line_cogs, sales!inner(business_date)")
          .gte("sales.business_date", start).lte("sales.business_date", end);
        if (location) query.eq("sales.location_id", location);
        return query.order("sale_id").order("item_id").range(a, b).returns<Line[]>();
      }),
      // Waste has a timestamp, so read a UTC buffer and trim to local dates below.
      modules.waste ? loadRows<Loss>((a, b) => client.from("stock_transactions")
        .select("created_at, location_id, item_id, qty_delta_base, stock_transaction_costs(total_cost_impact)")
        .eq("tx_type", "waste").match(scope).gte("created_at", previous + "T00:00:00+14:00")
        .lt("created_at", shiftDay(end, 1) + "T00:00:00-12:00")
        .order("created_at").order("id").range(a, b).returns<Loss[]>()) : [],
      modules.expenses ? loadRows<Bill>((a, b) => bills()
        .gte("expense_date", previous < previousMonth ? previous : previousMonth).lte("expense_date", end)
        .order("expense_date").order("id").range(a, b).returns<Bill[]>()) : [],
      modules.expenses ? loadRows<Bill>((a, b) => bills()
        .eq("is_recurring", true).eq("is_paid", false).lte("due_date", soon)
        .order("due_date").order("id").range(a, b).returns<Bill[]>()) : [],
      loadRows<Product>((a, b) => client.from("items").select("id, name, base_unit, is_active, low_stock_threshold")
        .order("name").order("id").range(a, b)),
      loadRows<Omit<StockOnHand, "last_movement_at">>((a, b) => client.from("stock_on_hand")
        .select("item_id, location_id, qty_base").match(scope).order("location_id").order("item_id").range(a, b)),
      modules.expiration ? loadRows<BatchBalance>((a, b) => client.from("stock_by_batch")
        .select("item_id, location_id, batch_code, expires_at, qty_base").match(scope).lte("expires_at", soon)
        .order("expires_at").order("location_id").order("item_id").order("batch_code").range(a, b)) : [],
      loadRows<Pricing>((a, b) => client.from("item_pricing")
        .select("item_id, cost_per_base_unit, selling_price, updated_at").order("item_id").range(a, b)),
      modules.recipes ? loadRecipes(client) : [],
      client.from("audit_logs").select("summary_public, location_id, created_at, actor_name_snapshot, profiles!inner(full_name)")
        .match(scope).eq("profiles.role", "staff").order("created_at", { ascending: false }).order("id")
        .limit(5).returns<Activity[]>(),
      modules.sheets_sync ? getSheetLink() : null,
      // Today's receipts are already loaded except for historical custom reports.
      modules.pos && end < period.today ? client.from("sales")
        .select("id, sold_at, location_id, payment_method, currency_code, total_amount", { count: "exact" })
        .eq("source", "pos").eq("business_date", period.today).match(scope)
        .order("sold_at", { ascending: false }).order("id", { ascending: false }).limit(feedLimit).returns<Order[]>() : null,
    ]);

  if (!locations || !receipts || !lines || !losses || !expenses || !due || !catalog || !stock ||
    !expiring || !pricing || !recipes || activity.error || !activity.data) return null;
  const waste = losses.map((loss) => ({ ...loss, date: businessDate(timezone, new Date(loss.created_at)) }))
    .filter(({ date }) => date >= previous && date <= end);

  const latest = sheets?.data && (await getSheetRuns(sheets.data.version, 1)).data?.[0];
  const sheetStatus = sheets?.error ? "Connection unavailable" : sheets?.data
    ? "Linked to " + sheets.data.spreadsheet_title + (sheets.data.last_synced_at
      ? " · Last update " + formatTimestamp(sheets.data.last_synced_at, timezone) : " · No updates yet")
      + (sheets.data.daily_enabled ? " · Daily sync on" : "")
      + (latest && latest.status !== "success" ? " · " + runLabel(latest) : "")
    : "No spreadsheet linked";
  const feed = !modules.pos ? null : !recent ? todayOrders(receipts, period.today)
    : recent.data && recent.count !== null ? { orders: recent.data, count: recent.count } : null;
  return { locations, receipts, lines, waste, expenses, due, catalog, stock, expiring, pricing, recipes, activity: activity.data, sheetStatus, feed };
}
