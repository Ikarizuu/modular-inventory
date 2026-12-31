"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireActiveUser, requireOwner } from "@/lib/auth/roles";
import { validPhoto } from "@/lib/inventory/validate-photo";
import { writePhoto } from "@/lib/inventory/photos";
import { toBaseUnit } from "@/lib/inventory/units";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import type { CustomFieldDefinition, Item } from "@/types/database";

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
  cost_per_base_unit: z.coerce.number().min(0).lt(1e8)
    .refine((value) => Number(value.toFixed(6)) === value, "Use up to six decimal places for cost.").optional(),
});

export async function saveItem(input: unknown, photoData?: FormData) {
  const context = await requireOwner();
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the item details." };
  const photo = photoData?.get("photo");
  if (photo != null && photo !== "remove" && (typeof photo === "string" || !(await validPhoto(photo)))) {
    return { error: "Choose a valid WebP photo up to 480 pixels and 96 KB." };
  }
  const values = parsed.data;
  const supabase = await createClient();
  const [before, definitions, settings] = await Promise.all([
    values.id ? supabase.from("items").select("*").eq("id", values.id).maybeSingle<Item>()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("custom_field_definitions").select("*").eq("is_active", true)
      .eq("entity_type", "item").returns<CustomFieldDefinition[]>(),
    getBusinessSettings(),
  ]);
  if (before.error || (values.id && !before.data) || definitions.error || !settings) {
    return { error: "Could not load the current item settings. Refresh to try again." };
  }
  if (values.category_id && values.category_id !== before.data?.category_id) {
    const category = await supabase.from("categories").select("id")
      .eq("id", values.category_id).eq("is_active", true).maybeSingle();
    if (!category.data) return { error: "Choose an active category." };
  }

  // Preserve archived values and validate only fields still offered to the owner.
  const custom = { ...before.data?.custom_fields };
  for (const field of definitions.data) {
    const key = field.field_key;
    const raw = Object.hasOwn(values.custom_fields, key) ? values.custom_fields[key] : custom[key];
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value == null || value === "") {
      if (field.is_required) return { error: `Enter a value for ${field.label}.` };
      delete custom[key];
      continue;
    }
    const valid = {
      text: typeof value === "string",
      date: z.string().date().safeParse(value).success,
      number: typeof value === "number" && Number.isFinite(value),
      boolean: typeof value === "boolean",
      select: typeof value === "string" && (field.options.includes(value) || custom[key] === value),
    };
    if (!valid[field.field_type]) return { error: `Check the value for ${field.label}.` };
    custom[key] = value;
  }
  // A form opened with conversions off omits the purchase unit, even if
  // another owner has since enabled conversions. Keep the saved pair intact.
  const conversions = settings.modules.unit_conversions && values.purchase_unit !== undefined;
  if (!conversions && before.data?.purchase_unit && before.data.base_unit !== values.base_unit) {
    return { error: "Turn on unit conversions before changing this item's base unit." };
  }
  const itemData = {
    name: values.name,
    sku: values.sku || null,
    category_id: values.category_id || null,
    item_type: values.item_type,
    base_unit: values.base_unit,
    purchase_unit: conversions ? values.purchase_unit || null : before.data?.purchase_unit ?? null,
    conversion_factor: conversions ? (values.purchase_unit ? values.conversion_factor : 1) : before.data?.conversion_factor ?? 1,
    low_stock_threshold: values.low_stock_threshold,
    supplier: values.supplier || null,
    custom_fields: custom,
  };
  const itemResult = values.id
    ? await supabase.from("items").update(itemData).eq("id", values.id).select("id").single()
    : await supabase.from("items").insert(itemData).select("id").single();
  if (itemResult.error?.message === "item_used_in_recipe") {
    return { error: "Remove this item from its recipes before changing the item type or base unit." };
  }
  if (itemResult.error) return { error: itemResult.error.code === "23505" ? "That SKU is already in use." : itemResult.error.message };
  const photoSaved = !photo || await writePhoto(supabase, itemResult.data.id, photo);
  let costSaved = true;
  if (values.cost_per_base_unit !== undefined) {
    const { error } = await supabase.from("item_pricing").upsert({ item_id: itemResult.data.id, cost_per_base_unit: values.cost_per_base_unit });
    costSaved = !error;
  }
  await writeAuditLog({
    actorId: context.userId,
    action: values.id ? "item_updated" : "item_created",
    entityType: "item",
    entityId: itemResult.data.id,
    summaryPublic: values.id ? `Updated ${values.name}` : `Created ${values.name}`,
    isOwnerOnly: true,
    ownerDetails: { beforeState: before.data ? { ...before.data } : null, afterState: { ...itemData, ...(photo && photoSaved ? { photo: photo === "remove" ? "removed" : "saved" } : {}) } },
  });
  revalidatePath("/inventory");
  revalidatePath("/inventory/transfers");
  revalidatePath("/inventory/waste");
  revalidatePath("/inventory/expiring");
  revalidatePath("/inventory/counts");
  revalidatePath(`/inventory/${itemResult.data.id}`);
  revalidatePath("/inventory/costing");
  revalidatePath("/recipes", "layout");
  revalidatePath("/pos");
  const failed = [!photoSaved && "photo", !costSaved && "cost"].filter(Boolean);
  return { id: itemResult.data.id as string, error: failed.length
    ? "Item saved. Could not save the " + failed.join(" and ") + ". Retry or close and edit later."
    : undefined };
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
  const settings = await getBusinessSettings();
  if (values.unit_mode === "purchase" && !settings?.modules.unit_conversions) {
    return { error: "Unit conversions are off. Record the quantity in base units." };
  }
  if ((values.batch_code || values.expires_at) && !settings?.modules.expiration) {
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
    const cost = pricing?.cost_per_base_unit;
    if (cost != null) await supabase.from("stock_transaction_costs").insert({ tx_id: tx.id, unit_cost_snapshot: cost, total_cost_impact: cost * qtyBase });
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
  revalidatePath("/recipes/prep-batches");
  return { ok: true };
}
