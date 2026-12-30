import { createClient } from "@/lib/supabase/server";
import type { AuditSource } from "@/types/database";

export interface WriteAuditLogInput {
  actorId: string | null;
  locationId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summaryPublic: string;
  qtyDeltaLabel?: string | null;
  note?: string | null;
  source?: AuditSource;
  isOwnerOnly?: boolean;
  ownerDetails?: {
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
    moneyImpact?: number | null;
    metadata?: Record<string, unknown>;
  };
}

/**
 * Writes an immutable audit log entry.
 * Sensitive diffs and money impact are written strictly to audit_log_owner_details,
 * which staff cannot read under RLS.
 */
export async function writeAuditLog(input: WriteAuditLogInput): Promise<void> {
  const supabase = await createClient();

  const { data: auditRow, error } = await supabase
    .from("audit_logs")
    .insert({
      actor_id: input.actorId,
      location_id: input.locationId ?? null,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      summary_public: input.summaryPublic,
      qty_delta_label: input.qtyDeltaLabel ?? null,
      note: input.note ?? null,
      source: input.source ?? "manual",
      is_owner_only: input.isOwnerOnly ?? false,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (error || !auditRow?.id || !input.ownerDetails) {
    return;
  }

  await supabase.from("audit_log_owner_details").insert({
    audit_log_id: auditRow.id,
    before_state: input.ownerDetails.beforeState ?? null,
    after_state: input.ownerDetails.afterState ?? null,
    money_impact: input.ownerDetails.moneyImpact ?? null,
    metadata: input.ownerDetails.metadata ?? {},
  });
}
