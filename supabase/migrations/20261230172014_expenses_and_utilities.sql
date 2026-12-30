-- Owner-only operating expenses. An unpaid bill becomes overdue as the
-- business date passes its due date, without a scheduled database update.
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  group_name text not null default 'Custom'
);
create unique index expense_category_name on public.expense_categories(lower(name));

insert into public.expense_categories(group_name, name) values
  ('Utilities and energy', 'Electricity'),
  ('Utilities and energy', 'Water'),
  ('Utilities and energy', 'Gas / LPG'),
  ('Utilities and energy', 'Fuel'),
  ('Utilities and energy', 'Internet / Mobile Data'),
  ('Space and upkeep', 'Rent / Stall Fee'),
  ('Space and upkeep', 'Permits and Fees'),
  ('Space and upkeep', 'Ice / Utility Consumables'),
  ('Space and upkeep', 'Cleaning and Sanitation'),
  ('Space and upkeep', 'Equipment Maintenance / Repairs'),
  ('People and sales costs', 'Staff Wages / Allowances'),
  ('People and sales costs', 'Delivery / Payment Platform Fees'),
  ('People and sales costs', 'Marketing / Ads'),
  ('People and sales costs', 'Other / Custom');

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.expense_categories(id),
  location_id uuid references public.locations(id),
  amount numeric(14,4) not null check (amount > 0 and amount < 1e10),
  expense_date date not null check (isfinite(expense_date)),
  due_date date check (isfinite(due_date)),
  is_paid boolean not null default false,
  recurrence text check (recurrence in ('weekly', 'monthly', 'yearly')),
  is_recurring boolean generated always as (recurrence is not null) stored,
  previous_expense_id uuid references public.expenses(id),
  note text check (length(note) <= 500),
  is_void boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_by_date on public.expenses(expense_date desc, id);
create index expenses_by_location on public.expenses(location_id, expense_date desc);
create index expenses_by_category on public.expenses(category_id, expense_date desc);
create index expenses_by_creator on public.expenses(created_by);
create unique index one_next_bill on public.expenses(previous_expense_id)
  where previous_expense_id is not null and not is_void;

alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
revoke all on public.expense_categories, public.expenses from public, anon, authenticated;
grant select, insert (name) on public.expense_categories to authenticated;
grant select, insert (id, category_id, location_id, amount, expense_date, due_date, is_paid,
  recurrence, previous_expense_id, note) on public.expenses to authenticated;
grant update (category_id, location_id, amount, expense_date, due_date, is_paid,
  recurrence, note, is_void) on public.expenses to authenticated;

create function private.expenses_enabled() returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.is_owner() and exists (
    select 1 from public.business_settings where id = 1 and modules @> '{"expenses":true}'
  );
$$;
revoke execute on function private.expenses_enabled from public, anon;
grant execute on function private.expenses_enabled to authenticated;

create policy expense_categories_read on public.expense_categories for select to authenticated
  using ((select private.expenses_enabled()));
create policy expense_categories_add on public.expense_categories for insert to authenticated
  with check ((select private.expenses_enabled()));
create policy expenses_read on public.expenses for select to authenticated
  using ((select private.expenses_enabled()));
create policy expenses_add on public.expenses for insert to authenticated
  with check ((select private.expenses_enabled()) and created_by = (select auth.uid()));
create policy expenses_edit on public.expenses for update to authenticated
  using ((select private.expenses_enabled()) and not is_void)
  with check ((select private.expenses_enabled()));

create function private.check_expense() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Existing bills at archived locations can still be settled.
  if new.location_id is not null and (tg_op = 'INSERT' or new.location_id is distinct from old.location_id) then
    perform 1 from public.locations where id = new.location_id and is_active for share;
    if not found then raise exception 'location_unavailable'; end if;
  end if;
  if tg_op = 'INSERT' and new.previous_expense_id is not null then
    perform 1 from public.expenses where id = new.previous_expense_id
      and not is_void and is_recurring and expense_date < new.expense_date for share;
    if not found then raise exception 'invalid_next_bill'; end if;
  end if;
  return new;
end;
$$;
create trigger check_expense before insert or update on public.expenses
  for each row execute function private.check_expense();
create trigger expenses_updated_at before update on public.expenses
  for each row execute function private.set_updated_at();

-- Count each expense once on its expense date. Marking it paid only changes
-- its payment status. Atomic audit rows preserve corrections and voids.
create function private.audit_expense() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  event uuid;
  previous jsonb;
  after_values jsonb := to_jsonb(new) - 'updated_at';
  verb text := 'created';
  impact numeric := -new.amount;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    previous := to_jsonb(old) - 'updated_at';
    if previous = after_values then return new; end if;
    impact := old.amount - case when new.is_void then 0 else new.amount end;
    verb := case when new.is_void then 'voided'
      when new.is_paid and not old.is_paid then 'paid'
      when not new.is_paid and old.is_paid then 'reopened'
      else 'updated' end;
  end if;
  insert into public.audit_logs(actor_id, location_id, action, entity_type, entity_id, summary_public, is_owner_only)
    select auth.uid(), new.location_id, 'expense_' || verb, 'expense', new.id::text,
      initcap(verb) || ' expense for ' || name, true
    from public.expense_categories where id = new.category_id returning id into event;
  insert into public.audit_log_owner_details(audit_log_id, before_state, after_state, money_impact)
    values (event, previous, after_values, impact);
  return new;
end;
$$;
create trigger audit_expense after insert or update on public.expenses
  for each row execute function private.audit_expense();
create trigger audit_expense_category after insert on public.expense_categories
  for each row execute function private.audit_owner_setting('expense_category', 'expense category');

revoke execute on function private.check_expense, private.audit_expense from public, anon, authenticated;
