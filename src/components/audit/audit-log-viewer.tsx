"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download } from "lucide-react";
import { formatCurrency } from "@/lib/utils/currency";
import { formatTimestamp } from "@/lib/utils/dates";
import type { AuditSource } from "@/types/database";

export interface AuditLogRowView {
  id: string;
  actor_id: string | null;
  actor_name: string;
  location_id: string | null;
  location_name: string;
  action: string;
  entity_type: string;
  summary_public: string;
  qty_delta_label: string | null;
  note: string | null;
  source?: AuditSource;
  is_owner_only?: boolean;
  created_at: string;
  owner_details?: {
    before_state: Record<string, unknown> | null;
    after_state: Record<string, unknown> | null;
    money_impact: number | null;
    metadata: Record<string, unknown>;
  } | null;
}

interface AuditLogViewerProps {
  isOwner: boolean;
  currencyCode: string;
  timezone: string;
  logs: AuditLogRowView[];
  locations: Array<{ id: string; name: string }>;
  actors: Array<{ id: string; name: string }>;
}

const SOURCE_LABELS: Record<AuditSource, string> = {
  manual: "Manual",
  pos: "POS",
  eod_log: "Sales log",
  sheets_sync: "Sheets sync",
  setup: "Setup",
  system: "System",
};

function escapeCsvCell(value: string): string {
  const safe = value.replaceAll('"', '""');
  return `"${safe}"`;
}

export function AuditLogViewer({
  isOwner,
  currencyCode,
  timezone,
  logs,
  locations,
  actors,
}: AuditLogViewerProps) {
  const [selectedLocation, setSelectedLocation] = useState("all");
  const [selectedActor, setSelectedActor] = useState("all");
  const [selectedSource, setSelectedSource] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (locations.length > 1 && selectedLocation !== "all" && log.location_id !== selectedLocation) {
        return false;
      }
      if (isOwner && selectedActor !== "all" && log.actor_id !== selectedActor) {
        return false;
      }
      if (isOwner && selectedSource !== "all" && log.source !== selectedSource) {
        return false;
      }
      return true;
    });
  }, [logs, isOwner, locations.length, selectedLocation, selectedActor, selectedSource]);

  function handleExportCsv() {
    if (!isOwner) return;
    const headers = [
      "Timestamp",
      "Actor",
      "Action",
      "Summary",
      "Quantity",
      "Location",
      "Source",
      "Money impact",
      "Note",
    ];
    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...filteredLogs.map((row) =>
        [
          row.created_at,
          row.actor_name,
          row.action,
          row.summary_public,
          row.qty_delta_label ?? "",
          row.location_name,
          row.source ? SOURCE_LABELS[row.source] : "",
          row.owner_details?.money_impact !== null &&
          row.owner_details?.money_impact !== undefined
            ? String(row.owner_details.money_impact)
            : "",
          row.note ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      {(isOwner || locations.length > 1) && (
        <div className="flex flex-col gap-3 rounded-[12px] border border-border bg-surface p-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
            {locations.length > 1 ? (
              <div className="space-y-1">
                <label htmlFor="audit-location" className="block text-[12px] font-medium text-ink-muted">
                  Location
                </label>
                <select
                  id="audit-location"
                  value={selectedLocation}
                  onChange={(event) => setSelectedLocation(event.target.value)}
                  className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[13px] font-medium text-ink sm:w-auto"
                >
                  <option value="all">All locations</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {isOwner ? (
              <>
                <div className="space-y-1">
                  <label htmlFor="audit-actor" className="block text-[12px] font-medium text-ink-muted">
                    Account
                  </label>
                  <select
                    id="audit-actor"
                    value={selectedActor}
                    onChange={(event) => setSelectedActor(event.target.value)}
                    className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[13px] font-medium text-ink sm:w-auto"
                  >
                    <option value="all">All accounts</option>
                    {actors.map((actor) => (
                      <option key={actor.id} value={actor.id}>
                        {actor.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="audit-source" className="block text-[12px] font-medium text-ink-muted">
                    Source
                  </label>
                  <select
                    id="audit-source"
                    value={selectedSource}
                    onChange={(event) => setSelectedSource(event.target.value)}
                    className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[13px] font-medium text-ink sm:w-auto"
                  >
                    <option value="all">All sources</option>
                    {Object.entries(SOURCE_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
          </div>

          {isOwner && filteredLogs.length > 0 ? (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-border-strong bg-surface px-4 text-[13px] font-medium text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          ) : null}
        </div>
      )}

      {/* Empty state */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-[12px] border border-border bg-surface px-5 py-10 text-center">
          <p className="text-[14px] font-medium text-ink">No activity matches these filters.</p>
          <p className="mt-1 text-[13px] font-medium text-ink-muted">
            Stock counts, transfers, waste logs, and sales entries will appear here automatically.
          </p>
        </div>
      ) : isOwner ? (
        /* Owner full table with expandable diffs and money impact */
        <div className="overflow-hidden rounded-[12px] border border-border bg-surface">
          <div className="masked-scroll-x">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-canvas text-[12px] font-medium text-ink-muted">
                  <th className="w-10 px-3 py-3" aria-label="Expand details" />
                  <th className="px-3 py-3">Time</th>
                  <th className="px-3 py-3">Account</th>
                  <th className="px-3 py-3">Activity</th>
                  <th className="px-3 py-3">Location</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3 text-right">Change</th>
                  <th className="px-4 py-3 text-right">Money impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-[14px]">
                {filteredLogs.map((log) => {
                  const hasDetails = Boolean(
                    log.owner_details?.before_state ||
                      log.owner_details?.after_state ||
                      (log.owner_details?.metadata &&
                        Object.keys(log.owner_details.metadata).length > 0),
                  );
                  const expanded = expandedId === log.id;
                  const money = log.owner_details?.money_impact ?? null;

                  return (
                    <tr key={log.id} className="group align-top">
                      <td className="px-3 py-3">
                        {hasDetails ? (
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : log.id)}
                            aria-expanded={expanded}
                            aria-label={expanded ? "Hide change details" : "Show change details"}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-ink-muted hover:bg-mist hover:text-ink"
                          >
                            {expanded ? (
                              <ChevronDown key="open" className="icon-swap-enter h-4 w-4" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <ChevronRight key="closed" className="icon-swap-enter h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        ) : null}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-3 text-[13px] font-medium text-ink-muted">
                        {formatTimestamp(log.created_at, timezone)}
                      </td>
                      <td className="px-3 py-3 text-[13px] font-medium text-ink">
                        {log.actor_name}
                      </td>
                      <td className="px-3 py-3">
                        <div className="space-y-1">
                          <p className="font-medium text-ink">{log.summary_public}</p>
                          {log.note ? (
                            <p className="text-[12px] font-medium text-ink-muted">{log.note}</p>
                          ) : null}
                          {expanded && log.owner_details ? (
                            <div className="mt-2 grid grid-cols-1 gap-2 rounded-[6px] border border-border bg-canvas p-3 text-[12px] sm:grid-cols-2">
                              <div>
                                <p className="mb-1 font-semibold text-ink-muted">Before</p>
                                <pre className="overflow-x-auto whitespace-pre-wrap break-words font-sans text-ink">
                                  {log.owner_details.before_state
                                    ? JSON.stringify(log.owner_details.before_state, null, 2)
                                    : "None"}
                                </pre>
                              </div>
                              <div>
                                <p className="mb-1 font-semibold text-ink-muted">After</p>
                                <pre className="overflow-x-auto whitespace-pre-wrap break-words font-sans text-ink">
                                  {log.owner_details.after_state
                                    ? JSON.stringify(log.owner_details.after_state, null, 2)
                                    : "None"}
                                </pre>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[13px] font-medium text-ink-muted">
                        {log.location_name}
                      </td>
                      <td className="px-3 py-3">
                        {log.source ? (
                          <span className="inline-flex rounded-full bg-mist px-2.5 py-0.5 text-[12px] font-medium text-ink-muted">
                            {SOURCE_LABELS[log.source]}
                          </span>
                        ) : null}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-3 text-right text-[13px] font-medium text-ink">
                        {log.qty_delta_label ?? "—"}
                      </td>
                      <td
                        className={`tabular whitespace-nowrap px-4 py-3 text-right text-[13px] font-semibold ${
                          money === null
                            ? "text-ink-muted"
                            : money < 0
                              ? "text-danger"
                              : "text-accent"
                        }`}
                      >
                        {money === null ? "—" : formatCurrency(money, currencyCode)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Staff operational view: strictly no money impact, diffs, or source/config fields */
        <ul className="divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-surface">
          {filteredLogs.map((log) => (
            <li key={log.id} className="space-y-1 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[14px] font-medium text-ink">{log.summary_public}</p>
                {log.qty_delta_label ? (
                  <span className="tabular text-[13px] font-semibold text-ink">
                    {log.qty_delta_label}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-medium text-ink-muted">
                <span>{log.actor_name}</span>
                <span>{log.location_name}</span>
                <span className="tabular">{formatTimestamp(log.created_at, timezone)}</span>
              </div>
              {log.note ? (
                <p className="text-[13px] font-medium text-ink-muted">{log.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
