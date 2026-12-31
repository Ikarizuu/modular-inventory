import { useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { lineAmount, sizesFor, type MenuItem, type TicketLine } from "@/lib/sales/pos";
import { formatCurrency } from "@/lib/utils/currency";

const tap = "grid size-11 shrink-0 place-items-center rounded-[6px] hover:bg-mist disabled:opacity-40";
const field = "block min-h-11 w-full rounded-[6px] border border-border-strong bg-surface px-2 text-base";

export function OrderLine({ line, menu, currency, update, remove }: {
  line: TicketLine;
  menu: MenuItem[];
  currency: string;
  update: (patch: Partial<TicketLine>) => void;
  remove: () => void;
}) {
  const { item, qty, addons, modifier } = line;
  const [open, setOpen] = useState(false);
  const sizes = sizesFor(item, menu);
  const money = (amount: number) => formatCurrency(amount, currency, 4);
  return (
    <li className="space-y-1 py-3">
      <div className="flex items-baseline justify-between gap-2 font-semibold">
        <span className="break-words">{item.name}</span>
        <span className="tabular">{money(lineAmount(line).toNumber())}</span>
      </div>
      <p className="tabular text-sm text-ink-muted">{money(item.selling_price)} / {item.base_unit}</p>
      {addons.map((addon) => (
        <div key={addon.id} className="flex items-center justify-between gap-1 text-sm">
          <span>+ {addon.name} <span className="tabular text-ink-muted">({money(addon.selling_price)} each)</span></span>
          <button aria-label={"Remove add-on " + addon.name} className={tap}
            onClick={() => update({ addons: addons.filter((entry) => entry.id !== addon.id) })}>
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
      {modifier && <p className="break-words text-sm text-ink-muted">{modifier}</p>}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center rounded-[6px] border border-border">
          <button className={tap} disabled={qty === 1} aria-label={"Decrease " + item.name}
            onClick={() => update({ qty: qty - 1 })}><Minus size={18} aria-hidden /></button>
          <span className="tabular min-w-8 text-center font-semibold">{qty}</span>
          <button className={tap} disabled={qty === 9999} aria-label={"Increase " + item.name}
            onClick={() => update({ qty: qty + 1 })}><Plus size={18} aria-hidden /></button>
        </div>
        <button className="min-h-11 px-2 text-sm font-medium text-danger" aria-label={"Remove " + item.name}
          onClick={remove}>Remove</button>
      </div>
      <div>
        <button className="min-h-11 py-3 text-left text-sm font-medium text-accent"
          aria-expanded={open} onClick={() => setOpen(!open)}>
          {sizes.length > 1 ? "Size, add-ons and notes" : "Add-ons and notes"}
        </button>
        {open && <div className="space-y-3 bg-mist p-3 text-sm">
          {sizes.length > 1 && <label className="block">Size
            <select className={field} value={item.id} onChange={(event) => {
              const size = sizes.find((entry) => entry.id === event.target.value);
              if (size) update({ item: size });
            }}>
              {sizes.map((size) => <option key={size.id} value={size.id}>{size.name} · {money(size.selling_price)}</option>)}
            </select>
          </label>}
          <label className="block">Add-on per serving
            <select className={field} value="" disabled={addons.length >= 20} onChange={(event) => {
              const addon = menu.find((entry) => entry.id === event.target.value);
              if (addon) update({ addons: [...addons, addon] });
            }}>
              <option value="">Choose an item</option>
              {menu.filter((entry) => entry.id !== item.id && !sizes.includes(entry) && !addons.some((a) => a.id === entry.id))
                .map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {money(entry.selling_price)}</option>)}
            </select>
          </label>
          <label className="block">Preparation note
            <input className={field} maxLength={120} placeholder="e.g. Less ice" value={modifier}
              onChange={(e) => update({ modifier: e.target.value })} />
          </label>
          <p className="text-ink-muted">{qty > 1 && "Changes apply to all " + qty + " on this line. "}Notes don’t change price or stock.</p>
        </div>}
      </div>
    </li>
  );
}
