# Modular Business Inventory System — Project Plan

> A customizable, mobile-first, open-source inventory, sales, and profit-tracking web app built with **Next.js + Supabase**, designed to work for *any* business (food & beverage, cafés, retail, or custom workflows) and run smoothly on free hosting tiers.

---

## 1. Goals & Distribution Strategy

- **One open-source codebase on GitHub** — neutral, business-agnostic branding and generic sample seed data (not hardcoded to any single business type like a coffee cart).
- **One hosted instance per business** with a separate database. Choose a hosting plan that permits the intended use.
- **Easy for non-technical users** — clean, zero-jargon UI, mobile-first layout, and an **installable PWA** (*"Add to Home Screen"* full-screen experience on phones and tablets).
- **One-click onboarding for GitHub users** — `"Deploy to Vercel"` button, step-by-step README (Supabase + optional Google OAuth/Sheets setup), and neutral starter templates.

---

## 2. Tech Stack & Free-Tier Hosting

| Layer | Choice | Notes |
|---|---|---|
| Frontend & API | **Next.js** (App Router, TypeScript) | See [Vercel deployment](docs/DEPLOY_VERCEL.md) for plan and environment requirements. |
| Database & Auth | **Supabase** (Postgres + Auth + RLS) | Free tier (500 MB DB, Row-Level Security, Google OAuth + email/password). |
| Mobile Experience | **PWA** (Responsive Web App) | Installable to home screen; offline queue planned as a later enhancement. |
| Scheduled Sync | **Vercel Cron** (1x daily) + manual trigger | Matches Vercel free-tier cron limit. |
| External Sync | **Google Sheets API** (optional) | Controlled two-way sync via owner's Google OAuth. |

> **Free-tier reminder:** Supabase free projects pause after **7 full days of zero DB activity**. Any normal query resets the timer, and if it ever pauses, one click (*Restore project*) in the Supabase dashboard brings it back in ~1–2 minutes with no data loss.

---

## 3. Auth, Roles & Dual-Tier Audit Log

### Account Model
- **Public signup is OFF.** Only the **Owner** creates the initial workspace account (via **Google Sign-In** or **email/password**).
- **Owner-managed Staff accounts** — Owner creates accounts for employees (name + email/username + temporary password or invite) and can deactivate accounts in one click when someone leaves. No shared passwords.

### Role Permissions

| Capability | Owner | Staff |
|---|---|---|
| Daily tasks (opening/closing counts, restock in, transfers, waste, EOD sales) | Yes | Yes |
| Use POS screen *(when enabled)* | Yes | Yes |
| View item costs, supplier prices, revenue, profit & dashboard | Yes | **No** |
| Edit recipes, pricing, custom fields, and low-stock thresholds | Yes | **No** |
| Manage Expenses & Utilities module | Yes | **No** |
| Manage Locations, Modules, Google Sheets Sync & Staff accounts | Yes | **No** |
| View Audit Log | **Full detail** | **Operational only** |

### Dual-Tier Audit Log
Backed by a single append-only `audit_logs` table with strict role-based filtering:

- **Staff View (operational transparency):**
  - Shows *who, what item/task, quantity change, location, timestamp, and notes* for everyday inventory actions inside their assigned locations.
  - **Redacted:** costs/money impact, revenue/profit, before/after sensitive field diffs, Owner settings/module toggles, staff account edits, and Google Sheets sync details/keys.
- **Owner View (full oversight & security):**
  - Shows **everything across all locations**:
    - Exact **Before → After diffs** (e.g., `Milk 2.8L → 2.4L`, `threshold 5 → 10`).
    - **Money impact** (waste cost, restock cost, sale revenue & COGS).
    - **Action source** (`POS`, `EOD Sales Log`, `Google Sheets Sync`, `Manual`, `System`).
    - **Config & account events** (logins, staff created/deactivated, module toggles, sync runs/conflicts).
    - **Filters & export** (by user, location, action type, module, date range; CSV/Sheets export).

---

## 4. First-Run Business Setup Wizard & Modularity

When the **Owner** signs in for the first time, a guided **Setup Wizard** configures the business (all settings remain editable anytime later):

1. **Business Profile:** Name, currency, timezone, default units.
2. **Locations / Branches:** One or multiple locations (e.g., *Main Storage*, *Branch A*, *Mobile Cart*) with inter-location transfers.
3. **Starter Template:**
   - **Food & Beverage / Café** *(enables recipes, unit conversions, waste, transfers, expiration, EOD sales log)*
   - **Simple Retail** *(simple 1-to-1 item tracking, low-stock alerts, sales log)*
   - **Custom** *(pick modules manually)*
4. **Toggleable Modules:**
   - Recipes / Bill of Materials (auto-deduction)
   - Unit Conversions (e.g., purchase in `kg`/`L`/`box`, consume in `g`/`mL`/`pcs`)
   - Waste / Spoilage / Internal Use Tracking
   - Multi-Location & Stock Transfers
   - Expiration / Batch Date Tracking
   - Prep Batches (semi-finished items made from raw ingredients)
   - Cost per Serving / Margin Calculator
   - End-of-Day Sales Log
   - Lightweight POS *(Phase 5 — optional)*
   - Expenses & Utilities Module
   - Google Sheets Two-Way Sync *(Phase 4 — optional)*
5. **Custom Item Fields:** Owner-defined extra fields (e.g., brand, allergen, shelf code, SKU barcode) without modifying code.
6. **Optional Quick Setup:** Connect Google Sheets and create initial Staff accounts.

---

## 5. Core Workflows & Unified Sales Pipeline

- **Stock Ledger (Source of Truth):** Stock on hand is always derived/updated via immutable transactions (`stock_in`, `sale_deduction`, `transfer_out`, `transfer_in`, `waste`, `prep_in`, `prep_out`, `count_adjustment`). No raw silent overwrites.
- **Unified Sales Ledger:** Both the **End-of-Day Sales Log** and the optional **POS module** write to the **exact same sales ledger** and trigger recipe/item deductions. Each entry is tagged with its source (`POS` or `Manual Log`) to prevent double-counting and keep the dashboard accurate.
- **Lightweight Optional POS (Phase 5):** Clean tap-to-order UI (menu tiles, sizes/add-ons/modifiers, cash total & change calculator, payment method tag, no thermal printer/tax compliance required in v1).

---

## 6. Expenses & Utilities Module *(Toggleable, Owner-Only)*

- When **OFF:** Dashboard displays **Estimated Gross Profit** (`Sales − COGS − Waste`).
- When **ON:** Unlocks **Net Profit** (`Gross Profit − Expenses`) and the **Utilities & Operating Expenses** dashboard section.
- **Default Categories** *(plus custom user-added categories)*:
  - **Utilities & Energy:** Electricity, Water, Gas / LPG, Fuel *(generator / delivery / transport)*, Internet / Mobile Data
  - **Space & Upkeep:** Rent / Stall Fee, Permits & Fees, Ice / Utility Consumables, Cleaning & Sanitation, Equipment Maintenance / Repairs
  - **People & Sales Costs:** Staff Wages / Allowances, Delivery / Payment Platform Fees, Marketing / Ads, **Other / Custom**
- **Expense Features:**
  - One-time or recurring bills
  - Assigned to a specific **Location** or marked **Shared / Overall**
  - Optional due date and status (`Paid` / `Upcoming` / `Overdue`)

---

## 7. Owner Profit & Sales Dashboard *(Owner-Only)*

Filterable by **Date Range** (`Today`, `7d`, `30d`, `Custom`) and **Location**, with **previous-period comparisons** (e.g., vs. yesterday / last week / last month). Panels automatically hide for turned-off modules.

- **Top KPI Cards:**
  - Total Sales
  - Orders & Average Order Value *(when POS is ON)*
  - Cost of Goods Sold (COGS)
  - Waste / Spoilage Cost *(when Waste is ON)*
  - Total Expenses *(when Expenses is ON)*
  - Estimated Gross Profit & Margin %
  - Estimated Net Profit & Net Margin % *(when Expenses is ON)*
- **Revenue vs. Profit Trend Chart:** Sales, COGS, Waste, Expenses, and Profit plotted over time.
- **Location Comparison** *(when multiple locations exist)*: Side-by-side sales, profit, waste, and expenses per branch.
- **POS Insights** *(when POS is ON)*: Peak/busiest hours chart, payment method split (cash vs. QR/e-wallet/card), and live today's orders feed.
- **Utilities & Operating Expenses Breakdown** *(when Expenses is ON)*:
  - Category breakdown chart + table (Electricity, Water, Gas/LPG, Fuel, Internet, Rent, Wages, Other)
  - Month-over-month spike alerts (e.g., *"Fuel +22% vs. last month"*)
  - Expenses as **% of Total Sales**
  - Per-location vs. Shared split + upcoming/overdue recurring bill alerts
- **Item & Menu Performance:** Best sellers (by quantity), highest-profit items, lowest-margin items, and **missing-cost/recipe warnings** so profit is never silently wrong.
- **Inventory & Operations Health:** Low-stock restock list, expiring-soon items *(if ON)*, biggest waste sources *(if ON)*, and total inventory value on hand.
- **Activity & Sync Snapshot:** Latest staff activity summary and last Google Sheets sync status *(if ON)*.

---

## 8. Two-Way Google Sheets Sync Design

Safe, predictable sync designed to prevent broken formulas, race conditions, and corrupted stock math:

- **Stable Hidden Row ID:** Every synced row includes an immutable `id` column so renaming items never breaks links.
- **Editable Two-Way Tabs (Safe Metadata Only):**
  - Item Name, Category, Base Unit, Purchase Unit & Conversion, Unit Cost, Low-Stock Threshold, Supplier, Active Status, Custom Fields.
- **Read-Only Tabs (App → Sheets Only):**
  - Calculated Stock On Hand per Location
  - Full Transaction Ledger (`stock_in`, `sale`, `waste`, `transfer`, `adjustment`)
  - Summary / Export snapshots (optional Sales & Expenses summary)
- **Conflict Safety:** Always shows a **diff / conflict preview** before applying pulled Sheet edits that collide with recent app edits (with validation errors highlighted row-by-row).
- **Triggers:**
  - **One-click `"Sync Now"` button** (Pull/Push with preview)
  - **Optional daily auto-sync** via Vercel Cron

---

## 9. High-Level Data Model (Supabase Postgres)

Core tables (protected with Row-Level Security):

- `business_settings` — name, currency, timezone, setup completion flag, active module flags (JSONB)
- `locations` — id, name, type, is_active
- `profiles` — user_id, full_name, role (`owner` | `staff`), is_active
- `profile_locations` — assigned locations per staff member
- `custom_field_definitions` — entity (`item`), key, label, field_type, options, required
- `categories` — item categories
- `items` — id, sku, name, category_id, item_type (`raw` | `product` | `prep` | `supply`), base_unit, purchase_unit, conversion_factor, unit_cost, low_stock_threshold, supplier, is_active, custom_fields (JSONB)
- `recipes` & `recipe_items` — links menu/prep items to component ingredients and quantities
- `stock_transactions` — immutable ledger (`item_id`, `location_id`, `tx_type`, `qty_delta_base`, `unit_cost_snapshot`, `batch_code`, `expires_at`, `source`, `ref_id`, `note`, `created_by`, `created_at`)
- `sales` & `sale_items` — unified sales ledger (`source`: `pos` | `eod_log`, `location_id`, `payment_method`, `sold_at`, `total_amount`, `total_cogs`, `created_by`)
- `expense_categories` & `expenses` — default + custom categories, `location_id` (nullable = shared), `amount`, `is_recurring`, `due_date`, `status`, `expense_date`, `note`, `created_by`
- `audit_logs` — `actor_id`, `location_id`, `action`, `entity_type`, `entity_id`, `summary_public`, `details_owner` (JSONB before/after & money impact), `source`, `created_at`
- `sync_configs` & `sync_runs` — Google Sheet ID, tab mappings, last synced timestamps, conflict/error logs

---

## 10. Phased Build Roadmap

1. **Phase 1 — Foundation**
   - Next.js + Supabase project setup, Tailwind UI, PWA manifest
   - Closed Owner auth (Google + email/password), Staff account creation/deactivation
   - First-Run Business Setup Wizard & toggleable module framework
   - Dual-tier Audit Log base + RLS policies
2. **Phase 2 — Core Inventory & Locations**
   - **2.1 — Inventory foundation.** Items, categories, custom field definitions, location access, stock ledger and unit helpers.
   - **2.2 — Inventory and Stock In.** Search and filter `/inventory`, create and edit items as the owner, configure conversions and custom fields, and receive stock at `/inventory/[id]`.
   - **2.3 — Transfers and waste.** Move stock between accessible locations at `/inventory/transfers`. Record spoilage, damage or internal use at `/inventory/waste`. Preserve batches, audit both locations and keep costs private. Requires the `inventory_transfers_and_waste` migration after `0005_rls_policies.sql`.
   - **2.4 — Expiration and batches.** Show expired and soon-to-expire stock by location and remaining batch quantity at `/inventory/expiring`.
   - **2.5 — Counts and alerts.** Record opening and closing counts by location and batch at `/inventory/counts`. Blank rows are skipped and zero is an explicit count. Review differences before saving. Each measured row is audited, and only discrepancies post stock adjustments. Inventory flags low and out-of-stock items per location using the item's threshold. Apply `20261230122532_inventory_counts.sql` after the transfers and waste migration.
   - **2.6 — Owner settings.** At `/settings`, owners can edit, archive and restore locations, categories and item fields, and switch modules after setup. Keep at least one active location and move remaining stock before archiving. Archived fields retain existing item values. Future module preferences are saved until those features are available. Apply `20261230123407_owner_settings.sql` after the counts migration for archive safeguards and owner-only audit records.
3. **Phase 3 — Recipes, Sales Log, Expenses & Owner Dashboard**
   - **3.1 — Recipe builder and prep batches.** Owners define a yield and ingredient quantities in base units at `/recipes`. Finished products can use prepared stock. Prep recipes use raw ingredients and supplies. At `/recipes/prep-batches`, owners and assigned staff record whole batches at one location. Each submission uses unexpired lots in earliest-expiry order, deducts inputs and adds output in one transaction. Product deductions on sale belong to the sales log. Apply `20261230124449_recipes_and_prep_batches.sql` after the owner settings migration.
   - **3.2 — Cost per serving and margin calculator.** Owners use `/inventory/costing` to review ingredient costs, batch yield, serving estimates and gross margins, and save pricing per base unit. Active recipes take precedence over manual costs, including prep used in products. Missing costs block profit estimates. Apply `20261230130141_owner_pricing.sql` after the recipes migration to distinguish unknown costs from zero and audit pricing changes.
   - **3.3 — Unified End-of-Day Sales Log.**
     - **3.3.1 — Sales ledger and permissions.** `20261230131018_sales_ledger.sql` follows owner pricing. Owners and assigned active staff can submit one EOD close per location and business day through `record_eod_sale`. Pass a request UUID, location, closing timestamp with timezone and one quantity per item in its base unit. Reuse the same request and timestamp on retry. The database uses saved selling prices and returns only the receipt ID. Owners alone can read financial rows. The shared ledger reserves `pos` for Phase 5.
     - **3.3.2 — Sales entry interface.** At `/sales/eod-log`, search by name or SKU, enter quantities, select a location and business-local closing time, and review before saving. Only owners see prices, estimates and recent receipts. Apply `20261230131352_eod_catalog.sql` after the ledger migration.
     - **3.3.3 — Stock and audit integration.** Apply `20261230171027_sale_stock_and_costs.sql` before enabling sales. Each close deducts products with enabled recipes by ingredient and yield. All other sales draw directly from stock. Prepared items consume prepared stock once. Deduct from current lots in earliest-expiry order, excluding lots expired on the business date. A shortage rolls back the entire close. Use current ingredient costs for prepared stock and keep unknown costs null. Save line costs, total cost of goods and owner-only financial audit details with the operational entries. Earlier ledger-only closes remain marked as unposted.
   - **3.4 — Expenses and utilities.** Apply `20261230172014_expenses_and_utilities.sql` after the sales migrations. Enable Expenses in Settings for owner access to `/expenses`. Record shared or location-specific costs using 14 default categories or add custom ones. Review and save each weekly, monthly or yearly repeat with Next bill. Unpaid bills become overdue after their due date in the business timezone. Totals include paid and unpaid entries by expense date and exclude voids.
   - **3.5 — Owner Profit and Sales Dashboard.** Owners use `/dashboard` to compare today, 7 days, 30 days or custom dates against the preceding equal-length period. Use recorded sales and waste costs for profit and current prices or recipes for stock value. Flag missing costs. Include shared expenses once in the business total and exclude them from individual branches. Review trends, item rankings, expense categories, monthly increases and waste sources. Stock, recurring bill alerts and recent staff activity show current conditions. Sync status follows in Phase 4 and POS metrics in Phase 5.
4. **Phase 4 — Two-Way Google Sheets Sync**
   - **4.1 — Google OAuth and spreadsheet linking.** Apply `20261230174034_google_sheets_connection.sql` and follow [Google Sheets setup](docs/SETUP_GOOGLE_SHEETS.md). Owners enable the module and select one editable file at `/settings/sheets-sync`. Link and disconnect events are owner-only. The dashboard shows connection status. Linking changes no inventory or spreadsheet rows.
   - **4.2 — Safe-column two-way sync and read-only stock and ledger tabs.** Apply `20261230175032_sheets_item_sync.sql` after the connection migration. In Settings → Google Sheets, review and publish Items, Stock on hand and Transaction ledger. Only existing item metadata can come back from Sheets. Match hidden IDs against the last successful snapshot, block invalid or conflicting edits, and recheck the review before applying. Stock and ledger reports are app exports only.
   - **4.3 — Row validation and conflict review.** Owners compare app, sheet and last synced values, then choose which value to keep for each conflict. Flag invalid rows and incompatible units. Recheck the saved link, both copies and all choices before applying.
   - **4.4 — Sync now and optional daily sync.** Apply `20261230233048_scheduled_sheets_sync.sql`. After the first reviewed publish, owners can sync clean changes immediately or [enable daily Vercel Cron](docs/SETUP_GOOGLE_SHEETS.md#optional-daily-sync). Conflicts and invalid rows require review. Check recent attempts in Settings → Google Sheets and the latest status on the dashboard.
5. **Phase 5 — Optional POS Module & Open-Source Polish**
   - **5.1 — Lightweight POS checkout.** Apply `20261230234354_pos_checkout.sql` and enable Lightweight POS in Settings. Owners and assigned staff can take orders at `/pos`. See [POS setup and checkout](docs/SETUP_POS.md) for sizes, add-ons, payment tags and cash change. Each order posts once to the same sales, inventory and cost records used by the end-of-day log. Exclude POS orders from manual closes.
   - **5.2 — POS dashboard insights.** Owners can compare POS orders and average order value, inspect hourly volume in the business timezone and see how customers paid. The [latest orders feed](docs/SETUP_POS.md#dashboard-insights) checks today’s orders every 20 seconds while visible, using the selected location even on historical reports. No additional migration is required after 5.1.
   - **5.3 — Release preparation.** The [README](README.md) links to [Supabase and first-owner setup](docs/SETUP_SUPABASE.md), [Vercel deployment](docs/DEPLOY_VERCEL.md) and [three sample catalogs](README.md#try-a-sample-catalog). Use `npm run db:setup` for a fresh installation. The license decision and public release remain separate.

---

## 11. Possible Future Enhancements (Post-v1)

- Offline-first queue for counts/sales when mobile signal drops
- Granular per-staff custom permission checkboxes
- Barcode/QR scanning via phone camera
- Supplier purchase order (PO) tracking & reorder PDFs
- Receipt printing / tax compliance *(only if needed later)*
