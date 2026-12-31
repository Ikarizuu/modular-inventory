"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  item: z.string().uuid(),
  version: z.string().datetime({ offset: true }).nullable(),
  unit: z.string().min(1),
  recipe: z.string().uuid().nullable(),
  cost: z.string().regex(/^\d{1,8}(\.\d{1,6})?$/).nullable(),
  price: z.string().regex(/^\d{1,10}(\.\d{1,4})?$/).nullable(),
});

export async function savePricing(input: unknown) {
  await requireOwner();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "Check the cost and selling price before saving." };
  const data = parsed.data;
  const client = await createClient();
  const { error } = await client.rpc("save_item_pricing", {
    p_item: data.item, p_version: data.version, p_unit: data.unit, p_recipe: data.recipe,
    p_cost: data.cost, p_price: data.price,
  });
  if (error) {
    if (error.message === "module_disabled") return { error: "Cost and margin is turned off in Settings." };
    if (error.message === "pricing_changed") return { error: "The item, recipe or pricing changed. Refresh before saving again." };
    return { error: "Could not confirm this change. Refresh to check the saved prices." };
  }
  revalidatePath("/inventory/costing");
  revalidatePath("/pos");
  revalidatePath(`/inventory/${data.item}`);
  revalidatePath("/audit-logs");
  return { error: null };
}
