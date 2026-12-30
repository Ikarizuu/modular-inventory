import type {
  ModuleDefinition,
  ModuleFlags,
  ModuleKey,
  TemplateKey,
} from "@/types/modules";

export const MODULE_DEFINITIONS: readonly ModuleDefinition[] = [
  {
    key: "unit_conversions",
    label: "Unit conversions",
    description: "Buy in bulk units (kg, L, box) and deduct in smaller units (g, mL, pcs).",
    ownerOnly: false,
    phase: 2,
  },
  {
    key: "recipes",
    label: "Recipes and bill of materials",
    description: "Set ingredients and yields for finished products and prep items.",
    ownerOnly: false,
    phase: 3,
  },
  {
    key: "prep_batches",
    label: "Prep batches",
    description: "Track semi-finished batches made from raw ingredients before sale.",
    ownerOnly: false,
    phase: 3,
    dependsOn: ["recipes"],
  },
  {
    key: "waste",
    label: "Waste and spoilage",
    description: "Record damaged, expired, spilled, or internal-use stock separately from sales.",
    ownerOnly: false,
    phase: 2,
  },
  {
    key: "transfers",
    label: "Stock transfers",
    description: "Move supplies between storage, branches, and mobile units with full logs.",
    ownerOnly: false,
    phase: 2,
  },
  {
    key: "expiration",
    label: "Expiration dates",
    description: "Track batch expiration dates and flag stock expiring soon.",
    ownerOnly: false,
    phase: 2,
  },
  {
    key: "cost_margin",
    label: "Cost and margin calculator",
    description: "Calculate cost per unit or serving and gross profit margin (owner only).",
    ownerOnly: true,
    phase: 3,
  },
  {
    key: "eod_sales_log",
    label: "End-of-day sales log",
    description: "Record daily sales and deduct ingredients or items at each location.",
    ownerOnly: false,
    phase: 3,
  },
  {
    key: "expenses",
    label: "Expenses and utilities",
    description: "Track electricity, water, gas, fuel, rent, wages, and calculate net profit.",
    ownerOnly: true,
    phase: 3,
  },
  {
    key: "sheets_sync",
    label: "Google Sheets two-way sync",
    description: "Sync safe item details both ways with read-only stock and ledger tabs.",
    ownerOnly: true,
    phase: 4,
  },
  {
    key: "pos",
    label: "Lightweight POS",
    description: "Tap-to-order screen connected to the same sales ledger and dashboard.",
    ownerOnly: false,
    phase: 5,
  },
] as const;

// Keep setup preferences for upcoming modules without linking to empty routes.
export function isAvailable(key: ModuleKey): boolean {
  return key === "recipes" || key === "prep_batches" || key === "cost_margin" || key === "eod_sales_log" ||
    MODULE_DEFINITIONS.some((mod) => mod.key === key && mod.phase <= 2);
}

export interface TemplateDefinition {
  key: TemplateKey;
  label: string;
  description: string;
  modules: ModuleFlags;
}

export const TEMPLATE_DEFINITIONS: readonly TemplateDefinition[] = [
  {
    key: "food_beverage",
    label: "Food and beverage",
    description: "Ingredient tracking, recipes, unit conversions, waste, transfers, and sales logging.",
    modules: {
      unit_conversions: true,
      recipes: true,
      prep_batches: false,
      waste: true,
      transfers: true,
      expiration: true,
      cost_margin: true,
      eod_sales_log: true,
      expenses: true,
      sheets_sync: false,
      pos: false,
    },
  },
  {
    key: "simple_retail",
    label: "Simple retail",
    description: "1-to-1 item tracking with low-stock alerts, cost margins, and daily sales totals.",
    modules: {
      unit_conversions: false,
      recipes: false,
      prep_batches: false,
      waste: true,
      transfers: false,
      expiration: false,
      cost_margin: true,
      eod_sales_log: true,
      expenses: false,
      sheets_sync: false,
      pos: false,
    },
  },
  {
    key: "custom",
    label: "Custom",
    description: "Start with minimal defaults and turn on only the modules your workflow needs.",
    modules: {
      unit_conversions: false,
      recipes: false,
      prep_batches: false,
      waste: true,
      transfers: false,
      expiration: false,
      cost_margin: true,
      eod_sales_log: true,
      expenses: false,
      sheets_sync: false,
      pos: false,
    },
  },
] as const;

export const CURRENCY_OPTIONS = [
  { code: "PHP", label: "PHP — Philippine Peso" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "MYR", label: "MYR — Malaysian Ringgit" },
  { code: "IDR", label: "IDR — Indonesian Rupiah" },
  { code: "THB", label: "THB — Thai Baht" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "INR", label: "INR — Indian Rupee" },
] as const;

export const TIMEZONE_OPTIONS = [
  { value: "Asia/Manila", label: "Asia/Manila (UTC+8)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (UTC+8)" },
  { value: "Asia/Kuala_Lumpur", label: "Asia/Kuala_Lumpur (UTC+8)" },
  { value: "Asia/Jakarta", label: "Asia/Jakarta (UTC+7)" },
  { value: "Asia/Bangkok", label: "Asia/Bangkok (UTC+7)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (UTC+9)" },
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "America/New_York" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles" },
  { value: "Europe/London", label: "Europe/London" },
] as const;

export function getTemplateModules(templateKey: TemplateKey): ModuleFlags {
  const found = TEMPLATE_DEFINITIONS.find((t) => t.key === templateKey);
  return { ...(found ?? TEMPLATE_DEFINITIONS[2]!).modules };
}

/**
 * Ensures module dependencies stay consistent:
 * enabling a module enables its dependencies; disabling a dependency disables dependents.
 */
export function toggleModuleFlag(
  current: ModuleFlags,
  key: ModuleKey,
  nextValue: boolean,
): ModuleFlags {
  const updated: ModuleFlags = { ...current, [key]: nextValue };

  if (nextValue) {
    const def = MODULE_DEFINITIONS.find((m) => m.key === key);
    for (const dep of def?.dependsOn ?? []) {
      updated[dep] = true;
    }
  } else {
    for (const def of MODULE_DEFINITIONS) {
      if (def.dependsOn?.includes(key)) {
        updated[def.key] = false;
      }
    }
  }

  return updated;
}
