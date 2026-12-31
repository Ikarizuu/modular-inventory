"use client";

import { HoldButton } from "@/components/hold-button";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { saveRecipe } from "@/app/(app)/recipes/actions";
import type { Recipe, RecipeItem } from "@/lib/inventory/recipes";
import { ITEM_TYPE_LABELS } from "@/lib/inventory/ledger";
import { formatQty } from "@/lib/inventory/units";

const input = "mt-1 min-h-11 min-w-0 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-base font-normal";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] px-4 font-medium hover:bg-mist disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50";
const amount = { required: true, type: "number", min: 0.0001, step: 0.0001, max: 9999999999.9999, inputMode: "decimal" } as const;

function itemName(item: RecipeItem) {
  return item.sku ? item.name + " · " + item.sku : item.name;
}

function RecipeEditor({ items, outputs, recipe, close }: {
  items: RecipeItem[];
  outputs: RecipeItem[];
  recipe?: Recipe;
  close: (message: string) => void;
}) {
  const [outputId, setOutputId] = useState(recipe?.output_id ?? "");
  const [lines, setLines] = useState(() => recipe?.recipe_items.map((line) => ({
    id: line.item_id, qty: String(line.qty_base),
  })) ?? [{ id: "", qty: "" }]);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const output = outputs.find((item) => item.id === outputId);
  const choices = items.filter((item) => item.item_type === "raw" || item.item_type === "supply"
    || (output?.item_type === "product" && item.item_type === "prep"));
  const byId = new Map(choices.map((item) => [item.id, item]));

  function submit(data: FormData | null) {
    if (!output) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await saveRecipe({
          action: data ? "save" : "remove", output: output.id, unit: output.base_unit,
          version: recipe?.version ?? null, yieldQty: Number(data?.get("yield")),
          lines: lines.map(({ id, qty }) => ({
            item_id: id, qty_base: Number(qty), base_unit: byId.get(id)?.base_unit,
          })),
        });
        if (result.error) setError(result.error);
        else close(output.name + (data ? " recipe saved." : " recipe removed."));
      } catch {
        setError("Could not confirm changes. Refresh to check the recipe.");
      }
    });
  }

  return (
    <form className="rounded-[12px] border border-border bg-surface p-4 sm:p-6"
      onSubmit={(event) => { event.preventDefault(); if (!confirming) submit(new FormData(event.currentTarget)); }}>
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <legend className="mb-4 text-lg font-semibold">{recipe ? "Edit recipe" : "New recipe"}</legend>
        <div className="grid gap-3 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_12rem]">
          <label className="min-w-0">Output item
            <select className={input} value={outputId} required disabled={!!recipe} onChange={(e) => {
              const next = outputs.find((item) => item.id === e.target.value);
              setOutputId(e.target.value);
              if (next?.item_type === "prep") {
                setLines(lines.map((line) => byId.get(line.id)?.item_type === "prep" ? { id: "", qty: "" } : line));
              }
            }}>
              <option value="" disabled>Choose a product or prep item</option>
              {outputs.map((item) => <option key={item.id} value={item.id}>{itemName(item)} · {ITEM_TYPE_LABELS[item.item_type]}</option>)}
            </select>
          </label>
          <label>Yield per batch{output && " (" + output.base_unit + ")"}
            <input {...amount} className={input + " tabular"} name="yield" defaultValue={recipe?.yield_qty ?? 1} />
          </label>
        </div>
        {output && (
          <div className="border-t border-border pt-4">
            <h2 className="font-semibold">Ingredients</h2>
            <p className="mb-3 text-sm text-ink-muted">{output.item_type === "prep"
              ? "Use raw ingredients and supplies. Recording prep deducts them from stock."
              : "Use ingredients, supplies or prepared stock. Saving this recipe leaves stock unchanged."}</p>
            {!choices.length && <p>Add ingredients in <Link className="text-accent underline" href="/inventory">Inventory</Link> first.</p>}
            {choices.length > 0 && lines.map((line, index) => {
              const item = byId.get(line.id);
              return (
                <div key={index} className="mb-3 grid grid-cols-[minmax(0,1fr)_44px] items-end gap-2 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_12rem_44px]">
                  <label className="col-span-2 min-w-0 sm:col-span-1">Ingredient {index + 1}
                    <select required className={input} value={line.id} onChange={(event) =>
                      setLines(lines.map((row, i) => i === index ? { id: event.target.value, qty: "" } : row))}>
                      <option value="">Choose an ingredient</option>
                      {choices.map((choice) => (
                        <option key={choice.id} value={choice.id} disabled={lines.some((row, i) => i !== index && row.id === choice.id)}>
                          {itemName(choice)} ({choice.base_unit})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>Quantity{item && " (" + item.base_unit + ")"}
                    <input {...amount} className={input + " tabular"} value={line.qty} onChange={(event) =>
                      setLines(lines.map((row, i) => i === index ? { ...row, qty: event.target.value } : row))} />
                  </label>
                  <button type="button" disabled={lines.length === 1} aria-label={"Remove ingredient " + (index + 1)}
                    className="grid size-11 place-items-center rounded-[6px] text-ink-muted hover:bg-mist disabled:opacity-30"
                    onClick={() => setLines(lines.filter((_, i) => i !== index))}><X size={18} /></button>
                </div>
              );
            })}
            {lines.length < Math.min(100, choices.length) && (
              <button type="button" className={button + " text-accent"} onClick={() => setLines([...lines, { id: "", qty: "" }])}>
                <Plus size={16} /> Add ingredient
              </button>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-danger">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          {confirming ? (
            <>
              <p className="w-full">Remove this recipe? Existing stock and past batches will stay in the ledger.</p>
              <button type="button" className={button} onClick={() => setConfirming(false)}>Keep recipe</button>
              <HoldButton action="Remove recipe" disabled={pending} onConfirm={() => submit(null)} />
            </>
          ) : (
            <>
              {recipe && <button type="button" className={button + " mr-auto text-danger"} onClick={() => setConfirming(true)}>Remove recipe</button>}
              <button type="button" className={button} onClick={() => close("")}>Cancel</button>
              <button disabled={!output || !choices.length} className={primary}>{pending ? "Saving…" : "Save recipe"}</button>
            </>
          )}
        </div>
      </fieldset>
    </form>
  );
}

export function RecipeBook({ items, recipes, costing }: { items: RecipeItem[]; recipes: Recipe[]; costing: boolean }) {
  const [editing, setEditing] = useState<Recipe | "new" | null>(null);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const byId = new Map(items.map((item) => [item.id, item]));
  const byOutput = new Map(recipes.map((recipe) => [recipe.output_id, recipe]));
  const outputs = items.filter((item) => item.item_type === "prep" || item.item_type === "product");
  const unused = outputs.filter((item) => !byOutput.has(item.id));
  const visible = outputs.filter((item) => byOutput.has(item.id) && itemName(item).toLowerCase().includes(search.toLowerCase().trim()));

  if (editing) return <RecipeEditor items={items} outputs={editing === "new" ? unused : outputs}
    recipe={editing === "new" ? undefined : editing} close={(notice) => {
      setEditing(null);
      setMessage(notice);
      if (notice) setSearch("");
    }} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {!!recipes.length && <label className="flex-1 text-sm font-medium">Search recipes
          <input type="search" className={input} placeholder="Name or SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>}
        {unused.length ? (
          <button className={primary} onClick={() => setEditing("new")}><Plus size={17} /> New recipe</button>
        ) : (
          <Link className={button + " text-accent"} href="/inventory">Add an output item in Inventory</Link>
        )}
      </div>
      {message && <p role="status" className="text-accent">{message}</p>}
      {!visible.length ? <p className="text-ink-muted">{recipes.length ? "No matching recipes."
        : "Each finished product or prep item can have one recipe. Add raw ingredients or supplies in Inventory first."}</p> : (
        <ul className="divide-y divide-border rounded-[12px] border border-border bg-surface">
          {visible.map((item) => {
            const recipe = byOutput.get(item.id)!;
            return (
              <li key={item.id} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 break-words">
                    <h2 className="font-semibold">{itemName(item)}</h2>
                    <p className="text-sm text-ink-muted">{ITEM_TYPE_LABELS[item.item_type]} · Yields {formatQty(recipe.yield_qty, item.base_unit, 4)}</p>
                  </div>
                  <button className={button + " text-accent"} onClick={() => setEditing(recipe)}>Edit<span className="sr-only"> {item.name}</span></button>
                </div>
                {costing && <Link href={`/inventory/costing?item=${item.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">
                  Cost and margin<span className="sr-only"> for {item.name}</span>
                </Link>}
                <details className="mt-1">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">{recipe.recipe_items.length} ingredient{recipe.recipe_items.length !== 1 && "s"}</summary>
                  <ul className="divide-y divide-border">
                    {recipe.recipe_items.map((line) => {
                      const ingredient = byId.get(line.item_id);
                      return <li key={line.item_id} className="flex justify-between gap-2 py-2">
                        <span className="min-w-0 break-words">{ingredient ? itemName(ingredient) : "Unavailable item"}</span>
                        <span className="tabular shrink-0 text-right">{formatQty(line.qty_base, ingredient?.base_unit ?? "", 4)}</span>
                      </li>;
                    })}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
