-- Phase 3.3.1. EOD closes and future POS orders share the same ledger.
-- The request UUID is also the sale ID. Costs stay unknown until 3.3.3.
create table public.sales (
  id uuid primary key,
  source text not null check (source in ('eod_log', 'pos')),
  location_id uuid not null references public.locations(id) on delete restrict,
  sold_at timestamptz not null check (isfinite(sold_at)),
  business_date date not null check (isfinite(business_date)),
  currency_code text not null check (char_length(currency_code) = 3),
  payment_method text check (payment_method in ('cash', 'card', 'qr', 'e_wallet', 'mixed', 'other')),
  total_amount numeric(27,4) not null check (total_amount >= 0 and total_amount < 'NaN'::numeric),
  total_cogs numeric(27,4) check (total_cogs >= 0 and total_cogs < 'NaN'::numeric),
  note text check (length(note) <= 500),
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index sales_one_close_per_day on public.sales(location_id, business_date)
  where source = 'eod_log';
create index sales_by_day on public.sales(business_date desc, location_id);
create index sales_by_location on public.sales(location_id, sold_at desc);
create index sales_by_actor on public.sales(created_by);

create table public.sale_items (
  sale_id uuid not null references public.sales(id) on delete restrict,
  item_id uuid not null references public.items(id) on delete restrict,
  item_name text not null,
  base_unit text not null,
  qty_base numeric(14,4) not null check (qty_base > 0 and qty_base < 1e10),
  unit_price numeric(14,4) not null check (unit_price >= 0 and unit_price < 1e10),
  line_amount numeric(24,4) generated always as (round(qty_base * unit_price, 4)) stored,
  primary key (sale_id, item_id)
);
create index sale_items_by_item on public.sale_items(item_id);

-- Both tables contain financial data. Staff post through the checked operation
-- and receive only a receipt ID. Even owners cannot edit ledger rows directly.
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
revoke all on public.sales, public.sale_items from public, anon, authenticated;
grant select on public.sales, public.sale_items to authenticated;
create policy sales_read_owner on public.sales for select to authenticated
  using ((select private.is_owner()));
create policy sale_items_read_owner on public.sale_items for select to authenticated
  using ((select private.is_owner()));

-- The client supplies quantities, never a price, source, actor, revenue or cost.
-- p_sold_at is the closing instant, retained across retries along with p_request.
create function private.record_eod_sale(
  p_request uuid, p_location uuid, p_sold_at timestamptz, p_lines jsonb,
  p_payment_method text, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  business_day date;
  currency text;
  sale_note text := nullif(btrim(p_note), '');
  line_count integer;
  inserted_count integer;
begin
  if actor is null or p_location is null or not private.has_location_access(p_location) then
    raise exception 'location_unavailable';
  end if;
  perform 1 from public.locations where id = p_location and is_active for share;
  if not found then raise exception 'location_unavailable'; end if;

  if p_request is null or p_sold_at is null or not isfinite(p_sold_at)
    or p_sold_at > statement_timestamp() or length(p_note) > 500
    or p_payment_method not in ('cash','card','qr','e_wallet','mixed','other')
    or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'invalid_sale';
  end if;
  select (p_sold_at at time zone s.timezone)::date, s.currency_code
    into business_day, currency from public.business_settings s
    where s.id = 1 and s.modules @> '{"eod_sales_log":true}' for share;
  if not found then raise exception 'module_disabled'; end if;

  line_count := jsonb_array_length(p_lines);
  if line_count not between 1 and 500 or exists (
    select 1 from jsonb_array_elements(p_lines) as t(line)
    where jsonb_typeof(line) <> 'object'
      or jsonb_typeof(line->'item_id') is distinct from 'string'
      or jsonb_typeof(line->'base_unit') is distinct from 'string'
      or jsonb_typeof(line->'qty_base') is distinct from 'number'
      or line - array['item_id','base_unit','qty_base'] <> '{}'::jsonb
  ) then raise exception 'invalid_sale_lines'; end if;

  if (select count(distinct l.item_id) from jsonb_to_recordset(p_lines)
        as l(item_id uuid, qty_base numeric)
        where l.qty_base > 0 and l.qty_base < 1e10 and l.qty_base = round(l.qty_base, 4)
     ) <> line_count then raise exception 'invalid_sale_lines'; end if;

  -- Reserve the close before reading prices. Unique indexes serialize simultaneous
  -- submissions. An identical replay returns its original ID without repricing.
  insert into public.sales(id, source, location_id, sold_at, business_date, currency_code,
    payment_method, total_amount, note, created_by)
    values (p_request, 'eod_log', p_location, p_sold_at, business_day, currency,
      p_payment_method, 0, sale_note, actor)
    on conflict do nothing;
  if not found then
    if exists (
      select 1 from public.sales s
      where s.id = p_request and s.created_by = actor and s.source = 'eod_log'
        and s.location_id = p_location and s.sold_at = p_sold_at
        and s.payment_method is not distinct from p_payment_method
        and s.note is not distinct from sale_note
        and (select count(*) from public.sale_items where sale_id = s.id) = line_count
        and (select count(*) from public.sale_items si
          join jsonb_to_recordset(p_lines) as l(item_id uuid, base_unit text, qty_base numeric)
            using (item_id, base_unit, qty_base)
          where si.sale_id = s.id) = line_count
    ) then return p_request; end if;
    raise exception 'sale_conflict';
  end if;

  -- Snapshot all line prices in one statement. A zero price is valid. A missing
  -- price, inactive item or changed unit invalidates the entire submission.
  insert into public.sale_items(sale_id, item_id, item_name, base_unit, qty_base, unit_price)
    select p_request, i.id, i.name, i.base_unit, l.qty_base, p.selling_price
    from jsonb_to_recordset(p_lines) as l(item_id uuid, base_unit text, qty_base numeric)
    join public.items i on i.id = l.item_id and i.is_active and i.base_unit = l.base_unit
    join public.item_pricing p on p.item_id = i.id and p.selling_price is not null;
  get diagnostics inserted_count = row_count;
  if inserted_count <> line_count then raise exception 'sale_item_unavailable'; end if;

  update public.sales set total_amount = (
    select sum(line_amount) from public.sale_items where sale_id = p_request
  ) where id = p_request;
  return p_request;
end;
$$;

create function public.record_eod_sale(
  p_request uuid, p_location uuid, p_sold_at timestamptz, p_lines jsonb,
  p_payment_method text default null, p_note text default null
) returns uuid language sql security invoker set search_path = '' as $$
  select private.record_eod_sale(p_request, p_location, p_sold_at, p_lines, p_payment_method, p_note);
$$;
revoke execute on function private.record_eod_sale, public.record_eod_sale from public, anon;
grant execute on function private.record_eod_sale, public.record_eod_sale to authenticated;
