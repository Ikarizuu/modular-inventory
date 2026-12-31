"use server";

import { headers } from "next/headers";
import { finishLogin } from "@/lib/auth/finish-login";
import { safeRedirectPath } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function signIn(email: string, password: string, next?: string) {
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: "invalid_credentials" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) return { error: "invalid_credentials" };
  return finishLogin(supabase, data.user.id, next);
}

export async function googleSignIn(next?: string) {
  const origin = (await headers()).get("origin");
  if (!origin || origin === "null") return null;
  const callback = new URL("/callback", origin);
  const path = safeRedirectPath(next, "");
  if (path) callback.searchParams.set("next", path);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callback.toString(),
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  return error ? null : data.url;
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
