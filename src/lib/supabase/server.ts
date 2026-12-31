import { sessionConfig, sessionCookieOptions } from "@/lib/supabase/config";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";

type CookieToSet = { name: string; value: string; options: CookieOptions };

export function isSupabaseServerConfigured(): boolean {
  return sessionConfig() !== null;
}

export async function createClient() {
  const config = sessionConfig();
  if (!config) {
    throw new Error(
      "Missing or invalid SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(config.url, config.key, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component; middleware handles session cookie writes.
        }
      },
    },
  });
}
