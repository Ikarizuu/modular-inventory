"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import Decimal from "decimal.js";
import { savePricing } from "@/app/(app)/inventory/costing/actions";
import { costBreakdown, marginEstimate, priceForMargin, type Pricing } from "@/lib/inventory/costing";
import { ITEM_TYPE_LABELS } from "@/lib/inventory/ledger";
import type { Recipe, RecipeItem } from "@/lib/inventory/recipes";
import { formatQty } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils/currency";

const input = "tabular mt-1 min-h-11 w-full min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-right text-base font-normal";
const label = "block min-w-0 text-sm font-medium";
const panel = "min-w-0 space-y-4 rounded-[12px] border border-border bg-surface p-4 sm:p-5";
const link = "inline-flex min-h-11 items-center break-words font-medium text-accent hover:underline";

function parseAmount(value: string, decimals: number, max: number) {
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(value)) return null;
  const amount = new Decimal(value);
  return amount.dp() <= decimals && amount.lt(max) ? amount : null;
}

function itemName(item: RecipeItem) {
  return item.name + (item.sku ? " · " + item.sku : "");
}

type Props = {
  items: RecipeItem[];
  pricing: Pricing[];
  recipes: Recipe[];
  recipesEnabled: boolean;
  currency: string;
  selected?: string;
};

export function CostCalculator(props: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState("");
  const item = props.selected
    ? props.items.find((entry) => entry.id === props.selected)
    : props.items.find((entry) => entry.item_type === "product") ?? props.items[0];
  if (!item) return (
    <p role="alert">This item is unavailable. <Link className={link} href="/inventory/costing">Choose another item</Link></p>
  );
  const pricing = props.pricing.find((row) => row.item_id === item.id);
  const recipe = props.recipes.find((row) => row.output_id === item.id);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <label className={label + " w-full max-w-lg"}>Inventory item
          <select value={item.id} onChange={(e) => {
            setSaved("");
            router.push("/inventory/costing?item=" + e.target.value, { scroll: false });
          }} className="mt-1 min-h-11 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal">
            {Object.entries(ITEM_TYPE_LABELS).map(([type, name]) => {
              const options = props.items.filter((entry) => entry.item_type === type);
              return options.length ? (
                <optgroup label={name} key={type}>
                  {options.map((entry) => <option value={entry.id} key={entry.id}>{itemName(entry)}</option>)}
                </optgroup>
              ) : null;
            })}
          </select>
        </label>
        <Link className={link} href={`/inventory/${item.id}`}>View inventory item</Link>
      </div>
      <PricingEditor {...props} key={[item.id, pricing?.updated_at, recipe?.version].join("/")}
        item={item} current={pricing} recipe={recipe} saved={saved === item.id} setSaved={setSaved} />
    </>
  );
}

function PricingEditor({ items, pricing, recipes, recipesEnabled, item, current, recipe, currency, saved, setSaved }:
  Props & { item: RecipeItem; current?: Pricing; recipe?: Recipe; saved: boolean; setSaved: (id: string) => void }) {
  const [costText, setCost] = useState(String(current?.cost_per_base_unit ?? ""));
  const [priceText, setPrice] = useState(String(current?.selling_price ?? ""));
  const [targetText, setTarget] = useState("");
  const [sizeText, setSize] = useState("1");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const byId = useMemo(() => new Map(items.map((entry) => [entry.id, entry])), [items]);
  const byOutput = useMemo(() => new Map(recipes.map((entry) => [entry.output_id, entry])), [recipes]);
  const costs = useMemo(() => costBreakdown(item.id, byOutput, new Map(pricing.map((row) => [row.item_id, row]))),
    [item.id, byOutput, pricing]);
  const cost = recipe ? costs.unitCost : parseAmount(costText, 6, 1e8);
  const price = parseAmount(priceText, 4, 1e10);
  const size = parseAmount(sizeText, 4, 1e10);
  const target = parseAmount(targetText, 2, 100);
  const { profit, margin } = marginEstimate(cost, price);
  const suggestion = priceForMargin(cost, target, 4);
  const invalid = (!recipe && !!costText && !cost) || (!!priceText && !price);
  const dirty = priceText !== String(current?.selling_price ?? "") ||
    (!recipe && costText !== String(current?.cost_per_base_unit ?? ""));
  const unit = item.base_unit;
  function money(value: Decimal | null) {
    if (value === null) return "—";
    if (!value.isZero() && value.abs().lt("0.000001")) {
      return (value.isNegative() ? "−" : "") + "< " + formatCurrency(0.000001, currency, 6);
    }
    return formatCurrency(value.toNumber(), currency, 6);
  }

  function resetNotice() {
    setError("");
    setSaved("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || invalid || !dirty) return;
    resetNotice();
    startTransition(async () => {
      try {
        const result = await savePricing({
          item: item.id, unit, version: current?.updated_at ?? null, recipe: recipe?.version ?? null,
          cost: recipe ? null : cost?.toFixed() ?? null, price: price?.toFixed() ?? null,
        });
        if (result.error) setError(result.error);
        else setSaved(item.id);
      } catch {
        setError("Could not confirm the save. Refresh to check the saved prices.");
      }
    });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 space-y-5">
        <form className={panel} onSubmit={submit}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Pricing per {unit}</h2>
            <span className="text-sm font-medium text-ink-muted">{currency}</span>
          </div>
          <fieldset disabled={pending} className="min-w-0 space-y-4">
            {recipe ? (
              <div className="flex flex-wrap justify-between gap-2">
                <span>Recipe cost per {unit}</span><strong className="tabular text-right">{money(cost)}</strong>
              </div>
            ) : (
              <label className={label}>Manual cost per {unit}
                <input type="number" inputMode="decimal" min="0" step="0.000001" max="99999999.999999"
                  value={costText} placeholder="Unknown" className={input}
                  onChange={(event) => { setCost(event.target.value); resetNotice(); }} />
              </label>
            )}
            <label className={label}>Selling price per {unit}
              <input type="number" inputMode="decimal" min="0" step="0.0001" max="9999999999.9999"
                value={priceText} placeholder="Not set" className={input}
                onChange={(event) => { setPrice(event.target.value); resetNotice(); }} />
            </label>
            {invalid && <p role="alert" className="text-sm text-danger">Use nonnegative amounts with up to six decimal places for cost and four for price.</p>}
            {!cost && !invalid && (
              <div role="status" className="rounded-[6px] bg-warn-soft px-3 py-2 text-sm">
                {recipe ? "Missing ingredient costs. Complete these costs to see profit and margin."
                  : "Enter a cost to see profit and margin. Leave it blank if unknown."}
                {recipe && <ul>{costs.missing.map((id) => (
                  <li key={id}><Link href={`/inventory/costing?item=${id}`} className={link}>
                    Set cost for {byId.get(id)?.name ?? "unavailable item"}
                  </Link></li>
                ))}</ul>}
              </div>
            )}
            <dl className="space-y-3 border-y border-border py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <dt>Gross profit per {unit}</dt>
                <dd className={`tabular text-right font-semibold ${profit?.lt(0) ? "text-danger" : ""}`}>{money(profit)}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <dt>Gross margin</dt>
                <dd className={`tabular text-right text-2xl font-semibold ${margin?.lt(0) ? "text-danger" : "text-ink"}`}>
                  {margin ? margin.toFixed(2) + "%" : "—"}
                </dd>
              </div>
            </dl>
            {price?.isZero() ? <p className="text-sm text-ink-muted">Margin is undefined at a zero selling price.</p>
              : profit?.lt(0) && <p className="text-sm font-medium text-danger">This selling price is below cost.</p>}
            <p className="text-sm text-ink-muted">{recipe
              ? "Saving updates the selling price only. Leave it blank to clear the price."
              : "Leave a field blank to clear its saved amount."}</p>
            <button className="min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50"
              disabled={pending || !dirty || invalid}>{pending ? "Saving…" : "Save pricing"}</button>
            {saved && <p role="status" className="text-accent">Pricing saved.</p>}
            {error && <p role="alert" className="text-danger">{error}</p>}
          </fieldset>
        </form>

        <section className={panel}>
          <h2 className="font-semibold">Target margin</h2>
          <label className={label}>Desired gross margin (%)
            <input type="number" inputMode="decimal" min="0" max="99.99" step="0.01" className={input}
              placeholder="0 to 99.99" value={targetText} onChange={(e) => setTarget(e.target.value)} />
          </label>
          {targetText && (!target ? <p className="text-sm text-danger">Enter a percentage between 0 and 99.99.</p>
            : !suggestion ? <p className="text-sm text-ink-muted">A positive cost is needed to suggest a price.</p>
            : suggestion.gte(1e10) ? <p className="text-sm text-danger">The target price exceeds the supported range.</p> : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">Price per {unit} <strong className="tabular">{money(suggestion)}</strong></p>
                <button type="button" disabled={pending} className={link} onClick={() => {
                  setPrice(suggestion.toFixed());
                  resetNotice();
                }}>Use price</button>
              </div>
            ))}
        </section>
      </div>
      <div className="min-w-0 space-y-5">
        {recipe ? (
          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Cost per batch</h2>
              <Link className={link} href="/recipes">Recipes</Link>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {costs.lines.map((line) => {
                const part = byId.get(line.id);
                return (
                  <li key={line.id}>
                    <Link href={`/inventory/costing?item=${line.id}`} className="flex min-h-11 items-center justify-between gap-3 py-3 hover:text-accent">
                      <span className="min-w-0 break-words">
                        <span className="block font-medium">{part ? itemName(part) : "Unavailable ingredient"}</span>
                        <span className="tabular text-sm text-ink-muted">
                          {formatQty(line.quantity, part?.base_unit ?? "", 4)} × {money(line.unitCost)}
                          {byOutput.has(line.id) && " · Prep recipe"}
                        </span>
                      </span>
                      <span className={`tabular text-right font-medium ${line.total ? "" : "text-warn"}`}>
                        {line.total ? money(line.total) : "Missing cost"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <dl className="space-y-2">
              <div className="flex justify-between gap-3 font-semibold"><dt>Batch total</dt><dd className="tabular text-right">{money(costs.batchCost)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Yield</dt><dd className="tabular text-right">{formatQty(recipe.yield_qty, unit, 4)}</dd></div>
            </dl>
            <p className="text-sm text-ink-muted">Unit cost uses current ingredient costs divided by batch yield. Select an ingredient to review its cost.</p>
          </section>
        ) : recipesEnabled && (item.item_type === "product" || item.item_type === "prep") && (
          <div className="rounded-[12px] bg-warn-soft px-4 py-3">
            <p>No recipe linked. Estimates use this item’s manual cost.</p>
            <Link href="/recipes" className={link}>Manage recipes</Link>
          </div>
        )}
        <section className={panel}>
          <h2 className="font-semibold">Serving preview</h2>
          <label className={label}>Serving size ({unit})
            <input type="number" inputMode="decimal" min="0.0001" max="9999999999.9999" step="0.0001"
              value={sizeText} onChange={(event) => setSize(event.target.value)} className={input} />
          </label>
          {size?.gt(0) ? (
            <dl className="space-y-3">
              {([["Cost", cost], ["Selling price", price], ["Gross profit", profit]] as const).map(([name, amount]) => (
                <div className="flex flex-wrap justify-between gap-2" key={name}>
                  <dt>{name} per serving</dt>
                  <dd className="tabular text-right font-semibold">{money(amount?.times(size) ?? null)}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-sm text-danger">Enter a positive serving size with up to four decimal places.</p>}
          <p className="text-sm text-ink-muted">Serving size scales the preview only. Prices are saved per {unit}.</p>
        </section>
      </div>
    </div>
  );
}
