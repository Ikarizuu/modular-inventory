"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { completeBusinessSetup } from "@/app/setup/actions";
import {
  CURRENCY_OPTIONS,
  MODULE_DEFINITIONS,
  TEMPLATE_DEFINITIONS,
  TIMEZONE_OPTIONS,
  getTemplateModules,
  toggleModuleFlag,
} from "@/modules/registry";
import type { LocationType } from "@/types/database";
import type { ModuleFlags, ModuleKey, TemplateKey } from "@/types/modules";

interface SetupWizardProps {
  initialBusinessName: string;
  initialCurrencyCode: string;
  initialTimezone: string;
  initialTemplateKey: TemplateKey;
  initialModules: ModuleFlags;
  initialLocations: Array<{ name: string; locationType: LocationType }>;
}

interface DraftLocation {
  id: string;
  name: string;
  locationType: LocationType;
}

const STEPS = [
  { id: 1, label: "Business" },
  { id: 2, label: "Locations" },
  { id: 3, label: "Modules" },
  { id: 4, label: "Review" },
] as const;

const LOCATION_TYPES: Array<{ value: LocationType; label: string }> = [
  { value: "storage", label: "Storage" },
  { value: "branch", label: "Branch" },
  { value: "mobile", label: "Mobile unit" },
  { value: "other", label: "Other" },
];

const SAVE_STAGES = [
  "Saving business profile",
  "Creating locations",
  "Enabling selected modules",
] as const;

function makeId(seed: number): string {
  return `loc-${seed}-${Date.now()}`;
}

export function SetupWizard({
  initialBusinessName,
  initialCurrencyCode,
  initialTimezone,
  initialTemplateKey,
  initialModules,
  initialLocations,
}: SetupWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState<number>(1);
  const [businessName, setBusinessName] = useState(
    initialBusinessName === "My Business" ? "" : initialBusinessName,
  );
  const [currencyCode, setCurrencyCode] = useState(initialCurrencyCode || "PHP");
  const [timezone, setTimezone] = useState(initialTimezone || "Asia/Manila");
  const [templateKey, setTemplateKey] = useState<TemplateKey>(initialTemplateKey);
  const [modules, setModules] = useState<ModuleFlags>(initialModules);
  const [locations, setLocations] = useState<DraftLocation[]>(() =>
    initialLocations.length > 0
      ? initialLocations.map((loc, idx) => ({
          id: `init-${idx}`,
          name: loc.name,
          locationType: loc.locationType,
        }))
      : [
          { id: "default-1", name: "Main storage", locationType: "storage" },
          { id: "default-2", name: "Branch 1", locationType: "branch" },
        ],
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveStageIndex, setSaveStageIndex] = useState(0);

  const enabledModules = MODULE_DEFINITIONS.filter((m) => modules[m.key]);

  function validateStep(targetStep: number): boolean {
    setErrorMessage(null);
    if (targetStep === 1) {
      if (!businessName.trim()) {
        setErrorMessage("Enter your business name to continue.");
        return false;
      }
    }
    if (targetStep === 2) {
      const cleaned = locations.map((l) => l.name.trim());
      if (cleaned.length === 0 || cleaned.some((n) => n.length === 0)) {
        setErrorMessage("Give every location a name, or remove blank rows.");
        return false;
      }
      const lower = cleaned.map((n) => n.toLowerCase());
      if (new Set(lower).size !== lower.length) {
        setErrorMessage("Each location needs a unique name.");
        return false;
      }
    }
    return true;
  }

  function handleNext() {
    if (!validateStep(step)) return;
    setStep((prev) => Math.min(4, prev + 1));
  }

  function handleBack() {
    setErrorMessage(null);
    setStep((prev) => Math.max(1, prev - 1));
  }

  function handleSelectTemplate(nextTemplate: TemplateKey) {
    setTemplateKey(nextTemplate);
    setModules(getTemplateModules(nextTemplate));
  }

  function handleToggleModule(key: ModuleKey) {
    setTemplateKey("custom");
    setModules((prev) => toggleModuleFlag(prev, key, !prev[key]));
  }

  function handleAddLocation() {
    setLocations((prev) => [
      ...prev,
      {
        id: makeId(prev.length + 1),
        name: "",
        locationType: "branch",
      },
    ]);
  }

  function handleUpdateLocation(
    id: string,
    patch: Partial<Pick<DraftLocation, "name" | "locationType">>,
  ) {
    setLocations((prev) =>
      prev.map((loc) => (loc.id === id ? { ...loc, ...patch } : loc)),
    );
  }

  function handleRemoveLocation(id: string) {
    setLocations((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  }

  async function handleFinish() {
    if (!validateStep(1) || !validateStep(2) || saving) return;

    setSaving(true);
    setErrorMessage(null);
    setSaveStageIndex(0);

    const startedAt = Date.now();

    const stageTimer1 = window.setTimeout(() => setSaveStageIndex(1), 350);
    const stageTimer2 = window.setTimeout(() => setSaveStageIndex(2), 700);

    try {
      const result = await completeBusinessSetup({
        businessName: businessName.trim(),
        currencyCode,
        timezone,
        templateKey,
        modules,
        locations: locations.map((loc) => ({
          name: loc.name.trim(),
          locationType: loc.locationType,
        })),
      });

      const elapsed = Date.now() - startedAt;
      const minReadableMs = 950;
      if (elapsed < minReadableMs) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, minReadableMs - elapsed),
        );
      }

      if (!result.ok) {
        setErrorMessage(result.error ?? "Setup could not be saved.");
        setSaving(false);
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("Could not save setup. Check your connection and try again.");
      setSaving(false);
    } finally {
      window.clearTimeout(stageTimer1);
      window.clearTimeout(stageTimer2);
    }
  }

  return (
    <div className="space-y-6">
      <nav
        aria-label="Setup steps"
        className="masked-scroll-x flex items-center gap-2 pb-1"
      >
        {STEPS.map((item) => {
          const isCurrent = item.id === step;
          const isComplete = item.id < step;
          return (
            <button
              key={item.id}
              type="button"
              disabled={saving || item.id > step}
              onClick={() => {
                if (item.id <= step) {
                  setErrorMessage(null);
                  setStep(item.id);
                }
              }}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCurrent
                  ? "border-accent bg-accent-soft text-accent"
                  : isComplete
                    ? "border-border-strong bg-surface text-ink hover:bg-mist"
                    : "border-border bg-surface text-ink-muted opacity-70"
              }`}
            >
              <span className="tabular inline-flex h-5 w-5 items-center justify-center rounded-full bg-mist text-[12px] font-semibold text-ink">
                {isComplete ? (
                  <Check key="done" className="icon-swap-enter h-3.5 w-3.5 text-accent" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  item.id
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/25 bg-danger-soft px-3.5 py-3 text-[13px] font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <section className="rounded-[12px] border border-border bg-surface p-5 sm:p-6">
        {step === 1 ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-[16px] font-semibold text-ink">Business profile</h2>
              <p className="text-[14px] text-ink-muted">
                These defaults apply across reports, inventory counts, and profit totals. You can change them later in Settings.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="setup-business-name" className="block text-[13px] font-medium text-ink">
                  Business name
                </label>
                <input
                  id="setup-business-name"
                  type="text"
                  value={businessName}
                  onChange={(event) => setBusinessName(event.target.value)}
                  placeholder="Enter your business name"
                  maxLength={100}
                  className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted/75"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="setup-currency" className="block text-[13px] font-medium text-ink">
                    Currency
                  </label>
                  <select
                    id="setup-currency"
                    value={currencyCode}
                    onChange={(event) => setCurrencyCode(event.target.value)}
                    className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink"
                  >
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency.code} value={currency.code}>
                        {currency.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="setup-timezone" className="block text-[13px] font-medium text-ink">
                    Timezone
                  </label>
                  <select
                    id="setup-timezone"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                    className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-[16px] font-semibold text-ink">Locations and branches</h2>
              <p className="text-[14px] text-ink-muted">
                Add every place where stock is stored or sold so staff can run counts and transfers accurately.
              </p>
            </div>

            <div className="space-y-3">
              {locations.map((loc, index) => (
                <div
                  key={loc.id}
                  className="grid grid-cols-1 gap-3 rounded-[8px] border border-border bg-canvas p-3 sm:grid-cols-[1fr_180px_44px] sm:items-end"
                >
                  <div className="space-y-1">
                    <label
                      htmlFor={`loc-name-${loc.id}`}
                      className="block text-[12px] font-medium text-ink-muted"
                    >
                      Location {index + 1} name
                    </label>
                    <input
                      id={`loc-name-${loc.id}`}
                      type="text"
                      value={loc.name}
                      onChange={(event) =>
                        handleUpdateLocation(loc.id, { name: event.target.value })
                      }
                      placeholder="e.g., Main storage"
                      maxLength={80}
                      className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted/75"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`loc-type-${loc.id}`}
                      className="block text-[12px] font-medium text-ink-muted"
                    >
                      Type
                    </label>
                    <select
                      id={`loc-type-${loc.id}`}
                      value={loc.locationType}
                      onChange={(event) =>
                        handleUpdateLocation(loc.id, {
                          locationType: event.target.value as LocationType,
                        })
                      }
                      className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink"
                    >
                      {LOCATION_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveLocation(loc.id)}
                    disabled={locations.length <= 1}
                    aria-label={`Remove location ${index + 1}`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-border text-ink-muted transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-danger/30 hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 sm:w-[44px]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddLocation}
              disabled={locations.length >= 20}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-border-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Add location</span>
            </button>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-[16px] font-semibold text-ink">Starter template and modules</h2>
              <p className="text-[14px] text-ink-muted">
                Start with a template or toggle individual modules. Disabled modules stay hidden from navigation and the dashboard.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {TEMPLATE_DEFINITIONS.map((template) => {
                const selected = templateKey === template.key;
                return (
                  <button
                    key={template.key}
                    type="button"
                    onClick={() => handleSelectTemplate(template.key)}
                    className={`flex min-h-[44px] flex-col items-start gap-1 rounded-[8px] border p-3.5 text-left transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      selected
                        ? "border-accent bg-accent-soft"
                        : "border-border bg-canvas hover:bg-mist"
                    }`}
                  >
                    <span className="text-[14px] font-semibold text-ink">{template.label}</span>
                    <span className="text-[12px] font-medium text-ink-muted">
                      {template.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="divide-y divide-border rounded-[8px] border border-border">
              {MODULE_DEFINITIONS.map((mod) => {
                const enabled = modules[mod.key];
                return (
                  <button
                    key={mod.key}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => handleToggleModule(mod.key)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 bg-surface px-4 py-3 text-left transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] first:rounded-t-[7px] last:rounded-b-[7px] hover:bg-mist"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium text-ink">{mod.label}</span>
                        {mod.ownerOnly ? (
                          <span className="rounded-full bg-mist px-2 py-0.5 text-[12px] font-medium text-ink-muted">
                            Owner only
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[13px] font-medium text-ink-muted">{mod.description}</p>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        enabled
                          ? "border-accent bg-accent"
                          : "border-border-strong bg-mist"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-surface transition-transform duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          enabled ? "translate-x-[22px]" : "translate-x-[3px]"
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-[16px] font-semibold text-ink">Review setup</h2>
              <p className="text-[14px] text-ink-muted">
                Confirm your starting configuration. You can update locations, modules, and staff accounts anytime in Settings.
              </p>
            </div>

            <dl className="divide-y divide-border rounded-[8px] border border-border bg-canvas">
              <div className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                <dt className="text-[13px] font-medium text-ink-muted">Business name</dt>
                <dd className="text-[14px] font-semibold text-ink">{businessName.trim()}</dd>
              </div>
              <div className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                <dt className="text-[13px] font-medium text-ink-muted">Currency and timezone</dt>
                <dd className="tabular text-[14px] font-medium text-ink">
                  {currencyCode}, {timezone}
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                <dt className="text-[13px] font-medium text-ink-muted">
                  Locations ({locations.length})
                </dt>
                <dd className="flex flex-wrap gap-2">
                  {locations.map((loc) => (
                    <span
                      key={loc.id}
                      className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[12px] font-medium text-ink"
                    >
                      {loc.name.trim()}
                    </span>
                  ))}
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                <dt className="text-[13px] font-medium text-ink-muted">
                  Enabled modules ({enabledModules.length})
                </dt>
                <dd className="flex flex-wrap gap-2">
                  {enabledModules.length > 0 ? (
                    enabledModules.map((mod) => (
                      <span
                        key={mod.key}
                        className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-medium text-accent"
                      >
                        {mod.label}
                      </span>
                    ))
                  ) : (
                    <span className="text-[13px] font-medium text-ink-muted">
                      Core stock tracking only
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {saving ? (
              <div
                aria-live="polite"
                className="flex items-center gap-3 rounded-[8px] border border-accent/25 bg-accent-soft px-4 py-3 text-[13px] font-medium text-accent"
              >
                <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
                <span>{SAVE_STAGES[saveStageIndex] ?? SAVE_STAGES[0]}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleBack}
          disabled={step === 1 || saving}
          className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-strong bg-surface px-5 text-[14px] font-medium text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist disabled:cursor-not-allowed disabled:opacity-45"
        >
          Back
        </button>

        {step < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-accent-gradient px-6 text-[14px] font-medium text-accent-ink transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-92"
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinish}
            disabled={saving}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-accent-gradient px-6 text-[14px] font-medium text-accent-ink transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                <span>Saving setup</span>
              </>
            ) : (
              <span>Finish setup</span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
