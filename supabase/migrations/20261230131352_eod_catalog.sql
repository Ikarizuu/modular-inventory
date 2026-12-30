-- The sales form must offer the same items the ledger will accept. Staff can
-- learn which items are sellable without obtaining access to item_pricing.
create function private.eod_item_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.item_id
  from public.item_pricing p
  join public.items i on i.id = p.item_id
  where auth.uid() is not null and private.is_active_user()
    and exists (select 1 from public.business_settings
                where id = 1 and modules @> '{"eod_sales_log":true}')
    and i.is_active and p.selling_price is not null
$$;
revoke execute on function private.eod_item_ids from public, anon;
grant execute on function private.eod_item_ids to authenticated;

-- The optional price comes from the caller's own owner-only RLS scope.
create view public.eod_catalog with (security_invoker = true) as
select i.id, i.name, i.sku, i.base_unit, p.selling_price
from private.eod_item_ids() as eligible(item_id)
join public.items i on i.id = eligible.item_id
left join public.item_pricing p on p.item_id = i.id;

revoke all on public.eod_catalog from public, anon, authenticated;
grant select on public.eod_catalog to authenticated;
