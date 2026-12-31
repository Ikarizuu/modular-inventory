-- Food and beverage. Run once as administrator after the wizard in a disposable project.
-- The first active branch receives the stock. Other location types are fallbacks.
do $$
declare
  place uuid;
  category uuid;
  juice uuid := gen_random_uuid();
  cup uuid := gen_random_uuid();
  drink uuid := gen_random_uuid();
begin
  lock table public.items in share row exclusive mode;
  if exists (select 1 from public.items) then
    raise notice 'Skipped demo data because this workspace already has items.';
    return;
  end if;
  if not exists (select 1 from public.business_settings where id = 1 and setup_completed)
    or not exists (select 1 from public.profiles where role = 'owner' and is_active)
    or exists (select 1 from public.sync_configs) then
    raise exception 'Finish owner setup in an unlinked demo workspace first.';
  end if;
  select id into place from public.locations where is_active
    order by (location_type = 'branch') desc, sort_order, name, id limit 1;
  if not found then raise exception 'Create an active location first.'; end if;

  if not exists (select 1 from public.business_settings where id = 1
      and modules @> '{"recipes":true,"unit_conversions":true,"expiration":true}') then
    raise exception 'Enable recipes, unit conversions and expiration dates first.';
  end if;

  insert into public.categories(name) values ('Demo drinks') returning id into category;
  insert into public.items(id, category_id, sku, name, item_type, base_unit, purchase_unit, conversion_factor, low_stock_threshold) values
    (juice, category, 'DEMO-JUICE', 'Apple juice', 'raw', 'mL', 'L', 1000, 500),
    (cup, category, 'DEMO-CUP', 'Serving cup', 'supply', 'pcs', 'pack', 20, 5),
    (drink, category, 'DEMO-DRINK', 'Apple juice cup', 'product', 'serving', null, 1, 0);
  insert into public.item_pricing(item_id, cost_per_base_unit, selling_price) values
    (juice, 0.004, null), (cup, 0.10, null), (drink, null, 2.50);
  insert into public.recipes(output_id, yield_qty) values (drink, 1);
  insert into public.recipe_items(output_id, item_id, qty_base) values (drink, juice, 250), (drink, cup, 1);

  with opening as (
    insert into public.stock_transactions(item_id, location_id, tx_type, qty_delta_base, source, note, batch_code, expires_at)
    values
      (juice, place, 'stock_in', 1000, 'system', 'Demo opening balance', 'DEMO-A', current_date + 7),
      (juice, place, 'stock_in', 2000, 'system', 'Demo opening balance', 'DEMO-B', current_date + 21),
      (cup, place, 'stock_in', 20, 'system', 'Demo opening balance', null, null)
    returning id, item_id, qty_delta_base
  )
  insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
    select o.id, p.cost_per_base_unit, o.qty_delta_base * p.cost_per_base_unit
    from opening o join public.item_pricing p using (item_id);

  insert into public.audit_logs(location_id, action, entity_type, summary_public, source, is_owner_only)
    values (place, 'sample.loaded', 'inventory', 'Loaded food and beverage demo inventory', 'system', true);
end;
$$;

select i.sku, i.name, l.name as location, s.qty_base, i.base_unit
from public.stock_on_hand s join public.items i on i.id = s.item_id
join public.locations l on l.id = s.location_id
where i.sku like 'DEMO-%' order by i.sku;
