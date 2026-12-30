-- 0002_inventory_locations.sql
-- Core inventory schema: categories, custom item fields, items,
-- owner-only pricing table, immutable stock transaction ledger,
-- owner-only cost snapshots, and security_invoker stock_on_hand view.

-- Enrich operational audit logs with a non-sensitive actor name snapshot
-- so staff can see who logged shared-location actions without reading profiles.
alter table public.audit_logs
  add column if not exists actor_name_snapshot text;

-- ---------------------------------------------------------------------------
-- 1. Categories
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_categories_name_active
  on public.categories (lower(name))
  where is_active = true;

create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Custom item field definitions (owner-managed schema extension)
-- ---------------------------------------------------------------------------
create table if not exists public.custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null default 'item' check (entity_type in ('item')),
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{0,47}$'),
  label text not null check (char_length(trim(label)) > 0),
  field_type text not null check (field_type in ('text', 'number', 'select', 'boolean', 'date')),
  options jsonb not null default '[]'::jsonb,
  is_required boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_type, field_key)
);

create trigger trg_custom_field_defs_updated_at
  before update on public.custom_field_definitions
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Items (non-financial metadata readable by active staff and owner)
-- ---------------------------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  sku text,
  name text not null check (char_length(trim(name)) > 0),
  category_id uuid references public.categories (id) on delete set null,
  item_type text not null default 'raw' check (item_type in ('raw', 'product', 'prep', 'supply')),
  base_unit text not null default 'pcs' check (char_length(trim(base_unit)) > 0),
  purchase_unit text check (purchase_unit is null or char_length(trim(purchase_unit)) > 0),
  conversion_factor numeric(14, 4) not null default 1 check (conversion_factor > 0),
  low_stock_threshold numeric(14, 4) not null default 0 check (low_stock_threshold >= 0),
  supplier text,
  is_active boolean not null default true,
  custom_fields jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_items_sku_unique
  on public.items (lower(sku))
  where sku is not null and char_length(trim(sku)) > 0;

create index if not exists idx_items_category_active
  on public.items (category_id, is_active);

create index if not exists idx_items_type_active
  on public.items (item_type, is_active);

create trigger trg_items_updated_at
  before update on public.items
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Owner-only item pricing (physically isolated from staff queries)
-- ---------------------------------------------------------------------------
create table if not exists public.item_pricing (
  item_id uuid primary key references public.items (id) on delete cascade,
  cost_per_base_unit numeric(14, 6) not null default 0 check (cost_per_base_unit >= 0),
  last_purchase_price numeric(14, 4) check (last_purchase_price is null or last_purchase_price >= 0),
  selling_price numeric(14, 4) check (selling_price is null or selling_price >= 0),
  updated_at timestamptz not null default now()
);

create trigger trg_item_pricing_updated_at
  before update on public.item_pricing
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Immutable stock transaction ledger (source of truth for quantities)
-- ---------------------------------------------------------------------------
create table if not exists public.stock_transactions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  tx_type text not null check (tx_type in (
    'stock_in',
    'sale_deduction',
    'transfer_out',
    'transfer_in',
    'waste',
    'prep_in',
    'prep_out',
    'count_adjustment'
  )),
  qty_delta_base numeric(14, 4) not null check (qty_delta_base <> 0),
  batch_code text,
  expires_at date,
  transfer_group_id uuid,
  source text not null default 'manual' check (source in ('manual', 'pos', 'eod_log', 'sheets_sync', 'system')),
  ref_id text,
  note text,
  created_by uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_tx_item_location
  on public.stock_transactions (item_id, location_id);

create index if not exists idx_stock_tx_location_created
  on public.stock_transactions (location_id, created_at desc);

create index if not exists idx_stock_tx_expires_at
  on public.stock_transactions (expires_at)
  where expires_at is not null;

create index if not exists idx_stock_tx_transfer_group
  on public.stock_transactions (transfer_group_id)
  where transfer_group_id is not null;

-- ---------------------------------------------------------------------------
-- 6. Owner-only cost snapshots for stock transactions
-- ---------------------------------------------------------------------------
create table if not exists public.stock_transaction_costs (
  tx_id uuid primary key references public.stock_transactions (id) on delete cascade,
  unit_cost_snapshot numeric(14, 6) not null check (unit_cost_snapshot >= 0),
  total_cost_impact numeric(14, 4) not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7. Computed stock on hand view (security_invoker respects caller RLS)
-- ---------------------------------------------------------------------------
create or replace view public.stock_on_hand
with (security_invoker = true) as
select
  st.item_id,
  st.location_id,
  sum(st.qty_delta_base) as qty_base,
  max(st.created_at) as last_movement_at
from public.stock_transactions st
group by st.item_id, st.location_id;

-- ---------------------------------------------------------------------------
-- 8. Fail-closed RLS enablement and grants
--    Policies are defined in 0005_rls_policies.sql.
-- ---------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.custom_field_definitions enable row level security;
alter table public.items enable row level security;
alter table public.item_pricing enable row level security;
alter table public.stock_transactions enable row level security;
alter table public.stock_transaction_costs enable row level security;

revoke all on public.categories from anon;
revoke all on public.custom_field_definitions from anon;
revoke all on public.items from anon;
revoke all on public.item_pricing from anon;
revoke all on public.stock_transactions from anon;
revoke all on public.stock_transaction_costs from anon;
revoke all on public.stock_on_hand from anon;

grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.custom_field_definitions to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, update, delete on public.item_pricing to authenticated;
grant select, insert on public.stock_transactions to authenticated;
grant select, insert on public.stock_transaction_costs to authenticated;
grant select on public.stock_on_hand to authenticated;
