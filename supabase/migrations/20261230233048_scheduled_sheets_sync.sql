-- The schedule belongs to this connection and the owner who opted in.
alter table public.sync_configs
  add column scheduled_by uuid references public.profiles(user_id) on delete set null,
  add column daily_enabled boolean generated always as (scheduled_by is not null) stored;
grant select (daily_enabled) on public.sync_configs to authenticated;
grant update (scheduled_by) on public.sync_configs to service_role;

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  version uuid not null,
  actor_id uuid references public.profiles(user_id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  -- Only scheduled runs have a day. Manual attempts can always be retried.
  daily_date date,
  status text not null default 'running' check (status in ('running','success','review','failed')),
  conflicts integer not null default 0 check (conflicts >= 0),
  issues integer not null default 0 check (issues >= 0),
  unique (version, daily_date)
);
create index sync_runs_recent on public.sync_runs(version, started_at desc);
create index sync_runs_actor on public.sync_runs(actor_id);
alter table public.sync_runs enable row level security;
revoke all on public.sync_runs from public, anon, authenticated;
grant select on public.sync_runs to authenticated;
grant select, insert, update on public.sync_runs to service_role;
create policy sync_runs_owner_read on public.sync_runs for select to authenticated
  using ((select private.is_owner()) and exists (
    select 1 from public.business_settings where id = 1 and modules @> '{"sheets_sync":true}'
  ));

create function public.set_sheet_schedule(p_actor uuid, p_version uuid, p_enabled boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.profiles where user_id = p_actor and is_active and role = 'owner' for share;
  if not found then return false; end if;
  perform 1 from public.business_settings
    where id = 1 and setup_completed and modules @> '{"sheets_sync":true}' for share;
  if not found then return false; end if;

  -- Invalidate any comparison in progress before it can acquire the write lease.
  update public.sync_configs set scheduled_by = case when p_enabled then p_actor end,
    revision = gen_random_uuid()
    where id = 1 and version = p_version and daily_enabled <> p_enabled
      and (not p_enabled or sheet_state is not null)
      and (locked_until is null or locked_until <= clock_timestamp());
  if not found then return false; end if;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, summary_public, source, is_owner_only)
    values (p_actor, 'sheets_schedule_changed', 'sync_config', p_version::text,
      case when p_enabled then 'Enabled daily Sheets sync' else 'Disabled daily Sheets sync' end,
      'sheets_sync', true);
  return true;
end;
$$;

-- For cron, derive both identity and connection from the saved opt-in.
create function public.begin_sheet_run(p_actor uuid, p_version uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  daily boolean := p_actor is null and p_version is null;
  link public.sync_configs;
  actor uuid;
  run_id uuid;
begin
  select * into link from public.sync_configs where id = 1 for update;
  if not found or link.locked_until > clock_timestamp() then return null; end if;
  if daily then
    if not link.daily_enabled or link.sheet_state is null then return null; end if;
    actor := link.scheduled_by;
  else
    if link.version is distinct from p_version then return null; end if;
    actor := p_actor;
  end if;
  if not exists (select 1 from public.profiles where user_id = actor and is_active and role = 'owner')
    or not exists (select 1 from public.business_settings
      where id = 1 and setup_completed and modules @> '{"sheets_sync":true}')
    then return null; end if;

  update public.sync_runs set status = 'failed', finished_at = now()
    where version = link.version and status = 'running' and started_at < now() - interval '3 minutes';
  if exists (select 1 from public.sync_runs where version = link.version and status = 'running')
    then return null; end if;
  insert into public.sync_runs(version, actor_id, daily_date)
    values (link.version, actor, case when daily then (now() at time zone 'UTC')::date end)
    on conflict (version, daily_date) do nothing returning id into run_id;
  if run_id is null then return null; end if;
  return jsonb_build_object('id', run_id, 'actor', actor, 'version', link.version, 'revision', link.revision);
end;
$$;

revoke execute on function public.set_sheet_schedule, public.begin_sheet_run from public, anon, authenticated;
grant execute on function public.set_sheet_schedule, public.begin_sheet_run to service_role;
