import assert from "node:assert/strict";
import test from "node:test";
import { compareItems } from "../src/lib/sheets/diff";
import { type Catalog, itemTable } from "../src/lib/sheets/mapper";
import { reviewSelection } from "../src/lib/sheets/review";
import type { Choices, Grid, SheetState } from "../src/types/sync";

function fixture() {
  const item = {
    id: "tea", name: "Tea", base_unit: "g", purchase_unit: "bag", conversion_factor: 10,
    supplier: "Original", category_id: null, item_type: "raw" as const, sku: null,
    is_active: true, low_stock_threshold: 1, custom_fields: {}, created_at: "", updated_at: "",
  };
  const catalog: Catalog = {
    items: [item], locations: [], transactions: [], prices: [], definitions: [], categories: [],
    conversions: true, recipeInputs: [], recipeOutputs: [],
  };
  const { columns, rows } = itemTable(catalog);
  const baseline: SheetState = { tabs: { items: 1, ledger: 2, stock: 3 }, columns, rows: [...rows.values()] };
  const row = [...baseline.rows[0]!];
  const grid: Grid = [columns.map((column) => column.title), row];
  function compare(choices: Choices = {}, formulas = new Set<string>()) {
    const plan = compareItems(catalog, baseline, grid, choices, formulas);
    const selection = reviewSelection({
      ...plan, initial: false, fingerprint: "", itemCount: 1, stockCount: 0, ledgerCount: 0,
    }, choices);
    return { plan, ...selection };
  }
  return { item, catalog, grid, row, compare };
}

test("auto-sync only accepts clean changes after the first publish", () => {
  const { item, row, compare } = fixture();
  const review = { ...compare().plan, initial: true, fingerprint: "", itemCount: 1, stockCount: 0, ledgerCount: 0 };
  assert.equal(reviewSelection(review, {}).canAutoSync, false);
  row[1] = "Green tea";
  item.supplier = "New supplier";
  assert.equal(compare().canAutoSync, true);
  item.name = "Black tea";
  assert.equal(compare().canAutoSync, false);
  assert.equal(compare({ "tea:name": "app" }).canAutoSync, false);
  row[1] = "";
  assert.equal(compare().canAutoSync, false);
});

test("requires exactly one source per conflict and uses only selected sheet fields", () => {
  const { item, row, compare } = fixture();
  item.name = "Green tea";
  item.supplier = "App supplier";
  row[1] = "Jasmine";
  row[8] = "Sheet supplier";
  assert.equal(compare().unresolved, 2);
  const choices = { "tea:name": "app", "tea:supplier": "sheet" } as const;
  assert.equal(compare({ "tea:name": "app" }).ready, false);
  assert.equal(compare({ ...choices, "tea:cost": "app" }).ready, false);
  const result = compare(choices);
  assert.equal(result.ready, true);
  assert.equal(result.exports, 1);
  assert.equal(result.imports, 1);
  assert.equal(result.plan.rows[0]![1], "Green tea");
  assert.deepEqual(result.plan.changes[0]!.fields, { supplier: "Sheet supplier" });
});

test("merges unrelated changes, including false, zero and a cleared value", () => {
  const { item, row, compare } = fixture();
  item.low_stock_threshold = 5;
  row[6] = 0;
  row[8] = null;
  row[9] = false;
  const result = compare();
  assert.equal(result.ready, true);
  assert.equal(result.exports, 1);
  assert.equal(result.imports, 3);
  assert.equal(result.plan.changes[0]!.cost, 0);
  assert.deepEqual(result.plan.changes[0]!.fields, { supplier: null, is_active: false });
});

test("checks the resulting conversion pair after individual decisions", () => {
  const { item, row, compare } = fixture();
  item.purchase_unit = "box";
  item.conversion_factor = 25;
  row[4] = null;
  row[5] = 1;
  const choices = { "tea:purchase_unit": "sheet", "tea:conversion_factor": "app" } as const;
  assert.equal(compare(choices).ready, false);
  assert.equal(compare({ ...choices, "tea:conversion_factor": "sheet" }).ready, true);
});

test("reports multiple cell errors without accepting formulas or duplicate IDs", () => {
  const { row, grid, compare } = fixture();
  row[6] = -1;
  row[9] = "maybe";
  grid.push(row);
  const result = compare({}, new Set(["1:1"]));
  assert.equal(result.ready, false);
  assert.deepEqual(result.issues.map(({ row, field }) => [row, field]),
    [[2, "Item name"], [2, "Unit cost"], [2, "Active"], [3, "Hidden ID"]]);
});

test("rejects edits to recipe input units and computed costs", () => {
  const { catalog, row, compare } = fixture();
  catalog.recipeInputs.push("tea");
  catalog.recipeOutputs.push("tea");
  row[3] = "kg";
  row[6] = 9;
  const result = compare();
  assert.equal(result.ready, false);
  assert.equal(result.issues.length, 2);
  assert.equal(result.plan.changes.length, 0);
});
