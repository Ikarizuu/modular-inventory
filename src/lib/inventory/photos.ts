import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
const bucket = "item-photos";

// Fetch paths together, never one Storage request per row. A missing bucket
// (older installations) or an unavailable photo must not block checkout.
export async function itemPhotos(client: Client, id?: string) {
  const photos: Record<string, string> = {};
  const storage = client.storage.from(bucket);
  try {
    for (let offset = 0; ; offset += 200) {
      const { data } = await storage.list("", { limit: 200, offset, search: id, sortBy: { column: "name", order: "asc" } });
      if (!data?.length) break;
      const paths = data.map(file => file.name).filter(name => /^[a-f0-9-]{36}\.webp$/.test(name));
      if (paths.length) {
        const signed = await storage.createSignedUrls(paths, 3600);
        for (const file of signed.data ?? []) {
          if (file.path && file.signedUrl) photos[file.path.slice(0, -5)] = file.signedUrl;
        }
      }
      if (data.length < 200) break;
    }
  } catch {
    // Product names and prices remain usable without Storage.
  }
  return photos;
}

export async function writePhoto(client: Client, id: string, change: File | "remove") {
  const storage = client.storage.from(bucket);
  const path = id + ".webp";
  try {
    const result = change === "remove" ? await storage.remove([path])
      : await storage.upload(path, change, { upsert: true, contentType: "image/webp", cacheControl: "3600" });
    return !result.error;
  } catch {
    return false;
  }
}
