import { z } from "zod";
import type { CustomFieldDefinition, Item } from "@/types/database";
import type { Cell, Grid, SheetReview, SheetState } from "@/types/sync";
import { itemTable, SheetError, type Catalog } from "./mapper";

type ItemChange = {
  id: string;
  updated_at: string;
  priced_at: string | null;
  fields: Partial<Pick<Item, "name" | "category_id" | "base_unit" | "purchase_unit" | "conversion_factor" |
    "low_stock_threshold" | "supplier" | "is_active" | "custom_fields">>;
  cost: number | null;
};

function number(value: Cell, digits: number) {
  if (typeof value !== "number" && !(typeof value === "string" && /^(?:\d+\.?\d*|\.\d+)$/.test(value))) {
    throw new SheetError("Enter a number.");
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= 10 ** (14 - digits) || Number(n.toFixed(digits)) !== n) {
    throw new SheetError("Use a nonnegative number with up to " + digits + " decimal places.");
  }
  return n;
}

function boolean(value: Cell) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && /^(true|false)$/i.test(value)) return value.toLowerCase() === "true";
  throw new SheetError("Enter TRUE or FALSE.");
}

function normalize(key: string, raw: Cell, field?: CustomFieldDefinition): Cell {
  const value = typeof raw === "string" ? raw.trim() || null : raw;
  if (value === null) {
    if (field?.is_required || ["name", "base_unit", "is_active", "conversion_factor", "low_stock_threshold"].includes(key)) {
      throw new SheetError("A value is required.");
    }
    return null;
  }
  if (key === "cost") return number(value, 6);
  if (key === "low_stock_threshold" || key === "conversion_factor") {
    const n = number(value, 4);
    if (key === "conversion_factor" && !n) throw new SheetError("Enter a positive conversion factor.");
    return n;
  }
  if (key === "is_active" || field?.field_type === "boolean") return boolean(value);
  if (field?.field_type === "number") {
    if (typeof value === "boolean" || !Number.isFinite(Number(value))) throw new SheetError("Enter a number.");
    return Number(value);
  }
  const text = String(value);
  if (field?.field_type === "date" && !z.string().date().safeParse(text).success) throw new SheetError("Use YYYY-MM-DD.");
  if (field?.field_type === "select" && !field.options.includes(text)) throw new SheetError("Choose an existing option.");
  if (!field && text.length > (key.endsWith("_unit") ? 24 : 120)) throw new SheetError("Text is too long.");
  return text;
}

// Match by stable IDs, never by name or row position. The saved snapshot is
// the common ancestor, so an app-only change cannot turn into a sheet import.
export function compareItems(catalog: Catalog, baseline: SheetState | null, sheet: Grid) {
  const { columns, rows, prices } = itemTable(catalog);
  const imports: SheetReview["imports"] = [];
  const issues: string[] = [];
  const changes: ItemChange[] = [];
  const output: Grid = [];
  let exports = 0;
  if (!baseline) return { columns, rows: [...rows.values()], imports, issues, changes, exports, newRows: rows.size };

  const oldColumns = baseline.columns;
  if (oldColumns.some(({ title }, i) => sheet[0]?.[i] !== title) || sheet.some((row) => row.length > oldColumns.length)) {
    throw new SheetError("Restore the Items headers and remove extra columns. Add custom fields in Settings.");
  }
  const before = new Map(baseline.rows.map((row) => [row[0], row]));
  const positions = new Map(columns.map(({ key }, i) => [key, i]));
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  const custom = new Map(catalog.definitions.map((field) => ["custom." + field.field_key, field]));
  const recipes = new Set(catalog.recipeOutputs);
  const history = new Set(catalog.transactions.map((tx) => tx.item_id));
  const categories = new Map(catalog.categories.filter((c) => c.is_active).map((c) => [c.name, c.id]));

  for (const [index, cells] of sheet.entries()) {
    if (index === 0) continue;
    const row = index + 1;
    const id = cells[0];
    const original = before.get(id);
    if (typeof id !== "string" || !original || !rows.has(id)) {
      issues.push("Row " + row + " has a missing, duplicate or unknown ID. Create new items in Inventory.");
      continue;
    }
    const item = items.get(id)!;
    const values = rows.get(id)!;
    rows.delete(id);
    before.delete(id);
    const pricing = prices.get(id);
    const patch: ItemChange = { id, updated_at: item.updated_at, priced_at: pricing?.updated_at ?? null,
      fields: {}, cost: pricing?.cost_per_base_unit ?? null };
    let changed = false;
    for (const [i, column] of oldColumns.entries()) {
      if (!i) continue;
      const { key, title } = column;
      const position = positions.get(key);
      const input = cells[i] ?? null;
      const previous = original[i] ?? null;
      if (position === undefined) {
        if (input !== previous) issues.push("Row " + row + " has edits to an archived field. Restore " + title + ".");
        continue;
      }
      const current = values[position] ?? null;
      if (input === previous) {
        if (current !== previous) exports++;
        continue;
      }
      try {
        const field = custom.get(key);
        const next = normalize(key, input, field);
        if (next === current || next === previous) continue;
        if (current !== previous) throw new SheetError("Both copies changed. Match the app value before applying.");
        if (key === "category") {
          if (next !== null && !categories.has(String(next))) throw new SheetError("Use an active category name.");
          patch.fields.category_id = next === null ? null : categories.get(String(next));
        } else if (key === "cost") {
          if (recipes.has(id)) throw new SheetError("Edit recipe costs in the app.");
          patch.cost = next as number | null;
        } else if (field) {
          const fields = patch.fields.custom_fields ??= { ...item.custom_fields };
          if (next === null) delete fields[field.field_key];
          else fields[field.field_key] = next;
        } else {
          if (key === "base_unit" && history.has(id)) throw new SheetError("This item already has stock history.");
          if (!catalog.conversions && (key === "conversion_factor" || key === "purchase_unit" ||
            (key === "base_unit" && item.purchase_unit))) throw new SheetError("Enable unit conversions first.");
          Object.assign(patch.fields, { [key]: next });
        }
        values[position] = next;
        changed = true;
        imports.push({ row, name: item.name, field: title, before: current, after: next });
      } catch (error) {
        if (!(error instanceof SheetError)) throw error;
        issues.push("Row " + row + " · " + title + " · " + error.message);
      }
    }
    if (changed) {
      const merged = { ...item, ...patch.fields };
      if (!merged.purchase_unit && merged.conversion_factor !== 1) issues.push("Row " + row + " needs a purchase unit or a conversion factor of 1.");
      changes.push(patch);
    }
    output.push(values);
  }
  if (before.size) issues.push("Restore missing item rows. Use Active = FALSE to archive an item.");
  return { columns, rows: output.concat([...rows.values()]), imports, issues, changes, exports, newRows: rows.size };
}
