import "server-only";

import { createHash } from "node:crypto";
import { loadRows } from "@/lib/inventory/batch-stock";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import type { Choices, SheetReview, SheetState } from "@/types/sync";
import { accessToken, sheetsConfig, unseal } from "./client";
import { compareItems } from "./diff";
import { SheetError, stockTables, type Catalog } from "./mapper";
import { reviewSelection } from "./review";
import { workbook } from "./workbook";

type Connection = {
  spreadsheet_id: string;
  encrypted_refresh_token: string;
  revision: string;
  sheet_state: SheetState | null;
  locked_until: string | null;
};

async function loadCatalog(scheduledClient?: ReturnType<typeof createAdminClient>): Promise<Catalog> {
  const client = scheduledClient ?? await createClient();
  const [items, prices, categories, definitions, locations, transactions, recipes, settings] = await Promise.all([
    loadRows<Catalog["items"][number]>((a, b) => client.from("items").select("*").order("id").range(a, b)),
    loadRows<Catalog["prices"][number]>((a, b) => client.from("item_pricing")
      .select("item_id, cost_per_base_unit, updated_at").order("item_id").range(a, b)),
    loadRows<Catalog["categories"][number]>((a, b) => client.from("categories")
      .select("id, name, is_active").order("id").range(a, b)),
    loadRows<Catalog["definitions"][number]>((a, b) => client.from("custom_field_definitions")
      .select("*").eq("entity_type", "item").eq("is_active", true).order("sort_order").order("id").range(a, b)),
    loadRows<Catalog["locations"][number]>((a, b) => client.from("locations").select("id, name").order("id").range(a, b)),
    loadRows<Catalog["transactions"][number]>((a, b) => client.from("stock_transactions")
      .select("*").order("created_at").order("id").range(a, b)),
    loadRows<{ output_id: string; recipe_items: { item_id: string }[] }>((a, b) => client.from("recipes")
      .select("output_id, recipe_items(item_id)").order("output_id").range(a, b)),
    scheduledClient
      ? scheduledClient.from("business_settings").select("modules").eq("id", 1).eq("setup_completed", true)
        .single().then(({ data }) => data)
      : getBusinessSettings(),
  ]);
  if (!settings?.modules.sheets_sync || !items || !prices || !categories || !definitions ||
    !locations || !transactions || !recipes) throw new SheetError("Could not load all inventory records. Review again.");
  const activeRecipes = settings.modules.recipes ? recipes : [];
  return { items, prices, categories, definitions, locations, transactions, conversions: settings.modules.unit_conversions,
    recipeOutputs: activeRecipes.map((recipe) => recipe.output_id),
    recipeInputs: activeRecipes.flatMap((recipe) => recipe.recipe_items.map((line) => line.item_id)).sort() };
}

const changed = "The spreadsheet or inventory changed. Review again before applying.";
const incomplete = "The spreadsheet update was not confirmed. Reviewed item edits may already be saved. Check both copies and review again.";

export async function reviewSheets(actor: string, version: string, choices: Choices = {}, scheduledRevision?: string) {
  const config = sheetsConfig();
  if (!actor || !config) throw new SheetError("Check owner access and Google Sheets setup.");
  const admin = createAdminClient();
  const { data: link, error } = await admin.from("sync_configs")
    .select("spreadsheet_id, encrypted_refresh_token, revision, sheet_state, locked_until")
    .eq("id", 1).eq("version", version).maybeSingle<Connection>();
  if (error || !link) throw new SheetError("Could not load this connection. Check the database setup and refresh.");
  if (scheduledRevision && (link.revision !== scheduledRevision || !link.sheet_state)) throw new SheetError(changed);
  if (link.locked_until && Date.parse(link.locked_until) > Date.now()) throw new SheetError("Another update is in progress. Try again shortly.");

  const refresh = unseal(config, "sheet:" + link.spreadsheet_id, link.encrypted_refresh_token);
  const book = workbook(link.spreadsheet_id, await accessToken(config, refresh), version);
  const { sheet_state: baseline, revision } = link;
  const [catalog, previous] = await Promise.all([loadCatalog(scheduledRevision ? admin : undefined), book.read(baseline?.tabs)]);
  const plan = compareItems(catalog, baseline, previous.grid, choices, previous.formulas);

  // Exports must show the names and units that will exist after the import.
  const edits = new Map(plan.changes.map((change) => [change.id, change.fields]));
  const items = catalog.items.map((item) => ({ ...item, ...edits.get(item.id) }));
  const { stock, ledger, onHand } = stockTables({ ...catalog, items });
  for (const field of plan.fields) {
    if (!field.key.endsWith(":is_active")) continue;
    const id = field.key.split(":")[0]!;
    if (edits.get(id)?.is_active === false && onHand.has(id)) {
      plan.issues.push({ row: field.row, name: field.name, field: field.field,
        message: "Move or count remaining stock before archiving." });
    }
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([version, revision, catalog, previous.grid, [...previous.formulas]])).digest("hex");
  const review: SheetReview = {
    fingerprint, initial: !baseline, itemCount: plan.rows.length, newRows: plan.newRows,
    stockCount: stock.length - 1, ledgerCount: ledger.length - 1,
    fields: plan.fields, issues: plan.issues, units: plan.units,
  };

  async function sheetChanged() {
    if (!baseline) return false;
    const latest = await book.read(baseline.tabs);
    return latest.formulas.size > 0 || JSON.stringify(latest.grid) !== JSON.stringify(previous.grid);
  }

  // Choices select a source only. All cell values come from the fresh read.
  async function apply(expected: string) {
    if (expected !== fingerprint) throw new SheetError(changed);
    if (!reviewSelection(review, choices).ready) throw new SheetError("Resolve every conflict and fix invalid rows before applying.");
    const batch = await book.prepare(previous, baseline?.tabs, {
      items: [plan.columns.map((column) => column.title), ...plan.rows], stock, ledger,
    });
    if (await sheetChanged()) throw new SheetError(changed);
    const { data: job, error } = await admin.rpc("apply_sheet_items", {
      p_actor: actor, p_version: version, p_revision: revision, p_changes: plan.changes,
    });
    if (error || !job) {
      if (error?.message === "item_used_in_recipe") throw new SheetError("Remove recipe references before changing a base unit or archiving an item.");
      throw new SheetError(changed);
    }

    let state: SheetState | null = null;
    try {
      if (await sheetChanged()) throw new SheetError(incomplete);
      await batch.publish();
      state = { tabs: batch.tabs, columns: plan.columns, rows: plan.rows };
    } catch {
      // Release the lease without advancing the baseline on a failed Google write.
      state = null;
    }
    const result = await admin.rpc("finish_sheet_sync", { p_actor: actor, p_job: job, p_state: state });
    if (!state || result.error || !result.data) throw new SheetError(incomplete);
  }

  return { review, apply };
}
