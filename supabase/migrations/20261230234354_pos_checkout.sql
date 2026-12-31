-- The existing ledger remains owner-only. Keep the original ticket so two
-- differently customized servings can share one aggregated sale_items row.
alter table public.sales
  add column pos_ticket jsonb,
  add column cash_received numeric(18,4);

-- Expose selling prices only at an enabled register with an accessible branch.
create function private.pos_prices() returns table(item_id uuid, selling_price numeric)
language sql stable security definer set search_path = '' as $$
  select p.item_id, p.selling_price
  from public.item_pricing p join public.items i on i.id = p.item_id
  where i.is_active and p.selling_price is not null and auth.uid() is not null
    and exists (select 1 from public.business_settings where id = 1 and setup_completed
                and modules @> '{"pos":true}')
    and exists (select 1 from public.locations where is_active and private.has_location_access(id))
$$;
revoke execute on function private.pos_prices from public, anon;
grant execute on function private.pos_prices to authenticated;

create view public.pos_catalog with (security_invoker = true) as
  select i.id, i.name, i.sku, i.base_unit, c.name as category, p.selling_price
  from private.pos_prices() p join public.items i on i.id = p.item_id
  left join public.categories c on c.id = i.category_id and c.is_active;
revoke all on public.pos_catalog from public, anon, authenticated;
grant select on public.pos_catalog to authenticated;

-- post_sale emits one operational receipt event for either source.
create function private.label_pos_receipt() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.summary_public := 'POS order recorded · ' || left(new.entity_id, 8);
  return new;
end;
$$;
revoke execute on function private.label_pos_receipt from public, anon, authenticated;
create trigger label_pos_receipt before insert on public.audit_logs
  for each row when (new.source = 'pos' and new.action = 'sale_recorded')
  execute function private.label_pos_receipt();

create function private.record_pos_sale(
  p_request uuid, p_location uuid, p_currency text, p_payment_method text,
  p_cash numeric, p_ticket jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sold timestamptz := statement_timestamp();
  business_day date;
  currency text;
  use_recipes boolean;
  parts jsonb;
  locked_items uuid[];
  matched integer;
  total numeric;
begin
  if actor is null or p_location is null or not private.has_location_access(p_location) then
    raise exception 'location_unavailable';
  end if;
  perform 1 from public.locations where id = p_location and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;
  select (sold at time zone s.timezone)::date, s.currency_code, s.modules @> '{"recipes":true}'
    into business_day, currency, use_recipes from public.business_settings s
    where s.id = 1 and s.setup_completed and s.modules @> '{"pos":true}' for share;
  if not found then raise exception 'module_disabled'; end if;

  if p_request is null or p_payment_method is null or p_payment_method not in ('cash','card','qr','e_wallet','mixed','other')
    or (p_payment_method = 'cash') <> (p_cash is not null)
    or p_cash < 0 or p_cash >= 1e14 or p_cash <> round(p_cash, 4)
    or jsonb_typeof(p_ticket) is distinct from 'array' then raise exception 'invalid_sale'; end if;

  -- A retry must match the entire original request, even after a price change.
  insert into public.sales(id, source, location_id, sold_at, business_date, currency_code,
    payment_method, cash_received, pos_ticket, total_amount, created_by)
    values (p_request, 'pos', p_location, sold, business_day, currency,
      p_payment_method, p_cash, p_ticket, 0, actor)
    on conflict (id) do nothing;
  if not found then
    if exists (select 1 from public.sales where id = p_request and source = 'pos'
      and location_id = p_location and created_by = actor and currency_code = p_currency
      and payment_method = p_payment_method and cash_received is not distinct from p_cash
      and pos_ticket = p_ticket and stock_posted_at is not null)
    then return p_request; end if;
    raise exception 'sale_conflict';
  end if;
  if currency is distinct from p_currency then raise exception 'sale_item_unavailable'; end if;

  if jsonb_array_length(p_ticket) not between 1 and 100 or exists (
    select 1 from jsonb_array_elements(p_ticket) as t(line)
    where jsonb_typeof(line->'qty') is distinct from 'number'
      or (line->>'qty')::numeric not between 1 and 9999
      or (line->>'qty')::numeric <> trunc((line->>'qty')::numeric)
      or jsonb_typeof(line->'modifier') is distinct from 'string' or length(line->>'modifier') > 120
      or jsonb_typeof(line->'addons') is distinct from 'array' or jsonb_array_length(line->'addons') > 20
  ) then raise exception 'invalid_sale_lines'; end if;

  -- Each add-on is a real priced SKU, one per serving. The submitted price
  -- guards against a stale menu. Only the database price goes into the ledger.
  select jsonb_agg(jsonb_build_object('product', product, 'qty', line->'qty')) into parts
  from jsonb_array_elements(p_ticket) as t(line)
  cross join lateral jsonb_array_elements(
    jsonb_build_array(line - array['qty','modifier','addons']) || (line->'addons')
  ) as a(product);
  if exists (select 1 from jsonb_array_elements(parts) p
    where jsonb_typeof(p->'product'->'item_id') is distinct from 'string'
      or jsonb_typeof(p->'product'->'base_unit') is distinct from 'string'
      or jsonb_typeof(p->'product'->'price') is distinct from 'number'
      or (p->'product') - array['item_id','base_unit','price'] <> '{}'::jsonb
  ) then raise exception 'invalid_sale_lines'; end if;

  -- Use the same UUID lock order and stock/cost posting routine as EOD.
  with sold_items as (
    select distinct (p->'product'->>'item_id')::uuid as item_id from jsonb_array_elements(parts) p
  ), affected as (
    select item_id from sold_items
    union
    select ri.item_id from public.recipe_items ri join sold_items s on s.item_id = ri.output_id
      where use_recipes
  )
  select array_agg(locked.id) into locked_items from (
    select i.id from public.items i join affected a on a.item_id = i.id
    order by i.id for update of i
  ) locked;

  with priced as materialized (
    select i.id, i.name, i.base_unit, price.selling_price, (p->>'qty')::numeric as qty
    from jsonb_array_elements(parts) p
    join public.items i on i.id = (p->'product'->>'item_id')::uuid
      and i.is_active and i.base_unit = p->'product'->>'base_unit'
    join public.item_pricing price on price.item_id = i.id
      and price.selling_price = (p->'product'->>'price')::numeric
  ), lines as (
    insert into public.sale_items(sale_id, item_id, item_name, base_unit, qty_base, unit_price)
      select p_request, id, name, base_unit, sum(qty), selling_price
      from priced group by id, name, base_unit, selling_price returning line_amount
  )
  select (select count(*) from priced), sum(line_amount) into matched, total from lines;
  if matched <> jsonb_array_length(parts) then raise exception 'sale_item_unavailable'; end if;
  if p_cash < total then raise exception 'insufficient_cash'; end if;

  update public.sales set total_amount = total where id = p_request;
  perform private.post_sale(p_request, locked_items, use_recipes);
  return p_request;
end;
$$;

create function public.record_pos_sale(
  p_request uuid, p_location uuid, p_currency text, p_payment_method text,
  p_cash numeric, p_ticket jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.record_pos_sale(p_request, p_location, p_currency, p_payment_method, p_cash, p_ticket);
$$;
revoke execute on function private.record_pos_sale, public.record_pos_sale from public, anon;
grant execute on function private.record_pos_sale, public.record_pos_sale to authenticated;
