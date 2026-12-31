"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  UserPlus,
} from "lucide-react";
import type { Location, UserRole } from "@/types/database";

export interface StaffAccountRow {
  user_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  location_ids: string[];
}

interface StaffManagerProps {
  initialAccounts: StaffAccountRow[];
  locations: Array<Pick<Location, "id" | "name" | "is_active">>;
}

export function StaffManager({
  initialAccounts,
  locations: allLocations,
}: StaffManagerProps) {
  const locations = allLocations.filter((location) => location.is_active);
  const router = useRouter();
  const [accounts, setAccounts] = useState<StaffAccountRow[]>(initialAccounts);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>(() =>
    locations.map((loc) => loc.id),
  );
  const [creating, setCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const locationNameById = new Map(allLocations.map((loc) => [
    loc.id, loc.is_active ? loc.name : loc.name + " (archived)",
  ]));

  function toggleLocation(locationId: string) {
    setSelectedLocationIds((prev) =>
      prev.includes(locationId)
        ? prev.filter((id) => id !== locationId)
        : [...prev, locationId],
    );
  }

  async function handleCreateStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;

    setErrorMessage(null);
    setNoticeMessage(null);

    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setErrorMessage(
        "Enter a full name, valid email, and a password of at least 8 characters.",
      );
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          locationIds: selectedLocationIds,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        account?: StaffAccountRow;
      };

      if (!response.ok || !payload.account) {
        setErrorMessage(payload.error ?? "Could not create staff account.");
        return;
      }

      setAccounts((prev) => [...prev, payload.account!]);
      setFullName("");
      setEmail("");
      setPassword("");
      setShowPassword(false);
      setNoticeMessage(`Staff account created for ${payload.account.full_name}.`);
      router.refresh();
    } catch {
      setErrorMessage("Network error while creating staff account.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(account: StaffAccountRow) {
    if (account.role === "owner" || togglingId) return;

    setErrorMessage(null);
    setNoticeMessage(null);
    setTogglingId(account.user_id);

    const nextActive = !account.is_active;

    try {
      const response = await fetch("/api/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: account.user_id,
          isActive: nextActive,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setErrorMessage(payload.error ?? "Could not update account status.");
        return;
      }

      setAccounts((prev) =>
        prev.map((row) =>
          row.user_id === account.user_id ? { ...row, is_active: nextActive } : row,
        ),
      );
      setNoticeMessage(
        nextActive
          ? `${account.full_name} reactivated.`
          : `${account.full_name} deactivated.`,
      );
      router.refresh();
    } catch {
      setErrorMessage("Network error while updating account status.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/25 bg-danger-soft px-3.5 py-3 text-[13px] font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {noticeMessage ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[8px] border border-accent/25 bg-accent-soft px-3.5 py-3 text-[13px] font-medium text-accent"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{noticeMessage}</span>
        </div>
      ) : null}

      {/* Create staff account form */}
      <section className="rounded-[12px] border border-border bg-surface p-5 sm:p-6">
        <div className="mb-4 space-y-1">
          <h2 className="text-[16px] font-semibold text-ink">Create staff account</h2>
          <p className="text-[14px] text-ink-muted">
            Public signup is disabled. Create a personal login for each employee so audit logs record who made every change.
          </p>
        </div>

        <form onSubmit={handleCreateStaff} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="staff-name" className="block text-[13px] font-medium text-ink">
                Full name
              </label>
              <input
                id="staff-name"
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Employee name"
                maxLength={100}
                disabled={creating}
                className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted/75 disabled:bg-mist"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="staff-email" className="block text-[13px] font-medium text-ink">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="staff@business.com"
                disabled={creating}
                className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted/75 disabled:bg-mist"
              />
            </div>
          </div>

          <div className="max-w-md space-y-1.5">
            <label htmlFor="staff-password" className="block text-[13px] font-medium text-ink">
              Temporary password
            </label>
            <div className="relative">
              <input
                id="staff-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                minLength={8}
                disabled={creating}
                className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface pl-3 pr-12 text-[14px] text-ink placeholder:text-ink-muted/75 disabled:bg-mist"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex w-[44px] items-center justify-center rounded-r-[6px] text-ink-muted hover:text-ink"
              >
                {showPassword ? (
                  <EyeOff key="eye-off" className="icon-swap-enter h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye key="eye" className="icon-swap-enter h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {locations.length > 0 ? (
            <div className="space-y-2">
              <span className="block text-[13px] font-medium text-ink">
                Assigned locations
              </span>
              <div className="flex flex-wrap gap-2">
                {locations.map((loc) => {
                  const checked = selectedLocationIds.includes(loc.id);
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleLocation(loc.id)}
                      className={`inline-flex min-h-[40px] items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        checked
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-border-strong bg-surface text-ink-muted hover:bg-mist hover:text-ink"
                      }`}
                    >
                      {loc.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={creating}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-accent px-5 text-[14px] font-medium text-accent-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] enabled:hover:bg-accent-strong disabled:opacity-55"
          >
            {creating ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                <span>Creating account</span>
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Create staff account</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Accounts list */}
      <section className="overflow-hidden rounded-[12px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-[16px] font-semibold text-ink">
            Accounts ({accounts.length})
          </h2>
        </div>

        <ul className="divide-y divide-border">
          {accounts.map((account) => {
            const isOwnerRow = account.role === "owner";
            const busy = togglingId === account.user_id;
            return (
              <li
                key={account.user_id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-ink">
                      {account.full_name}
                    </span>
                    <span className="rounded-full bg-mist px-2.5 py-0.5 text-[12px] font-medium text-ink-muted">
                      {isOwnerRow ? "Owner" : "Staff"}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                        account.is_active
                          ? "bg-accent-soft text-accent"
                          : "bg-danger-soft text-danger"
                      }`}
                    >
                      {account.is_active ? "Active" : "Deactivated"}
                    </span>
                  </div>
                  <p className="truncate text-[13px] font-medium text-ink-muted">
                    {account.email}
                  </p>
                  {!isOwnerRow ? (
                    <p className="text-[12px] font-medium text-ink-muted">
                      Locations:{" "}
                      {account.location_ids.length > 0
                        ? account.location_ids
                            .map((id) => locationNameById.get(id) ?? "Unknown")
                            .join(", ")
                        : "None assigned"}
                    </p>
                  ) : null}
                </div>

                {!isOwnerRow ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleActive(account)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border px-4 text-[13px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] disabled:opacity-50 ${
                      account.is_active
                        ? "border-danger/30 bg-surface text-danger hover:bg-danger-soft"
                        : "border-accent/30 bg-surface text-accent hover:bg-accent-soft"
                    }`}
                  >
                    {busy
                      ? "Updating"
                      : account.is_active
                        ? "Deactivate"
                        : "Reactivate"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
