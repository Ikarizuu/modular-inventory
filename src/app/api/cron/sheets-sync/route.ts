import { runSheets } from "@/lib/sheets/run";
import { authorizedCron } from "@/lib/sheets/schedule";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!authorizedCron(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    const { status } = await runSheets(null);
    return Response.json({ status }, { headers });
  } catch {
    return Response.json({ status: "failed" }, { status: 500, headers });
  }
}
