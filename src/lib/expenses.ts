import type { Expense, Location } from "@/types/database";

export type ExpenseLocation = Pick<Location, "id" | "name" | "is_active">;
export const frequencies = { weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" } as const;

export function expenseStatus(expense: Expense, today: string) {
  if (expense.is_paid) return "Paid";
  return expense.due_date && expense.due_date < today ? "Overdue" : "Upcoming";
}

// Bills use calendar dates, independent of browser timezone or daylight saving.
// Keep monthly bills due at month-end on the last day, including after February.
export function nextBillDate(value: string, frequency: NonNullable<Expense["recurrence"]>) {
  const date = new Date(value + "T00:00:00Z");
  const day = date.getUTCDate();
  if (frequency === "weekly") {
    date.setUTCDate(day + 7);
  } else {
    const monthEnd = frequency === "monthly" && new Date(date.getTime() + 86400000).getUTCDate() === 1;
    date.setUTCMonth(date.getUTCMonth() + (frequency === "monthly" ? 1 : 12), 1);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    date.setUTCDate(monthEnd ? last.getUTCDate() : Math.min(day, last.getUTCDate()));
  }
  return date.toISOString().slice(0, 10);
}
