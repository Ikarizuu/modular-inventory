import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import { getTemplateModules } from "@/modules/registry";
import type { Location } from "@/types/database";

export const metadata: Metadata = {
  title: "Business setup",
};

interface SetupPageProps {
  searchParams: Promise<{ revisit?: string }>;
}

export default async function SetupPage({ searchParams }: SetupPageProps) {
  const context = await requireOwner();
  const params = await searchParams;
  const revisit = params.revisit === "1";

  const [settings, locationsResult] = await Promise.all([
    getBusinessSettings(),
    (async () => {
      const supabase = await createClient();
      return supabase
        .from("locations")
        .select("name, location_type, is_active, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .returns<Array<Pick<Location, "name" | "location_type" | "is_active" | "sort_order">>>();
    })(),
  ]);

  if (settings?.setup_completed && !revisit) {
    redirect("/dashboard");
  }

  const initialTemplateKey = settings?.template_key ?? "food_beverage";
  const initialModules =
    settings?.setup_completed && settings.modules
      ? settings.modules
      : getTemplateModules(initialTemplateKey);

  const initialLocations = (locationsResult.data ?? []).map((loc) => ({
    name: loc.name,
    locationType: loc.location_type,
  }));

  return (
    <SetupWizard
      ownerName={context.profile.full_name}
      initialBusinessName={settings?.business_name ?? "My Business"}
      initialCurrencyCode={settings?.currency_code ?? "PHP"}
      initialTimezone={settings?.timezone ?? "Asia/Manila"}
      initialTemplateKey={initialTemplateKey}
      initialModules={initialModules}
      initialLocations={initialLocations}
    />
  );
}
