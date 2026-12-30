-- Each selectable lot is a balance from the caller's visible ledger.
create view public.stock_by_batch with (security_invoker = true) as
select item_id, location_id, batch_code, expires_at, sum(qty_delta_base) as qty_base
from public.stock_transactions
group by item_id, location_id, batch_code, expires_at
having sum(qty_delta_base) > 0;

revoke all on public.stock_by_batch from public, anon, authenticated;
grant select on public.stock_by_batch to authenticated;

-- The existing Stock In action writes directly. All deductions must use a
-- checked operation so a caller cannot submit just one side of a transfer.
create policy stock_direct_receipts_only on public.stock_transactions
  as restrictive for insert to authenticated
  with check (
    tx_type = 'stock_in' and source = 'manual' and transfer_group_id is null
    and qty_delta_base > 0 and qty_delta_base < 'NaN'::numeric
    and exists (select 1 from public.items i where i.id = item_id and i.is_active)
    and exists (select 1 from public.locations l where l.id = location_id and l.is_active)
  );

-- The application can still append other events. Only the checked movement
-- function can supply actor snapshots or create these movement audit entries.
create policy audit_direct_events_only on public.audit_logs
  as restrictive for insert to authenticated
  with check (
    actor_name_snapshot is null and action not in ('transfer_in', 'transfer_out', 'waste')
  );

-- Use a private function for the privileged writes (including staff waste
-- cost snapshots). Only the caller's own locations may participate.
create function private.record_stock_movement(
  p_request uuid, p_item uuid, p_from uuid, p_to uuid,
  p_quantity numeric, p_expected_base numeric, p_unit text, p_batch text, p_expiry date,
  p_reason text, p_note text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_name text;
  flags jsonb;
  product public.items%rowtype;
  moving boolean := p_to is not null;
  amount numeric;
  available numeric;
  destination_qty numeric;
  unit_cost numeric;
  loss numeric;
  entry_note text;
  movement public.stock_transactions%rowtype;
  log_id uuid;
  previous_qty numeric;
begin
  if actor is null or not private.has_location_access(p_from)
      or (moving and not private.has_location_access(p_to)) then
    raise exception 'location_unavailable';
  end if;
  if p_from is null or p_to = p_from or
      (select count(*) from public.locations where is_active and id in (p_from, p_to))
        <> (case when moving then 2 else 1 end) then
    raise exception 'location_unavailable';
  end if;

  select modules into flags from public.business_settings where id = 1;
  if (flags -> (case when moving then 'transfers' else 'waste' end))
      is distinct from 'true'::jsonb then
    raise exception 'module_disabled';
  end if;
  if p_request is null or length(p_note) > 500 or p_quantity <> round(p_quantity, 4)
      or (moving and p_reason is not null)
      or (not moving and (p_reason is null or p_reason not in
        ('Damaged', 'Expired', 'Spilled', 'Spoiled', 'Internal use', 'Other'))) then
    raise exception 'invalid_details';
  end if;

  -- Serialize deductions for this item, then read fresh balances after the lock.
  select * into product from public.items where id = p_item and is_active for update;
  if not found then raise exception 'item_unavailable'; end if;
  if p_unit = product.base_unit then
    amount := p_quantity;
  elsif p_unit = product.purchase_unit and flags -> 'unit_conversions' = 'true'::jsonb then
    amount := p_quantity * product.conversion_factor;
  else
    raise exception 'unit_unavailable';
  end if;
  if amount is null or amount <= 0 or amount >= 10000000000 or amount <> round(amount, 4) then
    raise exception 'invalid_quantity';
  end if;
  -- Don't silently deduct a different amount if the owner edited a conversion.
  if amount is distinct from p_expected_base then raise exception 'unit_unavailable'; end if;

  select qty_base into available from public.stock_by_batch
    where item_id = p_item and location_id = p_from
      and batch_code is not distinct from p_batch
      and expires_at is not distinct from p_expiry;
  if coalesce(available, 0) < amount then raise exception 'insufficient_stock'; end if;

  select full_name into actor_name from public.profiles where user_id = actor;
  entry_note := nullif(concat_ws(' — ', p_reason, nullif(trim(p_note), '')), '');
  if moving then
    select qty_base into destination_qty from public.stock_by_batch
      where item_id = p_item and location_id = p_to
        and batch_code is not distinct from p_batch
        and expires_at is not distinct from p_expiry;
  else
    select cost_per_base_unit into unit_cost from public.item_pricing where item_id = p_item;
    loss := -round(unit_cost * amount, 4);
  end if;

  -- The outgoing entry's primary key also prevents replaying a submission.
  for movement in
    insert into public.stock_transactions (
      id, item_id, location_id, tx_type, qty_delta_base, batch_code, expires_at,
      transfer_group_id, note, created_by
    )
    select p_request, p_item, p_from, case when moving then 'transfer_out' else 'waste' end,
      -amount, p_batch, p_expiry, case when moving then p_request end, entry_note, actor
    union all
    select gen_random_uuid(), p_item, p_to, 'transfer_in', amount,
      p_batch, p_expiry, p_request, entry_note, actor where moving
    returning *
  loop
    previous_qty := case when movement.location_id = p_from then available
                         else coalesce(destination_qty, 0) end;
    if not moving and unit_cost is not null then
      insert into public.stock_transaction_costs (tx_id, unit_cost_snapshot, total_cost_impact)
        values (movement.id, unit_cost, loss);
    end if;

    insert into public.audit_logs (
      actor_id, actor_name_snapshot, location_id, action, entity_type, entity_id,
      summary_public, qty_delta_label, note
    ) values (
      actor, actor_name, movement.location_id, movement.tx_type, 'item', p_item::text,
      case movement.tx_type when 'waste' then 'Waste logged for '
        when 'transfer_out' then 'Transferred out ' else 'Transferred in ' end || product.name,
      case when movement.qty_delta_base > 0 then '+' else '' end
        || trim_scale(movement.qty_delta_base)::text || ' ' || product.base_unit,
      entry_note
    ) returning id into log_id;

    insert into public.audit_log_owner_details (
      audit_log_id, before_state, after_state, money_impact, metadata
    ) values (
      log_id, jsonb_build_object('batch_qty_base', previous_qty),
      jsonb_build_object('batch_qty_base', previous_qty + movement.qty_delta_base),
      loss, jsonb_strip_nulls(jsonb_build_object(
        'transaction_id', movement.id, 'transfer_group_id', movement.transfer_group_id,
        'batch_code', p_batch, 'expires_at', p_expiry, 'reason', p_reason,
        'unit_cost', unit_cost, 'from', p_from, 'to', p_to
      ))
    );
  end loop;
end;
$$;

create function public.record_stock_movement(
  p_request uuid, p_item uuid, p_from uuid, p_to uuid,
  p_quantity numeric, p_expected_base numeric, p_unit text, p_batch text, p_expiry date,
  p_reason text, p_note text
) returns void
language sql security invoker set search_path = ''
as $$
  select private.record_stock_movement(
    p_request, p_item, p_from, p_to, p_quantity, p_expected_base, p_unit, p_batch, p_expiry, p_reason, p_note
  );
$$;

revoke execute on function private.record_stock_movement from public, anon;
revoke execute on function public.record_stock_movement from public, anon;
grant execute on function private.record_stock_movement to authenticated;
grant execute on function public.record_stock_movement to authenticated;
