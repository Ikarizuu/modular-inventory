import Link from "next/link";
import { redirect } from "next/navigation";
import { PrepForm } from "@/components/recipes/prep-form";
import { requireActiveUser } from "@/lib/auth/roles";
import { loadBatchStock } from "@/lib/inventory/batch-stock";
import { loadRecipes } from "@/lib/inventory/recipes";
import { formatSignedQtyDelta } from "@/lib/inventory/units";
import { createClient } from "@/lib/supabase/server";
import { businessDate, formatTimestamp } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import type { StockTransaction } from "@/types/database";

export const metadata = { title: "Prep batches" };

type RecentPrep = Pick<StockTransaction, "id" | "item_id" | "qty_delta_base" | "batch_code" | "expires_at" | "created_at" | "note">
  & { items: { name: string; base_unit: string }; locations: { name: string } };

export default async function PrepPage() {
  const [context, settings] = await Promise.all([requireActiveUser(), getBusinessSettings()]);
  if (!settings?.modules.recipes || !settings.modules.prep_batches) redirect("/inventory");
  const client = await createClient();
  const [recipes, { locations, items, stock, error }, history] = await Promise.all([
    loadRecipes(client, true),
    loadBatchStock(client, context),
    client.from("stock_transactions")
      .select("id, item_id, qty_delta_base, batch_code, expires_at, created_at, note, items!inner(name, base_unit), locations!inner(name)")
      .eq("tx_type", "prep_in").order("created_at", { ascending: false }).limit(15).returns<RecentPrep[]>(),
  ]);
  const relevant = new Set(recipes?.flatMap((recipe) => [
    recipe.output_id, ...recipe.recipe_items.map((line) => line.item_id),
  ]));
  const today = businessDate(settings.timezone);
  const usable = stock?.filter((lot) => relevant.has(lot.item_id) && (!lot.expires_at || lot.expires_at >= today));

  return (
    <section className="space-y-5">
      <header>
        {context.isOwner && <Link href="/recipes" className="inline-flex min-h-11 items-center font-medium text-accent">← Recipes</Link>}
        <h1 className="text-2xl font-semibold tracking-tight">Prep batches</h1>
        <p className="mt-1 text-ink-muted">Record finished prep and deduct ingredients at the same location.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 rounded-[12px] border border-border bg-surface p-4 sm:p-6">
          {error || !recipes || !items || !usable ? (
            <p role="alert" className="text-danger">Could not load recipes and stock. Refresh to try again.</p>
          ) : !locations.length ? (
            <p>You need an active location. Check your location assignments with the owner.</p>
          ) : !recipes.length ? (
            <p>{context.isOwner ? "Create a recipe for a prep item to record your first batch." : "Ask the owner to add a prep recipe."}</p>
          ) : (
            <PrepForm locations={locations} items={items.filter((item) => relevant.has(item.id))}
              recipes={recipes} stock={usable} expiration={settings.modules.expiration} today={today} />
          )}
        </div>
        <section className="min-w-0">
          <h2 className="border-b border-border-strong pb-3 font-semibold">Recent batches</h2>
          {history.error ? <p role="alert" className="mt-3 text-danger">Could not load batch history.</p>
            : !history.data.length ? <p className="mt-3 text-ink-muted">No batches recorded yet.</p> : (
              <ul className="divide-y divide-border">
                {history.data.map((entry) => (
                  <li key={entry.id} className="space-y-1 py-3">
                    <div className="flex justify-between gap-3 font-semibold">
                      <Link href={`/inventory/${entry.item_id}`} className="min-w-0 break-words hover:text-accent">{entry.items.name}</Link>
                      <span className="tabular shrink-0 text-right text-accent">{formatSignedQtyDelta(entry.qty_delta_base, entry.items.base_unit, 4)}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-2 text-sm text-ink-muted">
                      <span>{entry.locations.name}</span>
                      <time dateTime={entry.created_at}>{formatTimestamp(entry.created_at, settings.timezone)}</time>
                    </div>
                    {settings.modules.expiration && (entry.batch_code || entry.expires_at) && (
                      <p className="break-words text-sm">{[entry.batch_code, entry.expires_at && "Expires " + entry.expires_at].filter(Boolean).join(" · ")}</p>
                    )}
                    {entry.note && <p className="break-words text-sm">{entry.note}</p>}
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </section>
  );
}
