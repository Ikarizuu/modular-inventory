import type { ModuleFlags, TemplateKey } from "./modules";

export type UserRole = "owner" | "staff";
export type LocationType = "storage" | "branch" | "mobile" | "other";
export type AuditSource =
  | "manual"
  | "pos"
  | "eod_log"
  | "sheets_sync"
  | "setup"
  | "system";

export interface BusinessSettings {
  id: 1;
  business_name: string;
  currency_code: string;
  timezone: string;
  template_key: TemplateKey;
  setup_completed: boolean;
  modules: ModuleFlags;
  created_at: string;
  updated_at: string;
}

export interface Location {
  id: string;
  name: string;
  location_type: LocationType;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  user_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileLocation {
  user_id: string;
  location_id: string;
  assigned_by: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_name_snapshot: string | null;
  actor_id: string | null;
  location_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary_public: string;
  qty_delta_label: string | null;
  note: string | null;
  source: AuditSource;
  is_owner_only: boolean;
  created_at: string;
}

export interface AuditLogOwnerDetails {
  audit_log_id: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  money_impact: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

// Phase 2: Core inventory and immutable stock ledger types

export type ItemType = "raw" | "product" | "prep" | "supply";
export type CustomFieldType = "text" | "number" | "select" | "boolean" | "date";
export type StockTxType =
  | "stock_in"
  | "sale_deduction"
  | "transfer_out"
  | "transfer_in"
  | "waste"
  | "prep_in"
  | "prep_out"
  | "count_adjustment";

export interface Category {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomFieldDefinition {
  id: string;
  entity_type: "item";
  field_key: string;
  label: string;
  field_type: CustomFieldType;
  options: string[];
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Item {
  id: string;
  sku: string | null;
  name: string;
  category_id: string | null;
  item_type: ItemType;
  base_unit: string;
  purchase_unit: string | null;
  conversion_factor: number;
  low_stock_threshold: number;
  supplier: string | null;
  is_active: boolean;
  custom_fields: Record<string, string | number | boolean | null>;
  created_at: string;
  updated_at: string;
}

export interface ItemPricing {
  item_id: string;
  cost_per_base_unit: number | null;
  last_purchase_price: number | null;
  selling_price: number | null;
  updated_at: string;
}

export interface StockTransaction {
  id: string;
  item_id: string;
  location_id: string;
  tx_type: StockTxType;
  qty_delta_base: number;
  batch_code: string | null;
  expires_at: string | null;
  transfer_group_id: string | null;
  source: Exclude<AuditSource, "setup">;
  ref_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface StockTransactionCost {
  tx_id: string;
  unit_cost_snapshot: number;
  total_cost_impact: number;
  created_at: string;
}

export interface StockOnHand {
  item_id: string;
  location_id: string;
  qty_base: number;
  last_movement_at: string;
}

export interface StockCount {
  id: string;
  location_id: string;
  count_type: "opening" | "closing";
  actor_name: string;
  counted_lines: number;
  adjusted_lines: number;
  note: string | null;
  created_at: string;
}

// Financial ledger rows are owner-only. Staff receive just the receipt ID.
export type SalePaymentMethod = "cash" | "card" | "qr" | "e_wallet" | "mixed" | "other";

export interface Sale {
  id: string;
  source: "eod_log" | "pos";
  location_id: string;
  sold_at: string;
  business_date: string;
  currency_code: string;
  payment_method: SalePaymentMethod | null;
  total_amount: number;
  total_cogs: number | null;
  stock_posted_at: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SaleItem {
  sale_id: string;
  item_id: string;
  item_name: string;
  base_unit: string;
  qty_base: number;
  unit_price: number;
  line_amount: number;
  recipe_version: string | null;
  unit_cost_snapshot: number | null;
  line_cogs: number | null;
}

export interface RecordEodSaleArgs {
  p_request: string;
  p_location: string;
  p_sold_at: string;
  p_lines: Pick<SaleItem, "item_id" | "base_unit" | "qty_base">[];
  p_payment_method?: SalePaymentMethod | null;
  p_note?: string | null;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  group_name: string;
}

export interface Expense {
  id: string;
  category_id: string;
  location_id: string | null;
  amount: number;
  expense_date: string;
  due_date: string | null;
  is_paid: boolean;
  recurrence: "weekly" | "monthly" | "yearly" | null;
  is_recurring: boolean;
  previous_expense_id: string | null;
  note: string | null;
  is_void: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
