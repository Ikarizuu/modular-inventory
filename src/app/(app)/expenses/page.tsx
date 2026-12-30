import { redirect } from "next/navigation";
import { ExpenseLedger } from "@/components/expenses/expense-ledger";
import { requireOwner } from "@/lib/auth/roles";
import type { ExpenseLocation } from "@/lib/expenses";
import { loadRows } from "@/lib/inventory/batch-stock";
import { createClient } from "@/lib/supabase/server";
import { businessDate } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import type { Expense, ExpenseCategory } from "@/types/database";

export const metadata = { title: "Expenses and utilities" };

export default async function ExpensesPage() {
  await requireOwner();
  const settings = await getBusinessSettings();
  if (!settings?.modules.expenses) redirect("/inventory");
  const client = await createClient();
  const [categories, expenses, locations] = await Promise.all([
    loadRows<ExpenseCategory>((start, end) => client.from("expense_categories").select("*")
      .order("group_name").order("name").order("id").range(start, end)),
    loadRows<Expense>((start, end) => client.from("expenses").select("*").eq("is_void", false)
      .order("expense_date", { ascending: false }).order("id").range(start, end)),
    loadRows<ExpenseLocation>((start, end) => client.from("locations").select("id, name, is_active")
      .order("sort_order").order("name").order("id").range(start, end)),
  ]);

  if (!categories?.length || !expenses || !locations) {
    return <p role="alert" className="text-danger">Could not load expenses. Refresh to try again.</p>;
  }
  return <ExpenseLedger expenses={expenses} categories={categories} locations={locations}
    today={businessDate(settings.timezone)} currency={settings.currency_code} />;
}
