-- Keep an owner-only audit record in the same transaction as each settings edit.
-- The existing owner policies on the settings and audit tables apply here.
create function private.audit_owner_setting()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  previous jsonb;
  current_state jsonb := to_jsonb(new) - 'updated_at' - 'created_at';
  verb text := 'created';
  event_id uuid;
  title text;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    previous := to_jsonb(old) - 'updated_at' - 'created_at';
    if previous = current_state then return new; end if;
    verb := case
      when previous->>'is_active' is distinct from current_state->>'is_active'
        then case when (current_state->>'is_active')::boolean then 'restored' else 'archived' end
      else 'updated' end;
  end if;

  title := coalesce(current_state->>'label', current_state->>'name', 'modules');
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, summary_public, is_owner_only)
    values (auth.uid(), tg_argv[0] || '.' || verb, tg_argv[0], new.id::text,
      initcap(verb) || ' ' || tg_argv[1] || ' ' || title, true)
    returning id into event_id;
  insert into public.audit_log_owner_details(audit_log_id, before_state, after_state)
    values (event_id, previous, current_state);
  return new;
end;
$$;

create trigger audit_locations after insert or update on public.locations
  for each row execute function private.audit_owner_setting('location', 'location');
create trigger audit_categories after insert or update on public.categories
  for each row execute function private.audit_owner_setting('category', 'category');
create trigger audit_item_fields after insert or update on public.custom_field_definitions
  for each row execute function private.audit_owner_setting('custom_field', 'item field');
create trigger audit_modules after update of modules on public.business_settings
  for each row when (old.setup_completed and old.modules is distinct from new.modules)
  execute function private.audit_owner_setting('modules', 'business');

-- Serialize archives, so two owners cannot both retire the last location.
create function private.guard_location_archive()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.business_settings where id = 1 for update;
  if not exists (select 1 from public.locations where id <> old.id and is_active) then
    raise exception 'last_active_location';
  end if;
  if exists (select 1 from public.stock_on_hand where location_id = old.id and qty_base <> 0) then
    raise exception 'location_has_stock';
  end if;
  return new;
end;
$$;

create trigger guard_location_archive before update of is_active on public.locations
  for each row when (old.is_active and not new.is_active)
  execute function private.guard_location_archive();

-- A receipt or transfer must not race an archive. The trigger only locks the
-- location referenced by the insert. Staff cannot take this row lock directly.
create function private.lock_stock_location()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.locations where id = new.location_id and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;
  return new;
end;
$$;

create trigger lock_stock_location before insert on public.stock_transactions
  for each row execute function private.lock_stock_location();

revoke execute on function private.lock_stock_location() from public, anon, authenticated;
revoke execute on function private.guard_location_archive() from public, anon, authenticated;
revoke execute on function private.audit_owner_setting() from public, anon, authenticated;
