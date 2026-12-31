import { cache } from "react";
import { getBusinessSettings } from "@/modules/guards";
import { redirect } from "next/navigation";
import { createClient, isSupabaseServerConfigured } from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/types/database";

export interface AccessContext {
  userId: string;
  email: string;
  profile: Profile;
  role: UserRole;
  isOwner: boolean;
  setupCompleted: boolean;
  locationIds: string[];
}

export function safeRedirectPath(
  candidate: string | null | undefined,
  fallback: string,
): string {
  if (typeof candidate !== "string" || /[\\\s]/.test(candidate)) return fallback;
  // Allow only same-origin relative paths (blocks //evil.com and absolute URLs).
  if (!candidate.startsWith("/") || candidate.startsWith("//")) {
    return fallback;
  }
  return candidate;
}

export function defaultHomeForRole(
  role: UserRole,
  setupCompleted: boolean,
): string {
  if (role === "owner") {
    return setupCompleted ? "/dashboard" : "/setup";
  }
  return "/inventory";
}

// Share the verified user and permissions only within this server render.
export const getCurrentAccessContext = cache(async (): Promise<AccessContext | null> => {
  if (!isSupabaseServerConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const [profileResult, settings, locationsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, email, full_name, role, is_active, created_by, created_at, updated_at")
      .eq("user_id", user.id)
      .maybeSingle<Profile>(),
    getBusinessSettings(),
    supabase
      .from("profile_locations")
      .select("location_id")
      .eq("user_id", user.id),
  ]);

  const profile = profileResult.data;
  if (!profile || !profile.is_active) {
    return null;
  }

  const locationIds = (locationsResult.data ?? []).map(
    (row: { location_id: string }) => row.location_id,
  );

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile,
    role: profile.role,
    isOwner: profile.role === "owner",
    setupCompleted: settings?.setup_completed ?? false,
    locationIds,
  };
});

export async function requireActiveUser(): Promise<AccessContext> {
  const context = await getCurrentAccessContext();
  if (!context) {
    redirect("/login");
  }
  return context;
}

export async function requireOwner(): Promise<AccessContext> {
  const context = await requireActiveUser();
  if (!context.isOwner) {
    redirect("/inventory");
  }
  return context;
}
