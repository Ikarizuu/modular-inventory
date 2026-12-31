import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AccessContext } from "@/lib/auth/roles";
import type { BusinessSettings } from "@/types/database";
import type { ModuleFlags, ModuleKey } from "@/types/modules";

export const getBusinessSettings = cache(async (): Promise<BusinessSettings | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("business_settings")
    .select(
      "id, business_name, currency_code, timezone, template_key, setup_completed, modules, created_at, updated_at",
    )
    .eq("id", 1)
    .maybeSingle<BusinessSettings>();

  return data ?? null;
});

export function isModuleEnabled(
  modules: Partial<ModuleFlags> | null | undefined,
  key: ModuleKey,
): boolean {
  return Boolean(modules?.[key]);
}

export async function requireModuleEnabled(
  key: ModuleKey,
  context: AccessContext,
): Promise<BusinessSettings> {
  const settings = await getBusinessSettings();
  if (!settings || !isModuleEnabled(settings.modules, key)) {
    redirect(context.isOwner ? "/dashboard" : "/inventory");
  }
  return settings;
}
