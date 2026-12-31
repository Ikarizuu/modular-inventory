import { defaultHomeForRole, safeRedirectPath } from "@/lib/auth/roles";
import type { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export async function finishLogin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  next?: string | null,
): Promise<{ destination: string } | { error: string }> {
  const [profileResult, settingsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, role, is_active")
      .eq("user_id", userId)
      .maybeSingle<Pick<Profile, "user_id" | "role" | "is_active">>(),
    supabase
      .from("business_settings")
      .select("setup_completed")
      .eq("id", 1)
      .maybeSingle<{ setup_completed: boolean }>(),
  ]);

  const profile = profileResult.data;

  // Closed signup: refuse accounts without a provisioned profile row.
  if (!profile) {
    await supabase.auth.signOut();
    return { error: "not_authorized" };
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    return { error: "deactivated" };
  }

  const setupCompleted = settingsResult.data?.setup_completed ?? false;
  const fallback = defaultHomeForRole(profile.role, setupCompleted);
  const destination =
    profile.role === "owner" && !setupCompleted
      ? "/setup"
      : safeRedirectPath(next, fallback);

  return { destination };
}
