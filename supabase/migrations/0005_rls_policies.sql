-- 0005_rls_policies.sql
-- Row Level Security policies for foundation tables.
-- Rules:
--   - Never use auth.role() (deprecated) or auth.jwt() -> 'user_metadata'.
--   - Always target TO authenticated explicitly with a predicate.
--   - Always include both USING and WITH CHECK on UPDATE policies.
--   - Audit logs are append-only (no UPDATE/DELETE policies).
--   - Sensitive audit diffs and money impact live in audit_log_owner_details (owner-only).

-- ---------------------------------------------------------------------------
-- business_settings
-- Active users can read settings (needed for currency, business name, active modules).
-- Only active owners can update settings.
-- ---------------------------------------------------------------------------
drop policy if exists "business_settings_select_active" on public.business_settings;
create policy "business_settings_select_active"
  on public.business_settings
  for select
  to authenticated
  using (private.is_active_user());

drop policy if exists "business_settings_update_owner" on public.business_settings;
create policy "business_settings_update_owner"
  on public.business_settings
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

-- ---------------------------------------------------------------------------
-- locations
-- Owners see and manage all locations.
-- Active staff see only locations assigned to them.
-- ---------------------------------------------------------------------------
drop policy if exists "locations_select_scoped" on public.locations;
create policy "locations_select_scoped"
  on public.locations
  for select
  to authenticated
  using (private.has_location_access(id));

drop policy if exists "locations_insert_owner" on public.locations;
create policy "locations_insert_owner"
  on public.locations
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "locations_update_owner" on public.locations;
create policy "locations_update_owner"
  on public.locations
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

drop policy if exists "locations_delete_owner" on public.locations;
create policy "locations_delete_owner"
  on public.locations
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- profiles
-- Owners see and manage all profiles.
-- Users can read their own profile row (even if deactivated, so the UI can show why).
-- ---------------------------------------------------------------------------
drop policy if exists "profiles_select_self_or_owner" on public.profiles;
create policy "profiles_select_self_or_owner"
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.is_owner()
  );

drop policy if exists "profiles_insert_owner" on public.profiles;
create policy "profiles_insert_owner"
  on public.profiles
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "profiles_update_owner" on public.profiles;
create policy "profiles_update_owner"
  on public.profiles
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

-- ---------------------------------------------------------------------------
-- profile_locations
-- Owners manage all assignments.
-- Staff can read only their own location assignments.
-- ---------------------------------------------------------------------------
drop policy if exists "profile_locations_select_self_or_owner" on public.profile_locations;
create policy "profile_locations_select_self_or_owner"
  on public.profile_locations
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.is_owner()
  );

drop policy if exists "profile_locations_insert_owner" on public.profile_locations;
create policy "profile_locations_insert_owner"
  on public.profile_locations
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "profile_locations_delete_owner" on public.profile_locations;
create policy "profile_locations_delete_owner"
  on public.profile_locations
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- audit_logs (append-only, dual-tier)
-- Owners read all rows across all locations.
-- Active staff read only non-owner-only rows in their assigned locations
-- (or operational entries they created themselves).
-- ---------------------------------------------------------------------------
drop policy if exists "audit_logs_select_scoped" on public.audit_logs;
create policy "audit_logs_select_scoped"
  on public.audit_logs
  for select
  to authenticated
  using (
    private.is_owner()
    or (
      private.is_active_user()
      and is_owner_only = false
      and (
        actor_id = (select auth.uid())
        or (location_id is not null and private.has_location_access(location_id))
      )
    )
  );

drop policy if exists "audit_logs_insert_scoped" on public.audit_logs;
create policy "audit_logs_insert_scoped"
  on public.audit_logs
  for insert
  to authenticated
  with check (
    private.is_owner()
    or (
      private.is_active_user()
      and is_owner_only = false
      and actor_id = (select auth.uid())
      and (location_id is null or private.has_location_access(location_id))
    )
  );

-- ---------------------------------------------------------------------------
-- audit_log_owner_details (append-only, strictly owner-only)
-- Staff have zero read or write access to diffs, money impact, or metadata.
-- ---------------------------------------------------------------------------
drop policy if exists "audit_log_owner_details_select_owner" on public.audit_log_owner_details;
create policy "audit_log_owner_details_select_owner"
  on public.audit_log_owner_details
  for select
  to authenticated
  using (private.is_owner());

drop policy if exists "audit_log_owner_details_insert_owner" on public.audit_log_owner_details;
create policy "audit_log_owner_details_insert_owner"
  on public.audit_log_owner_details
  for insert
  to authenticated
  with check (private.is_owner());

-- ===========================================================================
-- Phase 2: Core inventory, pricing isolation, and stock ledger
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
drop policy if exists "categories_select_active" on public.categories;
create policy "categories_select_active"
  on public.categories
  for select
  to authenticated
  using (private.is_active_user());

drop policy if exists "categories_insert_owner" on public.categories;
create policy "categories_insert_owner"
  on public.categories
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "categories_update_owner" on public.categories;
create policy "categories_update_owner"
  on public.categories
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

drop policy if exists "categories_delete_owner" on public.categories;
create policy "categories_delete_owner"
  on public.categories
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- custom_field_definitions
-- ---------------------------------------------------------------------------
drop policy if exists "custom_fields_select_active" on public.custom_field_definitions;
create policy "custom_fields_select_active"
  on public.custom_field_definitions
  for select
  to authenticated
  using (private.is_active_user());

drop policy if exists "custom_fields_insert_owner" on public.custom_field_definitions;
create policy "custom_fields_insert_owner"
  on public.custom_field_definitions
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "custom_fields_update_owner" on public.custom_field_definitions;
create policy "custom_fields_update_owner"
  on public.custom_field_definitions
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

drop policy if exists "custom_fields_delete_owner" on public.custom_field_definitions;
create policy "custom_fields_delete_owner"
  on public.custom_field_definitions
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- items (non-financial metadata)
-- ---------------------------------------------------------------------------
drop policy if exists "items_select_active" on public.items;
create policy "items_select_active"
  on public.items
  for select
  to authenticated
  using (private.is_active_user());

drop policy if exists "items_insert_owner" on public.items;
create policy "items_insert_owner"
  on public.items
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "items_update_owner" on public.items;
create policy "items_update_owner"
  on public.items
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

drop policy if exists "items_delete_owner" on public.items;
create policy "items_delete_owner"
  on public.items
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- item_pricing (strictly owner-only)
-- ---------------------------------------------------------------------------
drop policy if exists "item_pricing_select_owner" on public.item_pricing;
create policy "item_pricing_select_owner"
  on public.item_pricing
  for select
  to authenticated
  using (private.is_owner());

drop policy if exists "item_pricing_insert_owner" on public.item_pricing;
create policy "item_pricing_insert_owner"
  on public.item_pricing
  for insert
  to authenticated
  with check (private.is_owner());

drop policy if exists "item_pricing_update_owner" on public.item_pricing;
create policy "item_pricing_update_owner"
  on public.item_pricing
  for update
  to authenticated
  using (private.is_owner())
  with check (private.is_owner());

drop policy if exists "item_pricing_delete_owner" on public.item_pricing;
create policy "item_pricing_delete_owner"
  on public.item_pricing
  for delete
  to authenticated
  using (private.is_owner());

-- ---------------------------------------------------------------------------
-- stock_transactions (immutable append-only ledger)
-- Owners access all locations. Active staff access only assigned locations.
-- ---------------------------------------------------------------------------
drop policy if exists "stock_tx_select_scoped" on public.stock_transactions;
create policy "stock_tx_select_scoped"
  on public.stock_transactions
  for select
  to authenticated
  using (private.has_location_access(location_id));

drop policy if exists "stock_tx_insert_scoped" on public.stock_transactions;
create policy "stock_tx_insert_scoped"
  on public.stock_transactions
  for insert
  to authenticated
  with check (
    private.is_active_user()
    and created_by = (select auth.uid())
    and private.has_location_access(location_id)
  );

-- ---------------------------------------------------------------------------
-- stock_transaction_costs (immutable, strictly owner-only)
-- ---------------------------------------------------------------------------
drop policy if exists "stock_tx_costs_select_owner" on public.stock_transaction_costs;
create policy "stock_tx_costs_select_owner"
  on public.stock_transaction_costs
  for select
  to authenticated
  using (private.is_owner());

drop policy if exists "stock_tx_costs_insert_owner" on public.stock_transaction_costs;
create policy "stock_tx_costs_insert_owner"
  on public.stock_transaction_costs
  for insert
  to authenticated
  with check (private.is_owner());
