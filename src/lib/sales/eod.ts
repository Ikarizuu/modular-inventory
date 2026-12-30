import type { Item, RecordEodSaleArgs, SalePaymentMethod } from "@/types/database";

export type SaleProduct = Pick<Item, "id" | "name" | "sku" | "base_unit"> & { selling_price?: number };
export type SaleEntry = {
  request: string;
  location: string;
  closing: string;
  timezone: string;
  payment: SalePaymentMethod | null;
  note: string;
  lines: RecordEodSaleArgs["p_lines"];
};

export const paymentLabels: Record<SalePaymentMethod, string> = {
  cash: "Cash", card: "Card", qr: "QR", e_wallet: "E-wallet", mixed: "Mixed", other: "Other",
};

export function validSaleQuantity(text: string) {
  return /^(?:\d{1,10}(?:\.\d{1,4})?|\.\d{1,4})$/.test(text) && Number(text) > 0;
}

// datetime-local contains no offset. Keep both the input and receipt in the
// business timezone, even if the person entering the close is travelling.
export function closingTime(timezone: string, instant = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(instant).replace(" ", "T");
}

export function closingInstant(timezone: string, local: string): string | null {
  const wall = Date.parse(local + ":00Z");
  if (!Number.isFinite(wall)) return null;
  let instant = wall;
  // Correct the offset again if the first estimate crossed a DST boundary.
  // Reject non-existent local times rather than moving a close to another hour.
  for (let i = 0; i < 3; i++) {
    const display = closingTime(timezone, new Date(instant));
    if (display === local) return new Date(instant).toISOString();
    instant += wall - Date.parse(display + ":00Z");
  }
  return null;
}
