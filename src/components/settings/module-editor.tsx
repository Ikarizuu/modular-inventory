"use client";

import { useState, useTransition } from "react";
import { saveModules } from "@/app/(app)/settings/actions";
import { isAvailable, MODULE_DEFINITIONS, toggleModuleFlag } from "@/modules/registry";
import type { ModuleFlags } from "@/types/modules";

export function ModuleEditor({ initial, version }: { initial: ModuleFlags; version: string }) {
  const [modules, setModules] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dirty = MODULE_DEFINITIONS.some(({ key }) => modules[key] !== initial[key]);

  function save() {
    setError("");
    startTransition(async () => {
      try {
        const result = await saveModules({ modules, updated_at: version });
        if (result.error) setError(result.error);
        else setSaved(true);
      } catch {
        setError("Could not confirm the save. Refresh to check your modules.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {["Inventory and recipes", "Coming later"].map((title, index) => (
        <fieldset key={title} disabled={pending} className="min-w-0">
          <legend className="mb-2 text-base font-semibold">{title}</legend>
          <p className="mb-3 text-ink-muted">
            {index ? "Save preferences for upcoming features." : "Prep batches require recipes. Turning off recipes also turns off prep batches."}
          </p>
          <div className="divide-y divide-border rounded-[12px] border border-border bg-surface">
            {MODULE_DEFINITIONS.filter((mod) => isAvailable(mod.key) === (index === 0)).map((mod) => (
              <label key={mod.key} className="flex cursor-pointer items-center gap-4 p-4">
                <span className="flex-1">
                  <span className="block font-semibold">{mod.label}</span>
                  <span className="block text-ink-muted">{mod.description}</span>
                </span>
                <input type="checkbox" role="switch" aria-label={mod.label} checked={modules[mod.key]}
                  className="h-6 w-11 shrink-0 appearance-none rounded-full border border-border-strong bg-mist p-[3px] checked:bg-accent after:block after:size-4 after:rounded-full after:bg-ink-muted checked:after:translate-x-5 checked:after:bg-accent-ink"
                  onChange={(event) => {
                    setModules(toggleModuleFlag(modules, mod.key, event.target.checked));
                    setSaved(false);
                    setError("");
                  }} />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-end gap-3 border-t border-border-strong bg-canvas py-3 lg:bottom-0">
        {error && <p role="alert" className="mr-auto text-danger">{error}</p>}
        {saved && <p role="status" className="mr-auto font-medium text-accent">Modules saved.</p>}
        {dirty && <button disabled={pending} className="min-h-11 px-3 font-medium"
          onClick={() => { setModules(initial); setError(""); }}>Reset changes</button>}
        <button type="button" disabled={pending || !dirty} onClick={save}
          className="min-h-11 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
          {pending ? "Saving…" : "Save modules"}
        </button>
      </div>
    </div>
  );
}
