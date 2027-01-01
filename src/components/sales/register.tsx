"use client";

import { ItemPhoto } from "@/components/inventory/item-photo";
import { useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, MapPin, Plus, ReceiptText, Search, ShoppingBag, X } from "lucide-react";
import { recordOrder } from "@/app/(app)/pos/actions";
import type { StockLocation } from "@/lib/inventory/movements";
import { paymentLabels } from "@/lib/sales/eod";
import { cashChange, checkoutRequest, ticketTotal, type MenuItem, type TicketLine } from "@/lib/sales/pos";
import { formatCurrency } from "@/lib/utils/currency";
import type { SalePaymentMethod } from "@/types/database";
import { OrderLine } from "./order-line";

const field = "min-h-11 min-w-0 rounded-[6px] border border-border-strong bg-surface px-3 text-base";
const primary = "cursor-pointer disabled:cursor-default min-h-12 w-full rounded-[6px] bg-accent px-3 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-50";
const choice = "cursor-pointer min-h-11 rounded-[6px] border border-border-strong bg-surface px-2 text-sm font-medium hover:bg-mist aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent";
const methods = Object.keys(paymentLabels) as SalePaymentMethod[];

export function Register({ locations, menu, currency, photos }: {
  photos: Record<string, string>;
  locations: StockLocation[];
  menu: MenuItem[];
  currency: string;
}) {
  const [selectedLocation, setLocation] = useState("");
  const location = locations.length === 1 ? locations[0]!.id : selectedLocation;
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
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
  const quantities = new Map<string, number>();
  for (const { item, qty } of lines) quantities.set(item.id, (quantities.get(item.id) ?? 0) + qty);
  const total = useMemo(() => ticketTotal(lines), [lines]);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const change = payment === "cash" ? cashChange(cash, total) : null;
  const ready = !!place && !!lines.length && (payment !== "cash" || !!change?.gte(0));
  const money = (value: number) => formatCurrency(value, currency, 4);
  const amount = money(total.toNumber());

  function resetFilters() {
    setQuery("");
    setCategory("");
    setVisible(48);
  }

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
          edit([]); setPayment("cash"); setExpanded(false); resetFilters(); setReceipt("");
        }}>New order</button>
      </section>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1600px] gap-5 px-4 md:grid-cols-[minmax(0,1fr)_clamp(320px,34vw,448px)] lg:gap-6 lg:px-6">
      <section className="min-w-0 pb-28 md:pb-6">
        <div className="[@media(min-height:600px)]:sticky top-0 z-[1] space-y-3 bg-canvas pb-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Point of sale</h1>
            {locations.length > 1 ? (
              <label className="relative min-w-0 max-w-full">
                <MapPin size={17} className="pointer-events-none absolute left-3 top-3.5 text-accent" aria-hidden />
                <select aria-label="Order location" className={field + " max-w-full pl-9 text-sm font-medium"} value={location}
                  disabled={locked || !!lines.length} onChange={event => setLocation(event.target.value)}>
                  <option value="" disabled>Choose location</option>
                  {locations.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select>
              </label>
            ) : (
              <p className="flex min-w-0 items-center gap-2 font-medium text-ink-muted">
                <MapPin size={17} aria-hidden className="shrink-0" /><span className="truncate">{place?.name}</span>
              </p>
            )}
          </div>
          {!place && <p className="text-ink-muted">Choose a location to start an order.</p>}
          <label className="search-unroll relative block">
            <Search size={18} className="absolute left-3 top-3.5 text-ink-muted" aria-hidden />
            <input ref={search} type="search" className={field + " w-full pl-10"} placeholder="Search name or scan SKU"
              aria-label="Search name or SKU" value={query}
              onKeyDown={event => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing || !term || !place || locked) return;
                const exact = matches.filter(item => item.sku?.toLowerCase() === term);
                const result = exact.length === 1 ? exact[0] : null;
                if (result) { add(result); setQuery(""); setVisible(48); }
              }}
              onChange={event => { setQuery(event.target.value); setVisible(48); window.scrollTo(0, 0); }} />
          </label>
          {!!categories.length && (
            <div role="group" aria-label="Category" className="masked-scroll-x -mx-4 flex gap-2 px-4 py-1 [scrollbar-width:thin]">
              {["", ...categories].map(name => (
                <button key={name} aria-pressed={category === name}
                  className="min-h-11 max-w-full shrink-0 cursor-pointer truncate rounded-full border border-border-strong bg-surface px-4 font-medium hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink"
                  onClick={event => {
                    setCategory(name);
                    window.scrollTo(0, 0);
                    setVisible(48);
                    event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  }}>{name || "All items"}</button>
              ))}
            </div>
          )}
        </div>
        {!matches.length ? (
          <div role="status" className="py-12 text-center">
            <p className="font-semibold">No items match your search or category.</p>
            <button className="min-h-11 font-medium text-accent" onClick={() => {
              resetFilters();
              search.current?.focus();
            }}>Clear filters</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {matches.slice(0, visible).map(item => {
              const qty = quantities.get(item.id);
              const price = money(item.selling_price);
              return (
                <button key={item.id} disabled={!place || locked} onClick={() => add(item)}
                  aria-label={"Add " + item.name + " for " + price + (qty ? ", " + qty + " in order" : "")}
                  className={"product-key flex min-h-28 scroll-my-56 min-w-0 cursor-pointer flex-col gap-3 rounded-xl border p-3 text-left hover:border-accent active:bg-accent-soft disabled:cursor-default disabled:opacity-50 " +
                    (qty ? "border-accent bg-accent-soft" : "border-border bg-surface")}>
                  <ItemPhoto src={photos[item.id]} className="multiply-light h-24 w-full" />
                  <span className="w-full flex-1 text-base font-semibold leading-snug [overflow-wrap:anywhere]">{item.name}</span>
                  <span className="flex w-full flex-wrap items-center justify-between gap-1">
                    <span className="tabular font-semibold text-accent [overflow-wrap:anywhere]">{price}</span>
                    {qty ? <span className="tabular grid h-7 min-w-7 place-items-center rounded-full bg-accent px-2 font-semibold text-accent-ink">{qty}</span>
                      : <span className="grid size-7 place-items-center rounded-full bg-mist text-accent"><Plus size={17} aria-hidden /></span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {matches.length > visible && <button className={choice + " mt-3 w-full"} onClick={() => setVisible(n => n + 48)}>
          Show more products ({matches.length - visible} left)
        </button>}
      </section>

      <aside aria-label="Order ticket" className="order-ticket safe-bottom fixed inset-x-0 bottom-0 z-10 flex max-h-[90dvh] flex-col border-t border-border-strong bg-surface md:sticky md:top-3 md:my-4 md:h-[calc(100dvh-86px-env(safe-area-inset-top))] md:max-h-none md:self-start md:rounded-[12px] md:border">
        <button className="flex min-h-16 shrink-0 touch-pan-x items-center justify-between gap-2 px-4 md:hidden"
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
          <span className="flex items-center gap-2 font-medium">
            <ShoppingBag size={18} aria-hidden />{expanded ? "Back to menu" : "View order"} ({count})
          </span>
          <span className="tabular flex min-w-0 items-center gap-2 text-xl font-semibold [overflow-wrap:anywhere]" aria-live="polite">
            {amount}{expanded ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
          </span>
        </button>
        <div id="order-details" className={(expanded ? "ticket-reveal flex" : "hidden") + " min-h-0 flex-auto flex-col md:flex"}>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2">
            <h2 className="flex min-h-11 items-center gap-2 text-base font-semibold">
              <ReceiptText className="text-accent" size={20} aria-hidden />Current order
              <span className="tabular rounded-md bg-mist px-2 py-0.5 text-sm">{count}</span>
            </h2>
            {!!lines.length && <button disabled={locked}
              className="flex min-h-11 items-center gap-1 font-medium text-ink-muted hover:text-danger disabled:opacity-50"
              onClick={() => {
                if (window.confirm("Clear all items from this order?")) {
                  edit([]);
                  setPayment("cash");
                  setExpanded(false);
                }
              }}>
              <X size={16} aria-hidden />Clear order
            </button>}
          </div>
          <div className="flex min-h-0 flex-auto flex-col overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin]">
            {!lines.length ? (
              <div className="m-auto space-y-2 py-8 text-center">
                <ShoppingBag size={32} strokeWidth={1.5} aria-hidden className="mx-auto mb-3 text-ink-muted" />
                <p className="text-base font-semibold">No items yet</p>
                <p className="text-ink-muted">{place ? "Tap a product to start an order." : "Choose a location to start an order."}</p>
              </div>
            ) : (
              <fieldset disabled={locked} className="flex min-w-0 flex-auto flex-col md:[@media(min-height:740px)]:min-h-0">
                <ul className="flex-auto divide-y divide-border md:[@media(min-height:740px)]:overflow-y-auto md:[@media(min-height:740px)]:[scrollbar-width:thin]">
                  {lines.map((line) => (
                    <OrderLine key={line.id} line={line} currency={currency} menu={menu}
                      remove={() => edit(lines.filter((entry) => entry !== line))}
                      update={(patch) => edit(lines.map((entry) => entry === line ? { ...entry, ...patch } : entry))} />
                  ))}
                </ul>
                <div className="shrink-0 space-y-2 border-t border-border py-3">
                  <h3 className="font-semibold">Payment method</h3>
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
              </fieldset>
            )}
          </div>
          <div className="shrink-0 space-y-2 border-t border-border-strong bg-surface px-4 py-3 md:rounded-b-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!!lines.length && payment === "cash" ? <p role="status" className="tabular font-medium">
                {change ? (change.lt(0) ? "Still due " : "Change ") + money(change.abs().toNumber())
                  : cash ? "Enter up to four decimals." : "Enter cash or tap Exact."}
              </p> : <span className="hidden font-medium md:block">Total</span>}
              <span className="tabular ml-auto hidden text-3xl font-semibold [overflow-wrap:anywhere] md:inline" aria-live="polite">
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
