import "server-only";

import { createHash } from "node:crypto";
import { loadRows } from "@/lib/inventory/batch-stock";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import type { SheetReview, SheetState } from "@/types/sync";
import { accessToken, sheetsConfig, unseal } from "./client";
import { compareItems } from "./diff";
import { SheetError, stockTables, type Catalog } from "./mapper";
import { workbook } from "./workbook";

type Connection = {
  spreadsheet_id: string;
  encrypted_refresh_token: string;
  revision: string;
  sheet_state: SheetState | null;
  locked_until: string | null;
};

async function loadCatalog(): Promise<Catalog> {
  const client = await createClient();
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
    loadRows<{ output_id: string }>((a, b) => client.from("recipes").select("output_id").order("output_id").range(a, b)),
    getBusinessSettings(),
  ]);
  if (!settings?.modules.sheets_sync || !items || !prices || !categories || !definitions ||
    !locations || !transactions || !recipes) throw new SheetError("Could not load all inventory records. Review again.");
  return { items, prices, categories, definitions, locations, transactions, conversions: settings.modules.unit_conversions,
    recipeOutputs: recipes.map((recipe) => recipe.output_id) };
}

const changed = "The spreadsheet or inventory changed. Review again before applying.";
const incomplete = "The spreadsheet update was not confirmed. Reviewed item edits may already be saved. Check both copies and review again.";

export async function reviewSheets(actor: string, version: string) {
  const config = sheetsConfig();
  if (!actor || !config) throw new SheetError("Check owner access and Google Sheets setup.");
  const admin = createAdminClient();
  const { data: link, error } = await admin.from("sync_configs")
    .select("spreadsheet_id, encrypted_refresh_token, revision, sheet_state, locked_until")
    .eq("id", 1).eq("version", version).maybeSingle<Connection>();
  if (error || !link) throw new SheetError("Could not load this connection. Check the database setup and refresh.");
  if (link.locked_until && Date.parse(link.locked_until) > Date.now()) throw new SheetError("Another update is in progress. Try again shortly.");

  const refresh = unseal(config, "sheet:" + link.spreadsheet_id, link.encrypted_refresh_token);
  const book = workbook(link.spreadsheet_id, await accessToken(config, refresh), version);
  const { sheet_state: baseline, revision } = link;
  const [catalog, previous] = await Promise.all([loadCatalog(), book.read(baseline?.tabs)]);
  const plan = compareItems(catalog, baseline, previous.grid);

  // Exports must show the names and units that will exist after the import.
  const edits = new Map(plan.changes.map((change) => [change.id, change.fields]));
  const items = catalog.items.map((item) => ({ ...item, ...edits.get(item.id) }));
  const { stock, ledger, onHand } = stockTables({ ...catalog, items });
  plan.rows.forEach((row, index) => {
    const id = String(row[0]);
    if (edits.get(id)?.is_active === false && onHand.has(id)) {
      plan.issues.push("Row " + (index + 2) + " still has stock. Move or count it before archiving.");
    }
  });
  const fingerprint = createHash("sha256").update(JSON.stringify([version, link.revision, catalog, previous.grid])).digest("hex");
  const review: SheetReview = {
    fingerprint, initial: !baseline, itemCount: plan.rows.length, newRows: plan.newRows,
    stockCount: stock.length - 1, ledgerCount: ledger.length - 1, imports: plan.imports,
    exports: plan.exports, issues: plan.issues,
  };

  // The browser returns only a fingerprint. Never accept item values or Google
  // tab IDs from the caller. Rebuild the whole plan on each apply request.
  async function apply(expected: string) {
    if (expected !== fingerprint || review.issues.length) throw new SheetError(changed);
    const batch = await book.prepare(previous, baseline?.tabs, {
      items: [plan.columns.map((column) => column.title), ...plan.rows], stock, ledger,
    });
    if (baseline && JSON.stringify((await book.read(baseline.tabs)).grid) !== JSON.stringify(previous.grid)) {
      throw new SheetError(changed);
    }
    const { data: job, error } = await admin.rpc("apply_sheet_items", {
      p_actor: actor, p_version: version, p_revision: revision, p_changes: plan.changes,
    });
    if (error || !job) {
      if (error?.message === "item_used_in_recipe") throw new SheetError("Remove recipe references before changing a base unit or archiving an item.");
      throw new SheetError(changed);
    }

    let state: SheetState | null = null;
    try {
      if (baseline) {
        const latest = await book.read(baseline.tabs);
        if (JSON.stringify(latest.grid) !== JSON.stringify(previous.grid)) throw new SheetError(incomplete);
      }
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
