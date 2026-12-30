"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser, requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

const id = z.string().uuid();
const quantity = z.number().positive().lt(1e10).refine((n) => Number(n.toFixed(4)) === n);
const unit = z.string().min(1);
const recipeSchema = z.object({ output: id, unit }).and(z.discriminatedUnion("action", [
  z.object({ action: z.literal("remove"), version: id }),
  z.object({
    action: z.literal("save"), version: id.nullable(), yieldQty: quantity,
    lines: z.array(z.object({ item_id: id, base_unit: unit, qty_base: quantity })).min(1).max(100),
  }),
]));

const messages = {
  module_disabled: "This module is off. Refresh to see available tools.",
  owner_required: "Only an owner can change recipes.",
  location_unavailable: "You no longer have access to this location.",
  recipe_changed: "The recipe changed. Refresh and review it before continuing.",
  lots_changed: "The available lots changed. Review the updated quantities and lots before recording prep.",
  invalid_recipe: "Check the units and use each ingredient only once.",
  item_unavailable: "The output item changed. Refresh the recipe.",
  invalid_batch: "Check the batch size and expiration date.",
  insufficient_stock: "There is no longer enough usable stock. Refresh to review quantities.",
  already_recorded: "This batch was already recorded. Check recent batches.",
} satisfies Record<string, string>;

function errorMessage(code: string, fallback: string) {
  return Object.hasOwn(messages, code) ? messages[code as keyof typeof messages] : fallback;
}

export async function saveRecipe(input: unknown) {
  await requireOwner();
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter positive quantities with up to four decimal places." };
  const data = parsed.data;
  const client = await createClient();
  const { error } = await client.rpc("save_recipe", {
    p_output: data.output, p_unit: data.unit, p_version: data.version,
    p_yield: data.action === "save" ? data.yieldQty : null,
    p_lines: data.action === "save" ? data.lines : null,
  });
  if (error) return { error: errorMessage(error.message, "Could not save the recipe. Refresh and try again.") };
  revalidatePath("/recipes");
  revalidatePath("/inventory/costing");
  revalidatePath("/recipes/prep-batches");
  revalidatePath("/audit-logs");
  return { error: null };
}

const prepSchema = z.object({
  request: id, location: id, output: id, version: id,
  lots: z.record(id, z.array(z.object({
    batch_code: z.string().nullable(), expires_at: z.string().date().nullable(), qty: quantity,
  }))).nullable(),
  batches: z.number().int().min(1).max(9999),
  batch: z.string().trim().max(100), expiry: z.string().date().or(z.literal("")),
  note: z.string().trim().max(500),
});

export async function recordPrep(input: unknown) {
  const context = await requireActiveUser();
  const parsed = prepSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the recipe, number of batches and date." };
  const data = parsed.data;
  if (!context.isOwner && !context.locationIds.includes(data.location)) {
    return { error: messages.location_unavailable };
  }
  const client = await createClient();
  const { error } = await client.rpc("record_prep_batch", {
    p_request: data.request, p_location: data.location, p_output: data.output,
    p_version: data.version, p_batches: data.batches, p_batch: data.batch || null,
    p_expiry: data.expiry || null, p_note: data.note || null, p_lots: data.lots,
  });
  if (error) return { error: errorMessage(error.message, "Could not confirm the batch. Check recent batches before retrying.") };
  revalidatePath("/inventory", "layout");
  revalidatePath("/recipes/prep-batches");
  revalidatePath("/audit-logs");
  return { error: null };
}
