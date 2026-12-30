"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { Place } from "@/lib/dashboard/load";
import type { Period } from "@/lib/dashboard/period";

const control = "min-h-11 min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base";

export function Filters({ period, locations }: { period: Period; locations: Place[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [range, setRange] = useState(period.range);
  const [start, setStart] = useState(period.start);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => query.set(key, String(value)));
    startTransition(() => router.push("/dashboard?" + query, { scroll: false }));
  }

  return (
    <form action="/dashboard" onSubmit={apply} className="z-10 flex flex-wrap gap-2 border-b border-border bg-canvas py-3 lg:sticky lg:top-0">
      <fieldset className="grid w-full min-w-0 grid-cols-4 rounded-[10px] border border-border bg-mist p-1 sm:w-auto">
        <legend className="sr-only">Date range</legend>
        {[["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["custom", "Custom"]].map(([value, name]) => (
          <label key={value} className="relative grid min-h-11 cursor-pointer place-items-center rounded-[6px] px-1 text-sm font-medium has-checked:bg-surface has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent sm:px-3">
            <input type="radio" name="range" value={value} checked={range === value} onChange={(e) => setRange(e.target.value)} className="sr-only" />
            {name}
          </label>
        ))}
      </fieldset>
      {range === "custom" && (
        <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:w-auto">
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium sm:flex-row sm:items-center">From
            <input className={control} type="date" name="start" required max={period.today} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium sm:flex-row sm:items-center">Through
            <input className={control} type="date" name="end" required min={start} max={period.today} defaultValue={period.end} />
          </label>
        </div>
      )}
      <select className={control + " w-36 flex-1 sm:ml-auto sm:max-w-64"} aria-label="Location" name="location" defaultValue={period.location}>
        <option value="">All locations</option>
        {locations.map((place) => <option key={place.id} value={place.id}>{place.name}{!place.is_active && " (archived)"}</option>)}
      </select>
      <button disabled={pending} className="min-h-11 rounded-[6px] bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
        {pending ? "Updating…" : "Apply"}
      </button>
    </form>
  );
}
