import assert from "node:assert/strict";
import test from "node:test";
import { posInsights, todayOrders } from "../src/lib/dashboard/pos";
import { cashChange, checkoutRequest, sizesFor, ticketTotal, type MenuItem, type TicketLine } from "../src/lib/sales/pos";

const small: MenuItem = { id: "s", name: "Tea / Small", sku: null, base_unit: "cup", category: "Drinks", selling_price: 10.1 };
const large = { ...small, name: "Tea / Large", id: "l", selling_price: 15.1 };
const addon = { ...small, name: "Pearls", id: "p", base_unit: "scoop", selling_price: 0.2001 };
const lines: TicketLine[] = [
  { id: "1", item: small, qty: 3, modifier: " Less ice ", addons: [addon] },
  { id: "2", item: small, qty: 1, modifier: "", addons: [] },
];

test("charges an add-on per serving and calculates cash change without floating point drift", () => {
  const total = ticketTotal(lines);
  assert.equal(total.toString(), "41.0003");
  assert.equal(cashChange("50", total)?.toString(), "8.9997");
  assert.equal(cashChange("41", total)?.toString(), "-0.0003");
  assert.equal(cashChange("41.0003", total)?.toString(), "0");
  for (const input of ["", " ", "-1", "1e4", "2.22222", "NaN"]) assert.equal(cashChange(input, total), null);
});

test("size selection stays in the same product family and category", () => {
  const menu = [small, large, addon, { ...large, category: "Gifts" }];
  assert.deepEqual(sizesFor(small, menu), [small, large]);
  assert.deepEqual(sizesFor(addon, menu), []);
});

test("preserves separate customizations and omits cash for other payment methods", () => {
  const order = checkoutRequest("branch", "PHP", "qr", "50", lines);
  assert.equal(order.cash, null);
  assert.equal(order.ticket.length, 2);
  assert.deepEqual(order.ticket[0], {
    item_id: "s", base_unit: "cup", price: 10.1, qty: 3, modifier: "Less ice",
    addons: [{ item_id: "p", base_unit: "scoop", price: 0.2001 }],
  });
  const next = checkoutRequest("branch", "PHP", "cash", "50", lines);
  assert.equal(next.cash, 50);
  assert.notEqual(order.request, next.request);
});

const period = { location: "main", start: "2026-12-31", end: "2026-12-31", previous: "2026-12-30" };
const order = {
  id: "a", source: "pos" as const, business_date: period.start, location_id: period.location,
  sold_at: "2026-12-30T16:05:00Z", payment_method: "cash" as const, currency_code: "PHP", total_amount: 10.1,
};

test("POS totals exclude closes, other branches and dates outside the comparison", () => {
  const result = posInsights([
    order,
    { ...order, id: "b", payment_method: "qr", total_amount: 20.2, sold_at: "2026-12-31T15:59:00Z" },
    { ...order, id: "c", payment_method: "mixed", total_amount: 0 },
    { ...order, id: "d", source: "eod_log", total_amount: 999 },
    { ...order, id: "e", location_id: "other" },
    { ...order, id: "f", business_date: period.previous, sold_at: "2026-12-30T03:00:00Z", total_amount: 12 },
    { ...order, id: "g", business_date: "2026-12-29" },
    { ...order, id: "h", business_date: "2027-01-01" },
  ], period, "Asia/Manila");
  assert.deepEqual(result.current, { orders: 3, average: 10.1 });
  assert.deepEqual(result.prior, { orders: 1, average: 12 });
  assert.equal(result.hours[0], 2);
  assert.equal(result.hours[23], 1);
  assert.equal(result.hours.reduce((sum, count) => sum + count), 3);
  assert.deepEqual(result.payments.map((row) => [row.method, row.amount]), [["qr", 20.2], ["cash", 10.1], ["mixed", 0]]);
});

test("payment shares count orders, including free orders and untagged payments", () => {
  const all = { ...period, location: "" };
  const result = posInsights([
    { ...order, total_amount: 0 },
    { ...order, id: "b", location_id: "other", payment_method: null, total_amount: 50 },
  ], all, "Asia/Manila");
  assert.deepEqual(result.payments, [
    { method: null, orders: 1, amount: 50, share: 50 },
    { method: "cash", orders: 1, amount: 0, share: 50 },
  ]);
  assert.deepEqual(result.prior, { orders: 0, average: null });
  assert.equal(posInsights([{ ...order, total_amount: 0 }], all, "UTC").current.average, 0);
});

test("the live feed keeps only today's latest eight POS receipts, with a deterministic tie break", () => {
  const receipts = Array.from({ length: 10 }, (_, i) => ({
    ...order, id: String(i), sold_at: "2026-12-30T16:0" + Math.floor(i / 2) + ":00Z",
  }));
  const feed = todayOrders([...receipts, { ...order, source: "eod_log" },
    { ...order, business_date: period.previous }], period.start);
  assert.equal(feed.count, 10);
  assert.deepEqual(feed.orders.map((row) => row.id), ["9", "8", "7", "6", "5", "4", "3", "2"]);
});
