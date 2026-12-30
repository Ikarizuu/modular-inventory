-- One recipe per output item. Quantities are always in the item's base unit.
create table public.recipes (
  output_id uuid primary key references public.items(id) on delete restrict,
  yield_qty numeric(14,4) not null check (yield_qty > 0 and yield_qty < 1e10),
  version uuid not null default gen_random_uuid()
);
create table public.recipe_items (
  output_id uuid not null references public.recipes(output_id) on delete cascade,
  item_id uuid not null references public.items(id) on delete restrict,
  qty_base numeric(14,4) not null check (qty_base > 0 and qty_base < 1e10),
  primary key (output_id, item_id),
  check (item_id <> output_id)
);
create index recipe_items_by_input on public.recipe_items(item_id);
alter table public.recipes enable row level security;
alter table public.recipe_items enable row level security;
revoke all on public.recipes, public.recipe_items from public, anon, authenticated;
grant select on public.recipes, public.recipe_items to authenticated;

-- Staff can read the instructions for enabled prep batches only.
create policy readable_recipes on public.recipes for select to authenticated using (
  (select private.is_active_user())
  and exists (select 1 from public.business_settings s where s.modules @> '{"recipes":true}'
    and (private.is_owner() or (s.modules @> '{"prep_batches":true}' and exists (
      select 1 from public.items i where i.id = output_id and i.item_type = 'prep' and i.is_active))))
);
create policy readable_recipe_items on public.recipe_items for select to authenticated using (
  exists (select 1 from public.recipes r where r.output_id = recipe_items.output_id)
);

-- Prevent existing recipes from silently changing meaning when editing inventory.
create function private.check_recipe_item_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.recipes where output_id = old.id)
    or exists (select 1 from public.recipe_items where item_id = old.id) then
    raise exception 'item_used_in_recipe';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_recipe_item_edit from public, anon, authenticated;
create trigger check_recipe_item_edit before update on public.items for each row
  when (old.item_type is distinct from new.item_type or old.base_unit is distinct from new.base_unit
    or old.is_active is distinct from new.is_active) execute function private.check_recipe_item_edit();

-- A null version means create. A null ingredient list removes the definition.
create function private.save_recipe(
  p_output uuid, p_version uuid, p_unit text, p_yield numeric, p_lines jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  product public.items%rowtype;
  revision uuid;
  before_recipe jsonb;
  after_recipe jsonb;
  action_name text;
  event_id uuid;
begin
  if auth.uid() is null or not private.is_owner() then raise exception 'owner_required'; end if;
  perform 1 from public.business_settings where id = 1 and modules @> '{"recipes":true}' for share;
  if not found then raise exception 'module_disabled'; end if;

  perform 1 from public.items where id = p_output or id in (
    select item_id from jsonb_to_recordset(p_lines) as l(item_id uuid)
  ) order by id for update;
  select * into product from public.items where id = p_output and is_active;
  if not found or product.item_type not in ('prep','product') or product.base_unit is distinct from p_unit then
    raise exception 'item_unavailable';
  end if;
  select r.version, jsonb_build_object('yield_qty', r.yield_qty, 'unit', p_unit,
    'ingredients', (select jsonb_agg(to_jsonb(ri) order by item_id) from public.recipe_items ri
                    where ri.output_id = p_output))
    into revision, before_recipe from public.recipes r where r.output_id = p_output;
  if revision is distinct from p_version or (revision is null and p_lines is null) then
    raise exception 'recipe_changed';
  end if;

  if p_lines is null then
    delete from public.recipes where output_id = p_output;
    action_name := 'recipe_removed';
  else
    if p_yield is null or p_yield <= 0 or p_yield >= 1e10 or p_yield <> round(p_yield,4)
       or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
      raise exception 'invalid_recipe';
    end if;
    -- Prep uses raw ingredients and packaging. A product can also use prepared stock.
    if (select count(distinct i.id)
        from jsonb_to_recordset(p_lines) as l(item_id uuid, qty_base numeric, base_unit text)
        join public.items i on i.id = l.item_id and i.is_active and i.base_unit = l.base_unit
        where (i.item_type in ('raw','supply') or (product.item_type = 'product' and i.item_type = 'prep'))
          and l.qty_base > 0 and l.qty_base < 1e10 and l.qty_base = round(l.qty_base,4)
       ) <> jsonb_array_length(p_lines) then raise exception 'invalid_recipe'; end if;

    insert into public.recipes(output_id, yield_qty) values (p_output, p_yield)
      on conflict (output_id) do update set yield_qty = excluded.yield_qty, version = gen_random_uuid();
    delete from public.recipe_items where output_id = p_output;
    insert into public.recipe_items(output_id, item_id, qty_base)
      select p_output, item_id, qty_base from jsonb_to_recordset(p_lines) as l(item_id uuid, qty_base numeric);
    after_recipe := jsonb_build_object('yield_qty', p_yield, 'unit', p_unit,
      'ingredients', (select jsonb_agg(to_jsonb(ri) order by item_id) from public.recipe_items ri
                      where ri.output_id = p_output));
    action_name := case when revision is null then 'recipe_created' else 'recipe_updated' end;
  end if;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, summary_public, is_owner_only)
    values (auth.uid(), action_name, 'recipe', p_output::text,
      case action_name when 'recipe_created' then 'Created' when 'recipe_updated' then 'Updated' else 'Removed' end
      || ' recipe for ' || product.name, true) returning id into event_id;
  insert into public.audit_log_owner_details(audit_log_id, before_state, after_state)
    values (event_id, before_recipe, after_recipe);
end;
$$;

create function public.save_recipe(
  p_output uuid, p_version uuid, p_unit text, p_yield numeric, p_lines jsonb
) returns void language sql security invoker set search_path = '' as $$
  select private.save_recipe(p_output, p_version, p_unit, p_yield, p_lines);
$$;
revoke execute on function private.save_recipe, public.save_recipe from public, anon;
grant execute on function private.save_recipe, public.save_recipe to authenticated;

-- Only the posting routine can create prep entries. The output transaction ID
-- groups the input lots and prevents replay of a submitted batch.
create policy prep_events_via_function on public.audit_logs as restrictive
  for insert to authenticated with check (action not in
    ('prep_in','prep_out','recipe_created','recipe_updated','recipe_removed'));

create function private.write_prep_line(
  p_request uuid, p_location uuid, p_item uuid, p_delta numeric, p_before numeric,
  p_batch text, p_expiry date, p_note text, p_actor_name text, p_cost numeric, p_version uuid
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  incoming boolean := p_delta > 0;
  kind text := case when incoming then 'prep_in' else 'prep_out' end;
  tx uuid := case when incoming then p_request else gen_random_uuid() end;
  event_id uuid;
begin
  insert into public.stock_transactions(id, item_id, location_id, tx_type, qty_delta_base,
    batch_code, expires_at, ref_id, note, created_by)
    values (tx, p_item, p_location, kind, p_delta, p_batch, p_expiry, p_request::text, p_note, auth.uid());
  if p_cost is not null then
    insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
      values (tx, p_cost / p_delta, p_cost);
  end if;
  insert into public.audit_logs(actor_id, actor_name_snapshot, location_id, action, entity_type,
    entity_id, summary_public, qty_delta_label, note)
    select auth.uid(), p_actor_name, p_location, kind, 'item', p_item::text,
      case when incoming then 'Prepared ' else 'Used for prep — ' end || name,
      case when incoming then '+' else '' end || trim_scale(p_delta)::text || ' ' || base_unit, p_note
    from public.items where id = p_item returning id into event_id;
  insert into public.audit_log_owner_details(audit_log_id, before_state, after_state, metadata)
    values (event_id, jsonb_build_object('batch_qty_base', p_before),
      jsonb_build_object('batch_qty_base', p_before + p_delta), jsonb_build_object(
        'prep_id', p_request, 'recipe_version', p_version, 'transaction_id', tx,
        'batch_code', p_batch, 'expires_at', p_expiry, 'cost_impact', p_cost));
end;
$$;
revoke execute on function private.write_prep_line from public, anon, authenticated;

create function private.record_prep_batch(
  p_request uuid, p_location uuid, p_output uuid, p_version uuid, p_batches integer,
  p_batch text, p_expiry date, p_note text, p_lots jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  flags jsonb;
  today date;
  actor_name text;
  produced numeric;
  needed numeric;
  used numeric;
  available numeric;
  ingredient record;
  lot record;
  lot_index integer;
  total_cost numeric := 0;
begin
  if auth.uid() is null or not private.has_location_access(p_location) then
    raise exception 'location_unavailable';
  end if;
  perform 1 from public.locations where id = p_location and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;
  select modules, (now() at time zone timezone)::date into flags, today
    from public.business_settings where id = 1 for share;
  if not found or not (flags @> '{"recipes":true,"prep_batches":true}') then
    raise exception 'module_disabled';
  end if;
  if p_request is null or p_batches is null or p_batches not between 1 and 9999
     or length(p_batch) > 100 or length(p_note) > 500
     or (p_expiry is not null and (not isfinite(p_expiry) or p_expiry < today))
     or ((p_batch is not null or p_expiry is not null) and not (flags @> '{"expiration":true}')) then
    raise exception 'invalid_batch';
  end if;

  -- Use the same ordered item locks as counts, transfers and waste. A recipe
  -- edit also locks its output, so check the revision AFTER acquiring the locks.
  perform 1 from public.items where id = p_output or id in (
    select item_id from public.recipe_items where output_id = p_output
  ) order by id for update;
  select r.yield_qty * p_batches into produced
    from public.recipes r join public.items i on i.id = r.output_id
    where r.output_id = p_output and r.version = p_version and i.is_active and i.item_type = 'prep';
  if not found then raise exception 'recipe_changed'; end if;
  if produced >= 1e10 then raise exception 'invalid_batch'; end if;
  if exists (select 1 from public.stock_transactions where id = p_request) then
    raise exception 'already_recorded';
  end if;
  select full_name into actor_name from public.profiles where user_id = auth.uid() and is_active;
  if not found then raise exception 'location_unavailable'; end if;
  for ingredient in
    select l.item_id, l.qty_base, i.item_type, i.is_active, p.cost_per_base_unit as cost
      from public.recipe_items l join public.items i on i.id = l.item_id
      left join public.item_pricing p on p.item_id = l.item_id
      where l.output_id = p_output order by l.item_id
  loop
    if not ingredient.is_active or ingredient.item_type not in ('raw','supply') then
      raise exception 'recipe_changed';
    end if;
    needed := ingredient.qty_base * p_batches;
    lot_index := 0;
    if needed >= 1e10 then raise exception 'invalid_batch'; end if;
    -- Preserve missing cost as null rather than valuing an unknown ingredient at zero.
    total_cost := total_cost + needed * ingredient.cost;
    for lot in
      select * from public.stock_by_batch where location_id = p_location and item_id = ingredient.item_id
        and (expires_at is null or expires_at >= today)
        order by expires_at nulls last, batch_code nulls last
    loop
      used := least(needed, lot.qty_base);
      -- The server chooses the lots. When tracking expiry, stop if those lots
      -- differ from what the operator reviewed, even if total stock suffices.
      if flags @> '{"expiration":true}' and
         (p_lots -> ingredient.item_id::text -> lot_index) is distinct from
         jsonb_build_object('batch_code', lot.batch_code, 'expires_at', lot.expires_at, 'qty', used) then
        raise exception 'lots_changed';
      end if;
      lot_index := lot_index + 1;
      perform private.write_prep_line(p_request, p_location, ingredient.item_id, -used, lot.qty_base,
        lot.batch_code, lot.expires_at, p_note, actor_name, -used * ingredient.cost, p_version);
      needed := needed - used;
      exit when needed = 0;
    end loop;
    -- Any shortage rolls the entire operation back, including earlier lots.
    if needed > 0 then raise exception 'insufficient_stock'; end if;
  end loop;
  if not found then raise exception 'recipe_changed'; end if;

  select qty_base into available from public.stock_by_batch where item_id = p_output
    and location_id = p_location and batch_code is not distinct from p_batch
    and expires_at is not distinct from p_expiry;
  perform private.write_prep_line(p_request, p_location, p_output, produced, coalesce(available,0),
    p_batch, p_expiry, p_note, actor_name, total_cost, p_version);
end;
$$;

create function public.record_prep_batch(
  p_request uuid, p_location uuid, p_output uuid, p_version uuid, p_batches integer,
  p_batch text, p_expiry date, p_note text, p_lots jsonb
) returns void language sql security invoker set search_path = '' as $$
  select private.record_prep_batch(p_request, p_location, p_output, p_version, p_batches,
    p_batch, p_expiry, p_note, p_lots);
$$;
revoke execute on function private.record_prep_batch, public.record_prep_batch from public, anon;
grant execute on function private.record_prep_batch, public.record_prep_batch to authenticated;
