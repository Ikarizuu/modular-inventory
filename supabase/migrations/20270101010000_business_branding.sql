-- One small sidebar mark for this business. Never store the source image.
create table public.business_branding (
  id smallint primary key default 1 check (id = 1),
  logo text not null default 'initials' check (
    logo in ('initials', 'store', 'box', 'coffee', 'leaf', 'spark')
    or (octet_length(logo) <= 65559 and logo ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$')
  )
);
insert into public.business_branding (id) values (1);

alter table public.business_branding enable row level security;
revoke all on public.business_branding from public, anon, authenticated;
grant select, update (logo) on public.business_branding to authenticated;

create policy "Active accounts can see the business logo" on public.business_branding
  for select to authenticated using ((select private.is_active_user()));
create policy "Owners can change the business logo" on public.business_branding
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));
