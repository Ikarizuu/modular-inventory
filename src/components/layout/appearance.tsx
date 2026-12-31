"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Monitor, Moon, Palette, Sun, X } from "lucide-react";
import { modes, palettes, storageKey } from "@/lib/appearance";
import styles from "./appearance.module.css";

const modeIcons = { light: Sun, dark: Moon, system: Monitor };
type Choice = { mode: typeof modes[number]; palette: typeof palettes[number] };

export function Appearance({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState<Choice>({ mode: "system", palette: "cherry" });
  const [temporary, setTemporary] = useState(false);

  // Open above a sidebar trigger or below a header trigger, within the viewport.
  function position() {
    const menu = panel.current;
    const box = trigger.current?.getBoundingClientRect();
    if (!menu || !box) return;
    if (!box.width) return menu.hidePopover();
    const above = box.top > window.innerHeight / 2;
    menu.style.transformOrigin = (box.left < 332 ? "left " : "right ") + (above ? "bottom" : "top");
    menu.style.left = `clamp(12px, ${box.right}px - var(--panel-width), 100% - var(--panel-width) - 12px)`;
    menu.style.top = above ? "auto" : `${box.bottom + 6}px`;
    menu.style.bottom = above ? `${window.innerHeight - box.top + 6}px` : "auto";
    menu.style.maxHeight = `${(above ? box.top : window.innerHeight - box.bottom) - 18}px`;
  }

  useEffect(() => {
    const resize = () => {
      if (panel.current?.matches(":popover-open")) position();
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  function open() {
    if (panel.current?.matches(":popover-open")) return;
    const { mode, palette } = document.documentElement.dataset;
    setChoice({
      mode: modes.find((item) => item === mode) ?? "system",
      palette: palettes.find((item) => item === palette) ?? "cherry",
    });
    position();
  }

  function choose(next: Choice) {
    if (choice.mode === next.mode && choice.palette === next.palette) return;

    setChoice(next);
    const apply = () => {
      Object.assign(document.documentElement.dataset, next);
    };
    if (document.startViewTransition && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      document.startViewTransition(apply);
    } else {
      apply();
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return (
    <>
      <button type="button" ref={trigger} className={styles.trigger} popoverTarget={id}
        aria-label="Appearance" title="Appearance" onClick={open}>
        <Palette size={19} />
        {!compact && <span>Appearance</span>}
      </button>
      <div popover="auto" ref={panel} id={id} role="dialog" aria-label="Appearance" className={styles.panel}>
        <header>
          <h2>Appearance</h2>
          <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="Close appearance">
            <X size={18} />
          </button>
        </header>
        <div role="group" aria-label="Display mode" className={styles.modes}>
          {modes.map((mode) => {
            const Icon = modeIcons[mode];
            return (
              <button type="button" key={mode} aria-pressed={choice.mode === mode}
                onClick={() => choose({ ...choice, mode })}>
                <Icon size={16} />{mode}
              </button>
            );
          })}
        </div>
        <fieldset>
          <legend>Color palette</legend>
          {palettes.map((palette) => (
            <button key={palette} type="button" aria-pressed={palette === choice.palette}
              onClick={() => choose({ ...choice, palette })}>
              <span aria-hidden="true" className={styles.swatch} data-palette={palette}>
                <i /><i /><i /><i />
              </span>
              {palette}
              {palette === choice.palette && <Check size={18} />}
            </button>
          ))}
        </fieldset>
        <p role="status">{temporary ? "Storage unavailable. Changes last until you reload." : "Applies to this browser."}</p>
      </div>
    </>
  );
}
