-- One receipt per count, including counts where every quantity matched.
-- Audit rows retain the individual measurements. Only discrepancies move stock.
create table public.stock_counts (
  id uuid primary key,
  location_id uuid not null references public.locations(id) on delete restrict,
  count_type text not null check (count_type in ('opening', 'closing')),
  created_by uuid references public.profiles(user_id) on delete set null,
  actor_name text not null,
  counted_lines integer not null check (counted_lines > 0),
  adjusted_lines integer not null check (adjusted_lines between 0 and counted_lines),
  note text,
  created_at timestamptz not null default now()
);

create index stock_counts_by_location on public.stock_counts(location_id, created_at desc);
alter table public.stock_counts enable row level security;
revoke all on public.stock_counts from public, anon, authenticated;
grant select on public.stock_counts to authenticated;
create policy stock_counts_read on public.stock_counts for select to authenticated
  using (private.has_location_access(location_id));

alter table public.audit_logs add column stock_count_id uuid references public.stock_counts(id);
create index audit_logs_by_count on public.audit_logs(stock_count_id) where stock_count_id is not null;
create policy count_events_via_function on public.audit_logs as restrictive
  for insert to authenticated with check (
    stock_count_id is null and action not in ('opening_count', 'closing_count', 'count_adjustment')
  );
create policy count_events_current_access on public.audit_logs as restrictive
  for select to authenticated using (
    stock_count_id is null or private.has_location_access(location_id)
  );

create function private.save_stock_count(
  p_request uuid, p_location uuid, p_type text, p_note text, p_lines jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_label text;
  entry record;
  product public.items%rowtype;
  actual numeric;
  difference numeric;
  unit_cost numeric;
  impact numeric;
  movement_id uuid;
  event_id uuid;
  caption text;
  count_note text := nullif(trim(p_note), '');
begin
  if actor is null or p_location is null or not private.has_location_access(p_location) then
    raise exception 'location_unavailable';
  end if;
  perform 1 from public.locations where id = p_location and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;

  if p_request is null or p_type is null or p_type not in ('opening', 'closing')
      or length(p_note) > 500 or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'invalid_count';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 500 then
    raise exception 'invalid_count';
  end if;

  select full_name into actor_label from public.profiles where user_id = actor and is_active;
  if not found then raise exception 'location_unavailable'; end if;

  -- A retry cannot insert a second count under the same request ID.
  insert into public.stock_counts (
    id, location_id, count_type, created_by, actor_name, counted_lines, adjusted_lines, note
  )
  select p_request, p_location, p_type, actor, actor_label, count(*),
         count(*) filter (where counted <> expected), count_note
  from jsonb_to_recordset(p_lines) as c(counted numeric, expected numeric);

  -- Lock in a consistent order across counts and use the same item lock as
  -- transfers and waste. Re-read balances only after acquiring each lock.
  for entry in
    select c.*, count(*) over (partition by item_id, batch_code, expires_at) as copies
    from jsonb_to_recordset(p_lines) as c(
      item_id uuid, batch_code text, expires_at date, base_unit text,
      expected numeric, counted numeric
    )
    order by item_id, expires_at, batch_code
  loop
    if entry.copies <> 1 or entry.counted is null or entry.expected is null
        or entry.counted < 0 or entry.counted >= 10000000000
        or entry.counted <> round(entry.counted, 4) then
      raise exception 'invalid_count';
    end if;

    select * into product from public.items where id = entry.item_id and is_active for update;
    if not found or product.base_unit is distinct from entry.base_unit then
      raise exception 'count_changed';
    end if;

    select coalesce(sum(qty_delta_base), 0) into actual
    from public.stock_transactions
    where item_id = entry.item_id and location_id = p_location
      and batch_code is not distinct from entry.batch_code
      and expires_at is not distinct from entry.expires_at;

    -- An empty item has one unlabelled starting row. Do not create a second
    -- batch if a receipt arrived while the user was counting that empty item.
    if actual <> entry.expected or (actual = 0 and (
      entry.batch_code is not null or entry.expires_at is not null or exists (
        select 1 from public.stock_by_batch
        where location_id = p_location and item_id = entry.item_id
      )
    )) then
      raise exception 'count_changed';
    end if;

    difference := entry.counted - actual;
    movement_id := null;
    impact := null;
    caption := initcap(p_type) || ' count';
    if difference <> 0 then
      insert into public.stock_transactions (
        item_id, location_id, tx_type, qty_delta_base, batch_code, expires_at,
        ref_id, created_by, note
      ) values (
        entry.item_id, p_location, 'count_adjustment', difference, entry.batch_code,
        entry.expires_at, p_request::text, actor, concat_ws(' — ', caption, count_note)
      ) returning id into movement_id;

      select cost_per_base_unit into unit_cost from public.item_pricing where item_id = entry.item_id;
      if unit_cost is not null then
        impact := round(unit_cost * difference, 4);
        insert into public.stock_transaction_costs(tx_id, unit_cost_snapshot, total_cost_impact)
          values (movement_id, unit_cost, impact);
      end if;
    end if;

    insert into public.audit_logs (
      stock_count_id, actor_id, actor_name_snapshot, location_id, action,
      entity_type, entity_id, summary_public, qty_delta_label, note
    ) values (
      p_request, actor, actor_label, p_location, p_type || '_count', 'item', entry.item_id::text,
      concat_ws(' / ', caption || ' saved for ' || product.name,
        'Batch ' || entry.batch_code, 'Expiry ' || entry.expires_at::text,
        trim_scale(entry.counted)::text || ' ' || product.base_unit || ' counted'),
      case when difference > 0 then '+' else '' end || trim_scale(difference)::text || ' ' || product.base_unit,
      count_note
    ) returning id into event_id;
    insert into public.audit_log_owner_details (
      audit_log_id, before_state, after_state, money_impact, metadata
    ) values (
      event_id, jsonb_build_object('batch_qty_base', actual),
      jsonb_build_object('batch_qty_base', entry.counted), impact,
      jsonb_strip_nulls(jsonb_build_object('count_id', p_request, 'transaction_id', movement_id,
        'batch_code', entry.batch_code, 'expires_at', entry.expires_at))
    );
  end loop;
end;
$$;

create function public.save_stock_count(
  p_request uuid, p_location uuid, p_type text, p_note text, p_lines jsonb
) returns void
language sql security invoker set search_path = ''
as $$
  select private.save_stock_count(p_request, p_location, p_type, p_note, p_lines);
$$;

revoke execute on function private.save_stock_count from public, anon;
revoke execute on function public.save_stock_count from public, anon;
grant execute on function private.save_stock_count to authenticated;
grant execute on function public.save_stock_count to authenticated;
