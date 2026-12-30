-- The baseline contains owner-only costs. Only the verified server reads it.
alter table public.sync_configs
  add column sheet_state jsonb,
  add column revision uuid not null default gen_random_uuid(),
  add column sync_lock uuid,
  add column locked_until timestamptz,
  add column last_synced_at timestamptz;
grant select (last_synced_at) on public.sync_configs to authenticated;
grant update (sheet_state, revision, sync_lock, locked_until, last_synced_at)
  on public.sync_configs to service_role;

create function private.prevent_busy_disconnect() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.locked_until > clock_timestamp() then raise exception 'sheet_busy'; end if;
  return old;
end;
$$;
revoke execute on function private.prevent_busy_disconnect from public, anon, authenticated;
create trigger sync_link_busy before delete on public.sync_configs
  for each row execute function private.prevent_busy_disconnect();

-- Only the server constructs changes from a freshly rechecked preview. Never
-- accept an arbitrary column name or write to a stock or sales table here.
create function public.apply_sheet_items(
  p_actor uuid, p_version uuid, p_revision uuid, p_changes jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  job uuid := gen_random_uuid();
  change jsonb;
  old_item public.items;
  new_item public.items;
  price public.item_pricing;
  cost numeric;
  event_id uuid;
  flags jsonb;
begin
  perform 1 from public.profiles where user_id = p_actor and is_active and role = 'owner' for share;
  if not found then raise exception 'owner_required'; end if;
  select modules into flags from public.business_settings
    where id = 1 and setup_completed and modules @> '{"sheets_sync":true}' for share;
  if not found then raise exception 'module_disabled'; end if;

  update public.sync_configs set sync_lock = job, locked_until = clock_timestamp() + interval '3 minutes'
    where id = 1 and version = p_version and revision = p_revision
    and (locked_until is null or locked_until <= clock_timestamp());
  if not found then raise exception 'sheet_changed'; end if;

  for change in select value from jsonb_array_elements(p_changes) order by value->>'id' loop
    select * into old_item from public.items where id = (change->>'id')::uuid
      and updated_at = (change->>'updated_at')::timestamptz for update;
    if not found then raise exception 'item_changed'; end if;
    select * into price from public.item_pricing where item_id = old_item.id for update;
    if price.updated_at is distinct from (change->>'priced_at')::timestamptz then
      raise exception 'item_changed';
    end if;

    new_item := jsonb_populate_record(old_item, change->'fields');
    if new_item.category_id is distinct from old_item.category_id and new_item.category_id is not null then
      perform 1 from public.categories where id = new_item.category_id and is_active for share;
      if not found then raise exception 'category_changed'; end if;
    end if;
    if new_item.base_unit <> old_item.base_unit and exists (
      select 1 from public.stock_transactions where item_id = old_item.id
    ) then raise exception 'unit_has_history'; end if;
    if old_item.is_active and not new_item.is_active and exists (
      select 1 from public.stock_on_hand where item_id = old_item.id and qty_base <> 0
    ) then raise exception 'item_has_stock'; end if;
    if (new_item.purchase_unit, new_item.conversion_factor) is distinct from
      (old_item.purchase_unit, old_item.conversion_factor) and not flags @> '{"unit_conversions":true}'
    then raise exception 'conversions_disabled'; end if;

    update public.items set name = new_item.name, category_id = new_item.category_id,
      base_unit = new_item.base_unit, purchase_unit = new_item.purchase_unit,
      conversion_factor = new_item.conversion_factor, low_stock_threshold = new_item.low_stock_threshold,
      supplier = new_item.supplier, is_active = new_item.is_active, custom_fields = new_item.custom_fields
      where id = old_item.id returning * into new_item;

    cost := (change->>'cost')::numeric;
    if cost is distinct from price.cost_per_base_unit then
      if flags @> '{"recipes":true}' and exists (select 1 from public.recipes where output_id = old_item.id)
        then raise exception 'recipe_cost'; end if;
      if cost < 0 or cost >= 1e8 or cost <> round(cost, 6) then raise exception 'invalid_cost'; end if;
      if price.item_id is null then
        insert into public.item_pricing(item_id, cost_per_base_unit) values (old_item.id, cost)
          on conflict do nothing;
        if not found then raise exception 'item_changed'; end if;
      else
        update public.item_pricing set cost_per_base_unit = cost where item_id = old_item.id;
      end if;
    end if;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, summary_public, source, is_owner_only)
      values (p_actor, 'item_updated', 'item', old_item.id::text, 'Updated ' || new_item.name,
        'sheets_sync', true) returning id into event_id;
    insert into public.audit_log_owner_details(audit_log_id, before_state, after_state)
      values (event_id, to_jsonb(old_item) || jsonb_build_object('cost_per_base_unit', price.cost_per_base_unit),
        to_jsonb(new_item) || jsonb_build_object('cost_per_base_unit', cost));
  end loop;
  return job;
end;
$$;

-- Only a confirmed Google batch advances the three-way merge baseline.
create function public.finish_sheet_sync(p_actor uuid, p_job uuid, p_state jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.sync_configs set sync_lock = null, locked_until = null, revision = gen_random_uuid(),
    sheet_state = coalesce(p_state, sheet_state),
    last_synced_at = case when p_state is null then last_synced_at else now() end
    where id = 1 and sync_lock = p_job;
  if not found then return false; end if;
  insert into public.audit_logs(actor_id, action, entity_type, summary_public, source, is_owner_only)
    values (p_actor, case when p_state is null then 'sheets_failed' else 'sheets_synced' end,
      'sync_config', case when p_state is null then 'Sheets update incomplete' else 'Sheets synced' end,
      'sheets_sync', true);
  return true;
end;
$$;

revoke execute on function public.apply_sheet_items, public.finish_sheet_sync from public, anon, authenticated;
grant execute on function public.apply_sheet_items, public.finish_sheet_sync to service_role;
