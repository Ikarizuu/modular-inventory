export type ModuleKey =
  | "recipes"
  | "unit_conversions"
  | "waste"
  | "transfers"
  | "expiration"
  | "prep_batches"
  | "cost_margin"
  | "eod_sales_log"
  | "pos"
  | "expenses"
  | "sheets_sync";

export type TemplateKey = "food_beverage" | "simple_retail" | "custom";

export type ModuleFlags = Record<ModuleKey, boolean>;

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  description: string;
  ownerOnly: boolean;
  phase: 1 | 2 | 3 | 4 | 5;
  dependsOn?: ModuleKey[];
}
