"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { moduleFlagsSchema } from "@/modules/schema";

const tables = {
  location: "locations",
  category: "categories",
  field: "custom_field_definitions",
} as const;

const version = z.object({ id: z.string().uuid(), updated_at: z.string().datetime({ offset: true }) });
const entrySchema = z.object({
  existing: version.nullable(),
  name: z.string().trim().min(1, "Enter a name.").max(80, "Use at most 80 characters."),
  sortOrder: z.number().int().min(0).max(9999),
}).and(z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("location"), locationType: z.enum(["branch", "storage", "mobile", "other"]) }),
  z.object({ kind: z.literal("category") }),
  z.object({
    kind: z.literal("field"),
    fieldType: z.enum(["text", "number", "date", "boolean", "select"]),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(120)).max(100),
  }),
]));

function finish(result: { data: unknown; error: { code: string; message: string } | null }) {
  const { error, data } = result;
  if (error) {
    if (error.code === "23505") return { error: "That name is already in use. Choose another name." };
    if (error.message === "last_active_location") return { error: "Keep at least one location active." };
    if (error.message === "location_has_stock") return { error: "Move the remaining stock before archiving this location." };
    return { error: "Could not save changes. Refresh and try again." };
  }
  if (!data) return { error: "This setting changed elsewhere. Refresh before editing it again." };
  revalidatePath("/", "layout");
  return { error: null };
}

export async function saveSetting(input: unknown) {
  await requireOwner();
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the settings." };
  const entry = parsed.data;
  const supabase = await createClient();
  const { name, existing, sortOrder } = entry;
  const values: Record<string, unknown> = { sort_order: sortOrder };

  if (entry.kind === "field") {
    const options = entry.fieldType === "select" ? entry.options : [];
    if (entry.fieldType === "select" && !options.length) return { error: "Enter at least one choice." };
    if (new Set(options.map((value) => value.toLowerCase())).size !== options.length) {
      return { error: "Use a different name for each choice." };
    }
    const { data: fields, error } = await supabase.from("custom_field_definitions")
      .select("id, label, field_type").eq("entity_type", "item");
    if (error) return { error: "Could not load existing fields. Try again." };
    if (fields.some((field) => field.id !== existing?.id && field.label.toLowerCase() === name.toLowerCase())) {
      return { error: "That field already exists. Edit or restore it instead." };
    }
    if (existing && fields.find((field) => field.id === existing.id)?.field_type !== entry.fieldType) {
      return { error: "Create a new field to use a different type." };
    }
    Object.assign(values, { label: name, options, is_required: entry.required });
    if (!existing) {
      // Keep item JSON keys stable across renames, including non-Latin labels.
      values.field_key = "field_" + crypto.randomUUID().replaceAll("-", "");
      values.field_type = entry.fieldType;
    }
  } else {
    values.name = name;
    if (entry.kind === "location") values.location_type = entry.locationType;
  }

  const table = supabase.from(tables[entry.kind]);
  const query = existing
    ? table.update(values).eq("id", existing.id).eq("updated_at", existing.updated_at)
    : table.insert(values);
  return finish(await query.select("id").maybeSingle());
}

const activeSchema = version.extend({
  kind: z.enum(["location", "category", "field"]),
  active: z.boolean(),
});

export async function setSettingActive(input: unknown) {
  await requireOwner();
  const parsed = activeSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose a valid entry." };
  const { kind, id, updated_at, active } = parsed.data;
  const supabase = await createClient();
  return finish(await supabase.from(tables[kind]).update({ is_active: active })
    .eq("id", id).eq("updated_at", updated_at).select("id").maybeSingle());
}

export async function saveModules(input: unknown) {
  await requireOwner();
  const parsed = z.object({
    modules: moduleFlagsSchema, updated_at: z.string().datetime({ offset: true }),
  }).safeParse(input);
  if (!parsed.success) return { error: "Check the module selections and try again." };
  const { modules, updated_at } = parsed.data;
  if (modules.prep_batches && !modules.recipes) return { error: "Prep batches require recipes." };
  const supabase = await createClient();
  return finish(await supabase.from("business_settings").update({ modules })
    .eq("id", 1).eq("updated_at", updated_at).select("id").maybeSingle());
}
