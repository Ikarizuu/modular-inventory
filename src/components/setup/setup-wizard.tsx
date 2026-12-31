"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle, ArrowLeft, ArrowRight, Banknote, Check, ChevronDown, ClipboardCheck,
  Globe2, Info, LoaderCircle, LogOut, MapPin, Pencil, Plus, SlidersHorizontal,
  Store, Trash2, Utensils, type LucideIcon,
} from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { Appearance } from "@/components/layout/appearance";
import { StockIllustration } from "./stock-illustration";
import { completeBusinessSetup } from "@/app/setup/actions";
import {
  CURRENCY_OPTIONS, MODULE_DEFINITIONS, TEMPLATE_DEFINITIONS, TIMEZONE_OPTIONS,
  getTemplateModules, toggleModuleFlag,
} from "@/modules/registry";
import type { LocationType } from "@/types/database";
import type { ModuleFlags, ModuleKey, TemplateKey } from "@/types/modules";
import styles from "./setup.module.css";

interface SetupWizardProps {
  ownerName: string;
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
  {
    label: "Business", detail: "Name, currency and time zone", title: "Set up your business",
    description: "Choose the name and regional settings for your inventory and reports.",
  },
  {
    label: "Locations", detail: "Where you store and sell stock", title: "Add your locations",
    description: "Keep one location for a single shop, or add each place you count stock separately.",
  },
  {
    label: "Modules", detail: "Tools for your business", title: "Choose your tools",
    description: "Stock tracking is always included. Pick a starting point and adjust the modules you need.",
  },
  {
    label: "Review", detail: "Check your setup", title: "Review your setup",
    description: "Check your details before opening your dashboard.",
  },
] as const;

const LOCATION_TYPES = {
  storage: "Storage", branch: "Branch", mobile: "Mobile unit", other: "Other",
} satisfies Record<LocationType, string>;

const TEMPLATE_ICONS = { food_beverage: Utensils, simple_retail: Store, custom: SlidersHorizontal };

function SetupSteps({ step, goTo, busy }: {
  step: number; goTo: (index: number) => void; busy: boolean;
}) {
  return (
    <aside className={styles.rail}>
      <div className={styles.brand}>
        <svg width="34" height="36" viewBox="0 0 34 36" fill="currentColor" aria-hidden="true">
          <path d="M17 1 33 9.5 17 18 1 9.5Z" />
          <path d="M1 14 17 22.5 33 14v6L17 28.5 1 20Z" opacity=".8" />
          <path d="m1 24 16 8.5L33 24v3L17 35.5 1 27Z" />
        </svg>
        StockLedger
      </div>
      <nav aria-label="Setup steps">
        <ol className={styles.steps}>
          {STEPS.map(({ label, detail }, index) => (
            <li key={label} data-state={index < step ? "complete" : index === step ? "active" : "upcoming"}>
              <button
                type="button"
                aria-current={step === index ? "step" : undefined}
                disabled={busy || index >= step}
                onClick={() => goTo(index)}
              >
                <span className={styles.marker} aria-hidden="true">
                  {index < step ? <Check size={18} /> : index + 1}
                </span>
                <span>{label}<small>{detail}</small></span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className={styles.illustration} aria-hidden="true"><StockIllustration /></div>
    </aside>
  );
}

function BusinessSelect({ id, label, icon: Icon, value, options, onChange }: {
  id: string; label: string; icon: LucideIcon; value: string;
  options: readonly { value: string; label: string }[]; onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className={styles.field}>
      {label}
      <span className={styles.control}>
        <Icon size={20} />
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <ChevronDown size={18} />
      </span>
    </label>
  );
}

function ModulePicker({ template, modules, choose, toggle }: {
  template: TemplateKey; modules: ModuleFlags;
  choose: (template: TemplateKey) => void; toggle: (key: ModuleKey) => void;
}) {
  const count = MODULE_DEFINITIONS.filter((mod) => modules[mod.key]).length;
  const list = useRef<HTMLDetailsElement>(null);
  return (
    <>
      <div role="group" aria-label="Starting template" className={styles.templates}>
        {TEMPLATE_DEFINITIONS.map(({ key, label, description }) => {
          const Icon = TEMPLATE_ICONS[key];
          return (
            <button key={key} type="button" aria-pressed={key === template}
              onClick={() => {
                choose(key);
                if (list.current && key === "custom") {
                  list.current.open = true;
                  list.current.querySelector("summary")?.focus();
                }
              }} className={styles.template}>
              <Icon size={21} />
              <span>{label}</span>
              <small>{key === "custom" ? "Choose individual tools from the module list below." : description}</small>
              {key === template && <Check size={19} className={styles.selected} />}
            </button>
          );
        })}
      </div>
      <details ref={list} className={styles.modules}>
        <summary>
          Customize modules
          <span aria-live="polite">{count} enabled</span>
          <ChevronDown size={18} />
        </summary>
        {MODULE_DEFINITIONS.map((mod) => (
          <button
            key={mod.key} type="button" role="switch" aria-checked={modules[mod.key]}
            aria-labelledby={mod.key} aria-describedby={mod.key + "-description"}
            className={styles.module} onClick={() => toggle(mod.key)}
          >
            <span>
              <span id={mod.key}>
                {mod.label}
                {mod.ownerOnly && <span className={styles.ownerOnly}>Owner only</span>}
              </span>
              <small id={mod.key + "-description"}>
                {mod.description}{mod.key === "prep_batches" && " Requires recipes."}
              </small>
            </span>
            <span aria-hidden="true" className={styles.switch} />
          </button>
        ))}
      </details>
    </>
  );
}

export function SetupWizard({
  ownerName, initialBusinessName, initialCurrencyCode, initialTimezone,
  initialTemplateKey, initialModules, initialLocations,
}: SetupWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [businessName, setBusinessName] = useState(
    initialBusinessName === "My Business" ? "" : initialBusinessName,
  );
  const [currencyCode, setCurrencyCode] = useState(initialCurrencyCode || "PHP");
  const [timezone, setTimezone] = useState(initialTimezone || "Asia/Manila");
  const [templateKey, setTemplateKey] = useState(initialTemplateKey);
  const [modules, setModules] = useState(initialModules);
  const [locations, setLocations] = useState<DraftLocation[]>(() =>
    initialLocations.length
      ? initialLocations.map((loc, index) => ({ ...loc, id: "existing-" + index }))
      : [
          { id: "storage", name: "Main storage", locationType: "storage" },
          { id: "branch", name: "Branch 1", locationType: "branch" },
        ],
  );
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, setPending] = useState<"save" | "exit" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const locationId = useRef(0);
  const focusLocation = useRef<string | null>(null);
  const current = STEPS[step]!;
  const final = step === STEPS.length - 1;
  const busy = pending !== null;

  useEffect(() => {
    if (focusLocation.current) {
      document.getElementById(focusLocation.current)?.focus();
      focusLocation.current = null;
    }
  }, [locations]);

  function goTo(index: number, fromReview = false) {
    setError(null);
    setEditing(fromReview);
    setStep(index);
    window.requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }

  function invalid(field: string, message: string) {
    setError({ field, message });
    document.getElementById(field)?.focus();
  }

  function updateLocation(id: string, patch: Partial<Pick<DraftLocation, "name" | "locationType">>) {
    setLocations((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 0 && !businessName.trim()) {
      return invalid("setup-business-name", "Enter a business name to continue.");
    }
    if (step === 1) {
      const used = new Set<string>();
      for (const location of locations) {
        const name = location.name.trim().toLowerCase();
        const field = "loc-name-" + location.id;
        if (!name) return invalid(field, "Give this location a name or remove it.");
        if (used.has(name)) return invalid(field, "Use a different name for each location.");
        used.add(name);
      }
    }
    if (!final) return goTo(editing ? STEPS.length - 1 : step + 1);

    setPending("save");
    setError(null);
    try {
      const result = await completeBusinessSetup({
        businessName: businessName.trim(), currencyCode, timezone, templateKey, modules,
        locations: locations.map(({ name, locationType }) => ({ name: name.trim(), locationType })),
      });
      if (!result.ok) {
        setError({ message: result.error ?? "Setup could not be saved. Try again." });
        setPending(null);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError({ message: "Could not save setup. Check your connection and try again." });
      setPending(null);
    }
  }

  async function exit() {
    setPending("exit");
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch {
      setError({ message: "Could not sign out. Check your connection and try again." });
      setPending(null);
    }
  }

  return (
    <main className={styles.setup}>
      <SetupSteps step={step} goTo={goTo} busy={busy} />
      <div className={styles.workspace}>
        <header className={styles.account}>
          <Appearance />
          <span className={styles.avatar} aria-hidden="true">
            {ownerName.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("")}
          </span>
          <span className={styles.name}>{ownerName}</span>
          <button type="button" className={styles.exit} onClick={exit} disabled={busy} aria-label={`Sign out as ${ownerName}`}>
            {pending === "exit" ? <LoaderCircle className="animate-spin" size={18} /> : <LogOut size={18} />}
            <span>Sign out</span>
          </button>
        </header>

        <form className={styles.form} onSubmit={submit} noValidate aria-busy={busy}>
          <div className={styles.intro}>
            <h1 ref={heading} tabIndex={-1}>{current.title}</h1>
            <p>{current.description}</p>
          </div>

          {step === 0 && (
            <div className={styles.profile}>
              <label htmlFor="setup-business-name" className={styles.field}>
                Business name
                <span className={styles.control}>
                  <Store size={20} />
                  <input id="setup-business-name" autoComplete="organization"
                    required maxLength={100} value={businessName} placeholder="e.g. Luna Coffee Co."
                    aria-invalid={error?.field === "setup-business-name"}
                    aria-describedby={error?.field === "setup-business-name" ? "name-error" : undefined}
                    onChange={(event) => { setBusinessName(event.target.value); setError(null); }} />
                </span>
                {error?.field === "setup-business-name" && (
                  <span role="alert" id="name-error" className={styles.error}>{error.message}</span>
                )}
              </label>
              <BusinessSelect id="setup-currency" label="Currency" icon={Banknote}
                value={currencyCode} onChange={setCurrencyCode}
                options={CURRENCY_OPTIONS.map(({ code, label }) => ({ value: code, label }))} />
              <BusinessSelect id="setup-timezone" label="Time zone" icon={Globe2}
                value={timezone} onChange={setTimezone} options={TIMEZONE_OPTIONS} />
            </div>
          )}

          {step === 1 && (
            <div className={styles.locations}>
              {initialLocations.length > 0 && (
                <p className={styles.note}><Info size={16} /> Manage existing locations in Settings.</p>
              )}
              {locations.map((loc, index) => {
                const field = "loc-name-" + loc.id;
                const existing = index < initialLocations.length;
                return (
                  <div className={styles.location} key={loc.id}>
                    <label className={styles.field} htmlFor={field}>
                      Location {index + 1}
                      <input id={field} value={loc.name} required maxLength={80} readOnly={existing}
                        placeholder="Location name"
                        aria-invalid={error?.field === field}
                        aria-describedby={error?.field === field ? "location-error" : undefined}
                        onChange={(event) => updateLocation(loc.id, { name: event.target.value })} />
                      {error?.field === field && (
                        <span role="alert" id="location-error" className={styles.error}>{error.message}</span>
                      )}
                    </label>
                    <label className={styles.field} htmlFor={"loc-type-" + loc.id}>
                      Type
                      <span className={styles.control}>
                        <select id={"loc-type-" + loc.id} disabled={existing} value={loc.locationType}
                          onChange={(event) => updateLocation(loc.id, { locationType: event.target.value as LocationType })}>
                          {Object.entries(LOCATION_TYPES).map(([value, title]) => (
                            <option key={value} value={value}>{title}</option>
                          ))}
                        </select>
                        <ChevronDown size={18} />
                      </span>
                    </label>
                    {!existing && locations.length > 1 && (
                      <button type="button" aria-label={"Remove location " + (index + 1)}
                        className={styles.remove} onClick={() => {
                          setError(null);
                          const next = locations[index + 1] ?? locations[index - 1];
                          focusLocation.current = next ? "loc-name-" + next.id : null;
                          setLocations(locations.filter((row) => row.id !== loc.id));
                        }}>
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                );
              })}
              {locations.length < 20 ? (
                <button className={styles.add} type="button" onClick={() => {
                  const id = "new-" + locationId.current++;
                  focusLocation.current = "loc-name-" + id;
                  setLocations([...locations, { id, name: "", locationType: "branch" }]);
                }}>
                  <Plus size={18} /> Add location
                </button>
              ) : <p className={styles.note}>You can add up to 20 locations during setup.</p>}
            </div>
          )}

          {step === 2 && (
            <ModulePicker template={templateKey} modules={modules}
              choose={(key) => {
                if (key === templateKey) return;
                setTemplateKey(key);
                setModules(getTemplateModules(key));
              }}
              toggle={(key) => {
                setTemplateKey("custom");
                setModules(toggleModuleFlag(modules, key, !modules[key]));
              }}
            />
          )}

          {final && (
            <div className={styles.review}>
              {[
                { icon: Store, title: "Business", content: (
                  <><strong>{businessName.trim()}</strong><p>{currencyCode} · {timezone}</p></>
                ) },
                { icon: MapPin, title: "Locations", content: locations.map((loc) => (
                  <p key={loc.id}>{loc.name.trim()} <span>· {LOCATION_TYPES[loc.locationType]}</span></p>
                )) },
                { icon: ClipboardCheck, title: "Modules", content: (
                  <p>{MODULE_DEFINITIONS.filter((m) => modules[m.key]).map((m) => m.label).join(", ") ||
                    "Core stock tracking only"}</p>
                ) },
              ].map(({ icon: Icon, title, content }, index) => (
                <section key={title}>
                  <h2><Icon size={19} />{title}</h2>
                  <button type="button" disabled={busy} aria-label={"Edit " + title.toLowerCase()}
                    onClick={() => goTo(index, true)}>
                    <Pencil size={15} /> Edit
                  </button>
                  <div>{content}</div>
                </section>
              ))}
            </div>
          )}

          {error && !error.field && (
            <p role="alert" className={styles.error}><AlertCircle size={18} />{error.message}</p>
          )}
          <footer className={styles.actions}>
            {step === 0 ? (
              <p className={styles.note}><Info size={16} />You can change these later in Settings.</p>
            ) : (
              <button type="button" className={styles.back} onClick={() => goTo(step - 1)} disabled={busy}>
                <ArrowLeft size={18} /> Back
              </button>
            )}
            <button type="submit" className={styles.primary + " progress-action"} aria-busy={pending === "save"} disabled={busy} aria-live="polite">
              {pending === "save" ? <><LoaderCircle size={18} className="animate-spin" />Saving setup…</> : (
                <>{final ? "Finish setup" : editing ? "Back to review" : "Continue"}<ArrowRight size={19} /></>
              )}
            </button>
          </footer>
        </form>
      </div>
    </main>
  );
}
