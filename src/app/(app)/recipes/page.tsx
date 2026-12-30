import Link from "next/link";
import { redirect } from "next/navigation";
import { RecipeBook } from "@/components/recipes/recipe-book";
import { requireOwner } from "@/lib/auth/roles";
import { loadRows } from "@/lib/inventory/batch-stock";
import { loadRecipes, type RecipeItem } from "@/lib/inventory/recipes";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Recipes" };

export default async function RecipesPage() {
  const [, settings] = await Promise.all([requireOwner(), getBusinessSettings()]);
  if (!settings?.modules.recipes) redirect("/inventory");

  const client = await createClient();
  const [items, recipes] = await Promise.all([
    loadRows<RecipeItem>((start, end) => client.from("items")
      .select("id, name, sku, item_type, base_unit").eq("is_active", true)
      .order("name").order("id").range(start, end)),
    loadRecipes(client),
  ]);
  return (
    <section className="max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recipes</h1>
          <p className="mt-1 text-ink-muted">Set the ingredients and yield for one batch.</p>
        </div>
        {settings.modules.prep_batches && (
          <Link href="/recipes/prep-batches" className="inline-flex min-h-11 items-center rounded-[6px] border border-border-strong bg-surface px-4 font-medium hover:bg-mist">
            Prep batches
          </Link>
        )}
      </header>
      {items && recipes ? <RecipeBook items={items} recipes={recipes} costing={settings.modules.cost_margin} /> : (
        <p role="alert" className="text-danger">Could not load recipes. Refresh to try again.</p>
      )}
    </section>
  );
}
