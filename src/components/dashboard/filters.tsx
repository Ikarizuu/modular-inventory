"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Place } from "@/lib/dashboard/load";
import type { Period } from "@/lib/dashboard/period";

const control = "min-h-11 min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base";

const ranges = [["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["custom", "Custom"]];

function invalidDates({ range, start, end, today }: Period) {
  if (range !== "custom") return false;
  if (start.length !== 10 || end.length !== 10 || start > end || end > today) return true;
  // The dashboard also needs the preceding interval for comparison.
  const duration = Date.parse(end) - Date.parse(start) + 86_400_000;
  return Date.parse(start) - duration < Date.parse("0001-01-01");
}

export function Filters({ period, locations }: { period: Period; locations: Place[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [source, setSource] = useState(period);
  const [draft, setDraft] = useState(period);
  // Follow browser history without remounting the focused controls.
  if (source !== period) {
    setSource(period);
    setDraft(period);
  }
  const { range, start, end, location } = draft;

  function update(change: Partial<Period>) {
    const next = { ...draft, ...change };
    setDraft(next);
    if (change.range === "custom" || invalidDates(next)) return;
    const query = new URLSearchParams({ range: next.range });
    if (next.location) query.set("location", next.location);
    if (next.range === "custom") {
      query.set("start", next.start);
      query.set("end", next.end);
    }
    startTransition(() => router.push("/dashboard?" + query, { scroll: false }));
  }

  return (
    <div className="relative z-10 flex flex-wrap gap-2 border-b border-border bg-canvas py-3 lg:sticky lg:top-0">
      <fieldset className="w-full min-w-0 rounded-[10px] border border-border bg-mist p-1 sm:w-auto">
        <legend className="sr-only">Date range</legend>
        <div className="relative grid grid-cols-4">
          <span aria-hidden className="absolute inset-y-0 left-0 w-1/4 rounded-[6px] bg-surface motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
            style={{ transform: `translateX(${ranges.findIndex(([value]) => range === value) * 100}%)` }} />
          {ranges.map(([value, name]) => (
            <label key={value} className="relative grid min-h-11 cursor-pointer place-items-center rounded-[6px] px-1 text-sm font-medium transition-colors has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent sm:px-3">
              <input type="radio" name="range" value={value} checked={range === value} onChange={() => update({ range: value })} className="sr-only" />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      {range === "custom" && (
        <div className="content-enter grid w-full min-w-0 grid-cols-2 gap-2 sm:w-auto">
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium sm:flex-row sm:items-center">From
            <input className={control} type="date" name="start" required max={period.today} value={start} onChange={(e) => update({ start: e.target.value })} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium sm:flex-row sm:items-center">Through
            <input className={control} type="date" name="end" required min={start} max={period.today} value={end} onChange={(e) => update({ end: e.target.value })} />
          </label>
        </div>
      )}
      {locations.length > 1 && (
        <select className={control + " w-36 flex-1 sm:ml-auto sm:max-w-64"} aria-label="Location" name="location" value={location} onChange={(e) => update({ location: e.target.value })}>
          <option value="">All locations</option>
          {locations.map((place) => <option key={place.id} value={place.id}>{place.name}{!place.is_active && " (archived)"}</option>)}
        </select>
      )}
      {invalidDates(draft) && <p role="alert" className="w-full text-sm text-danger">Choose both dates in order, ending today or earlier.</p>}
      {pending && <div role="status" className="progress-action absolute inset-x-0 bottom-0 h-[3px] text-accent" aria-busy="true">
        <span className="sr-only">Updating dashboard…</span>
      </div>}
    </div>
  );
}
