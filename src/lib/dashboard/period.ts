import { z } from "zod";
import { daysUntilExpiry } from "@/lib/inventory/ledger";

export type Filters = { range?: string; start?: string; end?: string; location?: string };

export function shiftDay(iso: string, days: number) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function reportPeriod(params: Filters, today: string) {
  const range = params.range ?? "7";
  const location = params.location || "";
  if (location && !z.string().uuid().safeParse(location).success) return null;
  let start: string;
  let end = today;
  if (range === "custom") {
    const dates = z.object({ start: z.string().date(), end: z.string().date() }).safeParse(params);
    if (!dates.success) return null;
    ({ start, end } = dates.data);
    if (start > end || end > today) return null;
  } else {
    if (!["1", "7", "30"].includes(range)) return null;
    start = shiftDay(today, 1 - Number(range));
  }
  const days = daysUntilExpiry(end, start) + 1;
  if (Date.parse(start) - days * 86400000 < Date.parse("0001-01-01")) return null;
  const month = end.slice(0, 7) + "-01";
  return {
    range, location, today, days, start, end, previous: shiftDay(start, -days), month,
    previousMonth: shiftDay(month, -1).slice(0, 7) + "-01",
    soon: shiftDay(today, 7),
  };
}

export type Period = NonNullable<ReturnType<typeof reportPeriod>>;
