import Link from "next/link";
import { redirect } from "next/navigation";
import { CostCalculator } from "@/components/inventory/cost-calculator";
import { requireOwner } from "@/lib/auth/roles";
import { loadRows } from "@/lib/inventory/batch-stock";
import type { Pricing } from "@/lib/inventory/costing";
import { loadRecipes, type RecipeItem } from "@/lib/inventory/recipes";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Cost and margin" };

export default async function CostingPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const [, settings, params] = await Promise.all([requireOwner(), getBusinessSettings(), searchParams]);
  if (!settings?.modules.cost_margin) redirect("/inventory");

  const client = await createClient();
  const [items, pricing, recipes] = await Promise.all([
    loadRows<RecipeItem>((start, end) => client.from("items")
      .select("id, name, sku, item_type, base_unit").eq("is_active", true)
      .order("name").order("id").range(start, end)),
    loadRows<Pricing>((start, end) => client.from("item_pricing")
      .select("item_id, cost_per_base_unit, selling_price, updated_at").order("item_id").range(start, end)),
    settings.modules.recipes ? loadRecipes(client) : [],
  ]);
  return (
    <section className="space-y-5">
      <header>
        <Link href="/inventory" className="inline-flex min-h-11 items-center font-medium text-accent">← Inventory</Link>
        <h1 className="text-2xl font-semibold tracking-tight">Cost and margin</h1>
        <p className="mt-1 text-ink-muted">Estimate gross profit before waste and operating expenses.</p>
      </header>
      {!items || !pricing || !recipes ? (
        <p role="alert" className="text-danger">Could not load current costs. Refresh before calculating margins.</p>
      ) : !items.length ? (
        <Link className="inline-flex min-h-11 items-center font-medium text-accent" href="/inventory">Add an item in Inventory to start calculating costs</Link>
      ) : (
        <CostCalculator items={items} pricing={pricing} recipes={recipes} currency={settings.currency_code}
          selected={params.item} recipesEnabled={settings.modules.recipes} />
      )}
    </section>
  );
}
