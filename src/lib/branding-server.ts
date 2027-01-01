import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isBusinessLogo, type BusinessLogo } from "./business-logo";

export const getBusinessLogo = cache(async (): Promise<BusinessLogo | null> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("business_branding")
      .select("logo").eq("id", 1).maybeSingle<{ logo: unknown }>();
    if (error || !isBusinessLogo(data?.logo)) return null;
    return data.logo;
  } catch {
    return null;
  }
});
