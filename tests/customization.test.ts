import assert from "node:assert/strict";
import test from "node:test";
import { mergeOrder, orderedLinks, readOrder } from "../src/lib/sidebar-order";
import { getTemplateModules, presetModules, TEMPLATE_DEFINITIONS, toggleModuleFlag } from "../src/modules/registry";
import { moduleFlagsSchema } from "../src/modules/schema";

test("sidebar ignores malformed preferences and never restores inaccessible links", () => {
  const links = [{ href: "/pos" }, { href: "/inventory" }, { href: "/audit-logs" }];
  assert.deepEqual(readOrder("bad json"), []);
  assert.deepEqual(readOrder("{}"), []);
  const order = readOrder('["/settings", null, "/inventory", "/inventory"]');
  assert.deepEqual(order, ["/settings", "/inventory"]);
  assert.deepEqual(orderedLinks(links, order).map(item => item.href), ["/inventory", "/pos", "/audit-logs"]);
  assert.deepEqual(orderedLinks(links, []), links);
});

test("sidebar edits preserve temporarily hidden links and include new links", () => {
  assert.deepEqual(mergeOrder(["stock", "pos", "counts"], ["counts", "stock", "logs"]),
    ["counts", "pos", "stock", "logs"]);
});

test("presets are distinct, complete and keep the current Sheets flag", () => {
  const flags = getTemplateModules("custom");
  assert.ok(Object.values(flags).every(value => !value));
  const combinations = new Set<string>();
  for (const preset of TEMPLATE_DEFINITIONS) {
    const next = presetModules(preset, { ...flags, sheets_sync: true });
    assert.equal(next.sheets_sync, true);
    assert.equal(presetModules(preset, flags).sheets_sync, false);
    assert.ok(!next.prep_batches || next.recipes);
    combinations.add(JSON.stringify(moduleFlagsSchema.parse(next)));
    if (preset.key === "counter") assert.ok(next.pos && next.cost_margin && !next.eod_sales_log);
  }
  assert.equal(combinations.size, 4);
});

test("customizing a preset respects dependencies without changing its defaults", () => {
  const base = getTemplateModules("simple_retail");
  const prep = toggleModuleFlag(base, "prep_batches", true);
  assert.ok(prep.recipes && prep.prep_batches);
  assert.equal(toggleModuleFlag(prep, "recipes", false).prep_batches, false);
  assert.deepEqual(base, getTemplateModules("simple_retail"));
});
