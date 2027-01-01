"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { isLogoPreset, LOGO_PREFIX, type BusinessLogo, type LogoPreset, type LogoResult } from "@/lib/business-logo";
import { sanitizeLogo } from "@/lib/validate-logo";

export async function saveBusinessLogo(input: LogoPreset | File): Promise<LogoResult> {
  await requireOwner();
  let logo: BusinessLogo;
  if (isLogoPreset(input)) {
    logo = input;
  } else {
    if (!(input instanceof File)) return { error: "Choose a valid logo." };
    const clean = await sanitizeLogo(input);
    if (!clean) return { error: "Choose a single-frame 256 × 256 WebP up to 48 KiB." };
    logo = `${LOGO_PREFIX}${clean.toString("base64")}`;
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("business_branding").update({ logo })
      .eq("id", 1).select("id").maybeSingle<{ id: number }>();
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return { error: "Branding is unavailable. Apply the latest database migration first." };
      }
      return { error: "Could not save the logo. Try again." };
    }
    if (!data) return { error: "Branding settings were not found or cannot be updated. Check the database migration and your access." };
    revalidatePath("/", "layout");
    return { logo };
  } catch {
    return { error: "Could not save the logo. Try again." };
  }
}
