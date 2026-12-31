-- Run once as the database administrator AFTER creating and confirming
-- the owner in Supabase Auth. Replace the UID and display name in the SQL
-- editor only. Never put a password, API key or access token in this file.
do $$
declare
  owner_id uuid := 'PASTE-AUTH-USER-UID-HERE';
  owner_name text := 'Workspace owner';
  owner_email text;
begin
  lock table public.profiles in share row exclusive mode;
  if exists (select 1 from public.profiles) or
     not exists (select 1 from public.business_settings where id = 1 and not setup_completed) then
    raise exception 'First-owner setup requires a new workspace with no profiles.';
  end if;

  select email into owner_email from auth.users
    where id = owner_id and email_confirmed_at is not null and email <> '';
  if owner_email is null then
    raise exception 'Check the user UID and confirm the email in Supabase Auth first.';
  end if;

  insert into public.profiles (user_id, email, full_name, role, is_active)
    values (owner_id, owner_email, btrim(owner_name), 'owner', true);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary_public, source, is_owner_only)
    values (owner_id, 'owner.created', 'profile', owner_id::text, 'Created first owner', 'setup', true);
end;
$$;
