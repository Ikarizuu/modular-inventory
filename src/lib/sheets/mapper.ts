import Decimal from "decimal.js";
import type { Category, CustomFieldDefinition, Item, ItemPricing, Location, StockTransaction } from "@/types/database";
import type { Cell, Grid } from "@/types/sync";

export type Catalog = {
  items: Item[];
  categories: Pick<Category, "id" | "name" | "is_active">[];
  definitions: CustomFieldDefinition[];
  prices: Pick<ItemPricing, "item_id" | "cost_per_base_unit" | "updated_at">[];
  locations: Pick<Location, "id" | "name">[];
  transactions: StockTransaction[];
  conversions: boolean;
  recipeOutputs: string[];
  recipeInputs: string[];
};

export class SheetError extends Error {}

const fields = [
  ["id", "id"], ["name", "Item name"], ["category", "Category"], ["base_unit", "Base unit"],
  ["purchase_unit", "Purchase unit"], ["conversion_factor", "Conversion factor"],
  ["cost", "Unit cost"], ["low_stock_threshold", "Low-stock threshold"], ["supplier", "Supplier"],
  ["is_active", "Active"],
] as const;

export function itemTable(catalog: Catalog) {
  const categories = new Map(catalog.categories.map((category) => [category.id, category.name]));
  const prices = new Map(catalog.prices.map((price) => [price.item_id, price]));
  const columns: { key: string; title: string }[] = fields.map(([key, title]) => ({ key, title }));
  for (const field of catalog.definitions) columns.push({ key: "custom." + field.field_key, title: "Field · " + field.label });
  const rows = new Map<string, Cell[]>();
  for (const item of catalog.items) {
    rows.set(item.id, [
      item.id, item.name, item.category_id ? categories.get(item.category_id) ?? null : null, item.base_unit,
      item.purchase_unit, item.conversion_factor, prices.get(item.id)?.cost_per_base_unit ?? null,
      item.low_stock_threshold, item.supplier, item.is_active,
      ...catalog.definitions.map((field) => item.custom_fields[field.field_key] ?? null),
    ]);
  }
  return { columns, rows, prices };
}

// Derive both exports from the same immutable movements. Neither grid is an import source.
export function stockTables(catalog: Catalog) {
  const places = new Map(catalog.locations.map((location) => [location.id, location.name]));
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  const balances = new Map<string, { item: Item; location: string; qty: Decimal }>();
  const ledger: Grid = [[
    "id", "Recorded (UTC)", "Location", "Item", "Movement", "Quantity change", "Base unit", "Source",
    "Batch", "Expiry", "Transfer group", "Reference", "Note", "Item ID", "Location ID", "Recorded by ID",
  ]];
  for (const tx of catalog.transactions) {
    const item = items.get(tx.item_id);
    const location = places.get(tx.location_id);
    if (!item || !location) throw new SheetError("Inventory changed while loading. Review again.");
    const key = tx.item_id + ":" + tx.location_id;
    const balance = balances.get(key) ?? { item, location, qty: new Decimal(0) };
    balance.qty = balance.qty.plus(tx.qty_delta_base);
    balances.set(key, balance);
    ledger.push([
      tx.id, new Date(tx.created_at).toISOString(), location, item.name, tx.tx_type, tx.qty_delta_base,
      item.base_unit, tx.source, tx.batch_code, tx.expires_at, tx.transfer_group_id, tx.ref_id, tx.note,
      tx.item_id, tx.location_id, tx.created_by,
    ]);
  }
  const onHand = new Set<string>();
  const stock: Grid = [["id", "Location", "Item", "SKU", "Quantity on hand", "Base unit"]];
  for (const [key, { item, location, qty }] of balances) {
    if (!qty.isZero()) onHand.add(item.id);
    stock.push([key, location, item.name, item.sku, qty.toNumber(), item.base_unit]);
  }
  return { stock, ledger, onHand };
}
