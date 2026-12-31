"use client";

import { useState } from "react";

function hourLabel(hour: number) {
  return String(hour % 12 || 12) + (hour % 24 < 12 ? " AM" : " PM");
}

export function OrderHours({ hours }: { hours: number[] }) {
  const peak = Math.max(...hours);
  const [inspected, setInspected] = useState<number | null>(null);
  const index = inspected ?? hours.indexOf(peak);
  const count = hours[index]!;
  const label = hourLabel(index) + " – " + hourLabel(index + 1);
  const detail = count.toLocaleString("en-US") + (count === 1 ? " order" : " orders");
  const tied = hours.filter((value) => value === peak).length;

  return (
    <div className="min-w-0">
      <h3 className="font-semibold">Orders by hour</h3>
      <p className="tabular mt-1 flex flex-wrap justify-between gap-x-2 text-sm">
        <span>{count === peak && <strong className="font-semibold text-accent">Peak </strong>}{label}</span>
        <span className="font-medium">{detail}</span>
      </p>
      <div className="relative mt-4 grid h-32 grid-cols-[repeat(24,minmax(0,1fr))] gap-0.5 border-b border-border-strong focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-accent">
        {hours.map((value, hour) => (
          <div key={hour} aria-hidden className={"flex items-end " + (index === hour ? "bg-mist" : "")}>
            <div className={"w-full rounded-t-[2px] " + (value === peak ? "bg-accent" : "bg-ink-muted") +
              (index === hour ? " outline-2 outline-offset-1 outline-ink" : "")}
              style={{ height: value ? Math.max(2, value / peak * 100) + "%" : 0 }} />
          </div>
        ))}
        <input type="range" min={0} max={23} value={index} aria-label="Inspect POS orders by hour"
          aria-valuetext={label + ", " + detail} onChange={(e) => setInspected(Number(e.target.value))}
          onPointerMove={(event) => {
            if (event.pointerType !== "mouse") return;
            const box = event.currentTarget.getBoundingClientRect();
            setInspected(Math.max(0, Math.min(23, Math.floor((event.clientX - box.left) / box.width * 24))));
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse" && !event.currentTarget.matches(":focus")) setInspected(null);
          }}
          className="absolute inset-0 size-full cursor-crosshair opacity-0" />
      </div>
      <div aria-hidden className="tabular mt-2 grid grid-cols-4 text-xs font-medium text-ink-muted">
        {[0, 6, 12, 18].map((hour) => <span key={hour}>{hourLabel(hour)}</span>)}
      </div>
      <p className="mt-3 text-xs font-medium text-ink-muted">
        {tied > 1 && tied + " hours tied for busiest. "}Drag or use arrow keys to inspect an hour.
      </p>
    </div>
  );
}
