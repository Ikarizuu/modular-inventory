"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveStockCount } from "@/app/(app)/inventory/counts/actions";
import {
  batchKey, type BatchBalance, type StockItem, type StockLocation,
} from "@/lib/inventory/movements";
import { formatQty, formatSignedQtyDelta } from "@/lib/inventory/units";
import { formatShortDate } from "@/lib/utils/dates";

interface Props {
  locations: StockLocation[];
  items: StockItem[];
  balances: BatchBalance[];
}

const field = "mt-1 min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink disabled:bg-mist";
const label = "block min-w-0 text-[13px] font-medium text-ink-muted";
const validQuantity = /^(?:\d{1,10}(?:\.\d{1,4})?|\.\d{1,4})$/;
const columns = "md:grid md:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr] md:items-center md:gap-4";

function countRows(items: StockItem[], balances: BatchBalance[], location: string) {
  const groups = new Map<string, BatchBalance[]>();
  for (const row of balances) {
    if (row.location_id !== location) continue;
    const lots = groups.get(row.item_id) ?? [];
    lots.push(row);
    groups.set(row.item_id, lots);
  }
  return items.flatMap((item) => {
    // Include items with no ledger rows so newly found stock can be counted.
    const lots = groups.get(item.id) ?? [{
      location_id: location, item_id: item.id, batch_code: null, expires_at: null, qty_base: 0,
    }];
    return lots.map((lot) => ({
      key: batchKey(lot), item, lot,
      detail: [
        item.sku, lot.batch_code && `Batch ${lot.batch_code}`,
        lot.expires_at && `Expires ${formatShortDate(lot.expires_at)}`,
      ].filter(Boolean).join(" / "),
    }));
  });
}

type Draft = { text: string; expected: number; unit: string; name: string };

export function CountSheet({ locations, items, balances }: Props) {
  const router = useRouter();
  const [selectedLocation, setLocation] = useState("");
  const location = locations.length === 1 ? locations[0]!.id : selectedLocation;
  const [type, setType] = useState("opening");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [note, setNote] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const request = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const rows = useMemo(() => countRows(items, balances, location), [items, balances, location]);
  const current = new Map(rows.map((row) => [row.key, row]));
  const stale = Object.entries(drafts).filter(([key, draft]) => {
    const row = current.get(key);
    return !row || row.lot.qty_base !== draft.expected || row.item.base_unit !== draft.unit;
  });
  const entered = rows.filter((row) => drafts[row.key]);
  const changed = entered.filter(({ key, lot }) =>
    validQuantity.test(drafts[key]!.text) && Number(drafts[key]!.text) !== lot.qty_base
  );
  const invalid = entered.filter(({ key }) => !validQuantity.test(drafts[key]!.text));
  const search = query.trim().toLowerCase();
  const visible = review ? entered : rows.filter(({ item, detail }) =>
    `${item.name} ${detail}`.toLowerCase().includes(search)
  );
  const ready = entered.length > 0 && entered.length <= 500 && !invalid.length && !stale.length;
  const place = locations.find((entry) => entry.id === location);

  function edit() {
    setError("");
    setMessage("");
    request.current = null;
  }

  function changeStep(next: boolean) {
    setReview(next);
    heading.current?.focus();
  }

  function save() {
    if (!ready || !place || pending || !review) return;
    request.current ??= crypto.randomUUID();
    const input = {
      request: request.current, location, type, note,
      lines: entered.map(({ item, key, lot }) => ({
        item_id: item.id, batch_code: lot.batch_code, expires_at: lot.expires_at,
        base_unit: item.base_unit, expected: lot.qty_base, counted: Number(drafts[key]!.text),
      })),
    };
    setError("");
    startTransition(async () => {
      try {
        const result = await saveStockCount(input);
        if (result.error) {
          setError(result.error);
          changeStep(false);
          router.refresh();
          return;
        }
        request.current = null;
        setDrafts({});
        setQuery("");
        setNote("");
        changeStep(false);
        setMessage(`Count saved at ${place.name}. ${entered.length} counted, ${changed.length} adjusted.`);
      } catch {
        setError("Could not confirm the save. Check recent counts before retrying.");
        router.refresh();
      }
    });
  }

  return (
    <section className="space-y-4">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-base font-semibold">
        {review ? `Review ${type} count at ${place?.name}` : "New count"}
      </h2>
      {message && <p role="status" className="rounded-[6px] bg-accent-soft p-3 font-medium text-accent">{message}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!!stale.length && (
        <div role="alert" className="rounded-[6px] bg-warn-soft p-3">
          <p>Recount these items after the stock change — {stale.map(([, draft]) => draft.name).join(", ")}.</p>
          <button type="button" disabled={pending} className="min-h-11 font-semibold underline" onClick={() => {
            const next = { ...drafts };
            for (const [key] of stale) delete next[key];
            edit();
            setDrafts(next);
            setQuery("");
            setReview(false);
          }}>Clear changed rows</button>
        </div>
      )}
      {!review && (
        <>
          <div className={locations.length > 1 ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-3 sm:grid-cols-2"}>
            {locations.length > 1 && (
              <label className={label}>Location
                <select className={field} value={location} disabled={Object.keys(drafts).length > 0 || pending}
                  onChange={(e) => { edit(); setLocation(e.target.value); setQuery(""); }}>
                  <option value="">Choose a location</option>
                  {locations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select>
              </label>
            )}
            <label className={label}>Count type
              <select className={field} disabled={pending} value={type} onChange={(e) => { edit(); setType(e.target.value); }}>
                <option value="opening">Opening</option>
                <option value="closing">Closing</option>
              </select>
            </label>
            <label className={`${label} ${locations.length > 1 ? "sm:col-span-2 lg:col-span-1" : ""}`}>Find stock
              <input type="search" className={field} value={query} disabled={!place || pending}
                placeholder="Item, SKU or batch code" onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          {place && <p className="text-ink-muted">Leave uncounted rows blank. Enter 0 if you found none. Review includes entries hidden by search.</p>}
        </>
      )}
      {place && (
        <>
          <div className="rounded-[12px] border border-border bg-surface">
            <div className={`hidden rounded-t-[12px] bg-mist px-4 py-3 text-right text-xs font-medium text-ink-muted ${columns}`}>
              <span className="text-left">Item and batch</span>
              <span>Expected</span><span>Counted</span><span>Difference</span>
            </div>
            <ul className="divide-y divide-border">
              {visible.map(({ item, key, lot, detail }) => {
                const draft = drafts[key];
                const bad = draft && !validQuantity.test(draft.text);
                const delta = draft && !bad ? Number((Number(draft.text) - lot.qty_base).toFixed(4)) : null;
                return (
                  <li key={key} className="px-4 py-3">
                    <div className={`grid grid-cols-3 items-center gap-2 ${columns}`}>
                      <div className="col-span-3 min-w-0 break-words md:col-span-1">
                        <p className="font-semibold">{item.name}</p>
                        <p className="tabular text-xs font-medium text-ink-muted">{detail}</p>
                      </div>
                      <div className="tabular break-words text-right">
                        <span className="block text-xs font-medium text-ink-muted md:hidden">Expected</span>
                        {formatQty(lot.qty_base, item.base_unit, 4)}
                      </div>
                      <div className="tabular min-w-0 break-words text-right">
                        <span className="block text-xs font-medium text-ink-muted md:sr-only">
                          Counted <span className="sr-only">{item.name} {detail} in {item.base_unit}</span>
                        </span>
                        {review ? formatQty(Number(draft!.text), item.base_unit, 4) : (
                          <input type="text" inputMode="decimal" autoComplete="off"
                            aria-label={`Counted ${item.name} ${detail} in ${item.base_unit}`}
                            className={`${field} px-2 text-right md:mt-0`} placeholder={item.base_unit}
                            disabled={pending} value={draft?.text ?? ""} aria-invalid={!!bad}
                            onChange={(e) => {
                              edit();
                              const text = e.target.value.trim();
                              const next = { ...drafts };
                              if (!text) delete next[key];
                              else next[key] = { text, unit: item.base_unit, expected: lot.qty_base,
                                name: [item.name, detail].filter(Boolean).join(" / ") };
                              setDrafts(next);
                            }} />
                        )}
                      </div>
                      <div className="tabular break-words text-right">
                        <span className="block text-xs font-medium text-ink-muted md:hidden">Difference</span>
                        <span className={delta ? (delta > 0 ? "font-semibold text-accent" : "font-semibold text-danger") : "text-ink-muted"}>
                          {delta === null ? "—" : delta === 0 ? "Match" : formatSignedQtyDelta(delta, item.base_unit, 4)}
                        </span>
                      </div>
                    </div>
                    {bad && <p className="mt-1 text-danger">Enter zero or a positive number with up to four decimal places.</p>}
                  </li>
                );
              })}
            </ul>
            {!visible.length && <p className="p-4 text-ink-muted">No matching rows. Try another item or SKU.</p>}
          </div>
          {review ? note && <p className="break-words">{note}</p> : (
            <label className={label}>Count note (optional)
              <input className={field} value={note} maxLength={500} disabled={pending}
                onChange={(e) => { edit(); setNote(e.target.value); }} />
            </label>
          )}
          <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-between gap-2 border-t border-border-strong bg-canvas py-3 lg:bottom-0">
            <p className="tabular font-medium" role="status">
              {entered.length} of {rows.length} counted, {changed.length} differences
              {invalid.length > 0 && <span className="text-danger"> / {invalid.length} invalid</span>}
              {entered.length > 500 && <span className="text-danger"> / Save up to 500 at a time</span>}
            </p>
            <div className="flex w-full items-center gap-3 sm:w-auto">
              {review && <button type="button" disabled={pending} className="min-h-11 px-3 font-medium"
                onClick={() => changeStep(false)}>Edit</button>}
              <button type="button" disabled={!ready || pending}
                onClick={() => review ? save() : changeStep(true)}
                className="min-h-11 flex-1 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
                {pending ? "Saving…" : review ? "Save count" : "Review count"}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
