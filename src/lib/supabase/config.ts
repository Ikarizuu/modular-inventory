import "server-only";

// Both middleware and Server Actions refresh the same session.
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

function isPublishableKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  // Guard against accidentally configuring a legacy service_role key.
  // Supabase validates the JWT itself on every request.
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json)?.role === "anon";
  } catch {
    return false;
  }
}

export function sessionConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !isPublishableKey(key)) return null;
  return { url, key };
}
