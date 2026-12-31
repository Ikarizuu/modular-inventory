-- Run on a fresh local database with all migrations applied.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  other_branch uuid := gen_random_uuid();
  tea uuid := gen_random_uuid();
  leaf uuid := gen_random_uuid();
  topping uuid := gen_random_uuid();
  request uuid := gen_random_uuid();
  ticket jsonb;
begin
  insert into auth.users(id) values (owner_id), (staff_id);
  insert into public.profiles(user_id,full_name,email,role) values
    (owner_id,'Owner','pos-owner@example.com','owner'),(staff_id,'Staff','pos-staff@example.com','staff');
  insert into public.locations(id,name) values (branch,'Counter'),(other_branch,'Annex');
  insert into public.items(id,name,base_unit,item_type) values
    (tea,'Tea / Large','cup','product'),(leaf,'Leaves','g','raw'),(topping,'Pearls','scoop','raw');
  insert into public.item_pricing(item_id,selling_price,cost_per_base_unit) values
    (tea,25,null),(leaf,null,0.50),(topping,5,2);
  insert into public.stock_transactions(item_id,location_id,tx_type,qty_delta_base,expires_at) values
    (leaf,branch,'stock_in',100,current_date-3),(leaf,branch,'stock_in',9,null),(topping,branch,'stock_in',3,null);
  update public.business_settings set setup_completed = true, currency_code = 'PHP', modules = '{"recipes":true}';
  assert not has_function_privilege('anon','public.record_pos_sale(uuid,uuid,text,text,numeric,jsonb)','execute');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.save_recipe(tea,null,'cup',2,jsonb_build_array(
    jsonb_build_object('item_id',leaf,'base_unit','g','qty_base',4)));
  ticket := jsonb_build_array(
    jsonb_build_object('item_id',tea,'base_unit','cup','price',25,'qty',2,'modifier','Less ice',
      'addons',jsonb_build_array(jsonb_build_object('item_id',topping,'base_unit','scoop','price',5))),
    jsonb_build_object('item_id',tea,'base_unit','cup','price',25,'qty',1,'modifier','','addons','[]'::jsonb));
  assert not exists (select 1 from public.pos_catalog);
  begin
    perform public.record_pos_sale(request,branch,'PHP','cash',100,ticket);
    raise exception 'Accepted disabled POS';
  exception when raise_exception then if sqlerrm <> 'module_disabled' then raise; end if; end;
  update public.business_settings set modules = '{"recipes":true,"pos":true}';
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  assert not exists (select 1 from public.pos_catalog);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.profile_locations(user_id,location_id) values (staff_id,branch);
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  assert (select count(*) from public.pos_catalog) = 2;
  assert not exists (select 1 from public.item_pricing);
  begin
    perform public.record_pos_sale(request,other_branch,'PHP','cash',100,ticket);
    raise exception 'Accepted unassigned branch';
  exception when raise_exception then if sqlerrm <> 'location_unavailable' then raise; end if; end;
  begin
    perform public.record_pos_sale(request,branch,'PHP','cash',100,jsonb_set(ticket,'{0,addons,0,price}','0'));
    raise exception 'Accepted stale add-on price';
  exception when raise_exception then if sqlerrm <> 'sale_item_unavailable' then raise; end if; end;
  begin
    perform public.record_pos_sale(request,branch,'PHP','cash',84.99,ticket);
    raise exception 'Accepted insufficient cash';
  exception when raise_exception then if sqlerrm <> 'insufficient_cash' then raise; end if; end;
  assert public.record_pos_sale(request,branch,'PHP','cash',100,ticket) = request;
  assert public.record_pos_sale(request,branch,'PHP','cash',100,ticket) = request;
  assert not exists (select 1 from public.sales);
  assert not exists (select 1 from public.sale_items);
  assert not exists (select 1 from public.audit_log_owner_details);
  begin
    perform public.record_pos_sale(request,branch,'PHP','card',null,ticket);
    raise exception 'Accepted altered replay';
  exception when raise_exception then if sqlerrm <> 'sale_conflict' then raise; end if; end;
  begin
    perform public.record_pos_sale(gen_random_uuid(),branch,'PHP','qr',null,ticket);
    raise exception 'Accepted insufficient stock';
  exception when raise_exception then if sqlerrm <> 'insufficient_sale_stock' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert (select count(*) from public.sales) = 1;
  assert exists (select 1 from public.sales where id = request and total_amount = 85 and total_cogs = 7
    and source = 'pos' and cash_received = 100 and pos_ticket = ticket and created_by = staff_id);
  assert (select count(*) from public.sale_items where sale_id = request) = 2;
  assert (select sum(qty_delta_base) from public.stock_transactions where source = 'pos' and item_id = leaf) = -6;
  assert (select sum(qty_delta_base) from public.stock_transactions where source = 'pos' and item_id = topping) = -2;
  assert (select count(*) from public.audit_logs where action = 'sale_recorded' and source = 'pos') = 1;
  assert public.record_pos_sale(gen_random_uuid(),branch,'PHP','qr',null,ticket - 0) is not null;
  assert (select count(*) from public.sales) = 2;
end;
$$;
rollback;
