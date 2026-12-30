-- 0001_foundation_auth_audit.sql
-- Foundation schema: single-business settings, multi-location branches,
-- owner-managed staff profiles, and dual-tier immutable audit logging.

create extension if not exists pgcrypto;

-- Non-exposed helper schema for RLS checks.
-- Keep helper functions out of `public` so they are never exposed via PostgREST.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Generic updated_at trigger helper
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Business settings (single row per deployment, id = 1)
-- ---------------------------------------------------------------------------
create table if not exists public.business_settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'My Business' check (char_length(trim(business_name)) > 0),
  currency_code text not null default 'USD' check (char_length(currency_code) = 3),
  timezone text not null default 'UTC',
  template_key text not null default 'custom' check (template_key in ('food_beverage', 'simple_retail', 'custom')),
  setup_completed boolean not null default false,
  modules jsonb not null default '{
    "recipes": false,
    "unit_conversions": false,
    "waste": true,
    "transfers": false,
    "expiration": false,
    "prep_batches": false,
    "cost_margin": true,
    "eod_sales_log": true,
    "pos": false,
    "expenses": false,
    "sheets_sync": false
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_business_settings_updated_at
  before update on public.business_settings
  for each row execute function private.set_updated_at();

insert into public.business_settings (id)
values (1)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Locations / branches (e.g., Main Storage, Branch A, Mobile Cart)
-- ---------------------------------------------------------------------------
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  location_type text not null default 'branch' check (location_type in ('storage', 'branch', 'mobile', 'other')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_locations_name_active
  on public.locations (lower(name))
  where is_active = true;

create trigger trg_locations_updated_at
  before update on public.locations
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Profiles (linked 1:1 with auth.users; closed signup)
--    Role and is_active live in this table (never user_metadata in JWT).
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(trim(full_name)) > 0),
  role text not null check (role in ('owner', 'staff')),
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role_active
  on public.profiles (role, is_active);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Guardrail: prevent non-owner JWT callers from escalating role or reactivating themselves
-- even if a future migration grants self-update on profile display fields.
create or replace function private.guard_profile_privilege_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.role is distinct from old.role or new.is_active is distinct from old.is_active)
     and current_user not in ('postgres', 'service_role', 'supabase_admin')
     and not exists (
       select 1
       from public.profiles p
       where p.user_id = (select auth.uid())
         and p.role = 'owner'
         and p.is_active = true
     ) then
    raise exception 'Only an active owner can change role or active status';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_guard_privileges
  before update on public.profiles
  for each row execute function private.guard_profile_privilege_fields();

-- ---------------------------------------------------------------------------
-- 4. Staff location assignments
-- ---------------------------------------------------------------------------
create table if not exists public.profile_locations (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  assigned_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, location_id)
);

create index if not exists idx_profile_locations_location
  on public.profile_locations (location_id);

-- ---------------------------------------------------------------------------
-- 5. Dual-tier immutable audit logs
--    - public.audit_logs: operational fields visible to staff (when not owner-only)
--    - public.audit_log_owner_details: sensitive diffs & money impact (owner-only table)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (user_id) on delete set null,
  location_id uuid references public.locations (id) on delete set null,
  action text not null check (char_length(trim(action)) > 0),
  entity_type text not null check (char_length(trim(entity_type)) > 0),
  entity_id text,
  summary_public text not null check (char_length(trim(summary_public)) > 0),
  qty_delta_label text,
  note text,
  source text not null default 'manual' check (source in ('manual', 'pos', 'eod_log', 'sheets_sync', 'setup', 'system')),
  is_owner_only boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

create index if not exists idx_audit_logs_location_created
  on public.audit_logs (location_id, created_at desc);

create index if not exists idx_audit_logs_actor_created
  on public.audit_logs (actor_id, created_at desc);

create index if not exists idx_audit_logs_owner_only_created
  on public.audit_logs (is_owner_only, created_at desc);

create table if not exists public.audit_log_owner_details (
  audit_log_id uuid primary key references public.audit_logs (id) on delete cascade,
  before_state jsonb,
  after_state jsonb,
  money_impact numeric(14, 4),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. Private RLS helper functions (SECURITY DEFINER in unexposed `private` schema)
--    Using live table lookups guarantees deactivated staff are blocked immediately
--    without waiting for JWT expiration.
-- ---------------------------------------------------------------------------
create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.is_active = true
  );
$$;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'owner'
      and p.is_active = true
  );
$$;

create or replace function private.has_location_access(target_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    when private.is_owner() then true
    else exists (
      select 1
      from public.profiles p
      join public.profile_locations pl on pl.user_id = p.user_id
      where p.user_id = (select auth.uid())
        and p.is_active = true
        and pl.location_id = target_location_id
    )
  end;
$$;

-- Restrict helper execution strictly to authenticated role (never PUBLIC/anon)
revoke execute on function private.is_active_user() from public, anon;
revoke execute on function private.is_owner() from public, anon;
revoke execute on function private.has_location_access(uuid) from public, anon;

grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_owner() to authenticated;
grant execute on function private.has_location_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Fail-closed RLS enablement immediately on creation
--    Policies are defined in 0005_rls_policies.sql.
-- ---------------------------------------------------------------------------
alter table public.business_settings enable row level security;
alter table public.locations enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_locations enable row level security;
alter table public.audit_logs enable row level security;
alter table public.audit_log_owner_details enable row level security;

-- Revoke broad anon access on foundation tables (closed signup, private app)
revoke all on public.business_settings from anon;
revoke all on public.locations from anon;
revoke all on public.profiles from anon;
revoke all on public.profile_locations from anon;
revoke all on public.audit_logs from anon;
revoke all on public.audit_log_owner_details from anon;

-- Explicit table grants for authenticated role (row access governed by RLS)
grant select, update on public.business_settings to authenticated;
grant select, insert, update, delete on public.locations to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.profile_locations to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select, insert on public.audit_log_owner_details to authenticated;
