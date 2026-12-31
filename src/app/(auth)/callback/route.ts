import { NextResponse, type NextRequest } from "next/server";
import { createClient, isSupabaseServerConfigured } from "@/lib/supabase/server";
import { finishLogin } from "@/lib/auth/finish-login";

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

  const result = await finishLogin(supabase, sessionData.user.id, next);
  const path = "error" in result ? "/login?error=" + result.error : result.destination;
  return NextResponse.redirect(new URL(path, origin));
}
