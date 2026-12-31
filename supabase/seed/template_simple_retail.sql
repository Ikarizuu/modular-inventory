-- Simple retail. Run once as administrator after the wizard in a disposable project.
-- The first active branch receives the stock. Other location types are fallbacks.
do $$
declare
  place uuid;
  category uuid;
  notebook uuid := gen_random_uuid();
  pen uuid := gen_random_uuid();
  folder uuid := gen_random_uuid();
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

  insert into public.categories(name) values ('Demo stationery') returning id into category;
  insert into public.custom_field_definitions(field_key, label, field_type, options)
    values ('demo_shelf', 'Shelf', 'select', '["A","B"]');
  insert into public.items(id, category_id, sku, name, item_type, base_unit, low_stock_threshold, custom_fields) values
    (notebook, category, 'DEMO-BOOK', 'Lined notebook', 'product', 'pcs', 4, '{"demo_shelf":"A"}'),
    (pen, category, 'DEMO-PEN', 'Blue pen', 'product', 'pcs', 10, '{"demo_shelf":"A"}'),
    (folder, category, 'DEMO-FILE', 'Document folder', 'product', 'pcs', 5, '{"demo_shelf":"B"}');
  insert into public.item_pricing(item_id, cost_per_base_unit, selling_price) values
    (notebook, 2.50, 4.00), (pen, 0.40, 1.00), (folder, 0.75, 1.50);

  with opening as (
    insert into public.stock_transactions(item_id, location_id, tx_type, qty_delta_base, source, note)
    values
      (notebook, place, 'stock_in', 12, 'system', 'Demo opening balance'),
      (pen, place, 'stock_in', 24, 'system', 'Demo opening balance'),
      (folder, place, 'stock_in', 4, 'system', 'Demo opening balance')
    returning id, item_id, qty_delta_base
  )
  insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
    select o.id, p.cost_per_base_unit, o.qty_delta_base * p.cost_per_base_unit
    from opening o join public.item_pricing p using (item_id);

  insert into public.audit_logs(location_id, action, entity_type, summary_public, source, is_owner_only)
    values (place, 'sample.loaded', 'inventory', 'Loaded simple retail demo inventory', 'system', true);
end;
$$;

select i.sku, i.name, l.name as location, s.qty_base, i.base_unit
from public.stock_on_hand s join public.items i on i.id = s.item_id
join public.locations l on l.id = s.location_id
where i.sku like 'DEMO-%' order by i.sku;
