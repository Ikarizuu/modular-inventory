"use client";

import { useState } from "react";
import type { TrendPoint } from "@/lib/dashboard/metrics";
import { formatCurrency } from "@/lib/utils/currency";
import { formatShortDate } from "@/lib/utils/dates";

const series = [
  { key: "sales", name: "Sales", color: "var(--ink)", dash: "" },
  { key: "cogs", name: "COGS", color: "var(--ink-muted)", dash: "6 4" },
  { key: "waste", name: "Waste", color: "var(--danger)", dash: "2 3" },
  { key: "expenses", name: "Expenses", color: "var(--warn)", dash: "10 3 2 3" },
  { key: "gross", name: "Gross profit", color: "var(--accent)", dash: "" },
  { key: "net", name: "Net profit", color: "var(--accent)", dash: "" },
] as const;

function dateLabel(point: TrendPoint) {
  return point.start === point.end ? formatShortDate(point.start) : formatShortDate(point.start) + " – " + formatShortDate(point.end);
}

export function Trend({ points, currency, expenses, waste }: {
  points: TrendPoint[]; currency: string; expenses: boolean; waste: boolean;
}) {
  const [index, setIndex] = useState(points.length - 1);
  const [hidden, setHidden] = useState<string[]>([]);
  const selected = points[index]!;
  const lines = series.filter(({ key }) => {
    if (key === "waste") return waste;
    if (key === "expenses" || key === "net") return expenses;
    return key !== "gross" || !expenses;
  });
  const shown = lines.filter(({ key }) => !hidden.includes(key));
  const amounts = shown.flatMap(({ key }) => points.map((point) => point.values[key] ?? 0));
  const low = Math.min(0, ...amounts);
  const high = Math.max(0, ...amounts);
  const x = (i: number) => i * 1000 / Math.max(1, points.length - 1);
  const y = (value: number) => 200 * (high - value) / (high - low || 1);
  const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const single = points.length === 1;

  return (
    <section className="min-w-0 rounded-[12px] border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{single ? "Sales and profit" : "Sales and profit trend"}</h2>
        <p className="tabular text-sm font-medium text-ink-muted">{dateLabel(selected)}</p>
      </div>
      {high !== low && !single ? (
        <div className="mb-4 ml-14 mr-2 mt-6">
          <div className="relative h-48 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-accent">
            {[high, (high + low) / 2, low].map((tick) => (
              <div key={tick} className="absolute w-full border-t border-border" style={{ top: y(tick) / 2 + "%" }}>
                <span className="tabular absolute right-full mr-2 -translate-y-1/2 text-xs font-medium text-ink-muted">{compact.format(tick)}</span>
              </div>
            ))}
            <svg aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute size-full overflow-visible">
              <line x2="1000" y1={y(0)} y2={y(0)} stroke="var(--border-strong)" vectorEffect="non-scaling-stroke" />
              {shown.map(({ key, color, dash }) => {
                let move = true;
                const d = points.map(({ values }, i) => {
                  const value = values[key];
                  if (value == null) { move = true; return ""; }
                  const segment = (move ? "M" : "L") + x(i) + "," + y(value);
                  move = false;
                  return segment;
                }).join(" ");
                return <path key={key} d={d} fill="none" vectorEffect="non-scaling-stroke" stroke={color}
                  strokeDasharray={dash} strokeWidth={key === "net" || key === "gross" ? 3 : 2} />;
              })}
            </svg>
            <div className="absolute h-full border-l border-border-strong" style={{ left: x(index) / 10 + "%" }}>
              {shown.map(({ key, color }) => {
                const value = selected.values[key];
                return value === null ? null : <span key={key} className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                  style={{ top: y(value) / 2 + "%", background: color }} />;
              })}
            </div>
            <input type="range" aria-label="Inspect chart date" aria-valuetext={dateLabel(selected)} min={0} max={points.length - 1}
              value={index} onChange={(e) => setIndex(Number(e.target.value))}
              onPointerMove={(e) => {
                if (e.pointerType !== "mouse") return;
                const box = e.currentTarget.getBoundingClientRect();
                const fraction = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
                setIndex(Math.round(fraction * (points.length - 1)));
              }}
              className="absolute inset-0 size-full cursor-crosshair opacity-0" />
          </div>
          <div className="tabular mt-3 flex justify-between gap-2 text-xs font-medium text-ink-muted">
            <span>{formatShortDate(points[0]!.start)}</span><span>{formatShortDate(points.at(-1)!.end)}</span>
          </div>
        </div>
      ) : !single && <p className="py-6 text-ink-muted">No amounts to plot for the selected series.</p>}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3">
        {lines.map(({ key, name, color, dash }) => {
          const visible = !hidden.includes(key);
          const value = selected.values[key];
          return (
            <button key={key} type="button" aria-pressed={visible} disabled={single || (visible && shown.length === 1)}
              onClick={() => setHidden(visible ? [...hidden, key] : hidden.filter((id) => id !== key))}
              className="min-h-11 min-w-24 flex-1 rounded-[6px] px-1 py-1 text-left enabled:hover:bg-mist">
              <span className={"flex items-center gap-2 text-xs font-medium text-ink-muted" + (visible ? "" : " line-through")}>
                <svg width="24" height="8" aria-hidden="true"><path d="M0 4H24" stroke={color} strokeWidth="3" strokeDasharray={dash} /></svg>
                {name}
              </span>
              <span className="tabular mt-1 block break-words text-sm font-semibold">{value === null ? "Unknown" : formatCurrency(value, currency)}</span>
            </button>
          );
        })}
      </div>
      {!single && <p className="mt-2 text-xs font-medium text-ink-muted">
        Select a series to hide or show it.{high !== low && " Drag across the chart or use the arrow keys to inspect dates."}
      </p>}
    </section>
  );
}
