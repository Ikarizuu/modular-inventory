"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Plus, Search, X } from "lucide-react";
import { saveItem, recordStockIn } from "@/app/(app)/inventory/actions";
import { formatDualQty } from "@/lib/inventory/units";
import { ITEM_TYPE_LABELS, stockStatus } from "@/lib/inventory/ledger";
import type { CustomFieldDefinition, Item, Location } from "@/types/database";

type InventoryRow = Item & { stock: number };
type Category = { id: string; name: string };
type PriceRow = { cost_per_base_unit: number } | null;

const inputClass = "mt-1 min-h-10 w-full rounded-control border border-border-strong bg-surface px-3 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-accent";
const labelClass = "block text-[13px] font-medium text-ink";
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-control bg-accent px-3.5 text-sm font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-wait disabled:opacity-60";

export function InventoryWorkspace({ items, categories, locations, fields, isOwner }: {
  items: InventoryRow[];
  categories: Category[];
  locations: Location[];
  fields: CustomFieldDefinition[];
  isOwner: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const filtered = useMemo(() => items.filter((item) => {
    const matches = `${item.name} ${item.sku ?? ""} ${item.supplier ?? ""}`.toLowerCase().includes(query.toLowerCase());
    return matches && (status === "all" || stockStatus(item.stock, Number(item.low_stock_threshold)) === status);
  }), [items, query, status]);
  const lowCount = items.filter((item) => stockStatus(item.stock, Number(item.low_stock_threshold)) !== "ok").length;
  const open = (item?: Item) => { setEditing(item ?? null); setShowForm(true); };
  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">Inventory</h1><p className="mt-1 text-sm text-ink-muted">{items.length} items · {lowCount} need attention</p></div>
      {isOwner && <button type="button" className={buttonClass} onClick={() => open()}><Plus size={16} /> Add item</button>}
    </header>
    <div className="flex flex-col gap-3 sm:flex-row">
      <label className="relative min-w-0 flex-1"><span className="sr-only">Search inventory</span><Search size={16} className="absolute left-3 top-3 text-ink-muted"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, SKU, supplier" className={`${inputClass} mt-0 pl-9`} /></label>
      <label className="sm:w-48"><span className="sr-only">Filter by stock status</span><select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClass} mt-0`}><option value="all">All stock levels</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="ok">In stock</option></select></label>
    </div>
    <div className="overflow-hidden rounded-panel border border-border bg-surface">
      {filtered.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b border-border bg-mist/60 text-xs font-semibold text-ink-muted"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">On hand</th><th className="px-4 py-3">Reorder at</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr></thead><tbody className="divide-y divide-border">{filtered.map((item) => { const state = stockStatus(item.stock, Number(item.low_stock_threshold)); const tone = state === "out" ? "text-danger bg-danger-soft" : state === "low" ? "text-warn bg-warn-soft" : "text-accent bg-accent-soft"; return <tr key={item.id} className="hover:bg-mist/40"><td className="px-4 py-3"><Link className="font-semibold text-ink hover:text-accent" href={`/inventory/${item.id}`}>{item.name}</Link><p className="text-xs text-ink-muted">{item.sku || "No SKU"}</p></td><td className="px-4 py-3 text-ink-muted">{ITEM_TYPE_LABELS[item.item_type]}</td><td className="px-4 py-3 tabular font-medium">{formatDualQty(item.stock, item.base_unit, item.purchase_unit, Number(item.conversion_factor))}</td><td className="px-4 py-3 tabular text-ink-muted">{formatDualQty(Number(item.low_stock_threshold), item.base_unit, item.purchase_unit, Number(item.conversion_factor))}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{state === "out" ? "Out" : state === "low" ? "Low" : "In stock"}</span></td><td className="px-4 py-3 text-right">{isOwner && <button type="button" onClick={() => open(item)} className="min-h-9 rounded-control px-2.5 font-medium text-accent hover:bg-accent-soft">Edit</button>}</td></tr>; })}</tbody></table></div> : <div className="px-5 py-12 text-center"><p className="font-semibold">{items.length ? "No matching items" : "Your inventory is empty"}</p><p className="mt-1 text-sm text-ink-muted">{items.length ? "Try another search or stock filter." : "Add your first item to start tracking stock."}</p>{!items.length && isOwner && <button className={`${buttonClass} mt-4`} onClick={() => open()}><Plus size={16}/> Add item</button>}</div>}
    </div>
    {showForm && <ItemDialog item={editing} categories={categories} fields={fields} onClose={() => setShowForm(false)} />}
    {locations.length === 0 && <p className="text-sm text-warn">Add a location in Settings before recording stock.</p>}
  </section>;
}

function ItemDialog({ item, categories, fields, onClose }: { item: Item | null; categories: Category[]; fields: CustomFieldDefinition[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [baseUnit, setBaseUnit] = useState(item?.base_unit ?? "pcs");
  const [purchaseUnit, setPurchaseUnit] = useState(item?.purchase_unit ?? "");
  const [custom, setCustom] = useState<Record<string, unknown>>(item?.custom_fields ?? {});
  const [cost, setCost] = useState("");
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveItem({ id: item?.id, name: data.get("name"), sku: data.get("sku"), category_id: data.get("category_id"), item_type: data.get("item_type"), base_unit: baseUnit, purchase_unit: purchaseUnit, conversion_factor: data.get("conversion_factor") || "1", low_stock_threshold: data.get("threshold"), supplier: data.get("supplier"), custom_fields: custom, cost_per_base_unit: cost === "" ? undefined : cost });
      if (result.error) setError(result.error); else onClose();
    });
  }
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="item-dialog-title" className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-panel border border-border bg-surface p-5 shadow-xl sm:rounded-panel sm:p-6"><header className="mb-5 flex items-center justify-between"><div><h2 id="item-dialog-title" className="text-lg font-semibold">{item ? "Edit item" : "Add item"}</h2><p className="text-sm text-ink-muted">Set how it is measured and tracked.</p></div><button type="button" aria-label="Close" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-control hover:bg-mist"><X size={18}/></button></header>
    <form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label className={labelClass}>Item name<input required name="name" defaultValue={item?.name} className={inputClass}/></label><label className={labelClass}>SKU<input name="sku" defaultValue={item?.sku ?? ""} className={inputClass}/></label><label className={labelClass}>Category<select name="category_id" defaultValue={item?.category_id ?? ""} className={inputClass}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className={labelClass}>Item type<select name="item_type" defaultValue={item?.item_type ?? "raw"} className={inputClass}>{Object.entries(ITEM_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className={labelClass}>Base unit<input required value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} placeholder="g, mL, pcs" className={inputClass}/><span className="mt-1 block text-xs font-normal text-ink-muted">Smallest unit used for stock tracking.</span></label><label className={labelClass}>Purchase unit<input value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} placeholder="kg, box, bottle" className={inputClass}/></label>{purchaseUnit && <label className={labelClass}>Base units per {purchaseUnit}<input required name="conversion_factor" type="number" min="0.0001" step="any" defaultValue={item?.conversion_factor ?? 1} className={inputClass}/></label>}<label className={labelClass}>Low stock alert<input required name="threshold" type="number" min="0" step="any" defaultValue={item?.low_stock_threshold ?? 0} className={inputClass}/></label><label className={labelClass}>Supplier<input name="supplier" defaultValue={item?.supplier ?? ""} className={inputClass}/></label></div>
    {fields.length > 0 && <div className="border-t border-border pt-4"><h3 className="mb-3 font-semibold">Additional details</h3><div className="grid gap-4 sm:grid-cols-2">{fields.map((field) => <label key={field.id} className={labelClass}>{field.label}{field.field_type === "select" ? <select required={field.is_required} value={String(custom[field.field_key] ?? "")} onChange={(e) => setCustom({ ...custom, [field.field_key]: e.target.value || null })} className={inputClass}><option value="">Choose…</option>{field.options.map((option) => <option key={option}>{option}</option>)}</select> : field.field_type === "boolean" ? <span className="mt-2 flex items-center gap-2 font-normal"><input type="checkbox" checked={Boolean(custom[field.field_key])} onChange={(e) => setCustom({ ...custom, [field.field_key]: e.target.checked })}/>{field.label}</span> : <input required={field.is_required} type={field.field_type === "number" ? "number" : field.field_type === "date" ? "date" : "text"} value={String(custom[field.field_key] ?? "")} onChange={(e) => setCustom({ ...custom, [field.field_key]: field.field_type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : (e.target.value || null) })} className={inputClass}/>}</label>)}</div></div>}
    <label className={labelClass}>Cost per {baseUnit}<input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={inputClass} placeholder="Optional"/><span className="mt-1 block text-xs font-normal text-ink-muted">Owner only. Used for stock cost records.</span></label>
    {error && <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}<div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" onClick={onClose} className="min-h-10 rounded-control border border-border px-4 font-medium">Cancel</button><button disabled={pending} className={buttonClass}>{pending ? "Saving…" : item ? "Save changes" : "Create item"}</button></div></form></section></div>;
}

export function EditItemButton({ item, categories, fields }: { item: Item; categories: Category[]; fields: CustomFieldDefinition[] }) {
  const [open, setOpen] = useState(false);
  return <>{<button type="button" className="min-h-10 rounded-control border border-border bg-surface px-3.5 text-sm font-semibold hover:bg-mist" onClick={() => setOpen(true)}>Edit item</button>}{open && <ItemDialog item={item} categories={categories} fields={fields} onClose={() => setOpen(false)} />}</>;
}

export function StockInForm({ item, locations }: { item: Item; locations: Location[] }) {
  const [pending, startTransition] = useTransition(); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); setError(""); setMessage(""); startTransition(async () => { const result = await recordStockIn({ item_id: item.id, location_id: data.get("location_id"), quantity: data.get("quantity"), unit_mode: data.get("unit_mode"), batch_code: data.get("batch_code"), expires_at: data.get("expires_at"), note: data.get("note") }); if (result.error) setError(result.error); else { setMessage("Stock recorded."); form.reset(); } }); }
  return <form onSubmit={submit} className="space-y-3 rounded-panel border border-border bg-surface p-4"><h2 className="font-semibold">Stock in</h2>{locations.length === 0 ? <p className="text-sm text-ink-muted">No available locations.</p> : <><label className={labelClass}>Location<select name="location_id" required className={inputClass}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label><div className="grid grid-cols-2 gap-3"><label className={labelClass}>Quantity<input name="quantity" type="number" min="0.0001" step="any" required className={inputClass}/></label><label className={labelClass}>Unit<select name="unit_mode" className={inputClass}><option value="base">{item.base_unit}</option>{item.purchase_unit && <option value="purchase">{item.purchase_unit}</option>}</select></label></div><div className="grid grid-cols-2 gap-3"><label className={labelClass}>Batch code<input name="batch_code" className={inputClass}/></label><label className={labelClass}>Expiry date<input name="expires_at" type="date" className={inputClass}/></label></div><label className={labelClass}>Note<textarea name="note" rows={2} className={inputClass}/></label><button disabled={pending} className={`${buttonClass} w-full`}>{pending ? "Recording…" : "Record stock in"}</button>{message && <p role="status" className="text-sm text-accent">{message}</p>}{error && <p role="alert" className="text-sm text-danger">{error}</p>}</>}</form>;
}

export function ItemDetailHeader({ item, category, isOwner, price }: { item: Item; category: string | null; isOwner: boolean; price: PriceRow }) {
  return <header className="flex flex-wrap items-start justify-between gap-4"><div><Link href="/inventory" className="text-sm font-medium text-accent hover:underline">← Inventory</Link><h1 className="mt-2 text-2xl font-semibold tracking-tight">{item.name}</h1><p className="mt-1 text-sm text-ink-muted">{category || ITEM_TYPE_LABELS[item.item_type]}{item.sku ? ` · ${item.sku}` : ""}{item.supplier ? ` · ${item.supplier}` : ""}</p></div>{isOwner && price && <div className="rounded-panel border border-border bg-surface px-4 py-3"><p className="text-xs text-ink-muted">Cost / {item.base_unit}</p><p className="tabular font-semibold">{Number(price.cost_per_base_unit).toFixed(2)}</p></div>}</header>;
}
