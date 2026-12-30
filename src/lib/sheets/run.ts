import "server-only";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Choices, SheetRun } from "@/types/sync";
import { SheetError } from "./mapper";
import { reviewSelection } from "./review";
import { reviewSheets } from "./sync";

type ManualRun = { actor: string; version: string; fingerprint?: string; choices?: Choices };

// Only the authenticated cron route can request a run without a signed-in owner.
export async function runSheets(manual: ManualRun | null) {
  const admin = createAdminClient();
  const { data: run, error } = await admin.rpc("begin_sheet_run", {
    p_actor: manual?.actor ?? null, p_version: manual?.version ?? null,
  });
  if (error) throw new SheetError("Could not start sync. Check the database setup.");
  if (!run) {
    if (!manual) return { status: "skipped" } as const;
    throw new SheetError("Sync is busy or the connection changed. Refresh and try again.");
  }

  let status: SheetRun["status"] = "failed";
  let conflicts = 0;
  let issues = 0;
  try {
    const choices = manual?.choices ?? {};
    const { review, apply } = await reviewSheets(run.actor, run.version, choices, manual ? undefined : run.revision);
    const selection = reviewSelection(review, choices);
    conflicts = selection.unresolved;
    issues = selection.issues.length;
    // Never auto-publish a new file or choose between conflicting values.
    if (!manual?.fingerprint && !selection.canAutoSync) {
      status = "review";
      return { status, review } as const;
    }
    await apply(manual?.fingerprint ?? review.fingerprint);
    status = "success";
    return { status } as const;
  } finally {
    revalidatePath("/", "layout");
    const result = await admin.from("sync_runs").update({
      status, conflicts, issues, finished_at: new Date().toISOString(),
    }).eq("id", run.id).eq("status", "running");
    if (result.error) console.error("Could not record Google Sheets sync outcome", run.id);
  }
}
