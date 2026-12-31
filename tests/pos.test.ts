import assert from "node:assert/strict";
import test from "node:test";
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
