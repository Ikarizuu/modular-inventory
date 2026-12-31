import { redirect } from "next/navigation";
import { SettingsBack } from "@/components/settings/settings-back";
import { SheetPicker } from "@/components/sync/sheet-picker";
import { ItemSync } from "@/components/sync/item-sync";
import { requireOwner } from "@/lib/auth/roles";
import { sheetsConfig } from "@/lib/sheets/client";
import { getSheetLink, getSheetRuns, readStage, runLabel } from "@/lib/sheets/connection";
import { cronConfigured } from "@/lib/sheets/schedule";
import { formatTimestamp } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import { disconnectSheet, setDailySync } from "./actions";

export const metadata = { title: "Google Sheets" };

const messages = new Map([
  ["expired", "The connection request expired or could not be verified. Start again."],
  ["cancelled", "Google authorization cancelled. No spreadsheet was linked."],
  ["failed", "Could not connect to Google. Check the OAuth setup and allow file access when prompted."],
  ["changed", "The connection may have changed. Refresh before trying again."],
  ["disconnected", "Google Sheets disconnected."],
]);

export default async function SheetsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const owner = await requireOwner();
  const settings = await getBusinessSettings();
  if (!settings?.modules.sheets_sync) redirect("/settings");
  const config = sheetsConfig();
  const { data: link, error } = await getSheetLink();
  const runs = link && await getSheetRuns(link.version);
  const canSchedule = !!config && cronConfigured() && !!link?.last_synced_at;
  const pending = !link && config && await readStage(config, owner.userId, "sheets_picker");
  const { status } = await searchParams;
  const notice = !link && status && messages.get(status);

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header>
        <SettingsBack />
        <h1 className="text-2xl font-semibold tracking-tight">Google Sheets</h1>
        <p className="mt-1 text-ink-muted">Link one spreadsheet for this business. Linking leaves inventory and spreadsheet rows unchanged.</p>
      </header>
      {notice && <p role="status" className="rounded-[6px] bg-mist p-3">{notice}</p>}
      {status === "revoke" && !link && <p role="alert" className="rounded-[6px] bg-warn-soft p-3">
        The local link was removed. To finish disconnecting, remove this app from your{" "}
        <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer" className="font-medium underline">Google account connections</a>.
      </p>}
      <div className="space-y-4 rounded-[12px] border border-border bg-surface p-5">
        {error ? <p role="alert" className="text-danger">Could not check the connection. Check the database setup and refresh.</p> : link ? (
          <>
            <div>
              <h2 className="text-base font-semibold">Linked spreadsheet</h2>
              <a className="inline-block min-h-11 max-w-full break-words py-3 font-medium text-accent underline"
                target="_blank" rel="noreferrer" href={"https://docs.google.com/spreadsheets/d/" + link.spreadsheet_id + "/edit"}>
                {link.spreadsheet_title} ↗
              </a>
              <p className="tabular text-ink-muted">Linked {formatTimestamp(link.connected_at, settings.timezone)}</p>
              {link.last_synced_at && <p className="tabular text-ink-muted">Last update {formatTimestamp(link.last_synced_at, settings.timezone)}</p>}
            </div>
            {config && <ItemSync version={link.version} key={link.version + String(link.daily_enabled)}
              initialized={!!link.last_synced_at} />}
            <section className="space-y-2 border-t border-border pt-4">
              <h2 className="text-base font-semibold">Daily sync · {link.daily_enabled ? "On" : "Off"}</h2>
              <p className="text-sm text-ink-muted">Scheduled for 02:00 UTC. Spreadsheet editors can change item details and costs in the app. Conflicts or invalid rows pause the update for review.</p>
              {!link.last_synced_at ? <p className="text-sm">Publish the inventory tabs first to enable daily sync.</p>
                : !cronConfigured() && <p className="text-sm">Set <code>CRON_SECRET</code> in Vercel and redeploy to run daily sync.</p>}
              <form action={setDailySync}>
                <input type="hidden" name="version" value={link.version} />
                <input type="hidden" name="mode" value={link.daily_enabled ? "off" : "on"} />
                <button disabled={!link.daily_enabled && !canSchedule}
                  className="min-h-11 rounded-[6px] border border-border px-4 font-semibold hover:bg-mist disabled:opacity-60">
                  {link.daily_enabled ? "Turn off daily sync" : "Turn on daily sync"}
                </button>
              </form>
            </section>
            <section className="space-y-2 border-t border-border pt-4">
              <h2 className="text-base font-semibold">Recent syncs</h2>
              {runs?.error ? <p role="alert">Could not load sync history.</p> : runs?.data?.length ? (
                <ul className="divide-y divide-border text-sm">
                  {runs.data.map((run) => (
                    <li key={run.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                      <span>{run.daily_date ? "Daily" : "Manual"} · <time className="tabular text-ink-muted"
                        dateTime={run.started_at}>{formatTimestamp(run.started_at, settings.timezone)}</time></span>
                      <span className={run.status === "failed" ? "text-danger" : "font-medium"}>{runLabel(run)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-muted">No sync attempts recorded yet.</p>}
            </section>
            {status === "changed" && <p role="alert" className="text-danger">Could not confirm the change. Refresh before trying again.</p>}
            <details className="border-t border-border">
              <summary className="min-h-11 cursor-pointer pt-3 font-medium">Disconnect or change spreadsheet</summary>
              <p className="mb-3">Disconnecting removes the saved link and requests removal of Google access. The file stays in Drive. Connect again to choose another file.</p>
              <form action={disconnectSheet}>
                <input type="hidden" name="version" value={link.version} />
                <button className="min-h-11 rounded-[6px] border border-danger px-4 font-semibold text-danger hover:bg-danger-soft">Disconnect Google Sheets</button>
              </form>
            </details>
          </>
        ) : config && (
          <>
            <h2 className="text-base font-semibold">{pending ? "Choose a spreadsheet" : "Connect a Google account"}</h2>
            {pending ? <SheetPicker /> : <p>Allow access to files you select with Google Picker. Your inventory sign-in stays the same.</p>}
            <form action="/api/sync/google/connect" method="post">
              <button className={pending ? "min-h-11 font-medium text-accent hover:underline" :
                "min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong sm:w-auto"}>
                {pending ? "Connect Google again" : "Connect Google"}
              </button>
            </form>
          </>
        )}
        {!config && <div className="space-y-1">
          <h2 className="text-base font-semibold">Google setup incomplete</h2>
          <p>Configure the Google OAuth client, callback URL, Picker and server keys using the project guide in <code>docs/SETUP_GOOGLE_SHEETS.md</code>. Restart the app after changing the settings.</p>
        </div>}
      </div>
    </section>
  );
}
