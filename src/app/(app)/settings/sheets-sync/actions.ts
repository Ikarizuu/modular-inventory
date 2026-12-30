"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { accessToken, editableSpreadsheet, fileId, revoke, seal, settingsPath, sheetsConfig, unseal } from "@/lib/sheets/client";
import { getSheetLink, readStage, sheetsOwner, writeStage } from "@/lib/sheets/connection";
import { cronConfigured } from "@/lib/sheets/schedule";
import { createAdminClient } from "@/lib/supabase/admin";

const changed = "The connection changed. Refresh before trying again.";
const expired = "Your Google authorization expired. Start again with Connect Google.";

async function pendingConnection() {
  const owner = await sheetsOwner();
  const config = sheetsConfig();
  if (!owner || !config) return null;
  const refresh = await readStage(config, owner, "sheets_picker");
  if (!refresh) return null;
  const { data, error } = await getSheetLink();
  if (data || error) return null;
  return { owner, config, refresh };
}

// Picker needs a short-lived, file-scoped browser token. Only issue one during
// selection, never from the saved workspace credential.
export async function openPicker() {
  const pending = await pendingConnection();
  if (!pending) return { error: expired };
  const { config, refresh } = pending;
  try {
    const token = await accessToken(config, refresh);
    return { token, key: config.pickerKey, project: config.project };
  } catch {
    return { error: "Google could not authorize file selection. Connect again." };
  }
}

export async function linkSpreadsheet(input: unknown) {
  const id = fileId.safeParse(input);
  if (!id.success) return { error: "Choose a Google spreadsheet." };
  const pending = await pendingConnection();
  if (!pending) return { error: expired };
  const { config, owner, refresh } = pending;

  try {
    const sheet = await editableSpreadsheet(id.data, await accessToken(config, refresh));
    if (!sheet) return { error: "Choose a Google spreadsheet you can edit." };
    const { data, error } = await createAdminClient().rpc("change_sheet_link", {
      p_actor: owner, p_version: null, p_sheet: sheet.spreadsheetId, p_title: sheet.properties.title,
      p_token: seal(config, "sheet:" + sheet.spreadsheetId, refresh),
    });
    if (error || !data) return { error: changed };
  } catch {
    return { error: "Could not verify this file. Check edit access and the Google API setup, then try again." };
  }
  await writeStage(config, owner, "sheets_picker", null);
  revalidatePath(settingsPath);
  revalidatePath("/dashboard");
  return { error: null };
}

export async function setDailySync(form: FormData) {
  const owner = await sheetsOwner();
  const version = z.string().uuid().safeParse(form.get("version"));
  const mode = z.enum(["on", "off"]).safeParse(form.get("mode"));
  if (!owner || !version.success || !mode.success) redirect(settingsPath + "?status=changed");
  const enabled = mode.data === "on";
  if (enabled && (!cronConfigured() || !sheetsConfig())) redirect(settingsPath + "?status=changed");
  const { data, error } = await createAdminClient().rpc("set_sheet_schedule", {
    p_actor: owner, p_version: version.data, p_enabled: enabled,
  });
  if (error || !data) redirect(settingsPath + "?status=changed");
  revalidatePath(settingsPath);
  redirect(settingsPath);
}

export async function disconnectSheet(form: FormData) {
  const owner = await sheetsOwner();
  const version = z.string().uuid().safeParse(form.get("version"));
  if (!owner || !version.success) redirect(settingsPath + "?status=changed");
  const config = sheetsConfig();
  let status = "changed";
  try {
    const admin = createAdminClient();
    const { data: link } = await admin.from("sync_configs").select("spreadsheet_id, encrypted_refresh_token")
      .eq("id", 1).eq("version", version.data).maybeSingle();
    if (link) {
      const { data, error } = await admin.rpc("change_sheet_link", {
        p_actor: owner, p_version: version.data, p_sheet: null, p_title: null, p_token: null,
      });
      if (data && !error) {
        status = "revoke";
        if (config && await revoke(unseal(config, "sheet:" + link.spreadsheet_id, link.encrypted_refresh_token))) {
          status = "disconnected";
        }
      }
    }
  } catch {
    // If Google is unavailable, still remove local access and show revocation guidance.
  }
  revalidatePath(settingsPath);
  revalidatePath("/dashboard");
  redirect(settingsPath + "?status=" + status);
}
