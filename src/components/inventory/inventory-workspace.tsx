"use client";

import { ItemPhoto, PhotoEditor, type PhotoChange } from "./item-photo";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { BookOpen, Calculator, CalendarClock, ClipboardCheck, CookingPot, Plus, Search, X } from "lucide-react";
import { saveItem, recordStockIn } from "@/app/(app)/inventory/actions";
import { formatDualQty, formatQty } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils/currency";
import { ITEM_TYPE_LABELS, stockStatus } from "@/lib/inventory/ledger";
import type { CustomFieldDefinition, Item, Location } from "@/types/database";

type CatalogItem = Item & { photo?: string };
type InventoryRow = CatalogItem & { byLocation: Record<string, number> };
type Category = { id: string; name: string };
type PriceRow = { cost_per_base_unit: number | null } | null;

const inputClass = "mt-1 min-h-11 w-full rounded-[6px] border border-border-strong bg-surface px-3 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-accent";
const labelClass = "block text-[13px] font-medium text-ink";
const buttonClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] bg-accent px-3.5 text-sm font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-wait disabled:opacity-60";

export function InventoryWorkspace({ items, categories, locations, fields, isOwner, expiration, conversions, recipes, prep, costing }: {
  costing: boolean;
  recipes: boolean;
  prep: boolean;
  items: InventoryRow[];
  categories: Category[];
  locations: Location[];
  fields: CustomFieldDefinition[];
  isOwner: boolean;
  conversions: boolean;
  expiration: boolean;
}) {
  const [visible, setVisible] = useState(60);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [selectedLocation, setLocation] = useState("");
  const location = locations.length > 1 ? selectedLocation : "";
  const filters = Number(!!categories.length) + Number(!!locations.length) + Number(locations.length > 1);
  const rows = useMemo(() => {
    const places = locations.filter((place) => !location || place.id === location);
    return items.map((item) => {
      const balances = places.map((place) => {
        const qty = item.byLocation[place.id] ?? 0;
        return { place, qty, state: stockStatus(qty, item.low_stock_threshold) };
      });
      const alerts = balances.filter((entry) => entry.state !== "ok");
      const total = balances.reduce((sum, entry) => sum + entry.qty, 0);
      return { item, total, alerts };
    });
  }, [items, locations, location]);
  const search = query.trim().toLowerCase();
  const filtered = rows.filter(({ item, alerts }) => {
    if (category && item.category_id !== category) return false;
    const matches = `${item.name} ${item.sku ?? ""} ${item.supplier ?? ""}`.toLowerCase().includes(search);
    if (!matches || status === "all") return matches;
    if (status === "attention") return alerts.length > 0;
    if (status === "ok") return !alerts.length;
    return alerts.some((entry) => entry.state === status);
  });
  const lowCount = rows.filter(({ alerts }) => alerts.length).length;
  const multi = locations.length > 1 && !location;
  const open = (item?: CatalogItem) => { setEditing(item ?? null); setShowForm(true); };
  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
        <p className="tabular mt-1 text-ink-muted">{items.length} items{locations.length > 0 && `, ${lowCount} need attention`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link prefetch={false} href="/inventory/counts" className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium hover:bg-mist">
          <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden /> Stock counts
        </Link>
        {expiration && (
          <Link prefetch={false} href="/inventory/expiring" className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium hover:bg-mist">
            <CalendarClock size={16} strokeWidth={1.75} aria-hidden /> Expiration
          </Link>
        )}
        {isOwner && costing && (
          <Link prefetch={false} href="/inventory/costing" className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium lg:hidden">
            <Calculator size={16} strokeWidth={1.75} aria-hidden /> Cost and margin
          </Link>
        )}
        {isOwner && recipes && (
          <Link prefetch={false} href="/recipes" className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium lg:hidden">
            <BookOpen size={16} strokeWidth={1.75} aria-hidden /> Recipes
          </Link>
        )}
        {prep && (
          <Link prefetch={false} href="/recipes/prep-batches" className="inline-flex min-h-11 items-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium lg:hidden">
            <CookingPot size={16} strokeWidth={1.75} aria-hidden /> Prep batches
          </Link>
        )}
        {isOwner && <button type="button" className={`${buttonClass} min-h-11`} onClick={() => open()}><Plus size={16} /> Add item</button>}
      </div>
    </header>
    <div className={"grid gap-3 " + [
      "", "sm:grid-cols-[2fr_1fr]", "sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]",
      "sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]",
    ][filters]}>
      <label className={"search-unroll relative min-w-0" + (filters === 2 ? " sm:col-span-2 lg:col-span-1" : "")}>
        <span className="sr-only">Search inventory</span>
        <Search size={16} className="absolute left-3 top-3.5 text-ink-muted" aria-hidden />
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setVisible(60); }}
          placeholder="Name, SKU or supplier" className={`${inputClass} mt-0 min-h-11 pl-9`} />
      </label>
      {!!categories.length && (
        <label className="min-w-0">
          <span className="sr-only">Category</span>
          <select value={category} onChange={(event) => { setCategory(event.target.value); setVisible(60); }} className={`${inputClass} mt-0`}>
            <option value="">All categories</option>
            {categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
      )}
      {!!locations.length && (
        <>
          {locations.length > 1 && (
            <label className="min-w-0">
              <span className="sr-only">Location</span>
              <select value={location} onChange={(e) => { setLocation(e.target.value); setVisible(60); }} className={`${inputClass} mt-0 min-h-11`}>
                <option value="">All locations</option>
                {locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
              </select>
            </label>
          )}
          <label className="min-w-0">
            <span className="sr-only">Stock status</span>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setVisible(60); }} className={`${inputClass} mt-0 min-h-11`}>
              <option value="all">All stock levels</option>
              <option value="attention">Needs attention ({lowCount})</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="ok">{multi ? "In stock everywhere" : "In stock"}</option>
            </select>
          </label>
        </>
      )}
    </div>
    <div className="overflow-hidden rounded-[12px] border border-border bg-surface">
      {filtered.length ? (
        <>
          <div className="hidden grid-cols-[2fr_1fr_1fr_2fr_48px] gap-3 bg-mist px-4 py-3 text-right text-xs font-medium text-ink-muted md:grid">
            <span className="text-left">Item</span>
            <span>{multi ? "Total on hand" : "On hand"}</span>
            <span>Reorder at</span>
            <span className="text-left">{multi ? "Location alerts" : "Status"}</span>
          </div>
          <ul className="divide-y divide-border">
            {filtered.slice(0, visible).map(({ item, total, alerts }) => (
              <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[2fr_1fr_1fr_2fr_48px]">
                <Link prefetch={false} className="flex min-h-11 min-w-0 items-center gap-2 break-words font-semibold hover:text-accent" href={`/inventory/${item.id}`}>
                  <ItemPhoto src={item.photo} className="size-11 shrink-0" />
                  <span className="min-w-0">{item.name}
                    <span className="block text-xs font-medium text-ink-muted">{[item.sku, ITEM_TYPE_LABELS[item.item_type]].filter(Boolean).join(" / ")}</span>
                  </span>
                </Link>
                <span className="tabular break-words text-right font-semibold">
                  {locations.length ? formatDualQty(total, item.base_unit, conversions ? item.purchase_unit : null, item.conversion_factor) : "—"}
                </span>
                <span className="tabular text-xs font-medium text-ink-muted md:text-right md:text-sm">
                  <span className="md:sr-only">Reorder at </span>
                  {formatQty(item.low_stock_threshold, item.base_unit, 4)}
                </span>
                <div className="col-span-2 row-start-3 min-w-0 space-y-1 break-words text-[13px] font-medium md:col-auto md:row-auto">
                  {!locations.length ? "No location" : !alerts.length ? (
                    <span className="text-accent">{multi ? "In stock everywhere" : "In stock"}</span>
                  ) : alerts.map(({ place, state, qty }) => (
                    <p key={place.id} className={state === "out" ? "text-danger" : "text-warn"}>
                      {state === "out" ? "Out of stock" : "Low stock"}
                      {multi && <span className="tabular"> at {place.name} ({formatQty(qty, item.base_unit, 4)})</span>}
                    </p>
                  ))}
                </div>
                {isOwner && (
                  <button type="button" onClick={() => open(item)}
                    className="col-start-2 row-start-2 min-h-11 min-w-11 justify-self-end rounded-[6px] font-medium text-accent hover:bg-accent-soft md:col-auto md:row-auto">
                    Edit<span className="sr-only"> {item.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {filtered.length > visible && <button type="button" onClick={() => setVisible(n => n + 60)}
            className="min-h-11 w-full border-t border-border font-medium text-accent hover:bg-mist">
            Show more items ({filtered.length - visible} left)
          </button>}
        </>
      ) : (
        <div className="px-5 py-12 text-center">
          <p className="font-semibold">{items.length ? "No matching items" : "Your inventory is empty"}</p>
          <p className="mt-1 text-ink-muted">{items.length ? "Try another search or stock filter."
            : isOwner ? "Add your first item to start tracking stock." : "Ask the owner to add an item."}</p>
        </div>
      )}
    </div>
    {showForm && <ItemDialog item={editing} conversions={conversions} categories={categories} fields={fields} onClose={() => setShowForm(false)} />}
    {!locations.length && <p className="text-warn">{isOwner ? "Add a location before recording stock." : "Ask the owner to assign you a location."}</p>}
  </section>;
}

type ItemEditorProps = {
  item: CatalogItem | null;
  categories: Category[];
  fields: CustomFieldDefinition[];
  conversions: boolean;
};

function ItemDialog({ item, categories, fields, conversions, onClose }: ItemEditorProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [baseUnit, setBaseUnit] = useState(item?.base_unit ?? "pcs");
  const [purchaseUnit, setPurchaseUnit] = useState(conversions ? item?.purchase_unit ?? "" : "");
  const [photo, setPhoto] = useState<PhotoChange>(null);
  const [preparing, setPreparing] = useState(false);
  const [savedId, setSavedId] = useState(item?.id);
  const archivedCategory = item?.category_id && !categories.some((category) => category.id === item.category_id);
  const lockedBase = !conversions && !!item?.purchase_unit;
  useEffect(() => { dialog.current?.showModal(); }, []);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || preparing) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const photoData = new FormData();
    if (photo) photoData.set("photo", photo);
    const custom = Object.fromEntries(fields.map((field) => {
      const value = data.get("custom_" + field.field_key);
      if (!value) return [field.field_key, null];
      if (field.field_type === "boolean") return [field.field_key, value === "true"];
      if (field.field_type === "number") return [field.field_key, Number(value)];
      return [field.field_key, value];
    }));
    startTransition(async () => {
      try {
        const result = await saveItem({
          id: savedId, name: data.get("name"), sku: data.get("sku"),
          category_id: data.get("category_id"), item_type: data.get("item_type"),
          base_unit: baseUnit, purchase_unit: conversions ? purchaseUnit : undefined,
          conversion_factor: data.get("conversion_factor") || "1",
          low_stock_threshold: data.get("threshold"), supplier: data.get("supplier"),
          custom_fields: custom, cost_per_base_unit: data.get("cost") || undefined,
        }, photoData);
        if (result.id) setSavedId(result.id);
        if (result.error) setError(result.error);
        else onClose();
      } catch {
        setError("Could not confirm the save. Check your inventory before retrying.");
      }
    });
  }
  return (
    <dialog ref={dialog} aria-labelledby="item-dialog-title" onCancel={event => pending ? event.preventDefault() : onClose()}
      className="m-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-panel border border-border bg-surface p-5 text-ink backdrop:bg-ink/40 sm:p-6">
      <header className="mb-5 flex items-center justify-between">
        <div>
          <h2 id="item-dialog-title" className="text-lg font-semibold">{item ? "Edit item" : "Add item"}</h2>
          <p className="text-sm text-ink-muted">Set how it is measured and tracked.</p>
        </div>
        <button type="button" aria-label="Close" disabled={pending} onClick={onClose} className="grid size-11 place-items-center rounded-[6px] hover:bg-mist">
          <X size={18} />
        </button>
      </header>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          <PhotoEditor src={item?.photo} change={photo} onChange={setPhoto} onBusy={setPreparing} busy={preparing} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Item name<input required name="name" defaultValue={item?.name} className={inputClass} /></label>
            <label className={labelClass}>SKU<input name="sku" defaultValue={item?.sku ?? ""} className={inputClass} /></label>
            <label className={labelClass}>Category
              <select name="category_id" defaultValue={item?.category_id ?? ""} className={inputClass}>
                <option value="">No category</option>
                {archivedCategory && <option value={item?.category_id ?? ""}>Current category (archived)</option>}
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label className={labelClass}>Item type
              <select name="item_type" defaultValue={item?.item_type ?? "raw"} className={inputClass}>
                {Object.entries(ITEM_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className={labelClass}>Base unit
              <input required readOnly={lockedBase} value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} placeholder="g, mL, pcs" className={inputClass} />
              <span className="mt-1 block text-xs font-normal text-ink-muted">
                {lockedBase ? "Enable unit conversions to change this unit." : "Smallest unit used for stock tracking."}
              </span>
            </label>
            {conversions && <label className={labelClass}>Purchase unit
              <input value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} placeholder="kg, box, bottle" className={inputClass} />
            </label>}
            {conversions && purchaseUnit && <label className={labelClass}>Base units per {purchaseUnit}
              <input required name="conversion_factor" type="number" min="0.0001" step="any" defaultValue={item?.conversion_factor ?? 1} className={inputClass} />
            </label>}
            <label className={labelClass}>Low stock alert
              <input required name="threshold" type="number" min="0" step="any" defaultValue={item?.low_stock_threshold ?? 0} className={inputClass} />
            </label>
            <label className={labelClass}>Supplier<input name="supplier" defaultValue={item?.supplier ?? ""} className={inputClass} /></label>
          </div>
          {fields.length > 0 && (
            <fieldset className="border-t border-border pt-4">
              <legend className="font-semibold">Additional details</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((field) => {
                  const value = String(item?.custom_fields[field.field_key] ?? "");
                  const props = { name: "custom_" + field.field_key, required: field.is_required, defaultValue: value, className: inputClass };
                  return (
                    <label key={field.id} className={labelClass}>
                      {field.label}{field.is_required && " (required)"}
                      {field.field_type === "boolean" ? (
                        <select {...props}>
                          <option value="">Choose…</option>
                          <option value="true">Yes</option>
                          <option value="false">No</option>
                        </select>
                      ) : field.field_type === "select" ? (
                        <select {...props}>
                          <option value="">Choose…</option>
                          {value && !field.options.includes(value) && <option value={value}>{value} (previous)</option>}
                          {field.options.map((option) => <option key={option}>{option}</option>)}
                        </select>
                      ) : <input {...props} type={field.field_type} step={field.field_type === "number" ? "any" : undefined} />}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <label className={labelClass}>Cost per {baseUnit}
            <input type="number" name="cost" min="0" max="99999999.999999" step="0.000001" className={inputClass} placeholder="Optional" />
            <span className="mt-1 block text-xs font-normal text-ink-muted">Manual stock cost. Leave blank to keep the current value.</span>
          </label>
          {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={onClose} className="min-h-11 rounded-[6px] border border-border px-4 font-medium">Cancel</button>
            <button disabled={pending || preparing} aria-busy={pending} className={buttonClass + " progress-action"}>
              {pending ? "Saving…" : savedId ? "Save changes" : "Create item"}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

export function EditItemButton(props: ItemEditorProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="min-h-11 rounded-[6px] border border-border bg-surface px-3.5 text-sm font-semibold hover:bg-mist" onClick={() => setOpen(true)}>Edit item</button>
    {open && <ItemDialog {...props} onClose={() => setOpen(false)} />}
  </>;
}

export function StockInForm({ item, locations, expiration, conversions }: {
  conversions: boolean;
  item: Item;
  locations: Pick<Location, "id" | "name">[];
  expiration: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await recordStockIn({
        item_id: item.id,
        location_id: data.get("location_id"),
        quantity: data.get("quantity"),
        unit_mode: data.get("unit_mode"),
        batch_code: data.get("batch_code") ?? undefined,
        expires_at: data.get("expires_at") ?? undefined,
        note: data.get("note"),
      });
      if (result.error) setError(result.error);
      else {
        setMessage("Stock recorded.");
        form.reset();
      }
    });
  }

  const field = `${inputClass} min-h-11 min-w-0 rounded-[6px]`;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-[12px] border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">Stock in</h2>
      {!locations.length ? <p className="text-ink-muted">No available locations.</p> : (
        <>
          {locations.length > 1 ? (
            <label className={labelClass}>Location
              <select name="location_id" required className={field}>
                {locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
              </select>
            </label>
          ) : <input type="hidden" name="location_id" value={locations[0]!.id} />}
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>Quantity
              <input name="quantity" type="number" inputMode="decimal" min="0.0001" step="any" required className={field} />
            </label>
            <label className={labelClass}>Unit
              <select name="unit_mode" className={field}>
                <option value="base">{item.base_unit}</option>
                {conversions && item.purchase_unit && <option value="purchase">{item.purchase_unit}</option>}
              </select>
            </label>
          </div>
          {expiration && (
            <>
              <label className={labelClass}>Batch code (optional)
                <input name="batch_code" maxLength={100} className={field} />
              </label>
              <label className={labelClass}>Expiration date (optional)
                <input name="expires_at" type="date" className={`${field} tabular`} />
              </label>
            </>
          )}
          <label className={labelClass}>Note
            <textarea name="note" rows={2} maxLength={500} className={field} />
          </label>
          <button disabled={pending} aria-busy={pending} className={`${buttonClass} progress-action min-h-11 w-full rounded-[6px]`}>
            {pending ? "Recording…" : "Record stock in"}
          </button>
          {message && <p role="status" className="text-accent">{message}</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
        </>
      )}
    </form>
  );
}

export function ItemDetailHeader({ item, category, isOwner, price, currency, costing }: {
  item: CatalogItem;
  category: string | null;
  isOwner: boolean;
  price: PriceRow;
  currency: string;
  costing: boolean;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <ItemPhoto src={item.photo} className="size-20" />
      <div>
        <Link prefetch={false} href="/inventory" className="text-sm font-medium text-accent hover:underline">← Inventory</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{item.name}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {category || ITEM_TYPE_LABELS[item.item_type]}{item.sku && " · " + item.sku}{item.supplier && " · " + item.supplier}
        </p>
      </div>
      {isOwner && price?.cost_per_base_unit != null && (
        <div className="rounded-[12px] border border-border bg-surface px-4 py-3">
          <p className="text-xs font-medium text-ink-muted">Manual cost per {item.base_unit}</p>
          <p className="tabular text-right font-semibold">{formatCurrency(price.cost_per_base_unit, currency, 6)}</p>
        </div>
      )}
      {isOwner && costing && (
        <Link href={`/inventory/costing?item=${item.id}`} className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">
          Cost and margin
        </Link>
      )}
    </header>
  );
}
