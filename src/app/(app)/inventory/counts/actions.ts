"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

const countSchema = z.object({
  request: z.string().uuid(),
  location: z.string().uuid(),
  type: z.enum(["opening", "closing"]),
  note: z.string().trim().max(500),
  lines: z.array(z.object({
    item_id: z.string().uuid(),
    base_unit: z.string().min(1),
    batch_code: z.string().nullable(),
    expires_at: z.string().date().nullable(),
    expected: z.number().finite().nonnegative(),
    counted: z.number().finite().nonnegative().lt(1e10),
  })).min(1).max(500),
});

export async function saveStockCount(input: unknown) {
  const context = await requireActiveUser();
  const parsed = countSchema.safeParse(input);
  if (!parsed.success) return { error: "Check your count. Save up to 500 rows at a time." };
  const { request, location, type, note, lines } = parsed.data;
  if (!context.isOwner && !context.locationIds.includes(location)) {
    return { error: "You no longer have access to that location." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_stock_count", {
    p_request: request,
    p_location: location,
    p_type: type,
    p_note: note,
    p_lines: lines,
  });

  if (error) {
    if (error.message === "count_changed") {
      return { error: "Stock or units changed during this count. Check the updated rows and count them again." };
    }
    if (error.message === "location_unavailable") return { error: "This location is no longer available." };
    if (error.message === "invalid_count") return { error: "Enter each batch once, with up to four decimal places." };
    if (error.code === "23505") return { error: "This count was already submitted. Check recent counts." };
    return { error: "Could not confirm the save. Check recent counts before retrying." };
  }

  for (const path of ["/inventory", "/inventory/counts", "/inventory/expiring",
    "/inventory/transfers", "/inventory/waste", "/recipes/prep-batches", "/audit-logs"]) {
    revalidatePath(path);
  }
  for (const id of new Set(lines.map((line) => line.item_id))) {
    revalidatePath(`/inventory/${id}`);
  }
  return { error: null };
}
