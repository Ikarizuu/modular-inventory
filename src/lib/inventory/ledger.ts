import type { StockTxType } from "@/types/database";

export const TX_TYPE_LABELS: Record<StockTxType, string> = {
  stock_in: "Stock in",
  sale_deduction: "Sale deduction",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  waste: "Waste",
  prep_in: "Prep output",
  prep_out: "Prep used",
  count_adjustment: "Count adjustment",
};

export const ITEM_TYPE_LABELS = {
  raw: "Raw ingredient",
  product: "Finished product",
  prep: "Prep batch",
  supply: "Supply / packaging",
} as const;

export function isLowStock(
  qtyBase: number,
  lowStockThreshold: number,
): boolean {
  if (lowStockThreshold <= 0) return qtyBase <= 0;
  return qtyBase <= lowStockThreshold;
}

export function stockStatus(
  qtyBase: number,
  lowStockThreshold: number,
): "out" | "low" | "ok" {
  if (qtyBase <= 0) return "out";
  if (lowStockThreshold > 0 && qtyBase <= lowStockThreshold) return "low";
  return "ok";
}

export function normalizeDeltaForTxType(
  txType: StockTxType,
  rawQtyBase: number,
): number {
  const magnitude = Math.abs(rawQtyBase);
  switch (txType) {
    case "stock_in":
    case "transfer_in":
    case "prep_in":
      return magnitude;
    case "sale_deduction":
    case "transfer_out":
    case "waste":
    case "prep_out":
      return -magnitude;
    case "count_adjustment":
      return rawQtyBase;
  }
}

export function daysUntilExpiry(expiresAt: string, todayIso?: string): number {
  const todayStr = todayIso ?? new Date().toISOString().slice(0, 10);
  const expMs = Date.parse(`${expiresAt}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  if (Number.isNaN(expMs) || Number.isNaN(todayMs)) return Number.POSITIVE_INFINITY;
  return Math.round((expMs - todayMs) / 86_400_000);
}
