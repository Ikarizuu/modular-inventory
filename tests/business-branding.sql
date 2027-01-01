-- Run on an empty local installation, after applying all migrations.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
begin
  insert into auth.users(id) values (owner_id), (staff_id);
  insert into public.profiles(user_id, full_name, email, role) values
    (owner_id, 'Owner', 'branding-owner@example.com', 'owner'),
    (staff_id, 'Staff', 'branding-staff@example.com', 'staff');
  assert not has_table_privilege('anon', 'public.business_branding', 'select');
  assert not has_table_privilege('authenticated', 'public.business_branding', 'insert');
  assert not has_table_privilege('authenticated', 'public.business_branding', 'delete');
  assert not has_column_privilege('authenticated', 'public.business_branding', 'id', 'update');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  update public.business_branding set logo = 'leaf' where id = 1;
  assert found;
  begin
    update public.business_branding set logo = 'https://example.com/logo.svg';
    raise exception 'Untrusted logo source accepted';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  assert exists (select 1 from public.business_branding where logo = 'leaf');
  update public.business_branding set logo = 'box';
  assert not found;
  reset role;
  update public.profiles set is_active = false where user_id = staff_id;
  set local role authenticated;
  assert not exists (select 1 from public.business_branding);
end $$;
rollback;
