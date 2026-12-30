import type { Metadata } from "next";
import {
  AuditLogViewer,
  type AuditLogRowView,
} from "@/components/audit/audit-log-viewer";
import { requireActiveUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import type {
  AuditLog,
  AuditLogOwnerDetails,
  Location,
  Profile,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Audit log",
};

export default async function AuditLogsPage() {
  const [context, settings] = await Promise.all([
    requireActiveUser(),
    getBusinessSettings(),
  ]);

  const supabase = await createClient();

  const [logsResult, locationsResult, ownerDetailsResult, profilesResult] =
    await Promise.all([
      supabase
        .from("audit_logs")
        .select(
          context.isOwner
            ? "id, actor_id, actor_name_snapshot, location_id, action, entity_type, entity_id, summary_public, qty_delta_label, note, source, is_owner_only, created_at"
            : "id, actor_id, actor_name_snapshot, location_id, action, entity_type, summary_public, qty_delta_label, note, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(150)
        .returns<Partial<AuditLog>[]>(),
      supabase
        .from("locations")
        .select("id, name, is_active")
        .order("sort_order", { ascending: true })
        .returns<Array<Pick<Location, "id" | "name" | "is_active">>>(),
      context.isOwner
        ? supabase
            .from("audit_log_owner_details")
            .select("audit_log_id, before_state, after_state, money_impact, metadata")
            .returns<Array<Omit<AuditLogOwnerDetails, "created_at">>>()
        : Promise.resolve({ data: null }),
      context.isOwner
        ? supabase
            .from("profiles")
            .select("user_id, full_name")
            .returns<Array<Pick<Profile, "user_id" | "full_name">>>()
        : Promise.resolve({ data: null }),
    ]);

  const locations = (locationsResult.data ?? []).map(({ id, name, is_active }) => ({
    id, name: is_active ? name : name + " (archived)",
  }));
  const locationMap = new Map(locations.map((loc) => [loc.id, loc.name]));

  const actorMap = new Map<string, string>();
  if (context.isOwner) {
    for (const profile of profilesResult.data ?? []) {
      actorMap.set(profile.user_id, profile.full_name);
    }
  } else {
    actorMap.set(context.userId, context.profile.full_name);
  }

  const ownerDetailMap = new Map<string, Omit<AuditLogOwnerDetails, "created_at">>();
  if (context.isOwner) {
    for (const detail of ownerDetailsResult.data ?? []) {
      ownerDetailMap.set(detail.audit_log_id, detail);
    }
  }

  const formattedLogs: AuditLogRowView[] = (logsResult.data ?? []).map((log) => {
    const id = log.id ?? "";
    const detail = context.isOwner ? ownerDetailMap.get(id) ?? null : null;

    return {
      id,
      actor_id: log.actor_id ?? null,
      actor_name: log.actor_name_snapshot ??
        (log.actor_id ? actorMap.get(log.actor_id) ?? "Team member" : "System"),
      location_id: log.location_id ?? null,
      location_name: log.location_id
        ? (locationMap.get(log.location_id) ?? "Unavailable location")
        : "All locations",
      action: log.action ?? "",
      entity_type: log.entity_type ?? "",
      summary_public: log.summary_public ?? "",
      qty_delta_label: log.qty_delta_label ?? null,
      note: log.note ?? null,
      ...(context.isOwner
        ? {
            source: log.source,
            is_owner_only: log.is_owner_only,
            owner_details: detail
              ? {
                  before_state: detail.before_state,
                  after_state: detail.after_state,
                  money_impact: detail.money_impact,
                  metadata: detail.metadata,
                }
              : null,
          }
        : {}),
      created_at: log.created_at ?? new Date().toISOString(),
    };
  });

  const actors = context.isOwner
    ? Array.from(actorMap.entries()).map(([id, name]) => ({ id, name }))
    : [];

  return (
    <div className="space-y-6">
      <header className="space-y-1 border-b border-border pb-4">
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          Audit log
        </h1>
        <p className="text-[14px] text-ink-muted">
          {context.isOwner
            ? "Full history across all locations, including before and after changes, action sources, and money impact."
            : "Operational record of stock counts, restocks, transfers, waste, and sales entries in your assigned locations."}
        </p>
      </header>

      <AuditLogViewer
        isOwner={context.isOwner}
        currencyCode={settings?.currency_code ?? "USD"}
        timezone={settings?.timezone ?? "UTC"}
        logs={formattedLogs}
        locations={locations}
        actors={actors}
      />
    </div>
  );
}
