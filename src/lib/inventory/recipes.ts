import type { Item } from "@/types/database";
import type { createClient } from "@/lib/supabase/server";
import { loadRows } from "./batch-stock";

export type RecipeItem = Pick<Item, "id" | "name" | "base_unit" | "item_type" | "sku">;
export type Recipe = {
  output_id: string;
  yield_qty: number;
  version: string;
  recipe_items: { item_id: string; qty_base: number }[];
};

export function loadRecipes(client: Awaited<ReturnType<typeof createClient>>, prepOnly = false) {
  return loadRows<Recipe>((start, end) => {
    const query = client.from("recipes")
      .select("output_id, yield_qty, version, items!recipes_output_id_fkey!inner(item_type), recipe_items(item_id, qty_base)")
      .order("output_id").range(start, end);
    if (prepOnly) query.eq("items.item_type", "prep");
    return query.returns<Recipe[]>();
  });
}
