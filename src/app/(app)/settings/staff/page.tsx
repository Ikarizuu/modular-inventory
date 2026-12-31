import type { Metadata } from "next";
import { SettingsBack } from "@/components/settings/settings-back";
import { StaffManager, type StaffAccountRow } from "@/components/settings/staff-manager";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import type { Location, Profile } from "@/types/database";

export const metadata: Metadata = {
  title: "Staff accounts",
};

export default async function StaffSettingsPage() {
  await requireOwner();
  const supabase = await createClient();

  const [profilesResult, assignmentsResult, locationsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, email, full_name, role, is_active")
      .order("role", { ascending: true })
      .order("created_at", { ascending: true })
      .returns<Array<Pick<Profile, "user_id" | "email" | "full_name" | "role" | "is_active">>>(),
    supabase.from("profile_locations").select("user_id, location_id"),
    supabase
      .from("locations")
      .select("id, name, is_active")
      .order("sort_order", { ascending: true })
      .returns<Array<Pick<Location, "id" | "name" | "is_active">>>(),
  ]);

  const assignmentMap = new Map<string, string[]>();
  for (const row of assignmentsResult.data ?? []) {
    const existing = assignmentMap.get(row.user_id) ?? [];
    existing.push(row.location_id);
    assignmentMap.set(row.user_id, existing);
  }

  const initialAccounts: StaffAccountRow[] = (profilesResult.data ?? []).map(
    (profile) => ({
      ...profile,
      location_ids: assignmentMap.get(profile.user_id) ?? [],
    }),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1 border-b border-border pb-4">
        <SettingsBack />
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          Staff accounts
        </h1>
        <p className="text-[14px] text-ink-muted">
          Create logins, assign locations, and deactivate accounts immediately when access is no longer needed.
        </p>
      </header>

      <StaffManager
        initialAccounts={initialAccounts}
        locations={locationsResult.data ?? []}
      />
    </div>
  );
}
