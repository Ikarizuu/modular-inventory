import type { Item, Location, StockTransaction } from "@/types/database";

export type MovementMode = "transfers" | "waste";
export type StockLocation = Pick<Location, "id" | "name">;
export type StockItem = Pick<Item,
  "id" | "name" | "sku" | "base_unit" | "purchase_unit" | "conversion_factor"
>;
export type BatchBalance = Pick<StockTransaction,
  "location_id" | "item_id" | "batch_code" | "expires_at"
> & { qty_base: number };

export const WASTE_REASONS = [
  "Damaged", "Expired", "Spilled", "Spoiled", "Internal use", "Other",
] as const;

export function batchKey(row: BatchBalance) {
  return JSON.stringify([row.item_id, row.location_id, row.batch_code, row.expires_at]);
}
