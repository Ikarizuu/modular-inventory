"use server";

import { finishLogin } from "@/lib/auth/finish-login";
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

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
