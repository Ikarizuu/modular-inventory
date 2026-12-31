"use server";

import { z } from "zod";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { businessDate } from "@/lib/utils/dates";
import { requireModuleEnabled } from "@/modules/guards";

export async function countTodayOrders(location: string) {
  const owner = await requireOwner();
  if (!owner.setupCompleted || (location !== "" && !z.string().uuid().safeParse(location).success)) {
    return null;
  }
  const settings = await requireModuleEnabled("pos", owner);
  const client = await createClient();
  const query = client.from("sales").select("id", { count: "exact", head: true })
    .eq("source", "pos").eq("business_date", businessDate(settings.timezone));
  if (location) query.eq("location_id", location);
  const { count, error } = await query;
  return error ? null : count;
}
