"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import type { LocationType } from "@/types/database";
import type { ModuleFlags, TemplateKey } from "@/types/modules";

const moduleFlagsSchema = z.object({
  recipes: z.boolean(),
  unit_conversions: z.boolean(),
  waste: z.boolean(),
  transfers: z.boolean(),
  expiration: z.boolean(),
  prep_batches: z.boolean(),
  cost_margin: z.boolean(),
  eod_sales_log: z.boolean(),
  pos: z.boolean(),
  expenses: z.boolean(),
  sheets_sync: z.boolean(),
});

const locationInputSchema = z.object({
  name: z.string().trim().min(1, "Location name is required.").max(80),
  locationType: z.enum(["storage", "branch", "mobile", "other"]),
});

const completeSetupSchema = z.object({
  businessName: z.string().trim().min(1, "Business name is required.").max(100),
  currencyCode: z.string().trim().length(3).toUpperCase(),
  timezone: z.string().trim().min(1).max(64),
  templateKey: z.enum(["food_beverage", "simple_retail", "custom"]),
  modules: moduleFlagsSchema,
  locations: z
    .array(locationInputSchema)
    .min(1, "Add at least one location.")
    .max(20),
});

export interface CompleteSetupInput {
  businessName: string;
  currencyCode: string;
  timezone: string;
  templateKey: TemplateKey;
  modules: ModuleFlags;
  locations: Array<{ name: string; locationType: LocationType }>;
}

export interface CompleteSetupResult {
  ok: boolean;
  error?: string;
}

export async function completeBusinessSetup(
  input: CompleteSetupInput,
): Promise<CompleteSetupResult> {
  const context = await requireOwner();

  const parsed = completeSetupSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue?.message ?? "Check the setup details and try again.",
    };
  }

  const data = parsed.data;
  // Enforce dependency invariant server-side too.
  const normalizedModules: ModuleFlags = {
    ...data.modules,
    recipes: data.modules.prep_batches ? true : data.modules.recipes,
  };

  // Deduplicate location names case-insensitively before inserting.
  const seenNames = new Set<string>();
  const uniqueLocations: Array<{ name: string; locationType: LocationType }> = [];
  for (const loc of data.locations) {
    const key = loc.name.toLowerCase();
    if (seenNames.has(key)) {
      return {
        ok: false,
        error: `Duplicate location name: "${loc.name}". Use a unique name for each location.`,
      };
    }
    seenNames.add(key);
    uniqueLocations.push(loc);
  }

  const supabase = await createClient();

  const { data: beforeSettings } = await supabase
    .from("business_settings")
    .select("business_name, currency_code, timezone, template_key, setup_completed, modules")
    .eq("id", 1)
    .maybeSingle();

  const { error: settingsError } = await supabase
    .from("business_settings")
    .update({
      business_name: data.businessName,
      currency_code: data.currencyCode,
      timezone: data.timezone,
      template_key: data.templateKey,
      modules: normalizedModules,
      setup_completed: true,
    })
    .eq("id", 1);

  if (settingsError) {
    return {
      ok: false,
      error: "Could not save business settings. Verify your Supabase connection and RLS policies.",
    };
  }

  const { data: existingLocations } = await supabase
    .from("locations")
    .select("id, name, is_active");

  const existingActiveNames = new Set(
    (existingLocations ?? [])
      .filter((row: { is_active: boolean }) => row.is_active)
      .map((row: { name: string }) => row.name.trim().toLowerCase()),
  );

  const rowsToInsert = uniqueLocations
    .map((loc, index) => ({
      name: loc.name,
      location_type: loc.locationType,
      is_active: true,
      sort_order: index,
    }))
    .filter((row) => !existingActiveNames.has(row.name.toLowerCase()));

  if (rowsToInsert.length > 0) {
    const { error: locError } = await supabase
      .from("locations")
      .insert(rowsToInsert);

    if (locError) {
      return {
        ok: false,
        error: "Business settings saved, but creating locations failed. Retry or add them in Settings.",
      };
    }
  }

  // Record owner-only setup audit event.
  const { data: auditRow } = await supabase
    .from("audit_logs")
    .insert({
      actor_id: context.userId,
      location_id: null,
      action: "setup.completed",
      entity_type: "business_settings",
      entity_id: "1",
      summary_public: "Business setup completed",
      qty_delta_label: `${uniqueLocations.length} location${uniqueLocations.length === 1 ? "" : "s"}`,
      source: "setup",
      is_owner_only: true,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (auditRow?.id) {
    await supabase.from("audit_log_owner_details").insert({
      audit_log_id: auditRow.id,
      before_state: beforeSettings ?? null,
      after_state: {
        business_name: data.businessName,
        currency_code: data.currencyCode,
        timezone: data.timezone,
        template_key: data.templateKey,
        modules: normalizedModules,
        locations: uniqueLocations,
      },
      money_impact: null,
      metadata: {
        created_locations_count: rowsToInsert.length,
      },
    });
  }

  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/settings/modules");
  revalidatePath("/settings/locations");

  return { ok: true };
}
