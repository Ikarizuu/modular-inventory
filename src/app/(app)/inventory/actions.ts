"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireActiveUser, requireOwner } from "@/lib/auth/roles";
import { toBaseUnit } from "@/lib/inventory/units";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

const itemSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Enter an item name.").max(120),
  sku: z.string().trim().max(80).optional(),
  category_id: z.string().uuid().or(z.literal("")).optional(),
  item_type: z.enum(["raw", "product", "prep", "supply"]),
  base_unit: z.string().trim().min(1).max(24),
  purchase_unit: z.string().trim().max(24).optional(),
  conversion_factor: z.coerce.number().positive(),
  low_stock_threshold: z.coerce.number().min(0),
  supplier: z.string().trim().max(120).optional(),
  custom_fields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  cost_per_base_unit: z.coerce.number().min(0).optional(),
});

export async function saveItem(input: unknown) {
  const context = await requireOwner();
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the item details." };
  const values = parsed.data;
  const supabase = await createClient();
  const itemData = {
    name: values.name,
    sku: values.sku || null,
    category_id: values.category_id || null,
    item_type: values.item_type,
    base_unit: values.base_unit,
    purchase_unit: values.purchase_unit || null,
    conversion_factor: values.conversion_factor,
    low_stock_threshold: values.low_stock_threshold,
    supplier: values.supplier || null,
    custom_fields: values.custom_fields,
  };
  const before = values.id
    ? await supabase.from("items").select("*").eq("id", values.id).maybeSingle()
    : { data: null, error: null };
  if (before.error) return { error: "Could not load the item for editing." };
  const itemResult = values.id
    ? await supabase.from("items").update(itemData).eq("id", values.id).select("id").single()
    : await supabase.from("items").insert(itemData).select("id").single();
  if (itemResult.error) return { error: itemResult.error.code === "23505" ? "That SKU is already in use." : itemResult.error.message };
  if (values.cost_per_base_unit !== undefined) {
    const { error } = await supabase.from("item_pricing").upsert({ item_id: itemResult.data.id, cost_per_base_unit: values.cost_per_base_unit });
    if (error) return { error: "Item saved, but its cost could not be saved." };
  }
  await writeAuditLog({
    actorId: context.userId,
    action: values.id ? "item_updated" : "item_created",
    entityType: "item",
    entityId: itemResult.data.id,
    summaryPublic: values.id ? `Updated ${values.name}` : `Created ${values.name}`,
    isOwnerOnly: true,
    ownerDetails: { beforeState: before.data, afterState: itemData },
  });
  revalidatePath("/inventory");
  revalidatePath("/inventory/transfers");
  revalidatePath("/inventory/waste");
  revalidatePath("/inventory/expiring");
  revalidatePath("/inventory/counts");
  revalidatePath(`/inventory/${itemResult.data.id}`);
  return { id: itemResult.data.id };
}

const stockInSchema = z.object({
  item_id: z.string().uuid(),
  location_id: z.string().uuid(),
  quantity: z.coerce.number().positive(),
  unit_mode: z.enum(["base", "purchase"]),
  batch_code: z.string().trim().max(100).optional(),
  expires_at: z.string().date("Enter a valid expiration date.").or(z.literal("")).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function recordStockIn(input: unknown) {
  const context = await requireActiveUser();
  const parsed = stockInSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the stock details." };
  const values = parsed.data;
  if (!context.isOwner && !context.locationIds.includes(values.location_id)) return { error: "You do not have access to this location." };
  if ((values.batch_code || values.expires_at) && !(await getBusinessSettings())?.modules.expiration) {
    return { error: "Batch tracking is turned off. Refresh the item before recording stock." };
  }
  const supabase = await createClient();
  const { data: item, error: itemError } = await supabase
    .from("items")
    .select("id, name, base_unit, purchase_unit, conversion_factor")
    .eq("id", values.item_id)
    .single();
  if (itemError || !item) return { error: "Item not found." };
  if (values.unit_mode === "purchase" && !item.purchase_unit) return { error: "This item has no purchase unit." };
  const qtyBase = toBaseUnit(values.quantity, values.unit_mode, Number(item.conversion_factor));
  const { data: tx, error } = await supabase.from("stock_transactions").insert({
    item_id: item.id,
    location_id: values.location_id,
    tx_type: "stock_in",
    qty_delta_base: qtyBase,
    batch_code: values.batch_code || null,
    expires_at: values.expires_at || null,
    note: values.note || null,
    source: "manual",
    created_by: context.userId,
  }).select("id").single();
  if (error) return { error: error.message };
  if (context.isOwner) {
    const { data: pricing } = await supabase.from("item_pricing").select("cost_per_base_unit").eq("item_id", item.id).maybeSingle();
    const cost = Number(pricing?.cost_per_base_unit ?? 0);
    if (cost > 0) await supabase.from("stock_transaction_costs").insert({ tx_id: tx.id, unit_cost_snapshot: cost, total_cost_impact: cost * qtyBase });
  }
  await writeAuditLog({
    actorId: context.userId,
    locationId: values.location_id,
    action: "stock_in",
    entityType: "item",
    entityId: item.id,
    summaryPublic: `Stocked in ${item.name}`,
    qtyDeltaLabel: `+${qtyBase} ${item.base_unit}`,
    note: values.note || null,
    ownerDetails: context.isOwner ? { metadata: { batch_code: values.batch_code || null, expires_at: values.expires_at || null } } : undefined,
  });
  revalidatePath("/inventory");
  revalidatePath("/inventory/transfers");
  revalidatePath("/inventory/waste");
  revalidatePath("/inventory/expiring");
  revalidatePath("/inventory/counts");
  revalidatePath(`/inventory/${item.id}`);
  return { ok: true };
}
