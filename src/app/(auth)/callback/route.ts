import { NextResponse, type NextRequest } from "next/server";
import { createClient, isSupabaseServerConfigured } from "@/lib/supabase/server";
import { defaultHomeForRole, safeRedirectPath } from "@/lib/auth/roles";
import type { Profile } from "@/types/database";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");

  if (!isSupabaseServerConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=not_configured`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createClient();
  const { data: sessionData, error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError || !sessionData.user) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  const userId = sessionData.user.id;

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
    return NextResponse.redirect(`${origin}/login?error=not_authorized`);
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=deactivated`);
  }

  const setupCompleted = settingsResult.data?.setup_completed ?? false;
  const fallback = defaultHomeForRole(profile.role, setupCompleted);
  const destination =
    profile.role === "owner" && !setupCompleted
      ? "/setup"
      : safeRedirectPath(next, fallback);

  return NextResponse.redirect(`${origin}${destination}`);
}
