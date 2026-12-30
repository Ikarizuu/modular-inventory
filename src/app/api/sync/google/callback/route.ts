import { NextResponse } from "next/server";
import { exchange, settingsPath, sheetsConfig } from "@/lib/sheets/client";
import { getSheetLink, readStage, sheetsOwner, writeStage } from "@/lib/sheets/connection";

export async function GET(request: Request) {
  const config = sheetsConfig();
  if (!config) return new Response("Sheets setup is incomplete.", { status: 503 });
  const owner = await sheetsOwner();
  if (!owner) return new Response(null, { status: 403 });

  const destination = config.origin + settingsPath;
  function finish(status: string) {
    const response = NextResponse.redirect(destination + "?status=" + status, 303);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  const params = new URL(request.url).searchParams;
  const pending = await readStage(config, owner, "sheets_oauth");
  const [state, verifier] = pending?.split(".") ?? [];
  if (!verifier || state !== params.get("state")) return finish("expired");
  await writeStage(config, owner, "sheets_oauth", null);
  if (params.get("error") === "access_denied") return finish("cancelled");
  const code = params.get("code");
  if (!code || params.has("error")) return finish("failed");

  const { data, error } = await getSheetLink();
  if (data || error) return finish("changed");
  try {
    const refresh = await exchange(config, code, verifier);
    await writeStage(config, owner, "sheets_picker", refresh);
    return finish("choose");
  } catch {
    return finish("failed");
  }
}
