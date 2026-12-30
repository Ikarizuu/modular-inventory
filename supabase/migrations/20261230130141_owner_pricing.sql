-- A selling price can be known before the purchase cost. An explicitly
-- entered zero is different from an unknown cost, including in prep batches.
alter table public.item_pricing
  alter column cost_per_base_unit drop not null,
  alter column cost_per_base_unit drop default;

create function private.audit_item_pricing() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  event_id uuid;
  prior jsonb;
  current_prices jsonb := to_jsonb(new) - 'updated_at';
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    prior := to_jsonb(old) - 'updated_at';
    if prior = current_prices then return new; end if;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, summary_public, is_owner_only)
    select auth.uid(), 'pricing_updated', 'item', new.item_id::text, 'Updated pricing for ' || name, true
    from public.items where id = new.item_id returning id into event_id;
  insert into public.audit_log_owner_details(audit_log_id, before_state, after_state)
    values (event_id, prior, current_prices);
  return new;
end;
$$;

revoke execute on function private.audit_item_pricing from public, anon, authenticated;
create trigger audit_item_pricing after insert or update on public.item_pricing
  for each row execute function private.audit_item_pricing();

-- Keep the caller's owner-only pricing policies. A recipe's current estimate
-- is never copied into the manual purchase cost or any historical ledger entry.
create function public.save_item_pricing(
  p_item uuid, p_version timestamptz, p_unit text, p_recipe uuid,
  p_cost numeric, p_price numeric
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  recipe_version uuid;
begin
  if auth.uid() is null or not private.is_owner() then raise exception 'owner_required'; end if;
  perform 1 from public.business_settings where id = 1 and modules @> '{"cost_margin":true}' for share;
  if not found then raise exception 'module_disabled'; end if;
  if p_cost < 0 or p_cost >= 1e8 or p_cost <> round(p_cost,6)
    or p_price < 0 or p_price >= 1e10 or p_price <> round(p_price,4) then
    raise exception 'invalid_pricing';
  end if;

  -- Recipe edits take the same output lock. Recipes are hidden by RLS when off.
  perform 1 from public.items where id = p_item and is_active and base_unit = p_unit for share;
  if not found then raise exception 'pricing_changed'; end if;
  select version into recipe_version from public.recipes where output_id = p_item;
  if recipe_version is distinct from p_recipe then raise exception 'pricing_changed'; end if;

  if p_version is null then
    insert into public.item_pricing(item_id, cost_per_base_unit, selling_price)
      values (p_item, case when recipe_version is null then p_cost end, p_price)
      on conflict (item_id) do nothing;
  else
    update public.item_pricing set selling_price = p_price,
      cost_per_base_unit = case when recipe_version is null then p_cost else cost_per_base_unit end
      where item_id = p_item and updated_at = p_version;
  end if;
  if not found then raise exception 'pricing_changed'; end if;
end;
$$;
revoke execute on function public.save_item_pricing from public, anon;
grant execute on function public.save_item_pricing to authenticated;
