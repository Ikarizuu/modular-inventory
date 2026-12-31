import { Boxes, Check, ShoppingBag, Store, Utensils } from "lucide-react";
import { MODULE_DEFINITIONS, TEMPLATE_DEFINITIONS, presetModules } from "@/modules/registry";
import type { ModuleFlags, TemplateKey } from "@/types/modules";

const icons = { food_beverage: Utensils, simple_retail: Store, custom: Boxes, counter: ShoppingBag };

export function ModulePresets({ modules, choose, wide = false }: {
  modules: ModuleFlags;
  choose: (next: ModuleFlags, template: TemplateKey) => void;
  wide?: boolean;
}) {
  return (
    <div role="group" aria-label="Module presets"
      className={"grid auto-rows-fr gap-3 sm:grid-cols-2 " + (wide ? "xl:grid-cols-4" : "")}>
      {TEMPLATE_DEFINITIONS.map(preset => {
        const Icon = icons[preset.key];
        const next = presetModules(preset, modules);
        const selected = MODULE_DEFINITIONS.every(({ key }) => next[key] === modules[key]);
        return (
          <button key={preset.key} type="button" aria-pressed={selected}
            onClick={() => choose(next, preset.key === "counter" ? "custom" : preset.key)}
            className="flex cursor-pointer items-start gap-2 rounded-[10px] border border-border-strong bg-surface p-4 text-left text-sm hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft">
            <Icon size={20} className="shrink-0 text-accent" aria-hidden />
            <span className="flex-1">
              <span className="flex items-center justify-between gap-1 font-semibold">{preset.label}
                {selected && <Check size={18} aria-hidden className="shrink-0 text-accent" />}
              </span>
              <span className="mt-1 block font-normal text-ink-muted">{preset.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
