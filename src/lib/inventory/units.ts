/**
 * Unit conversion and quantity formatting helpers.
 * All stock quantities are stored in `base_unit` inside `stock_transactions`.
 */

export function toBaseUnit(
  qty: number,
  unitMode: "base" | "purchase",
  conversionFactor: number,
): number {
  if (!Number.isFinite(qty) || !Number.isFinite(conversionFactor) || conversionFactor <= 0) {
    return 0;
  }
  return unitMode === "purchase" ? qty * conversionFactor : qty;
}

export function fromBaseUnit(
  qtyBase: number,
  conversionFactor: number,
): number {
  if (!Number.isFinite(qtyBase) || !Number.isFinite(conversionFactor) || conversionFactor <= 0) {
    return 0;
  }
  return qtyBase / conversionFactor;
}

const formats = new Map<number, Intl.NumberFormat>();

function quantityFormat(maxDecimals: number) {
  let format = formats.get(maxDecimals);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { maximumFractionDigits: maxDecimals });
    formats.set(maxDecimals, format);
  }
  return format;
}

export function formatQty(value: number, unit: string, maxDecimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = quantityFormat(maxDecimals).format(Object.is(safe, -0) ? 0 : safe);
  return `${formatted} ${unit}`;
}

export function formatSignedQtyDelta(
  deltaBase: number,
  unit: string,
  maxDecimals = 2,
): string {
  const safe = Number.isFinite(deltaBase) ? deltaBase : 0;
  const absFormatted = quantityFormat(maxDecimals).format(Math.abs(safe));
  const sign = safe > 0 ? "+" : safe < 0 ? "-" : "";
  return `${sign}${absFormatted} ${unit}`;
}

export function formatDualQty(
  qtyBase: number,
  baseUnit: string,
  purchaseUnit: string | null,
  conversionFactor: number,
): string {
  const baseLabel = formatQty(qtyBase, baseUnit, 4);
  if (!purchaseUnit || conversionFactor <= 1 || purchaseUnit === baseUnit) {
    return baseLabel;
  }
  const purchaseQty = fromBaseUnit(qtyBase, conversionFactor);
  return `${baseLabel} (${formatQty(purchaseQty, purchaseUnit)})`;
}

export const COMMON_UNIT_PRESETS = [
  "pcs",
  "g",
  "kg",
  "mL",
  "L",
  "oz",
  "lb",
  "pack",
  "box",
  "bag",
  "bottle",
  "can",
] as const;
