-- The sidebar asks for up to two active locations under the caller's session.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  archived_id uuid := gen_random_uuid();
begin
  insert into auth.users(id) values (owner_id), (staff_id);
  insert into public.profiles(user_id, full_name, email, role) values
    (owner_id, 'Owner', 'locations-owner@example.com', 'owner'),
    (staff_id, 'Staff', 'locations-staff@example.com', 'staff');
  insert into public.locations(id, name, is_active) values
    (first_id, 'East', true), (second_id, 'West', true), (archived_id, 'Old shop', false);
  insert into public.profile_locations(user_id, location_id) values
    (staff_id, first_id), (staff_id, archived_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert (select count(*) from (select id from public.locations where is_active limit 2) visible) = 2;
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  assert (select count(*) from (select id from public.locations where is_active limit 2) visible) = 1;
  assert exists (select 1 from public.locations where id = first_id);
  reset role;
  insert into public.profile_locations(user_id, location_id) values (staff_id, second_id);
  set local role authenticated;
  assert (select count(*) from (select id from public.locations where is_active limit 2) visible) = 2;
end $$;
rollback;
