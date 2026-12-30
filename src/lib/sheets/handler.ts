import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sheetsConfig } from "./client";
import { sheetsOwner } from "./connection";
import { SheetError } from "./mapper";
import { reviewSheets } from "./sync";

const input = z.object({
  version: z.string().uuid(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  choices: z.record(z.string().regex(/^[a-f0-9-]{36}:[a-z][a-z0-9_.]{0,55}$/), z.enum(["app", "sheet"])).optional(),
}).strict();

export async function handleSheets(request: Request, apply: boolean) {
  const config = sheetsConfig();
  if (!config || request.headers.get("origin") !== config.origin) {
    return Response.json({ error: "Check the app URL and Google setup." }, { status: 403 });
  }
  const actor = await sheetsOwner();
  if (!actor) return Response.json({ error: "Owner access and Google Sheets are required." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success || apply !== Boolean(parsed.data.fingerprint) || (!apply && parsed.data.choices)) {
    return Response.json({ error: "Review the spreadsheet again." }, { status: 400 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const plan = await reviewSheets(actor, parsed.data.version, parsed.data.choices);
    if (!parsed.data.fingerprint) return Response.json({ review: plan.review }, { headers });
    try {
      await plan.apply(parsed.data.fingerprint);
    } finally {
      revalidatePath("/", "layout");
    }
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    const message = error instanceof SheetError ? error.message
      : "Could not confirm the Google Sheets update. Check the connection and review again.";
    return Response.json({ error: message }, { status: 409, headers });
  }
}
