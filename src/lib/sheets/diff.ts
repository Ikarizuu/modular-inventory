import { z } from "zod";
import type { CustomFieldDefinition, Item } from "@/types/database";
import type { Cell, Choices, FieldDiff, Grid, SheetIssue, SheetReview, SheetState } from "@/types/sync";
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
    if (typeof value === "boolean" || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value)) || !Number.isFinite(Number(value))) throw new SheetError("Enter a number.");
    return Number(value);
  }
  const text = String(value);
  if (field?.field_type === "date" && !z.string().date().safeParse(text).success) throw new SheetError("Use YYYY-MM-DD.");
  if (field?.field_type === "select" && !field.options.includes(text)) throw new SheetError("Choose an existing option.");
  if (!field && text.length > (key.endsWith("_unit") ? 24 : 120)) throw new SheetError("Text is too long.");
  return text;
}

// Each choice belongs to a specific item and field, independent of labels or row order.
export function compareItems(catalog: Catalog, baseline: SheetState | null, sheet: Grid,
  choices: Choices = {}, formulas = new Set<string>()) {
  const { columns, rows, prices } = itemTable(catalog);
  const fields: FieldDiff[] = [];
  const units: SheetReview["units"] = [];
  const issues: SheetIssue[] = [];
  const changes: ItemChange[] = [];
  const output: Grid = [];
  const result = () => ({ columns, rows: output.concat([...rows.values()]), fields, issues, units, changes, newRows: rows.size });
  if (!baseline) return result();

  const oldColumns = baseline.columns;
  for (const [i, column] of oldColumns.entries()) {
    if (sheet[0]?.[i] !== column.title || formulas.has("0:" + i)) {
      issues.push({ row: 1, field: "Column " + (i + 1), value: sheet[0]?.[i] ?? null,
        message: "Restore the header “" + column.title + "”." });
    }
  }
  if (issues.length) return result(); // No safe field mapping until the headers match.
  const before = new Map(baseline.rows.map((row) => [row[0], row]));
  const positions = new Map(columns.map(({ key }, i) => [key, i]));
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  const custom = new Map(catalog.definitions.map((field) => ["custom." + field.field_key, field]));
  const recipes = new Set(catalog.recipeOutputs);
  const recipeItems = new Set([...catalog.recipeInputs, ...recipes]);
  const history = new Set(catalog.transactions.map((tx) => tx.item_id));
  const categories = new Map(catalog.categories.filter((c) => c.is_active).map((c) => [c.name, c.id]));
  const seen = new Map<string, number>();

  for (const [index, cells] of sheet.entries()) {
    const row = index + 1;
    if (cells.length > oldColumns.length) {
      issues.push({ row, field: "Extra columns", message: "Remove extra values. Add custom fields in Settings." });
    }
    if (!index) continue;
    const id = cells[0];
    const original = before.get(id);
    if (typeof id !== "string" || !original || !rows.has(id)) {
      const duplicate = typeof id === "string" && seen.get(id);
      issues.push({ row, field: "Hidden ID", message: duplicate
        ? "This ID also appears on row " + duplicate + ". Restore the original ID."
        : "Restore the original item ID. Create new items in Inventory." });
      continue;
    }
    seen.set(id, row);
    const item = items.get(id)!;
    const name = item.name;
    const start = fields.length;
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
      const issue = (message: string) => issues.push({ row, name, field: title, value: input, message });
      if (formulas.has(index + ":" + i)) {
        issue("Replace the formula with a plain value.");
        continue;
      }
      if (position === undefined) {
        if (input !== previous) issue("Restore the original value of this archived field.");
        continue;
      }
      const current = values[position] ?? null;
      const entry = { key: id + ":" + key, row, name, field: title, previous, app: current };
      try {
        const field = custom.get(key);
        const next = input === previous || input === current ? input : normalize(key, input, field);
        if (next === current) continue;
        if (next === previous) {
          fields.push({ ...entry, sheet: input, action: "export" });
          continue;
        }

        // Validate before offering a sheet value as a resolution.
        if (key === "category" && next !== null && !categories.has(String(next))) throw new SheetError("Use an active category name.");
        if (key === "cost" && recipes.has(id)) throw new SheetError("Edit recipe costs in the app.");
        if (key === "base_unit" && history.has(id)) throw new SheetError("This item already has stock history.");
        if ((key === "base_unit" || key === "is_active") && recipeItems.has(id)) throw new SheetError("Remove recipe references in Inventory first.");
        if (!catalog.conversions && (key === "conversion_factor" || key === "purchase_unit" ||
          (key === "base_unit" && item.purchase_unit))) throw new SheetError("Enable unit conversions first.");

        const conflict = current !== previous;
        fields.push({ ...entry, sheet: next, action: conflict ? "conflict" : "import" });
        if (conflict && choices[entry.key] !== "sheet") continue;

        if (key === "category") {
          patch.fields.category_id = next === null ? null : categories.get(String(next));
        } else if (key === "cost") {
          patch.cost = next as number | null;
        } else if (field) {
          const customValues = patch.fields.custom_fields ??= { ...item.custom_fields };
          if (next === null) delete customValues[field.field_key];
          else customValues[field.field_key] = next;
        } else {
          Object.assign(patch.fields, { [key]: next });
        }
        values[position] = next;
        changed = true;
      } catch (error) {
        if (!(error instanceof SheetError)) throw error;
        issue(error.message);
      }
    }
    if (fields.slice(start).some(({ key }) => key.endsWith(":conversion_factor") || key.endsWith(":purchase_unit"))) {
      units.push({ id, row, name, purchase: item.purchase_unit, factor: item.conversion_factor });
    }
    if (changed) changes.push(patch);
    output.push(values);
  }
  for (const missing of before.values()) {
    issues.push({ row: null, name: String(missing[1]), field: "Missing item",
      message: "Restore the deleted row. Set Active to FALSE to archive the item." });
  }
  return result();
}
