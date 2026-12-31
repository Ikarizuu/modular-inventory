"use client";

import { ItemPhoto } from "@/components/inventory/item-photo";
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Search } from "lucide-react";
import { recordOrder } from "@/app/(app)/pos/actions";
import type { StockLocation } from "@/lib/inventory/movements";
import { paymentLabels } from "@/lib/sales/eod";
import { cashChange, checkoutRequest, ticketTotal, type MenuItem, type TicketLine } from "@/lib/sales/pos";
import { formatCurrency } from "@/lib/utils/currency";
import type { SalePaymentMethod } from "@/types/database";
import { OrderLine } from "./order-line";

const field = "min-h-11 min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base";
const primary = "min-h-12 w-full rounded-[6px] bg-accent px-3 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50";
const choice = "min-h-11 rounded-[6px] border border-border-strong bg-surface px-2 text-sm font-medium hover:bg-mist aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent";
const methods = Object.keys(paymentLabels) as SalePaymentMethod[];

export function Register({ locations, menu, currency, photos }: {
  photos: Record<string, string>;
  locations: StockLocation[];
  menu: MenuItem[];
  currency: string;
}) {
  const [location, setLocation] = useState(locations.length === 1 ? locations[0]!.id : "");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [lines, setLines] = useState<TicketLine[]>([]);
  const [expanded, setExpanded] = useState(false);
  const pull = useRef<number | null>(null);
  const dragged = useRef(false);
  const [payment, setPayment] = useState<SalePaymentMethod>("cash");
  const [cash, setCash] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [retry, setRetry] = useState<ReturnType<typeof checkoutRequest> | null>(null);
  const submitting = useRef(false);
  const locked = pending || !!retry;
  const place = locations.find((entry) => entry.id === location);
  const [visible, setVisible] = useState(48);
  const categories = useMemo(() => [...new Set(menu.map(item => item.category)
    .filter((c): c is string => !!c))].sort(), [menu]);
  const term = query.trim().toLowerCase();
  const matches = useMemo(() => menu.filter((item) => (!category || item.category === category)
    && (item.name + " " + (item.sku ?? "")).toLowerCase().includes(term)), [category, menu, term]);
  const total = useMemo(() => ticketTotal(lines), [lines]);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const change = payment === "cash" ? cashChange(cash, total) : null;
  const ready = !!place && !!lines.length && (payment !== "cash" || !!change?.gte(0));
  const money = (value: number) => formatCurrency(value, currency, 4);
  const amount = money(total.toNumber());

  function edit(next: TicketLine[]) {
    setLines(next);
    setCash("");
    setError("");
  }

  function add(item: MenuItem) {
    const existing = lines.find((line) => line.item.id === item.id && !line.modifier && !line.addons.length && line.qty < 9999);
    if (existing) {
      edit(lines.map((line) => line === existing ? { ...line, qty: line.qty + 1 } : line));
    } else if (lines.length < 100) {
      edit([...lines, { id: crypto.randomUUID(), item, qty: 1, modifier: "", addons: [] }]);
    } else {
      setError("This order has reached 100 lines. Finish it before starting another.");
      setExpanded(true);
    }
  }

  async function pay() {
    if (submitting.current || (!retry && !ready)) return;
    const order = retry ?? checkoutRequest(location, currency, payment, cash, lines);
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const result = await recordOrder(order);
      if (result.receipt !== undefined) {
        setReceipt(result.receipt);
        setRetry(null);
        window.scrollTo(0, 0);
      } else {
        setError(result.error);
        setRetry(result.uncertain ? order : null);
      }
    } catch {
      setRetry(order);
      setError("Connection interrupted. Retry the same ticket to check the original receipt.");
    } finally {
      setPending(false);
      submitting.current = false;
    }
  }

  if (receipt) {
    return (
      <section className="mx-auto max-w-md space-y-5 px-4 py-8">
        <div role="status" className="space-y-2">
          <CheckCircle2 className="text-accent" size={32} aria-hidden />
          <h1 className="text-2xl font-semibold tracking-tight">Order recorded</h1>
          <p className="text-ink-muted">{place?.name} · Receipt {receipt.slice(0, 8)}</p>
          <p className="tabular text-3xl font-semibold">{amount}</p>
          <p>{paymentLabels[payment]}{change && <span className="tabular"> · Received {money(Number(cash))}</span>}</p>
          {change && <p className="tabular text-xl font-semibold text-accent">Change {money(change.toNumber())}</p>}
        </div>
        <button className={primary} onClick={() => {
          edit([]); setPayment("cash"); setExpanded(false); setQuery(""); setCategory(""); setReceipt("");
        }}>New order</button>
      </section>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1440px] gap-5 px-4 md:grid-cols-[minmax(0,1fr)_minmax(320px,35%)] lg:px-6">
      <section className="min-w-0 space-y-4 pb-28 pt-4 md:pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Point of sale</h1>
          <select aria-label="Order location" className={field + " max-w-full"} value={location}
            disabled={locked || !!lines.length} onChange={(e) => setLocation(e.target.value)}>
            <option value="" disabled>Choose location</option>
            {locations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </div>
        {!place && <p className="text-sm text-ink-muted">Choose a location to start an order.</p>}
        <div className="flex flex-wrap gap-2">
          <label className="search-unroll relative min-w-0 flex-[2_1_12rem]">
            <Search size={18} className="absolute left-3 top-3 text-ink-muted" aria-hidden />
            <input type="search" className={field + " w-full pl-10"} placeholder="Search name or SKU"
              aria-label="Search name or SKU" value={query} onChange={(event) => { setQuery(event.target.value); setVisible(48); }} />
          </label>
          {!!categories.length && <select className={field + " flex-1 basis-32"} aria-label="Category"
            value={category} onChange={(event) => { setCategory(event.target.value); setVisible(48); }}>
            <option value="">All categories</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>}
        </div>
        {!matches.length && <p role="status">No matches. Try another name, SKU or category.</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {matches.slice(0, visible).map((item) => (
            <button key={item.id} disabled={!place || locked} onClick={() => add(item)}
              aria-label={"Add " + item.name + " for " + money(item.selling_price)}
              className="product-key flex min-h-[88px] min-w-0 flex-col justify-between gap-2 rounded-[8px] border border-border bg-surface p-3 text-left hover:border-accent active:bg-accent-soft disabled:opacity-50">
              <ItemPhoto src={photos[item.id]} className="h-24 w-full" />
              <span className="w-full break-words font-semibold">{item.name}</span>
              <span className="tabular self-end font-medium text-accent">{money(item.selling_price)}</span>
            </button>
          ))}
        </div>
        {matches.length > visible && <button className={choice + " w-full"} onClick={() => setVisible(n => n + 48)}>
          Show more products ({matches.length - visible} left)
        </button>}
      </section>

      <aside aria-label="Order ticket" className="order-ticket safe-bottom fixed inset-x-0 bottom-0 z-10 flex max-h-[90dvh] flex-col border-t border-border-strong bg-surface md:sticky md:top-3 md:my-4 md:max-h-[calc(100dvh-84px-env(safe-area-inset-top))] md:self-start md:rounded-[12px] md:border">
        <button className="flex min-h-16 touch-pan-x items-center justify-between gap-2 px-4 md:hidden"
          aria-expanded={expanded} aria-controls="order-details"
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            pull.current = event.clientY;
            dragged.current = false;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (pull.current === null || !event.isPrimary) return;
            const delta = event.clientY - pull.current;
            if (Math.abs(delta) > 6) dragged.current = true;
            const distance = expanded ? Math.max(0, delta) : Math.min(0, delta);
            event.currentTarget.parentElement?.style.setProperty("--pull", 28 * Math.tanh(distance / 72) + "px");
          }}
          onPointerUp={event => {
            if (pull.current === null || !event.isPrimary) return;
            const delta = event.clientY - pull.current;
            if (Math.abs(delta) > 36) {
              dragged.current = true;
              setExpanded(delta < 0);
            }
          }}
          onLostPointerCapture={event => {
            pull.current = null;
            event.currentTarget.parentElement?.style.removeProperty("--pull");
          }}
          onClick={event => { if (!event.detail || !dragged.current) setExpanded(!expanded); }}>
          <span className="font-medium">{expanded ? "Back to menu" : "View order"} ({count})</span>
          <span className="tabular flex items-center gap-2 text-2xl font-semibold" aria-live="polite">
            {amount}{expanded ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
          </span>
        </button>
        <div id="order-details" className={(expanded ? "ticket-reveal flex" : "hidden") + " min-h-0 flex-col md:flex"}>
          <h2 className="hidden border-b border-border px-4 py-3 text-base font-semibold md:block">Order ticket ({count})</h2>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin]">
            <fieldset disabled={locked} className="min-w-0">
              {!lines.length ? <p className="py-6 text-ink-muted">Tap an item to add it to the order.</p> : (
                <>
                  <ul className="divide-y divide-border">
                    {lines.map((line) => (
                      <OrderLine key={line.id} line={line} currency={currency} menu={menu}
                        remove={() => edit(lines.filter((entry) => entry !== line))}
                        update={(patch) => edit(lines.map((entry) => entry === line ? { ...entry, ...patch } : entry))} />
                    ))}
                  </ul>
                  <div className="space-y-2 border-t border-border py-3">
                    <div role="group" aria-label="Payment method" className="grid grid-cols-3 gap-2">
                      {methods.map((key) => (
                        <button className={choice} key={key} aria-pressed={payment === key}
                          onClick={() => { setPayment(key); setCash(""); setError(""); }}>{paymentLabels[key]}</button>
                      ))}
                    </div>
                    {payment === "cash" && <>
                      <label htmlFor="cash" className="block text-sm font-medium">Cash received ({currency})</label>
                      <div className="flex gap-2">
                        <input id="cash" inputMode="decimal" className={field + " tabular flex-1 text-right"} value={cash}
                          onChange={(event) => setCash(event.target.value)} placeholder="0.00" />
                        <button className={choice} onClick={() => setCash(total.toFixed())}>Exact</button>
                      </div>
                    </>}
                  </div>
                </>
              )}
            </fieldset>
          </div>
          <div className="shrink-0 space-y-2 border-t border-border-strong bg-surface px-4 py-3 md:rounded-b-[12px]">
            <div className="flex items-center justify-between gap-2">
              {!!lines.length && payment === "cash" ? <p role="status" className="tabular font-medium">
                {change ? (change.lt(0) ? "Still due " : "Change ") + money(change.abs().toNumber())
                  : cash ? "Enter up to four decimals." : "Enter cash or tap Exact."}
              </p> : <span className="hidden font-medium md:block">Total</span>}
              <span className="tabular hidden text-3xl font-semibold md:inline" aria-live="polite">
                <span className="sr-only">Order total </span>{amount}
              </span>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button aria-busy={pending} className={primary + " progress-action"} disabled={pending || (!ready && !retry)} onClick={pay}>
              {pending ? "Recording order…" : retry ? "Retry same order" : "Record sale"}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
