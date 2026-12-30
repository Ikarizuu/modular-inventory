import { z } from "zod";
import { sheetsConfig } from "./client";
import { sheetsOwner } from "./connection";
import { SheetError } from "./mapper";
import { runSheets } from "./run";
import { reviewSheets } from "./sync";

const preview = z.object({ version: z.string().uuid() }).strict();
const run = z.union([preview.extend({ now: z.literal(true) }), preview.extend({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  choices: z.record(z.string().regex(/^[a-f0-9-]{36}:[a-z][a-z0-9_.]{0,55}$/), z.enum(["app", "sheet"])).optional(),
})]);

export async function handleSheets(request: Request, apply: boolean) {
  const config = sheetsConfig();
  if (!config || request.headers.get("origin") !== config.origin) {
    return Response.json({ error: "Check the app URL and Google setup." }, { status: 403 });
  }
  const actor = await sheetsOwner();
  if (!actor) return Response.json({ error: "Owner access and Google Sheets are required." }, { status: 403 });
  const parsed = (apply ? run : preview).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Review the spreadsheet again." }, { status: 400 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  try {
    if (!apply) {
      const plan = await reviewSheets(actor, parsed.data.version);
      return Response.json({ review: plan.review }, { headers });
    }
    const result = await runSheets({ actor, ...parsed.data });
    return Response.json(result.status === "review" ? { review: result.review } : { ok: true }, { headers });
  } catch (error) {
    const message = error instanceof SheetError ? error.message
      : "Could not confirm the Google Sheets update. Check the connection and review again.";
    return Response.json({ error: message }, { status: 409, headers });
  }
}
