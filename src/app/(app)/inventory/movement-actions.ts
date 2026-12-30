"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/roles";
import { WASTE_REASONS } from "@/lib/inventory/movements";
import { createClient } from "@/lib/supabase/server";

const movement = z.object({
  request: z.string().uuid(),
  item: z.string().uuid(),
  from: z.string().uuid(),
  expectedBase: z.number().finite().positive(),
  quantity: z.string().regex(/^\d{1,10}(?:\.\d{1,4})?$/).refine((v) => Number(v) > 0),
  unit: z.string().min(1).max(24),
  batch: z.string().max(100).nullable(),
  expiry: z.string().date().nullable(),
  note: z.string().trim().max(500),
}).and(z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("transfers"), to: z.string().uuid() }),
  z.object({ mode: z.literal("waste"), reason: z.enum(WASTE_REASONS) }),
]));

const errors: Record<string, string> = {
  insufficient_stock: "Stock has changed. Check the available quantity and try again.",
  invalid_quantity: "Use a quantity that gives at most four decimal places in the base unit.",
  item_unavailable: "This item is no longer active. Choose another item.",
  unit_unavailable: "The units have changed. Check the unit and try again.",
  location_unavailable: "Check that you have access to each selected location.",
  module_disabled: "This feature has been turned off. Return to inventory.",
  invalid_details: "Check the reason and note before saving.",
};

export async function recordMovement(input: unknown) {
  const context = await requireActiveUser();
  const parsed = movement.safeParse(input);
  if (!parsed.success) return { error: "Check the item, location and quantity." };

  const data = parsed.data;
  const destination = data.mode === "transfers" ? data.to : null;
  if (destination === data.from) return { error: "Choose two different locations." };
  if (!context.isOwner && (!context.locationIds.includes(data.from) ||
      (destination && !context.locationIds.includes(destination)))) {
    return { error: errors.location_unavailable! };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_stock_movement", {
    p_request: data.request,
    p_item: data.item,
    p_from: data.from,
    p_to: destination,
    p_quantity: data.quantity,
    p_expected_base: data.expectedBase,
    p_unit: data.unit,
    p_batch: data.batch,
    p_expiry: data.expiry,
    p_reason: data.mode === "waste" ? data.reason : null,
    p_note: data.note,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "This entry was already submitted. Check recent activity." };
    }
    return { error: errors[error.message] ?? "Could not confirm the entry. Check recent activity before retrying." };
  }

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${data.item}`);
  revalidatePath("/inventory/transfers");
  revalidatePath("/inventory/waste");
  revalidatePath("/inventory/expiring");
  revalidatePath("/inventory/counts");
  revalidatePath("/recipes/prep-batches");
  revalidatePath("/audit-logs");
  return { error: null };
}
