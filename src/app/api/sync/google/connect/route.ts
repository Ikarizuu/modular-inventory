import { NextResponse } from "next/server";
import { authorization, settingsPath, sheetsConfig } from "@/lib/sheets/client";
import { getSheetLink, sheetsOwner, writeStage } from "@/lib/sheets/connection";

export async function POST(request: Request) {
  const config = sheetsConfig();
  if (!config) return new Response("Sheets setup is incomplete.", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new Response(null, { status: 403 });
  const owner = await sheetsOwner();
  if (!owner) return new Response(null, { status: 403 });
  const { data, error } = await getSheetLink();
  if (data || error) return NextResponse.redirect(config.origin + settingsPath, 303);

  const { state, verifier, url } = authorization(config);
  await writeStage(config, owner, "sheets_picker", null);
  await writeStage(config, owner, "sheets_oauth", state + "." + verifier);
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
