-- Projects with automatic Data API grants off start with no table privileges
-- for service_role. BYPASSRLS alone does not grant access to a table.
-- The owner-only staff endpoint provisions profiles and location assignments.
grant insert (user_id, email, full_name, role, is_active, created_by)
  on public.profiles to service_role;
grant insert (user_id, location_id, assigned_by)
  on public.profile_locations to service_role;

-- The Sheets functions run as the calling role. SELECT FOR SHARE requires
-- UPDATE on at least one column, even when the row is only read and locked.
grant select (user_id, role, is_active), update (updated_at)
  on public.profiles to service_role;
grant select (id, modules, setup_completed), update (updated_at)
  on public.business_settings to service_role;
grant select (id, name, is_active), update (updated_at)
  on public.categories to service_role;

-- Scheduled catalog reads, reviewed item edits and their audit records.
grant select on public.custom_field_definitions, public.stock_transactions,
  public.stock_on_hand, public.items, public.item_pricing to service_role;
grant select (id, name) on public.locations to service_role;
grant select (output_id) on public.recipes to service_role;
grant select (output_id, item_id) on public.recipe_items to service_role;
grant update (name, category_id, base_unit, purchase_unit, conversion_factor,
  low_stock_threshold, supplier, is_active, custom_fields) on public.items to service_role;
grant insert (item_id, cost_per_base_unit), update (cost_per_base_unit)
  on public.item_pricing to service_role;
grant insert (actor_id, action, entity_type, entity_id, summary_public, source, is_owner_only),
  select (id) on public.audit_logs to service_role;
grant insert (audit_log_id, before_state, after_state)
  on public.audit_log_owner_details to service_role;
