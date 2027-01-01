"use client";

import { HoldButton } from "@/components/hold-button";
import { useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { saveExpense } from "@/app/(app)/expenses/actions";
import { frequencies, nextBillDate, type ExpenseLocation } from "@/lib/expenses";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";
import type { Expense, ExpenseCategory } from "@/types/database";

export type Editor = { mode: "add" } | { mode: "edit" | "next" | "void"; source: Expense };

const control = "mt-1 min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal";
const label = "block min-w-0 text-sm font-medium";
const button = "min-h-11 rounded-[6px] px-3 font-medium hover:bg-mist";
const primary = "min-h-11 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50";
const titles = { add: "Add expense", edit: "Edit expense", next: "Add next bill", void: "Void expense" };

export function CategoryOptions({ categories }: { categories: ExpenseCategory[] }) {
  const groups = new Set(categories.map((category) => category.group_name));
  return Array.from(groups, (group) => (
    <optgroup label={group} key={group}>
      {categories.filter((category) => category.group_name === group).map((category) => (
        <option key={category.id} value={category.id}>{category.name}</option>
      ))}
    </optgroup>
  ));
}

export function ExpenseEditor({ editor, locations, categories, today, currency, onClose, onSaved }: {
  editor: Editor;
  locations: ExpenseLocation[];
  categories: ExpenseCategory[];
  today: string;
  currency: string;
  onClose: () => void;
  onSaved: (message: string, date?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<string | null>(null);
  const source = editor.mode === "add" ? undefined : editor.source;
  const next = editor.mode === "next";
  const [category, setCategory] = useState(source?.category_id ?? "");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => { dialog.current?.showModal(); }, []);

  const date = source?.expense_date ?? today;
  const due = source?.due_date;
  const expenseDate = next && source?.recurrence ? nextBillDate(date, source.recurrence) : date;
  const dueDate = next && source?.recurrence && due ? nextBillDate(due, source.recurrence) : due;
  const archived = locations.find((location) => location.id === source?.location_id && !location.is_active);

  const eligible = locations.filter(loc => loc.is_active || (!next && loc.id === source?.location_id));

  function submit(form?: HTMLFormElement) {
    if (pending) return;
    const data = new FormData(form);
    setError("");
    const fields = {
      amount: String(data.get("amount") ?? "").trim(),
      category_id: category,
      location_id: data.get("location") === "shared" ? null : data.get("location"),
      expense_date: String(data.get("date") ?? ""),
      due_date: data.get("due") || null,
      is_paid: data.has("paid"),
      recurrence: data.get("recurrence") || null,
      note: String(data.get("note") ?? "").trim() || null,
    };
    const addingCategory = category === "new" && editor.mode !== "void";
    request.current ??= crypto.randomUUID();
    const payload = addingCategory ? { action: "category", name: newName }
      : editor.mode === "edit" || editor.mode === "void"
        ? { action: editor.mode, id: editor.source.id, version: editor.source.updated_at, fields }
        : { action: "add", id: request.current, previous: source?.id ?? null, fields };
    startTransition(async () => {
      try {
        const result = await saveExpense(payload);
        if (!result.id) {
          setError(result.error ?? "Could not save this expense.");
          return;
        }
        if (addingCategory) {
          setCategory(result.id);
          setNewName("");
        } else if (editor.mode === "void") {
          onSaved("Expense voided.");
        } else {
          onSaved(editor.mode === "edit" ? "Expense updated." : "Expense added.", fields.expense_date);
        }
      } catch {
        setError("Could not confirm the change. Refresh to check your expenses.");
      }
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby="expense-title" onCancel={(e) => { e.preventDefault(); if (!pending) onClose(); }}
      className="m-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-[12px] border border-border bg-surface p-5 text-ink backdrop:bg-ink/40 sm:p-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="expense-title" className="text-lg font-semibold">{titles[editor.mode]}</h2>
        <button type="button" className="grid size-11 place-items-center rounded-[6px] hover:bg-mist" aria-label="Close" disabled={pending} onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </header>
      <form onSubmit={event => {
        event.preventDefault();
        if (editor.mode !== "void") submit(event.currentTarget);
      }} noValidate={category === "new"}>
        <fieldset className="min-w-0 space-y-4" disabled={pending}>
          {editor.mode === "void" ? (
            <p>Remove the {formatCurrency(editor.source.amount, currency, 4)} expense for {categories.find((c) => c.id === category)?.name} on {formatShortDate(date)} from totals? This cannot be undone. The audit log keeps a copy.</p>
          ) : (
            <>
              {next && <p className="text-sm text-ink-muted">Review the new dates and amount. Saving creates a separate bill.</p>}
              <label className={label}>Category
                <select required className={control} value={category} onChange={(event) => { setCategory(event.target.value); setError(""); }}>
                  <option value="" disabled>Choose a category</option>
                  <option value="new">Add a custom category…</option>
                  <CategoryOptions categories={categories} />
                </select>
              </label>
              {category === "new" && (
                <div className="flex flex-wrap items-end gap-2 rounded-[6px] bg-mist p-3">
                  <label className={label + " flex-1"}>Category name
                    <input className={control} value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={80} />
                  </label>
                  <button type="submit" disabled={!newName.trim()} className={primary}>Add category</button>
                </div>
              )}
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <label className={label}>Amount ({currency})
                  <input name="amount" type="number" inputMode="decimal" required min="0.0001" max="9999999999.9999"
                    step="0.0001" className={control + " tabular text-right"} defaultValue={source?.amount} placeholder="0.00" />
                </label>
                {eligible.length > 1 ? (
                  <label className={label}>Location
                    <select required className={control} name="location" defaultValue={next && archived ? "" : source?.location_id ?? "shared"}>
                      {next && archived && <option disabled value="">Choose a location</option>}
                      <option value="shared">Shared / overall</option>
                      {eligible.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name}{!loc.is_active && " (archived)"}</option>
                      ))}
                    </select>
                  </label>
                ) : eligible.length === 1 ? (
                  <label className="flex min-h-11 items-center gap-2 self-end font-medium">
                    <input type="checkbox" name="location" value={eligible[0]!.id}
                      defaultChecked={source?.location_id === eligible[0]!.id}
                      className="size-5 shrink-0 accent-accent" />
                    <span>Charge to {eligible[0]!.name}{!eligible[0]!.is_active && " (archived)"}
                      <span className="block font-normal text-ink-muted">Leave unchecked for a shared bill.</span>
                    </span>
                  </label>
                ) : <p className="self-center text-ink-muted">Shared across the business</p>}
                <label className={label}>Expense date
                  <input required name="date" className={control} type="date" defaultValue={expenseDate} />
                </label>
                <label className={label}>Due date (optional)
                  <input name="due" className={control} type="date" defaultValue={dueDate ?? ""} />
                </label>
                <label className={label}>Repeat
                  <select name="recurrence" className={control} defaultValue={source?.recurrence ?? ""}>
                    <option value="">One time</option>
                    {Object.entries(frequencies).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium sm:mt-6">
                  <input name="paid" type="checkbox" className="size-5 accent-accent" defaultChecked={!next && (source?.is_paid ?? true)} />
                  Paid
                </label>
              </div>
              <p className="text-sm text-ink-muted">Use “Next bill” to review and add each repeat. Unpaid bills become overdue the day after their due date.</p>
              <label className={label}>Note (optional)
                <textarea className={control + " py-2"} name="note" maxLength={500} rows={2} defaultValue={source?.note ?? ""} />
              </label>
            </>
          )}
          {error && <p role="alert" className="text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={onClose} className={button}>Cancel</button>
            {editor.mode === "void" ? (
              <HoldButton action="Void expense" disabled={pending} onConfirm={() => submit()} />
            ) : (
              <button type="submit" disabled={category === "new"} className={primary}>
                {pending ? "Saving…" : editor.mode === "edit" ? "Save changes" : titles[editor.mode]}
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
