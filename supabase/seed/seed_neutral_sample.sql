-- General inventory. Run once as administrator after the wizard in a disposable project.
-- The first active branch receives the stock. Other location types are fallbacks.
do $$
declare
  place uuid;
  category uuid;
  labels uuid := gen_random_uuid();
  roll uuid := gen_random_uuid();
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

  insert into public.categories(name) values ('Demo supplies') returning id into category;
  insert into public.items(id, category_id, sku, name, item_type, base_unit, low_stock_threshold) values
    (labels, category, 'DEMO-LABEL', 'Label sheet', 'supply', 'sheet', 10),
    (roll, category, 'DEMO-TAPE', 'Packing tape', 'product', 'roll', 4);
  insert into public.item_pricing(item_id, cost_per_base_unit, selling_price) values
    (labels, 0.25, null), (roll, 1.50, 3.00);

  with opening as (
    insert into public.stock_transactions(item_id, location_id, tx_type, qty_delta_base, source, note)
    values
      (labels, place, 'stock_in', 30, 'system', 'Demo opening balance'),
      (roll, place, 'stock_in', 3, 'system', 'Demo opening balance')
    returning id, item_id, qty_delta_base
  )
  insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
    select o.id, p.cost_per_base_unit, o.qty_delta_base * p.cost_per_base_unit
    from opening o join public.item_pricing p using (item_id);

  insert into public.audit_logs(location_id, action, entity_type, summary_public, source, is_owner_only)
    values (place, 'sample.loaded', 'inventory', 'Loaded general inventory demo inventory', 'system', true);
end;
$$;

select i.sku, i.name, l.name as location, s.qty_base, i.base_unit
from public.stock_on_hand s join public.items i on i.id = s.item_id
join public.locations l on l.id = s.location_id
where i.sku like 'DEMO-%' order by i.sku;
