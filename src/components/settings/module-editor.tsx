"use client";

import { useState, useTransition } from "react";
import { ModulePresets } from "./module-presets";
import { saveModules } from "@/app/(app)/settings/actions";
import { MODULE_DEFINITIONS, toggleModuleFlag } from "@/modules/registry";
import type { ModuleFlags } from "@/types/modules";

export function ModuleEditor({ initial, version }: { initial: ModuleFlags; version: string }) {
  const [modules, setModules] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const dirty = MODULE_DEFINITIONS.some(({ key }) => modules[key] !== initial[key]);

  const count = MODULE_DEFINITIONS.filter(({ key }) => modules[key]).length;

  function preview(next: ModuleFlags) {
    setModules(next);
    setSaved(false);
    setError("");
  }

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
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">Module settings</legend>
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Presets</h2>
            <ModulePresets wide modules={modules} choose={preview} />
          </section>
          <section className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Available modules</h2>
              <span aria-live="polite" className="tabular font-medium text-ink-muted">{count} of {MODULE_DEFINITIONS.length} enabled</span>
            </div>
            <div className="grid overflow-hidden rounded-xl border border-border bg-surface md:grid-cols-2">
              {MODULE_DEFINITIONS.map((mod) => (
                <label key={mod.key} className="flex cursor-pointer items-center gap-4 border-b border-border p-4 last:border-b-0 md:odd:border-r md:odd:last:col-span-2 md:odd:last:border-r-0">
                  <span className="flex-1">
                    <span className="block font-semibold">{mod.label}</span>
                    <span className="block text-ink-muted">{mod.description}
                      {mod.key === "sheets_sync" && " Presets leave this setting unchanged."}
                      {mod.key === "prep_batches" && " Requires recipes."}
                      {mod.key === "recipes" && " Turning this off also disables prep batches."}
                    </span>
                  </span>
                  <input type="checkbox" role="switch" aria-label={mod.label} checked={modules[mod.key]}
                    className="h-6 w-11 shrink-0 appearance-none rounded-full border border-border-strong bg-mist p-[3px] checked:bg-accent after:block after:size-4 after:rounded-full after:bg-ink-muted checked:after:translate-x-5 checked:after:bg-accent-ink"
                    onChange={(event) => preview(toggleModuleFlag(modules, mod.key, event.target.checked))} />
                </label>
              ))}
            </div>
          </section>
        </div>
      </fieldset>
      <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-end gap-3 border-t border-border-strong bg-canvas py-3 lg:bottom-0">
        {error && <p role="alert" className="mr-auto text-danger">{error}</p>}
        {saved && <p role="status" className="mr-auto font-medium text-accent">Modules saved.</p>}
        {dirty && <button disabled={pending} className="min-h-11 px-3 font-medium"
          onClick={() => preview(initial)}>Reset changes</button>}
        <button type="button" disabled={pending || !dirty} onClick={save}
          className="min-h-11 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
          {pending ? "Saving…" : "Save modules"}
        </button>
      </div>
    </div>
  );
}
