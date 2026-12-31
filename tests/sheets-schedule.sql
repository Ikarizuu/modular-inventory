-- Run against a fresh local Supabase database after all migrations.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
  branch_id uuid := gen_random_uuid();
  item_id_to_sync uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  item_timestamp timestamptz;
  link_id uuid;
  run jsonb;
  job uuid;
begin
  insert into auth.users(id) values (owner_id), (staff_id);
  insert into public.profiles(user_id, full_name, email, role) values
    (owner_id, 'Test owner', 'sync-owner@example.com', 'owner');
  insert into public.locations(id, name) values (branch_id, 'Test branch');
  insert into public.categories(id, name) values (category, 'Test category');
  insert into public.items(id, name, base_unit, item_type)
    values (item_id_to_sync, 'Test item', 'piece', 'product') returning updated_at into item_timestamp;
  update public.business_settings set setup_completed = true, modules = '{"sheets_sync":true}';
  assert not has_function_privilege('authenticated','public.begin_sheet_run(uuid,uuid)','execute');
  assert not has_function_privilege('anon','public.set_sheet_schedule(uuid,uuid,boolean)','execute');
  assert not has_table_privilege('authenticated','public.sync_runs','insert');
  set local role service_role;
  -- Use the same server role and columns as the staff creation endpoint.
  insert into public.profiles(user_id, email, full_name, role, is_active, created_by)
    values (staff_id, 'sync-staff@example.com', 'Test staff', 'staff', true, owner_id);
  insert into public.profile_locations(user_id, location_id, assigned_by)
    values (staff_id, branch_id, owner_id);
  assert public.change_sheet_link(owner_id, null, 'test_sheet_id', 'Test sheet', repeat('x', 48));
  select version into link_id from public.sync_configs;
  assert public.begin_sheet_run(null, null) is null;
  assert not public.set_sheet_schedule(owner_id, link_id, true);
  update public.sync_configs set sheet_state = '{}' where id = 1;
  assert not public.set_sheet_schedule(staff_id, link_id, true);
  assert not public.set_sheet_schedule(owner_id, gen_random_uuid(), true);
  assert public.set_sheet_schedule(owner_id, link_id, true);
  reset role;
  update public.profiles set is_active = false where user_id = owner_id;
  set local role service_role;
  assert public.begin_sheet_run(null, null) is null;
  reset role;
  update public.profiles set is_active = true where user_id = owner_id;
  update public.business_settings set modules = '{}';
  set local role service_role;
  assert public.begin_sheet_run(null, null) is null;
  reset role;
  update public.business_settings set modules = '{"sheets_sync":true}';
  set local role service_role;
  run := public.begin_sheet_run(null, null);
  assert (run->>'actor')::uuid = owner_id and (run->>'version')::uuid = link_id;
  assert public.begin_sheet_run(owner_id, link_id) is null;
  assert public.set_sheet_schedule(owner_id, link_id, false);
  begin
    perform public.apply_sheet_items(owner_id, link_id, (run->>'revision')::uuid, '[]');
    raise exception 'Disabled schedule should invalidate the comparison';
  exception when raise_exception then
    if sqlerrm <> 'sheet_changed' then raise; end if;
  end;
  update public.sync_runs set status = 'review', finished_at = now() where id = (run->>'id')::uuid;
  assert public.set_sheet_schedule(owner_id, link_id, true);
  assert public.begin_sheet_run(null, null) is null, 'Duplicate daily delivery';
  assert public.begin_sheet_run(staff_id, link_id) is null;
  run := public.begin_sheet_run(owner_id, link_id);
  assert run is not null, 'Manual retry blocked';
  job := public.apply_sheet_items(owner_id, link_id, (run->>'revision')::uuid,
    jsonb_build_array(jsonb_build_object('id', item_id_to_sync, 'updated_at', item_timestamp,
      'fields', jsonb_build_object('category_id', category), 'cost', 2)));
  assert (select category_id = category from public.items where id = item_id_to_sync);
  assert (select cost_per_base_unit = 2 from public.item_pricing where item_id = item_id_to_sync);
  assert not public.set_sheet_schedule(owner_id, link_id, false);
  assert public.finish_sheet_sync(owner_id, job, '{}');
  update public.sync_runs set status = 'success', finished_at = now() where id = (run->>'id')::uuid;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert (select count(*) from public.sync_runs where version = link_id) = 2;
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  assert not exists (select 1 from public.sync_runs);
end;
$$;
rollback;
