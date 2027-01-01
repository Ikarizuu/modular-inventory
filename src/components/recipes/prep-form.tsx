"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordPrep } from "@/app/(app)/recipes/actions";
import type { BatchBalance, StockItem, StockLocation } from "@/lib/inventory/movements";
import type { Recipe } from "@/lib/inventory/recipes";
import { formatQty } from "@/lib/inventory/units";

const input = "mt-1 min-h-11 min-w-0 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal";
const label = "block min-w-0 text-sm font-medium";
// Compare integer ten-thousandths so 0.1 + 0.2 cannot cause a false shortage.
const scaled = (amount: number) => Math.round(amount * 10000);

export function PrepForm({ items, locations, recipes, stock, expiration, today }: {
  items: StockItem[];
  locations: StockLocation[];
  recipes: Recipe[];
  stock: BatchBalance[];
  expiration: boolean;
  today: string;
}) {
  const [outputId, setOutputId] = useState("");
  const [selectedLocation, setLocation] = useState("");
  const location = locations.length === 1 ? locations[0]!.id : selectedLocation;
  const [count, setCount] = useState("1");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const request = useRef<string | null>(null);
  const byOutput = new Map(recipes.map((row) => [row.output_id, row]));
  const recipe = byOutput.get(outputId);
  const byId = new Map(items.map((item) => [item.id, item]));
  const output = byId.get(outputId);
  const batches = Number(count);
  const valid = Number.isInteger(batches) && batches > 0 && batches <= 9999;
  // loadBatchStock orders lots by expiration, then batch code, just like the RPC.
  const available = new Map<string, BatchBalance[]>();
  for (const lot of stock) {
    if (lot.location_id === location) {
      const lots = available.get(lot.item_id) ?? [];
      lots.push(lot);
      available.set(lot.item_id, lots);
    }
  }
  const lines = recipe?.recipe_items.map((line) => {
    const need = scaled(line.qty_base) * batches;
    let have = 0;
    const picks = [];
    for (const lot of available.get(line.item_id) ?? []) {
      const qty = scaled(lot.qty_base);
      if (have < need) {
        picks.push({ batch_code: lot.batch_code, expires_at: lot.expires_at, qty: Math.min(need - have, qty) / 10000 });
      }
      have += qty;
    }
    return { id: line.item_id, item: byId.get(line.item_id), need, have, picks };
  }) ?? [];
  const produced = scaled(recipe?.yield_qty ?? 0) * batches;
  const tooLarge = produced >= 1e14 || lines.some((line) => line.need >= 1e14);
  const ready = recipe && output && location && valid && !tooLarge && lines.length > 0
    && lines.every((line) => line.item && line.have >= line.need);
  const yieldLabel = output && formatQty(produced / 10000, output.base_unit, 4);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || !recipe || !output || pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    request.current ??= crypto.randomUUID();
    const payload = {
      request: request.current, location, output: output.id, version: recipe.version, batches,
      lots: expiration ? Object.fromEntries(lines.map(({ id, picks }) => [id, picks])) : null,
      batch: data.get("batch") ?? "", expiry: data.get("expiry") ?? "", note: data.get("note"),
    };
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await recordPrep(payload);
        if (result.error) {
          setError(result.error);
          router.refresh();
          return;
        }
        request.current = null;
        form.reset();
        setOutputId("");
        setLocation("");
        setCount("1");
        setMessage(`Recorded ${yieldLabel} of ${output.name}. Ingredient stock updated.`);
      } catch {
        setError("Could not confirm the save. Check recent batches before retrying.");
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={submit} onChange={() => { setMessage(""); setError(""); }}>
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        {locations.length > 1 && (
          <label className={label}>Location
            <select className={input} required value={location} onChange={(event) => setLocation(event.target.value)}>
              <option value="" disabled>Choose a location</option>
              {locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
            </select>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <label className={label}>Prep recipe
            <select className={input} required value={outputId} onChange={(event) => setOutputId(event.target.value)}>
              <option value="" disabled>Choose a recipe</option>
              {items.filter((item) => byOutput.has(item.id)).map((item) =>
                <option key={item.id} value={item.id}>{item.name}{item.sku && " · " + item.sku}</option>)}
            </select>
          </label>
          <label className={label}>Whole batches
            <input required type="number" inputMode="numeric" min="1" max="9999" step="1" className={input}
              value={count} onChange={(event) => setCount(event.target.value)} />
          </label>
        </div>
        {recipe && output && location && valid && (
          <section className="space-y-3 border-y border-border py-4">
            <div className="flex flex-wrap justify-between gap-2 font-semibold">
              <h2>Stock to add</h2>
              <span className="tabular text-right text-accent">{yieldLabel}</span>
            </div>
            <table className="w-full table-fixed text-sm">
              <thead className="text-ink-muted">
                <tr><th className="w-2/5 pb-2 text-left font-medium">Ingredient</th>
                  <th className="pb-2 text-right font-medium">Use</th>
                  <th className="pb-2 text-right font-medium">Available</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map(({ item, need, have }, index) => (
                  <tr key={item?.id ?? index} className="break-words align-top">
                    <th className="py-2 text-left font-medium">{item?.name ?? "Unavailable item"}</th>
                    <td className="tabular py-2 pl-1 text-right">{formatQty(need / 10000, item?.base_unit ?? "", 4)}</td>
                    <td className="tabular py-2 pl-1 text-right">{formatQty(have / 10000, item?.base_unit ?? "", 4)}
                      {need > have && <span className="block font-medium text-danger">Short by {formatQty((need - have) / 10000, item?.base_unit ?? "", 4)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {expiration && lines.some(({ picks }) => picks.some((lot) => lot.batch_code || lot.expires_at)) && (
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-accent">Lots to use</summary>
                <ul className="divide-y divide-border text-sm">
                  {lines.flatMap(({ item, picks }) => picks.map((lot, index) => (
                    <li key={item?.id + "-" + index} className="flex items-start justify-between gap-2 py-2">
                      <span className="min-w-0 break-words">
                        {item?.name}
                        <span className="block text-ink-muted">
                          {lot.batch_code || "Unmarked"}{lot.expires_at && " · Expires " + lot.expires_at}
                        </span>
                      </span>
                      <span className="tabular shrink-0 text-right">{formatQty(lot.qty, item?.base_unit ?? "", 4)}</span>
                    </li>
                  )))}
                </ul>
              </details>
            )}
            {tooLarge && <p role="alert" className="text-danger">Reduce the number of batches.</p>}
            <p className="text-sm text-ink-muted">Expired lots are excluded. Batches expiring soonest are used first.</p>
          </section>
        )}
        {expiration && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Output batch code
              <input name="batch" maxLength={100} className={input} placeholder="Optional" />
            </label>
            <label className={label}>Output expiration
              <input name="expiry" type="date" min={today} className={input} />
            </label>
          </div>
        )}
        <label className={label}>Note
          <input name="note" maxLength={500} className={input} placeholder="Optional" />
        </label>
        {error && <p role="alert" className="text-danger">{error}</p>}
        {message && <p role="status" className="text-accent">{message}</p>}
        <button disabled={!ready} className="min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50">
          {pending ? "Recording…" : "Record prep"}
        </button>
      </fieldset>
    </form>
  );
}
