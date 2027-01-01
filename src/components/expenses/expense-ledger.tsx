"use client";

import { useState, useTransition } from "react";
import { Plus, Repeat2 } from "lucide-react";
import Decimal from "decimal.js";
import { saveExpense } from "@/app/(app)/expenses/actions";
import { expenseStatus, frequencies, type ExpenseLocation } from "@/lib/expenses";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";
import type { Expense, ExpenseCategory } from "@/types/database";
import { CategoryOptions, ExpenseEditor, type Editor } from "./expense-editor";

const control = "mt-1 min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink";
const label = "min-w-0 text-sm font-medium text-ink-muted";
const button = "min-h-11 rounded-[6px] px-3 text-sm font-medium hover:bg-mist disabled:opacity-50";
const statusStyles = {
  Paid: "bg-accent-soft text-accent",
  Upcoming: "bg-mist text-ink",
  Overdue: "bg-danger-soft text-danger",
};
const pageSize = 25;

export function ExpenseLedger({ expenses, categories, locations, today, currency }: {
  expenses: Expense[];
  categories: ExpenseCategory[];
  locations: ExpenseLocation[];
  today: string;
  currency: string;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const names = new Map(categories.map((c) => [c.id, c.name]));
  const places = new Map(locations.map((loc) => [loc.id, loc.name + (loc.is_active ? "" : " (archived)")]));
  const repeated = new Set(expenses.map((entry) => entry.previous_expense_id));
  const overdue = expenses.filter((row) => expenseStatus(row, today) === "Overdue");
  const filtered = expenses.filter((row) =>
    (!month || row.expense_date.startsWith(month)) &&
    (locations.length <= 1 || !location || (row.location_id ?? "shared") === location) &&
    (!category || row.category_id === category) &&
    (!status || expenseStatus(row, today) === status)
  );
  const total = filtered.reduce((sum, row) => sum.plus(row.amount), new Decimal(0));
  const paid = filtered.reduce((sum, row) => row.is_paid ? sum.plus(row.amount) : sum, new Decimal(0));
  const money = (value: number) => formatCurrency(value, currency, 4);

  function clearNotice() {
    setMessage("");
    setError("");
  }

  function resetFilters(period: string, filter = "") {
    setMonth(period);
    setLocation("");
    setCategory("");
    setStatus(filter);
    setLimit(pageSize);
    clearNotice();
  }

  function open(next: Editor) {
    clearNotice();
    setEditor(next);
  }

  function markPaid(row: Expense) {
    clearNotice();
    startTransition(async () => {
      try {
        const result = await saveExpense({ action: "payment", id: row.id, version: row.updated_at, paid: true });
        if (result.error) setError(result.error);
        else setMessage(`${names.get(row.category_id)} marked paid.`);
      } catch {
        setError("Could not confirm payment status. Refresh to check the bill.");
      }
    });
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Expenses and utilities</h1>
          <p className="mt-1 text-ink-muted">Track shared bills and costs at each location.</p>
        </div>
        <button type="button" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong sm:w-auto"
          disabled={pending} onClick={() => open({ mode: "add" })}>
          <Plus size={17} strokeWidth={1.75} aria-hidden /> Add expense
        </button>
      </header>

      {overdue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-[12px] bg-danger-soft px-4 py-2">
          <p className="text-sm font-medium">{overdue.length} overdue {overdue.length === 1 ? "bill" : "bills"} across all dates and locations</p>
          <button className={button + " text-danger"} onClick={() => resetFilters("", "Overdue")}>Review overdue</button>
        </div>
      )}

      <div className={locations.length > 1 ? "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-3 sm:grid-cols-3"}>
        <label className={label}>Expense month
          <input type="month" className={control} value={month} onChange={(e) => { setMonth(e.target.value); setLimit(pageSize); }} />
        </label>
        {locations.length > 1 && (
          <label className={label}>Location
            <select className={control} value={location} onChange={(e) => { setLocation(e.target.value); setLimit(pageSize); }}>
              <option value="">All locations and shared</option>
              <option value="shared">Shared / overall</option>
              {Array.from(places, ([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        <label className={label}>Category
          <select className={control} value={category} onChange={(e) => { setCategory(e.target.value); setLimit(pageSize); }}>
            <option value="">All categories</option>
            <CategoryOptions categories={categories} />
          </select>
        </label>
        <label className={label}>Payment status
          <select className={control} value={status} onChange={(e) => { setStatus(e.target.value); setLimit(pageSize); }}>
            <option value="">All statuses</option>
            {Object.keys(statusStyles).map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p className="text-sm font-medium text-ink-muted">{filtered.length} {filtered.length === 1 ? "entry" : "entries"}{!month && " across all dates"}</p>
          <div>
            <button className={button} onClick={() => resetFilters(today.slice(0, 7))}>This month</button>
            <button className={button} onClick={() => resetFilters("")}>Show all</button>
          </div>
        </div>
        <dl className="divide-y divide-border rounded-[12px] border border-border bg-surface sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {([["Total expenses", total], ["Paid", paid], ["Unpaid", total.minus(paid)]] as const).map(([title, value]) => (
            <div key={title} className="flex flex-wrap items-baseline justify-between gap-2 p-4 sm:block">
              <dt className="text-sm font-medium text-ink-muted">{title}</dt>
              <dd className="tabular min-w-0 break-words text-right text-xl font-semibold sm:mt-2">{money(value.toNumber())}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-ink-muted">Totals use the expense date and include unpaid bills.</p>
      </div>

      {message && <p role="status" className="font-medium text-accent">{message}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!filtered.length ? (
        <p className="rounded-[12px] border border-border bg-surface p-6 text-center text-ink-muted">
          {expenses.length ? "No expenses match these filters. Choose another month or show all entries."
            : "No expenses yet. Add a bill for electricity, rent or another operating cost."}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-[12px] border border-border bg-surface">
          {filtered.slice(0, limit).map((row) => {
            const state = expenseStatus(row, today);
            const name = names.get(row.category_id);
            return (
              <li key={row.id} className="p-4">
                <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="min-w-0 break-words">
                    <h2 className="font-semibold">{name}</h2>
                    <p className="mt-1 text-sm text-ink-muted">{row.location_id ? places.get(row.location_id) : "Shared / overall"}</p>
                    <p className="text-sm text-ink-muted">{formatShortDate(row.expense_date)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:block">
                    <span className={`inline-flex rounded-[6px] px-2 py-1 text-sm font-medium ${statusStyles[state]}`}>{state}</span>
                    {row.due_date && <p className="text-sm text-ink-muted md:mt-1">Due {formatShortDate(row.due_date)}</p>}
                    {row.recurrence && <p className="flex items-center gap-1 text-sm text-ink-muted">
                      <Repeat2 size={14} aria-hidden />{frequencies[row.recurrence]}
                    </p>}
                  </div>
                  <p className="tabular min-w-0 break-words text-right text-lg font-semibold">{money(row.amount)}</p>
                </div>
                {row.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{row.note}</p>}
                <div className="mt-1 flex flex-wrap justify-end gap-1">
                  {!row.is_paid && <button disabled={pending} className={button + " text-accent"} onClick={() => markPaid(row)}>Mark paid</button>}
                  {row.recurrence && !repeated.has(row.id) && (
                    <button disabled={pending} className={button + " text-accent"} onClick={() => open({ mode: "next", source: row })}>Next bill</button>
                  )}
                  <button disabled={pending} className={button} onClick={() => open({ mode: "edit", source: row })}>Edit<span className="sr-only"> {name}</span></button>
                  <button disabled={pending} className={button + " text-danger"} onClick={() => open({ mode: "void", source: row })}>Void<span className="sr-only"> {name}</span></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && <button className={button + " w-full text-accent"} onClick={() => setLimit(limit + pageSize)}>Show more expenses</button>}

      {editor && <ExpenseEditor editor={editor} categories={categories} locations={locations} today={today} currency={currency}
        onClose={() => setEditor(null)} onSaved={(notice, date) => {
          if (date) resetFilters(date.slice(0, 7));
          setEditor(null);
          setMessage(notice);
        }} />}
    </section>
  );
}
