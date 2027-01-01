"use client";

import { useRef, useState, useTransition } from "react";
import { CheckCircle2, Search } from "lucide-react";
import Decimal from "decimal.js";
import { recordEndOfDay } from "@/app/(app)/sales/eod-log/actions";
import type { StockLocation } from "@/lib/inventory/movements";
import { formatQty } from "@/lib/inventory/units";
import { closingInstant, closingTime, paymentLabels, validSaleQuantity, type SaleEntry, type SaleProduct } from "@/lib/sales/eod";
import { formatCurrency } from "@/lib/utils/currency";
import { formatTimestamp } from "@/lib/utils/dates";
import type { SalePaymentMethod } from "@/types/database";

type Props = {
  locations: StockLocation[];
  items: SaleProduct[];
  initialTime: string;
  timezone: string;
  currency: string | null;
};

const field = "mt-1 min-h-11 min-w-0 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink";
const label = "block min-w-0 text-sm font-medium";
const primary = "min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50";
const secondary = "min-h-11 rounded-[6px] border border-border-strong bg-surface px-3 font-medium hover:bg-mist disabled:opacity-50";
const pageSize = 30;

export function EndOfDayForm({ locations, items, initialTime, timezone, currency }: Props) {
  const [selectedLocation, setLocation] = useState("");
  const location = locations.length === 1 ? locations[0]!.id : selectedLocation;
  const [closing, setClosing] = useState(initialTime);
  const [payment, setPayment] = useState<SalePaymentMethod | "">("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [review, setReview] = useState<SaleEntry | null>(null);
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const place = locations.find((entry) => entry.id === location);
  const selected = items.filter((item) => quantities[item.id]);
  const invalid = selected.filter((item) => !validSaleQuantity(quantities[item.id]!));
  const search = query.trim().toLowerCase();
  const matches = items.filter((item) => !search || `${item.name} ${item.sku ?? ""}`.toLowerCase().includes(search));
  const visible = review ? selected : matches.slice(page * pageSize, (page + 1) * pageSize);
  const soldAt = closing && closingInstant(timezone, closing);
  const ready = place && soldAt && selected.length > 0 && selected.length <= 500 && invalid.length === 0;
  const amount = (item: SaleProduct) => new Decimal(item.selling_price!).times(quantities[item.id]!).toDecimalPlaces(4);
  const total = currency && selected.length && !invalid.length && selected.every((item) => item.selling_price != null)
    ? selected.reduce((sum, item) => sum.plus(amount(item)), new Decimal(0)) : null;

  function startReview() {
    if (!ready || !soldAt || review) return;
    if (Date.parse(soldAt) > Date.now()) {
      setError("The closing time must be in the past or the current minute.");
      return;
    }
    setError("");
    setReview({
      request: crypto.randomUUID(), location, closing, timezone, payment: payment || null, note: note.trim(),
      lines: selected.map((item) => ({
        item_id: item.id, base_unit: item.base_unit, qty_base: Number(quantities[item.id]),
      })),
    });
    heading.current?.focus();
  }

  function confirmSale() {
    if (!review || pending) return;
    setError("");
    startTransition(async () => {
      try {
        // Keep the exact reviewed payload for a retry after a lost response.
        const result = await recordEndOfDay(review);
        if (result.receipt) {
          setReceipt(result.receipt);
          heading.current?.focus();
        } else {
          setError(result.error ?? "Could not confirm the close. Retry the same submission.");
        }
      } catch {
        setError("Could not confirm the close. Retry this submission to check the same receipt.");
      }
    });
  }

  function reset() {
    setReceipt("");
    setReview(null);
    setQuantities({});
    setLocation("");
    setClosing(closingTime(timezone));
    setPayment("");
    setNote("");
    setPage(0);
    setQuery("");
    heading.current?.focus();
  }

  return (
    <section className="space-y-3">
      <h2 tabIndex={-1} ref={heading} className="scroll-mt-24 text-lg font-semibold">
        {receipt ? "Sales recorded" : review ? "Review sales" : "New close"}
      </h2>
      {receipt ? (
        <div role="status" className="space-y-3 rounded-[12px] border border-border bg-surface p-5">
          <p className="flex items-center gap-2 font-semibold text-accent">
            <CheckCircle2 size={19} aria-hidden /> {place?.name} / {soldAt && formatTimestamp(soldAt, timezone)}
          </p>
          <p className="break-all text-sm text-ink-muted">Receipt {receipt}</p>
          <button type="button" className={secondary} onClick={reset}>Start another close</button>
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="min-w-0 rounded-[12px] border border-border bg-surface">
            <div className="border-b border-border p-4">
              <h3 className="font-semibold">{review ? "Items sold" : "Quantities sold"}</h3>
              {!review && (
                <>
                  <p className="mt-1 text-sm text-ink-muted">Leave unsold items blank. Searching keeps all entries.</p>
                  <label className="relative mt-3 block">
                    <span className="sr-only">Search items by name or SKU</span>
                    <Search size={17} className="absolute left-3 top-4 text-ink-muted" aria-hidden />
                    <input className={field + " pl-10"} type="search" value={query} placeholder="Name or SKU"
                      onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
                  </label>
                </>
              )}
            </div>
            {!visible.length && <p className="p-4 text-ink-muted">No matching items. Try another name or SKU.</p>}
            <ul className="divide-y divide-border">
              {visible.map((item) => {
                const qty = quantities[item.id] ?? "";
                const bad = !!qty && !validSaleQuantity(qty);
                return (
                  <li key={item.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 break-words">
                        <p className="font-medium">{item.name}</p>
                        {item.sku && <p className="text-sm text-ink-muted">{item.sku}</p>}
                        {currency && item.selling_price != null && (
                          <p className="tabular text-sm text-ink-muted">{formatCurrency(item.selling_price, currency, 4)} per {item.base_unit}</p>
                        )}
                      </div>
                      {review ? (
                        <div className="tabular text-right">
                          <p>{formatQty(Number(qty), item.base_unit, 4)}</p>
                          {currency && item.selling_price != null && <p className="font-semibold">{formatCurrency(amount(item).toNumber(), currency, 4)}</p>}
                        </div>
                      ) : (
                        <label className="w-32 shrink-0 text-right text-sm font-medium">
                          <span className="sr-only">{item.name} {item.sku} </span>Qty ({item.base_unit})
                          <input inputMode="decimal" autoComplete="off" placeholder="—" value={qty}
                            className={field + " tabular text-right aria-invalid:border-danger"}
                            aria-invalid={bad} aria-describedby={bad ? "error-" + item.id : undefined}
                            onChange={(event) => {
                              const value = event.target.value.trim();
                              setQuantities((current) => ({ ...current, [item.id]: value }));
                            }} />
                        </label>
                      )}
                    </div>
                    {bad && <p id={"error-" + item.id} className="mt-1 text-sm text-danger">Enter a positive quantity with up to four decimal places.</p>}
                  </li>
                );
              })}
            </ul>
            {!review && matches.length > pageSize && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3">
                <button type="button" className={secondary} disabled={!page} onClick={() => { setPage(page - 1); heading.current?.focus(); }}>Previous</button>
                <span className="tabular text-sm">{page + 1} of {Math.ceil(matches.length / pageSize)}</span>
                <button type="button" className={secondary} disabled={(page + 1) * pageSize >= matches.length}
                  onClick={() => { setPage(page + 1); heading.current?.focus(); }}>Next</button>
              </div>
            )}
          </section>

          <aside className="min-w-0 space-y-4 rounded-[12px] border border-border bg-surface p-4 lg:sticky lg:top-5">
            <h3 className="font-semibold">Closing details</h3>
            {review ? (
              <div className="space-y-2 break-words">
                <p className="font-medium">{place?.name}</p>
                <p>{soldAt && formatTimestamp(soldAt, timezone)} ({timezone})</p>
                <p>{payment ? paymentLabels[payment] : "Payment method unspecified"}</p>
                {review.note && <p className="text-sm text-ink-muted">{review.note}</p>}
              </div>
            ) : (
              <>
                {locations.length > 1 && (
                  <label className={label}>Location
                    <select required className={field} value={location} onChange={(e) => setLocation(e.target.value)}>
                      <option value="" disabled>Choose a location</option>
                      {locations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </select>
                  </label>
                )}
                <label className={label}>Closing time ({timezone})
                  <input type="datetime-local" required value={closing} className={field}
                    onChange={(e) => { setClosing(e.target.value); setError(""); }} />
                </label>
                {closing && !soldAt && <p role="alert" className="text-sm text-danger">Choose a valid time in {timezone}.</p>}
                <label className={label}>Payment method
                  <select className={field} value={payment} onChange={(e) => setPayment(e.target.value as SalePaymentMethod | "")}>
                    <option value="">Unspecified</option>
                    {Object.entries(paymentLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>
                <label className={label}>Note shared in the audit log
                  <textarea rows={2} maxLength={500} className={field + " py-2"} value={note} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
                </label>
              </>
            )}
            <div className="space-y-2 border-t border-border pt-4">
              <p className="flex justify-between gap-2"><span>Items entered</span><strong className="tabular">{selected.length}</strong></p>
              {currency && total && (
                <>
                  <p className="flex flex-wrap justify-between gap-2"><span>Estimated sales</span>
                    <strong className="tabular text-right">{formatCurrency(total.toNumber(), currency, 4)}</strong>
                  </p>
                  <p className="text-sm text-ink-muted">The ledger uses the selling prices in effect when you save.</p>
                </>
              )}
              {selected.length > 500 && <p role="alert" className="text-danger">A close supports up to 500 distinct items.</p>}
              {!!invalid.length && <button type="button" className="min-h-11 text-left text-sm font-medium text-danger underline"
                onClick={() => {
                  setQuery("");
                  setPage(Math.floor(items.indexOf(invalid[0]!) / pageSize));
                  heading.current?.focus();
                }}>Check quantity for {invalid[0]!.name}</button>}
            </div>
            {error && <p role="alert" className="text-danger">{error}</p>}
            {review ? (
              <>
                <p className="text-sm text-ink-muted">Saving deducts sold items or their recipe ingredients from this location. The close cannot be edited.</p>
                <button type="button" disabled={pending} className={primary} onClick={confirmSale}>
                  {pending ? "Saving…" : "Confirm and save"}
                </button>
                <button type="button" disabled={pending} className={secondary + " w-full"}
                  onClick={() => { setReview(null); setError(""); heading.current?.focus(); }}>Back to entry</button>
              </>
            ) : (
              <button type="button" disabled={!ready} className={primary} onClick={startReview}>Review sales</button>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
