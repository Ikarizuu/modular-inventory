"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { daysUntilExpiry } from "@/lib/inventory/ledger";
import {
  batchKey, type BatchBalance, type StockItem, type StockLocation,
} from "@/lib/inventory/movements";
import { formatQty } from "@/lib/inventory/units";
import { formatShortDate } from "@/lib/utils/dates";

interface Props {
  balances: BatchBalance[];
  items: StockItem[];
  locations: StockLocation[];
  today: string;
}

const control = "mt-1 block min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink";
const label = "min-w-0 text-[13px] font-medium text-ink-muted";

function statusText(days: number | null) {
  if (days === null) return "No date";
  if (days < 0) return "Expired";
  if (days === 0) return "Expires today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

export function ExpirationList({ balances, items, locations, today }: Props) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [windowDays, setWindowDays] = useState(7);
  const [filter, setFilter] = useState("attention");

  const rows = useMemo(() => {
    const catalog = new Map(items.map((item) => [item.id, item]));
    const places = new Map(locations.map((place) => [place.id, place.name]));
    return balances.flatMap((balance) => {
      const item = catalog.get(balance.item_id);
      const place = places.get(balance.location_id);
      if (!item || !place || balance.qty_base <= 0) return [];
      const days = balance.expires_at ? daysUntilExpiry(balance.expires_at, today) : null;
      return [{ balance, item, place, days }];
    }).sort((a, b) =>
      (a.days ?? Infinity) - (b.days ?? Infinity) ||
      a.item.name.localeCompare(b.item.name) || a.place.localeCompare(b.place)
    );
  }, [balances, items, locations, today]);

  const search = query.trim().toLowerCase();
  const matching = rows.filter(({ item, balance }) =>
    (locations.length <= 1 || !location || balance.location_id === location) &&
    [item.name, item.sku, balance.batch_code].some((value) => value?.toLowerCase().includes(search))
  );
  const filters = [
    { key: "attention", name: "Needs attention", match: (d: number | null) => d !== null && d <= windowDays },
    { key: "expired", name: "Expired", match: (d: number | null) => d !== null && d < 0 },
    { key: "soon", name: "Expiring soon", match: (d: number | null) => d !== null && d >= 0 && d <= windowDays },
    { key: "undated", name: "No date", match: (d: number | null) => d === null },
    { key: "all", name: "All batches", match: () => true },
  ];
  const active = filters.find((entry) => entry.key === filter)!;
  const visible = matching.filter((row) => active.match(row.days));

  return (
    <div className="space-y-4">
      <div className={locations.length > 1 ? "grid grid-cols-2 gap-3 md:grid-cols-[2fr_1.2fr_1fr]" : "grid gap-3 sm:grid-cols-[2fr_1fr]"}>
        <label className={`${label} ${locations.length > 1 ? "col-span-2 md:col-span-1" : ""}`}>
          Search
          <input type="search" className={control} placeholder="Item, SKU or batch code"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {locations.length > 1 && (
          <label className={label}>
            Location
            <select className={control} value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">All locations</option>
              {locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
            </select>
          </label>
        )}
        <label className={label}>
          Warn me within
          <select className={control} value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
            {[7, 14, 30].map((days) => <option key={days} value={days}>{days} days</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-1" role="group" aria-label="Expiration status">
        {filters.map(({ key, name, match }) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-[6px] px-3 font-medium ${
              filter === key ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-mist"
            }`}>
            {name}
            <span className="tabular font-semibold">{matching.filter((row) => match(row.days)).length}</span>
          </button>
        ))}
      </div>

      <div className="rounded-[12px] border border-border bg-surface">
        <p className="sr-only" role="status">{visible.length} results for {active.name}</p>
        {visible.length ? (
          <>
            <div aria-hidden className="hidden grid-cols-[2fr_1fr_1fr_1fr] gap-4 rounded-t-[12px] bg-mist px-4 py-3 text-xs font-medium text-ink-muted md:grid">
              <span>Item and batch</span><span>Location</span><span>Expiration</span>
              <span className="text-right">Remaining</span>
            </div>
            <ul className="divide-y divide-border">
              {visible.map(({ item, balance, place, days }) => (
                <li key={batchKey(balance)}>
                  <Link href={`/inventory/${item.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-mist md:grid-cols-[2fr_1fr_1fr_1fr] md:gap-4">
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-xs font-medium text-ink-muted">
                        {balance.batch_code ? `Batch ${balance.batch_code}` : "No batch code"}
                        {item.sku && ` / ${item.sku}`}
                      </p>
                    </div>
                    <span className="col-start-1 row-start-2 break-words text-ink-muted md:col-auto md:row-auto">{place}</span>
                    <div className="tabular col-start-2 row-start-2 text-right md:col-auto md:row-auto md:text-left">
                      <p className={`font-semibold ${days === null ? "text-ink-muted"
                        : days < 0 ? "text-danger" : days <= windowDays ? "text-warn" : "text-ink"}`}>
                        {statusText(days)}
                      </p>
                      {balance.expires_at && (
                        <time className="text-xs font-medium text-ink-muted" dateTime={balance.expires_at}>
                          {formatShortDate(balance.expires_at)}
                        </time>
                      )}
                    </div>
                    <span className="tabular col-start-2 row-start-1 text-right font-semibold md:col-auto md:row-auto">
                      {formatQty(balance.qty_base, item.base_unit, 4)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="px-4 py-8 text-center">
            <p className="font-medium">
              {!matching.length ? "No batches match this search or location."
                : filter === "attention" ? `No expired batches or batches due within ${windowDays} days.`
                : "No batches match this status."}
            </p>
            <button type="button" className="mt-2 min-h-11 px-3 font-medium text-accent hover:underline"
              onClick={() => {
                if (!matching.length) { setQuery(""); setLocation(""); }
                setFilter("all");
              }}>
              Show all batches
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
