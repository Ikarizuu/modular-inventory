-- One link per deployment. The browser can only read non-secret metadata.
create table public.sync_configs (
  id smallint primary key default 1 check (id = 1),
  version uuid not null default gen_random_uuid(),
  spreadsheet_id text not null check (spreadsheet_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  spreadsheet_title text not null check (length(spreadsheet_title) between 1 and 512),
  encrypted_refresh_token text not null check (length(encrypted_refresh_token) > 32),
  connected_by uuid references public.profiles(user_id) on delete set null,
  connected_at timestamptz not null default now()
);

alter table public.sync_configs enable row level security;
revoke all on public.sync_configs from public, anon, authenticated;
grant select (id, version, spreadsheet_id, spreadsheet_title, connected_by, connected_at)
  on public.sync_configs to authenticated;
grant select, insert, delete on public.sync_configs to service_role;

create policy sync_link_owner_read on public.sync_configs for select to authenticated
  using ((select private.is_owner()) and exists (
    select 1 from public.business_settings where id = 1 and modules @> '{"sheets_sync":true}'
  ));

-- Only the server can supply a verified Google file and sealed token. Recheck
-- the live owner and module under lock, and commit the audit event atomically.
create function public.change_sheet_link(
  p_actor uuid, p_version uuid, p_sheet text, p_title text, p_token text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  link_version uuid;
  connecting boolean := p_version is null;
begin
  perform 1 from public.profiles
    where user_id = p_actor and is_active and role = 'owner' for share;
  if not found then return false; end if;
  perform 1 from public.business_settings
    where id = 1 and setup_completed and modules @> '{"sheets_sync":true}' for share;
  if not found then return false; end if;

  if connecting then
    insert into public.sync_configs (spreadsheet_id, spreadsheet_title, encrypted_refresh_token, connected_by)
      values (p_sheet, p_title, p_token, p_actor)
      on conflict (id) do nothing returning version into link_version;
  else
    delete from public.sync_configs where id = 1 and version = p_version
      returning version into link_version;
  end if;
  if link_version is null then return false; end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary_public, source, is_owner_only)
    values (p_actor, case when connecting then 'sheets_linked' else 'sheets_disconnected' end,
      'sync_config', link_version::text,
      case when connecting then 'Linked Google spreadsheet' else 'Disconnected Google spreadsheet' end,
      'sheets_sync', true);
  return true;
end;
$$;

revoke execute on function public.change_sheet_link from public, anon, authenticated;
grant execute on function public.change_sheet_link to service_role;
