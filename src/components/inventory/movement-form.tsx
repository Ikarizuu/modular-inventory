"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { recordMovement } from "@/app/(app)/inventory/movement-actions";
import {
  batchKey, WASTE_REASONS,
  type BatchBalance, type MovementMode, type StockItem, type StockLocation,
} from "@/lib/inventory/movements";
import { formatQty, toBaseUnit } from "@/lib/inventory/units";

const control = "mt-1 min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal text-ink disabled:bg-mist";
const label = "block min-w-0 text-[13px] font-medium";

type Props = {
  mode: MovementMode;
  items: StockItem[];
  locations: StockLocation[];
  balances: BatchBalance[];
  conversions: boolean;
};

export function MovementForm({ mode, items, locations, balances, conversions }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [itemId, setItemId] = useState("");
  const [selectedFrom, setFrom] = useState("");
  const from = locations.length === 1 ? locations[0]!.id : selectedFrom;
  const [to, setTo] = useState("");
  const [selectedBatch, setSelectedBatch] = useState("");
  const [quantity, setQuantity] = useState("");
  const [purchase, setPurchase] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const request = useRef<string | null>(null);

  const transfer = mode === "transfers";
  const item = items.find((entry) => entry.id === itemId);
  const batches = balances.filter((row) => row.item_id === itemId && row.location_id === from);
  const batch = selectedBatch
    ? batches.find((row) => batchKey(row) === selectedBatch)
    : batches.length === 1 ? batches[0] : undefined;
  const purchaseUnit = conversions && item?.purchase_unit !== item?.base_unit ? item?.purchase_unit : null;
  const usePurchase = Boolean(purchase && purchaseUnit);
  const amount = toBaseUnit(Number(quantity), usePurchase ? "purchase" : "base", item?.conversion_factor ?? 1);
  const rounded = Number(amount.toFixed(4));
  const issue = !quantity ? null
    : !Number.isFinite(amount) || amount <= 0 || amount >= 1e10 ? "Enter a positive quantity under 10 billion base units."
    : rounded === 0 || Math.abs(amount - rounded) > Number.EPSILON * amount * 2
      ? "Use up to four decimal places in the base unit."
    : batch && rounded > batch.qty_base ? "This exceeds the available stock."
    : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !item || !batch || issue || !quantity || (transfer && !to)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    request.current ??= crypto.randomUUID();
    const input = {
      request: request.current, mode, from, to, item: item.id,
      quantity: String(Number(quantity)), expectedBase: rounded,
      unit: usePurchase ? purchaseUnit : item.base_unit,
      batch: batch.batch_code, expiry: batch.expires_at,
      reason: fields.get("reason"), note: fields.get("note"),
    };
    const summary = `${formatQty(rounded, item.base_unit, 4)} of ${item.name}`;
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await recordMovement(input);
        if (result.error) {
          setFeedback({ error: true, message: result.error });
          router.refresh();
          return;
        }
        request.current = null;
        setQuantity("");
        setSelectedBatch("");
        setItemId("");
        setPurchase(false);
        form.reset();
        setFeedback({ error: false, message: transfer
          ? `Transferred ${summary} to ${locations.find((place) => place.id === to)?.name}.`
          : `Waste logged for ${summary}.`,
        });
      } catch {
        setFeedback({ error: true, message: "Could not confirm the entry. Check recent activity before retrying." });
        router.refresh();
      }
    });
  }

  const notice = feedback && (
    <p role={feedback.error ? "alert" : "status"}
      className={`break-words font-medium ${feedback.error ? "text-danger" : "text-accent"}`}>
      {feedback.message}
    </p>
  );
  if (!items.length) {
    return (
      <div className="space-y-3">
        {notice}
        <p>No stock available. Open an item in{" "}
          <Link href="/inventory" className="font-medium text-accent underline">Inventory</Link>
          {" "}and record stock in first.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} onChange={() => {
      setFeedback(null);
      request.current = null;
    }}>
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <legend className="mb-4 text-base font-semibold">{transfer ? "New transfer" : "Log waste"}</legend>
        <label className={label}>
          Item
          <select required value={itemId} className={control} onChange={(e) => {
            setItemId(e.target.value);
            setSelectedBatch("");
            setQuantity("");
            setPurchase(false);
          }}>
            <option value="">Choose an item</option>
            {items.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}{entry.sku ? ` (${entry.sku})` : ""}
              </option>
            ))}
          </select>
        </label>
        {locations.length > 1 && (
          <div className={transfer ? "grid gap-4 sm:grid-cols-2" : ""}>
            <label className={label}>
              {transfer ? "From" : "Location"}
              <select required value={from} className={control} onChange={(e) => {
                setFrom(e.target.value);
                if (e.target.value === to) setTo("");
                setSelectedBatch("");
              }}>
                <option value="">Choose a location</option>
                {locations.map((place) => (
                  <option key={place.id} value={place.id}>{place.name}</option>
                ))}
              </select>
            </label>
            {transfer && (
              <label className={label}>
                To
                <select required value={to} className={control} onChange={(e) => setTo(e.target.value)}>
                  <option value="">Choose a destination</option>
                  {locations.filter((place) => place.id !== from).map((place) => (
                    <option key={place.id} value={place.id}>{place.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {item && from && !batches.length && (
          <p role="status" className="text-warn">No stock here. {locations.length > 1 ? "Choose another location or item." : "Choose another item."}</p>
        )}
        {item && batches.length > 0 && (batches.length > 1 || batches[0]?.batch_code || batches[0]?.expires_at || selectedBatch) && (
          <label className={label}>
            Batch
            <select required className={control} value={batch ? batchKey(batch) : ""}
              onChange={(e) => setSelectedBatch(e.target.value)}>
              <option value="">Choose a batch</option>
              {batches.map((lot) => (
                <option key={batchKey(lot)} value={batchKey(lot)}>
                  {lot.batch_code ?? "No code"}{lot.expires_at ? `, expires ${lot.expires_at}` : ""}
                  {", "}{formatQty(lot.qty_base, item.base_unit, 4)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
          <label className={label}>
            Quantity
            <input className={`${control} tabular text-right`} type="number" inputMode="decimal"
              min="0.0001" step="0.0001" required value={quantity} disabled={!batch}
              aria-invalid={Boolean(issue)} aria-describedby={issue ? "quantity-error" : undefined}
              onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className={label}>
            Unit
            <select className={control} disabled={!purchaseUnit} value={usePurchase ? "purchase" : "base"}
              onChange={(e) => setPurchase(e.target.value === "purchase")}>
              <option value="base">{item?.base_unit ?? "—"}</option>
              {purchaseUnit && <option value="purchase">{purchaseUnit}</option>}
            </select>
          </label>
        </div>
        {issue && <p role="alert" id="quantity-error" className="text-danger">{issue}</p>}
        {item && batch && (
          <dl aria-live="polite" className="tabular space-y-1 rounded-[6px] bg-mist p-3">
            <div className="flex justify-between gap-3">
              <dt>Available{batches.length > 1 ? " in batch" : ""}</dt>
              <dd>{formatQty(batch.qty_base, item.base_unit, 4)}</dd>
            </div>
            {quantity && !issue && (
              <>
                {usePurchase && <div className="flex justify-between gap-3">
                  <dt>In base units</dt><dd>{formatQty(rounded, item.base_unit, 4)}</dd>
                </div>}
                <div className="flex justify-between gap-3 font-semibold">
                  <dt>Remaining</dt><dd>{formatQty(batch.qty_base - rounded, item.base_unit, 4)}</dd>
                </div>
              </>
            )}
          </dl>
        )}
        {!transfer && (
          <label className={label}>
            Reason
            <select name="reason" required defaultValue="" className={control}>
              <option value="">Choose a reason</option>
              {WASTE_REASONS.map((reason) => <option key={reason}>{reason}</option>)}
            </select>
          </label>
        )}
        <label className={label}>
          Note (optional)
          <textarea name="note" maxLength={500} rows={2} className={`${control} py-2`} />
        </label>
        <button type="submit" disabled={pending || !batch || !!issue || !quantity || (transfer && !to)}
          className="min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60">
          {pending ? "Saving…" : transfer ? "Transfer stock" : "Log waste"}
        </button>
      </fieldset>
      {notice && <div className="mt-3">{notice}</div>}
    </form>
  );
}
