import Decimal from "decimal.js";
import type { SalePaymentMethod } from "@/types/database";
import type { SaleProduct } from "./eod";

export type MenuItem = SaleProduct & { category: string | null; selling_price: number };
export type TicketLine = {
  id: string;
  item: MenuItem;
  qty: number;
  addons: MenuItem[];
  modifier: string;
};

export function lineAmount(line: TicketLine) {
  return line.addons.reduce((sum, item) => sum.plus(item.selling_price),
    new Decimal(line.item.selling_price)).times(line.qty);
}

export function ticketTotal(lines: TicketLine[]) {
  return lines.reduce((sum, line) => sum.plus(lineAmount(line)), new Decimal(0));
}

export function cashChange(text: string, total: Decimal) {
  if (!/^(?:\d{1,10}(?:\.\d{0,4})?|\.\d{1,4})$/.test(text)) return null;
  return new Decimal(text).minus(total);
}

// Each size has its own inventory ID, price and recipe, e.g. "Tea / Large".
export function sizesFor(item: MenuItem, menu: MenuItem[]) {
  const split = item.name.lastIndexOf(" / ");
  if (split < 1) return [];
  const prefix = item.name.slice(0, split);
  return menu.filter((entry) => entry.category === item.category &&
    entry.name.lastIndexOf(" / ") === split && entry.name.slice(0, split) === prefix);
}

function product(item: MenuItem) {
  return { item_id: item.id, base_unit: item.base_unit, price: item.selling_price };
}

export function checkoutRequest(location: string, currency: string, payment: SalePaymentMethod,
  cash: string, lines: TicketLine[]) {
  return {
    request: crypto.randomUUID(), location, currency, payment,
    cash: payment === "cash" ? Number(cash) : null,
    ticket: lines.map(({ item, qty, addons, modifier }) => ({
      ...product(item), qty, addons: addons.map(product), modifier: modifier.trim(),
    })),
  };
}
