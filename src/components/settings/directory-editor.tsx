"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { saveSetting, setSettingActive } from "@/app/(app)/settings/actions";
import type { Category, CustomFieldDefinition, Location } from "@/types/database";

type Entry = Location | Category | CustomFieldDefinition;
type Kind = "location" | "category" | "field";

const names = { location: "location", category: "category", field: "field" };
const types = { branch: "Branch", storage: "Storage", mobile: "Mobile", other: "Other" };
const fields = { text: "Text", number: "Number", date: "Date", boolean: "Yes or no", select: "List of choices" };
const control = "mt-1 min-h-11 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink disabled:bg-mist";
const button = "min-h-11 rounded-[6px] px-3 font-medium text-accent hover:bg-accent-soft disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60";

function title(row: Entry) {
  return "label" in row ? row.label : row.name;
}

function EntryForm({ kind, row, pending, onSave, cancel }: {
  kind: Kind;
  row?: Entry;
  pending: boolean;
  onSave: (input: unknown) => void;
  cancel: () => void;
}) {
  const field = row && "field_type" in row ? row : undefined;
  const [type, setType] = useState(field?.field_type ?? "text");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const choices = String(data.get("options") ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    onSave({
      kind,
      existing: row ? { id: row.id, updated_at: row.updated_at } : null,
      name: data.get("name"),
      sortOrder: Number(data.get("order")),
      locationType: data.get("locationType"),
      fieldType: type,
      options: choices,
      required: data.has("required"),
    });
  }

  return (
    <form onSubmit={submit} className="rounded-[12px] border border-border-strong bg-surface p-4">
      <fieldset disabled={pending} className="min-w-0 space-y-4 text-[13px] font-medium">
        <legend className="mb-4 text-base font-semibold">{row ? "Edit" : "Add"} {names[kind]}</legend>
        <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
          <label>{kind === "field" ? "Field label" : "Name"}
            <input name="name" maxLength={80} defaultValue={row && title(row)} required className={control} />
          </label>
          <label>Display order
            <input name="order" type="number" min={0} max={9999} defaultValue={row?.sort_order ?? 0} required className={control} />
          </label>
        </div>
        {kind === "location" && (
          <label className="block">Location type
            <select name="locationType" defaultValue={row && "location_type" in row ? row.location_type : "branch"} className={control}>
              {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
        {kind === "field" && (
          <>
            <label className="block">Field type
              <select disabled={!!field} value={type} className={control}
                onChange={(e) => setType(e.target.value as CustomFieldDefinition["field_type"])}>
                {Object.entries(fields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {field && <span className="mt-1 block text-ink-muted">Create a new field to change the type.</span>}
            </label>
            {type === "select" && (
              <label className="block">Choices, one per line
                <textarea name="options" rows={4} required defaultValue={field?.options.join("\n")}
                  className={`${control} py-2`} />
                <span className="text-ink-muted">Removed choices stay on existing items until you choose a different value.</span>
              </label>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 accent-accent" name="required" defaultChecked={field?.is_required} />
              Require a value when saving an item
            </label>
          </>
        )}
        <div className="flex justify-end gap-2 text-sm">
          <button type="button" className={button} onClick={cancel}>Cancel</button>
          <button className={primary}>{pending ? "Saving…" : row ? "Save changes" : `Add ${names[kind]}`}</button>
        </div>
      </fieldset>
    </form>
  );
}

export function DirectoryEditor({ kind, rows }: { kind: Kind; rows: Entry[] }) {
  const [editing, setEditing] = useState<Entry | "new" | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [activeRow, setActiveRow] = useState("");
  const noun = names[kind];

  function open(row: typeof editing) {
    setError("");
    setMessage("");
    setEditing(row);
  }

  function run(action: () => ReturnType<typeof saveSetting>, success: string, rowId = "") {
    setActiveRow(rowId);
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setError(result.error);
        else {
          setEditing(null);
          setMessage(success);
        }
      } catch {
        setError("Could not confirm the save. Refresh to check your changes.");
      }
    });
  }

  function editor(row?: Entry) {
    return (
      <EntryForm kind={kind} row={row} pending={pending} cancel={() => open(null)}
        onSave={(input) => run(() => saveSetting(input), row ? "Changes saved." : "Added successfully.", row?.id)} />
    );
  }

  return (
    <div className="space-y-3">
      {editing === "new" ? editor() : (
        <button type="button" disabled={pending || !!editing} className={primary} onClick={() => open("new")}>
          <Plus size={16} aria-hidden /> Add {noun}
        </button>
      )}
      {error && !activeRow && <p role="alert" className="text-danger">{error}</p>}
      {message && <p role="status" className="text-accent">{message}</p>}
      {!rows.length && !editing && <p className="py-4 text-ink-muted">Add your first {noun} to get started.</p>}
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li className="py-3" key={row.id}>
            {editing !== "new" && editing?.id === row.id ? editor(editing) : (
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <div className="min-w-0 break-words">
                  <p className="font-semibold">{title(row)}{!row.is_active && <span className="ml-2 text-xs font-medium text-ink-muted">Archived</span>}</p>
                  <p className="tabular text-[13px] font-medium text-ink-muted">
                    {"location_type" in row && `${types[row.location_type]} / `}
                    {"field_type" in row && `${fields[row.field_type]} / ${row.is_required ? "Required" : "Optional"} / `}
                    Order {row.sort_order}
                  </p>
                </div>
                <div className="flex">
                  <button className={button} disabled={pending || !!editing} onClick={() => open(row)}>
                    Edit<span className="sr-only"> {title(row)}</span>
                  </button>
                  <button className={button} disabled={pending || !!editing} onClick={() => run(
                    () => setSettingActive({ kind, id: row.id, updated_at: row.updated_at, active: !row.is_active }),
                    `${title(row)} ${row.is_active ? "archived" : "restored"}.`, row.id
                  )}>
                    {row.is_active ? "Archive" : "Restore"}<span className="sr-only"> {title(row)}</span>
                  </button>
                </div>
              </div>
            )}
            {error && activeRow === row.id && <p role="alert" className="mt-2 text-danger">{error}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
