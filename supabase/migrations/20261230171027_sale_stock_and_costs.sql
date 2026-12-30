-- Mark completed postings separately from any ledger-only development closes.
-- Existing sales are never replayed against current stock during migration.
alter table public.sales add column stock_posted_at timestamptz;
alter table public.sale_items
  add column recipe_version uuid,
  add column unit_cost_snapshot numeric check (unit_cost_snapshot >= 0),
  add column line_cogs numeric(27,4) check (line_cogs >= 0);

create index stock_transactions_by_sale on public.stock_transactions(ref_id)
  where tx_type = 'sale_deduction';

-- Staff may see the operational entry only while assigned to its location.
create policy sale_audit_via_function on public.audit_logs as restrictive
  for insert to authenticated with check (
    source not in ('eod_log', 'pos') and action not in ('sale_recorded', 'sale_deduction')
  );
create policy sale_audit_current_access on public.audit_logs as restrictive
  for select to authenticated using (
    source not in ('eod_log', 'pos') or private.has_location_access(location_id)
  );

-- Consume one combined stock requirement, splitting it over available lots.
-- The caller already holds the same item locks used for counts and prep.
create function private.deduct_sale_stock(
  receipt public.sales, actor_name text, stock_id uuid, required_qty numeric, unit_cost numeric
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  product public.items%rowtype;
  lot record;
  remaining numeric := required_qty;
  used numeric;
  movement uuid;
  event_id uuid;
  impact numeric;
begin
  select * into product from public.items where id = stock_id and is_active;
  if not found then raise exception 'sale_item_unavailable'; end if;
  if required_qty <= 0 or required_qty >= 1e10 then raise exception 'sale_quantity_range'; end if;

  for lot in
    select batch_code, expires_at, qty_base from public.stock_by_batch
    where item_id = stock_id and location_id = receipt.location_id
      and (expires_at is null or expires_at >= receipt.business_date)
    order by expires_at nulls last, batch_code nulls last
  loop
    used := least(remaining, lot.qty_base);
    insert into public.stock_transactions(
      item_id, location_id, tx_type, qty_delta_base, batch_code, expires_at,
      source, ref_id, created_by
    ) values (
      stock_id, receipt.location_id, 'sale_deduction', -used, lot.batch_code, lot.expires_at,
      receipt.source, receipt.id::text, receipt.created_by
    ) returning id into movement;

    -- Round cumulative amounts so a split over several lots does not add pennies.
    impact := round((remaining - used) * unit_cost, 4) - round(remaining * unit_cost, 4);
    if unit_cost is not null then
      insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
        values (movement, unit_cost, impact);
    end if;

    insert into public.audit_logs(
      actor_id, actor_name_snapshot, location_id, source, action, entity_type, entity_id,
      summary_public, qty_delta_label
    ) values (
      receipt.created_by, actor_name, receipt.location_id, receipt.source, 'sale_deduction',
      'item', stock_id::text, concat_ws(' / ', 'Used for sales — ' || product.name,
        'Batch ' || lot.batch_code, 'Expiry ' || lot.expires_at::text),
      '-' || trim_scale(used)::text || ' ' || product.base_unit
    ) returning id into event_id;
    insert into public.audit_log_owner_details(audit_log_id, before_state, after_state, metadata)
      values (event_id, jsonb_build_object('batch_qty_base', lot.qty_base),
        jsonb_build_object('batch_qty_base', lot.qty_base - used),
        jsonb_build_object('sale_id', receipt.id, 'transaction_id', movement,
          'unit_cost', unit_cost, 'cost_impact', impact,
          'batch_code', lot.batch_code, 'expires_at', lot.expires_at));
    remaining := remaining - used;
    exit when remaining = 0;
  end loop;
  if remaining > 0 then
    raise exception 'insufficient_sale_stock' using detail = product.name;
  end if;
end;
$$;
revoke execute on function private.deduct_sale_stock from public, anon, authenticated;

create function private.post_sale(p_sale uuid, locked_items uuid[], use_recipes boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  receipt public.sales%rowtype;
  actor_name text;
  requirement record;
  event_id uuid;
  cost_total numeric;
  line_count integer;
begin
  select * into strict receipt from public.sales where id = p_sale and stock_posted_at is null;
  select full_name into actor_name from public.profiles where user_id = receipt.created_by and is_active;
  if not found then raise exception 'location_unavailable'; end if;

  -- Expand a finished product once. Prepared stock is already made, so its
  -- recipe affects cost only. A direct sale uses stock of the sold item.
  for requirement in
    with components as materialized (
      select s.item_id as sold_id, s.qty_base as sold_qty, r.version,
        coalesce(l.item_id, s.item_id) as stock_id,
        case when r.output_id is null then s.qty_base
             else (s.qty_base * l.qty_base) / r.yield_qty end as needed
      from public.sale_items s
      join public.items i on i.id = s.item_id
      left join public.recipes r on use_recipes and i.item_type = 'product' and r.output_id = i.id
      left join public.recipe_items l on l.output_id = r.output_id
      where s.sale_id = p_sale
    ), costs as materialized (
      select i.id, case when prep.output_id is null then p.cost_per_base_unit else (
        select case when count(*) = count(raw.cost_per_base_unit)
          then sum(raw.cost_per_base_unit * ingredient.qty_base) / prep.yield_qty end
        from public.recipe_items ingredient
        left join public.item_pricing raw on raw.item_id = ingredient.item_id
        where ingredient.output_id = prep.output_id
      ) end as unit_cost
      from (select distinct stock_id from components) c
      join public.items i on i.id = c.stock_id
      left join public.item_pricing p on p.item_id = i.id
      left join public.recipes prep on use_recipes and i.item_type = 'prep' and prep.output_id = i.id
    ), line_values as (
      select c.sold_id, c.sold_qty, c.version,
        case when count(*) = count(k.unit_cost) then sum(k.unit_cost * c.needed) end as cost
      from components c join costs k on k.id = c.stock_id
      group by c.sold_id, c.sold_qty, c.version
    ), snapshots as (
      update public.sale_items s set recipe_version = v.version,
        unit_cost_snapshot = v.cost / v.sold_qty, line_cogs = round(v.cost, 4)
      from line_values v where s.sale_id = p_sale and s.item_id = v.sold_id
    )
    select c.stock_id, k.unit_cost, round(sum(c.needed), 4) as required_qty
    from components c join costs k on k.id = c.stock_id
    group by c.stock_id, k.unit_cost order by c.stock_id
  loop
    -- A recipe could have changed while waiting for its output lock.
    if not (requirement.stock_id = any(locked_items)) then raise exception 'recipe_changed'; end if;
    perform private.deduct_sale_stock(receipt, actor_name, requirement.stock_id,
      requirement.required_qty, requirement.unit_cost);
  end loop;
  if not found then raise exception 'sale_item_unavailable'; end if;

  select count(*), case when count(*) = count(line_cogs) then sum(line_cogs) end
    into line_count, cost_total from public.sale_items where sale_id = p_sale;
  update public.sales set total_cogs = cost_total, stock_posted_at = now() where id = p_sale;

  insert into public.audit_logs(
    actor_id, actor_name_snapshot, location_id, source, action, entity_type,
    entity_id, summary_public, note
  ) values (
    receipt.created_by, actor_name, receipt.location_id, receipt.source, 'sale_recorded',
    'sale', p_sale::text, 'Sales closed for ' || receipt.business_date::text ||
      ' / ' || line_count::text || case when line_count = 1 then ' item' else ' items' end, receipt.note
  ) returning id into event_id;
  insert into public.audit_log_owner_details(audit_log_id, after_state, money_impact, metadata)
    values (event_id, jsonb_build_object('total_amount', receipt.total_amount,
        'total_cogs', cost_total, 'currency', receipt.currency_code),
      receipt.total_amount, jsonb_build_object('sale_id', p_sale, 'payment_method', receipt.payment_method,
        'missing_cost', cost_total is null, 'sold_at', receipt.sold_at));
end;
$$;
revoke execute on function private.post_sale from public, anon, authenticated;

-- The client supplies quantities, never a price, source, actor, revenue or cost.
-- p_sold_at is the closing instant, retained across retries along with p_request.
create or replace function private.record_eod_sale(
  p_request uuid, p_location uuid, p_sold_at timestamptz, p_lines jsonb,
  p_payment_method text, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  business_day date;
  currency text;
  sale_note text := nullif(btrim(p_note), '');
  line_count integer;
  inserted_count integer;
  use_recipes boolean;
  locked_items uuid[];
begin
  if actor is null or p_location is null or not private.has_location_access(p_location) then
    raise exception 'location_unavailable';
  end if;
  perform 1 from public.locations where id = p_location and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;

  if p_request is null or p_sold_at is null or not isfinite(p_sold_at)
    or p_sold_at > statement_timestamp() or length(p_note) > 500
    or p_payment_method not in ('cash','card','qr','e_wallet','mixed','other')
    or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'invalid_sale';
  end if;
  select (p_sold_at at time zone s.timezone)::date, s.currency_code, s.modules @> '{"recipes":true}'
    into business_day, currency, use_recipes from public.business_settings s
    where s.id = 1 and s.modules @> '{"eod_sales_log":true}' for share;
  if not found then raise exception 'module_disabled'; end if;

  line_count := jsonb_array_length(p_lines);
  if line_count not between 1 and 500 or exists (
    select 1 from jsonb_array_elements(p_lines) as t(line)
    where jsonb_typeof(line) <> 'object'
      or jsonb_typeof(line->'item_id') is distinct from 'string'
      or jsonb_typeof(line->'base_unit') is distinct from 'string'
      or jsonb_typeof(line->'qty_base') is distinct from 'number'
      or line - array['item_id','base_unit','qty_base'] <> '{}'::jsonb
  ) then raise exception 'invalid_sale_lines'; end if;

  if (select count(distinct l.item_id) from jsonb_to_recordset(p_lines)
        as l(item_id uuid, qty_base numeric)
        where l.qty_base > 0 and l.qty_base < 1e10 and l.qty_base = round(l.qty_base, 4)
     ) <> line_count then raise exception 'invalid_sale_lines'; end if;

  -- Reserve the close before reading prices. Unique indexes serialize simultaneous
  -- submissions. An identical replay returns its original ID without repricing.
  insert into public.sales(id, source, location_id, sold_at, business_date, currency_code,
    payment_method, total_amount, note, created_by)
    values (p_request, 'eod_log', p_location, p_sold_at, business_day, currency,
      p_payment_method, 0, sale_note, actor)
    on conflict do nothing;
  if not found then
    if exists (
      select 1 from public.sales s
      where s.id = p_request and s.created_by = actor and s.source = 'eod_log'
        and s.location_id = p_location and s.sold_at = p_sold_at
        and s.payment_method is not distinct from p_payment_method
        and s.note is not distinct from sale_note
        and (select count(*) from public.sale_items where sale_id = s.id) = line_count
        and (select count(*) from public.sale_items si
          join jsonb_to_recordset(p_lines) as l(item_id uuid, base_unit text, qty_base numeric)
            using (item_id, base_unit, qty_base)
          where si.sale_id = s.id) = line_count
    ) then return p_request; end if;
    raise exception 'sale_conflict';
  end if;

  -- Lock in UUID order before inserting any item foreign keys. This serializes
  -- sales against transfers, counts, recipe edits and prep at this location.
  with sold as (
    select item_id from jsonb_to_recordset(p_lines) as l(item_id uuid)
  ), affected as (
    select item_id from sold
    union
    select ri.item_id from public.recipe_items ri join sold on sold.item_id = ri.output_id
      where use_recipes
  )
  select array_agg(locked.id) into locked_items from (
    select i.id from public.items i join affected a on a.item_id = i.id
    order by i.id for update of i
  ) locked;

  -- Snapshot all line prices in one statement. A zero price is valid. A missing
  -- price, inactive item or changed unit invalidates the entire submission.
  insert into public.sale_items(sale_id, item_id, item_name, base_unit, qty_base, unit_price)
    select p_request, i.id, i.name, i.base_unit, l.qty_base, p.selling_price
    from jsonb_to_recordset(p_lines) as l(item_id uuid, base_unit text, qty_base numeric)
    join public.items i on i.id = l.item_id and i.is_active and i.base_unit = l.base_unit
    join public.item_pricing p on p.item_id = i.id and p.selling_price is not null;
  get diagnostics inserted_count = row_count;
  if inserted_count <> line_count then raise exception 'sale_item_unavailable'; end if;

  update public.sales set total_amount = (
    select sum(line_amount) from public.sale_items where sale_id = p_request
  ) where id = p_request;
  perform private.post_sale(p_request, locked_items, use_recipes);
  return p_request;
end;
$$;
