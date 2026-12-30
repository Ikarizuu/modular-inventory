import Decimal from "decimal.js";
import type { ItemPricing } from "@/types/database";
import type { Recipe } from "./recipes";

export type Pricing = Pick<ItemPricing, "item_id" | "cost_per_base_unit" | "selling_price" | "updated_at">;

export type CostLine = {
  id: string;
  quantity: number;
  unitCost: Decimal | null;
  total: Decimal | null;
};

export type CostBreakdown = {
  unitCost: Decimal | null;
  batchCost: Decimal | null;
  lines: CostLine[];
  missing: string[];
};

// Product recipes may use prepared stock. Use the cost of the amount of prep
// consumed, without rounding a batch or adding its ingredients a second time.
export function costBreakdown(
  itemId: string,
  recipes: Map<string, Recipe>,
  pricing: Map<string, Pricing>,
): CostBreakdown {
  const recipe = recipes.get(itemId);
  if (!recipe) {
    const manual = pricing.get(itemId)?.cost_per_base_unit;
    return {
      unitCost: manual == null ? null : new Decimal(manual),
      batchCost: null, lines: [], missing: manual == null ? [itemId] : [],
    };
  }

  const missing = new Set<string>();
  let sum = new Decimal(0);
  const lines = recipe.recipe_items.map(({ item_id, qty_base }) => {
    const part = costBreakdown(item_id, recipes, pricing);
    for (const id of part.missing) missing.add(id);
    const total = part.unitCost?.times(qty_base) ?? null;
    if (total !== null) sum = sum.plus(total);
    return { id: item_id, quantity: qty_base, unitCost: part.unitCost, total };
  });
  const batchCost = lines.length && !missing.size && recipe.yield_qty > 0 ? sum : null;
  return {
    unitCost: batchCost?.div(recipe.yield_qty) ?? null,
    batchCost, lines, missing: [...missing],
  };
}

export function marginEstimate(cost: Decimal | null, price: Decimal | null) {
  if (cost === null || price === null) return { profit: null, margin: null };
  const profit = price.minus(cost);
  return { profit, margin: price.isZero() ? null : profit.times(100).div(price) };
}

export function priceForMargin(cost: Decimal | null, target: Decimal | null, digits: number) {
  if (!cost?.gt(0) || !target || target.lt(0) || target.gte(100)) return null;
  return cost.times(100).div(new Decimal(100).minus(target)).toDecimalPlaces(digits, Decimal.ROUND_CEIL);
}
