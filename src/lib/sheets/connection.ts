import "server-only";

import { cookies } from "next/headers";
import { getCurrentAccessContext } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import type { SheetLink, SheetRun } from "@/types/sync";
import { callbackPath, seal, settingsPath, unseal, type SheetsConfig } from "./client";

export async function sheetsOwner() {
  const user = await getCurrentAccessContext();
  if (!user?.isOwner || !user.setupCompleted) return null;
  const settings = await getBusinessSettings();
  return settings?.modules.sheets_sync ? user.userId : null;
}

export async function getSheetLink() {
  const client = await createClient();
  return client.from("sync_configs").select("version, spreadsheet_id, spreadsheet_title, connected_at, last_synced_at, daily_enabled")
    .eq("id", 1).maybeSingle<SheetLink>();
}

export async function getSheetRuns(version: string, limit = 5) {
  const client = await createClient();
  return client.from("sync_runs").select("id, started_at, daily_date, status, conflicts, issues")
    .eq("version", version).order("started_at", { ascending: false }).limit(limit).returns<SheetRun[]>();
}

export function runLabel(run: SheetRun) {
  if (run.status === "success") return "Synced";
  if (run.status === "review") {
    const counts = [
      run.conflicts && (run.conflicts === 1 ? "1 conflict" : run.conflicts + " conflicts"),
      run.issues && (run.issues === 1 ? "1 issue" : run.issues + " issues"),
    ].filter(Boolean);
    return ["Review needed", ...counts].join(" · ");
  }
  if (run.status === "running" && Date.now() - Date.parse(run.started_at) <= 180000) return "In progress";
  return "Unconfirmed · Check both copies";
}

const paths = { sheets_oauth: callbackPath, sheets_picker: settingsPath };
type Stage = keyof typeof paths;
const lifetime = 600;

// Bind each short-lived step to the signed-in owner, including across Google redirects.
export async function writeStage(config: SheetsConfig, owner: string, stage: Stage, value: string | null) {
  const jar = await cookies();
  const expires = Date.now() + lifetime * 1000;
  const encrypted = value ? seal(config, stage + owner, JSON.stringify({ expires, value })) : "";
  jar.set(stage, encrypted, {
    httpOnly: true, secure: config.secure, sameSite: "lax", path: paths[stage], maxAge: value ? lifetime : 0,
  });
}

export async function readStage(config: SheetsConfig, owner: string, stage: Stage): Promise<string | null> {
  const cookie = (await cookies()).get(stage)?.value;
  if (!cookie) return null;
  try {
    const payload = JSON.parse(unseal(config, stage + owner, cookie));
    return payload.expires > Date.now() && typeof payload.value === "string" ? payload.value : null;
  } catch {
    return null;
  }
}
