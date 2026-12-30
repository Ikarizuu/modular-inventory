"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/roles";
import { closingInstant } from "@/lib/sales/eod";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import { isAvailable } from "@/modules/registry";
import type { RecordEodSaleArgs } from "@/types/database";

const uuid = z.string().uuid();
const saleSchema = z.object({
  request: uuid,
  location: uuid,
  closing: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  timezone: z.string().min(1),
  payment: z.enum(["cash", "card", "qr", "e_wallet", "mixed", "other"]).nullable(),
  note: z.string().trim().max(500),
  lines: z.array(z.object({
    item_id: uuid,
    base_unit: z.string().min(1),
    qty_base: z.number().positive().lt(1e10).refine((value) => Number(value.toFixed(4)) === value),
  }).strict()).min(1).max(500),
}).strict();

export async function recordEndOfDay(input: unknown) {
  const context = await requireActiveUser();
  const settings = await getBusinessSettings();
  if (!isAvailable("eod_sales_log") || !settings?.modules.eod_sales_log) {
    return { error: "The sales log is unavailable." };
  }
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the closing details and quantities." };
  const sale = parsed.data;
  if (!context.isOwner && !context.locationIds.includes(sale.location)) {
    return { error: "You no longer have access to this location." };
  }
  if (new Set(sale.lines.map((row) => row.item_id)).size !== sale.lines.length) {
    return { error: "Enter each item once." };
  }
  if (sale.timezone !== settings.timezone) {
    return { error: "The business timezone changed. Refresh and check the closing time." };
  }
  const soldAt = closingInstant(settings.timezone, sale.closing);
  if (!soldAt || Date.parse(soldAt) > Date.now()) {
    return { error: "Choose a valid closing time that has already passed." };
  }
  const args: RecordEodSaleArgs = {
    p_request: sale.request, p_location: sale.location, p_sold_at: soldAt,
    p_payment_method: sale.payment, p_note: sale.note || null, p_lines: sale.lines,
  };
  const client = await createClient();
  const { data, error } = await client.rpc("record_eod_sale", args);
  if (error || data !== sale.request) {
    switch (error?.message) {
      case "sale_conflict": return { error: "A close already exists for this location and day. Check with the owner before continuing." };
      case "sale_item_unavailable": return { error: "An item changed or is no longer available. Refresh the catalog and review the quantities." };
      case "insufficient_sale_stock": return {
        error: `Insufficient usable stock for ${error.details || "an item"}. Check the location and quantities. Nothing was saved.`,
      };
      case "sale_quantity_range": return { error: "A stock deduction is outside the supported range. Check the quantities and recipe yields." };
      case "recipe_changed": return { error: "A recipe changed during this close. Review the sale before trying again." };
      case "invalid_sale_lines": return { error: "Use positive quantities with up to four decimal places." };
      case "invalid_sale": return { error: "Check the closing time and payment method." };
      case "location_unavailable": return { error: "This location is no longer available." };
      case "module_disabled": return { error: "Sales logging is turned off." };
      default: return { error: "Could not confirm the close. Retry this same submission." };
    }
  }
  revalidatePath("/sales/eod-log");
  revalidatePath("/inventory", "layout");
  revalidatePath("/recipes/prep-batches");
  revalidatePath("/audit-logs");
  return { receipt: sale.request };
}
