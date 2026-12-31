"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

const money = z.number().nonnegative().lt(1e10).refine((n) => Number(n.toFixed(4)) === n);
const product = z.object({
  item_id: z.string().uuid(), base_unit: z.string().min(1), price: money,
}).strict();
const checkout = z.object({
  request: z.string().uuid(), location: z.string().uuid(), currency: z.string().length(3),
  payment: z.enum(["cash", "card", "qr", "e_wallet", "mixed", "other"]),
  cash: money.nullable(),
  ticket: z.array(product.extend({
    qty: z.number().int().min(1).max(9999), addons: z.array(product).max(20), modifier: z.string().max(120),
  })).min(1).max(100),
}).strict();

export async function recordOrder(input: unknown) {
  const [user, settings] = await Promise.all([requireActiveUser(), getBusinessSettings()]);
  if (!settings?.setup_completed || !settings.modules.pos) return { error: "POS is turned off." };
  const parsed = checkout.safeParse(input);
  if (!parsed.success || (parsed.data.payment === "cash") !== (parsed.data.cash !== null)) {
    return { error: "Check the order quantities and payment." };
  }
  const order = parsed.data;
  if (!user.isOwner && !user.locationIds.includes(order.location)) {
    return { error: "You no longer have access to this location." };
  }
  const client = await createClient();
  const { data, error } = await client.rpc("record_pos_sale", {
    p_request: order.request, p_location: order.location, p_currency: order.currency,
    p_payment_method: order.payment, p_cash: order.cash, p_ticket: order.ticket,
  });
  if (error || data !== order.request) {
    switch (error?.message) {
      case "insufficient_sale_stock": return {
        error: "Not enough usable stock for " + (error.details || "an item") + ". Nothing was saved.",
      };
      case "sale_item_unavailable": return { error: "The menu, price or currency changed. Refresh and rebuild this order." };
      case "insufficient_cash": return { error: "Enter enough cash to cover the total." };
      case "location_unavailable": return { error: "This location is unavailable. Check your assignment." };
      case "module_disabled": return { error: "POS is turned off." };
      case "sale_quantity_range":
      case "invalid_sale_lines":
      case "invalid_sale": return { error: "Check the ticket quantities, add-ons and payment." };
      case "recipe_changed": return { error: "A recipe changed. Review the order and try again." };
      case "sale_conflict": return { error: "This order number was already used. Check the audit log before continuing.", uncertain: true };
      default: return { error: "Could not confirm the order. Retry this ticket to check the original receipt.", uncertain: true };
    }
  }
  revalidatePath("/dashboard");
  revalidatePath("/inventory", "layout");
  revalidatePath("/recipes/prep-batches");
  revalidatePath("/audit-logs");
  return { receipt: order.request };
}
