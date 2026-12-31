-- One private, optimized image per inventory item. Originals stay on the device.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', false, 98304, array['image/webp']);

create policy "Active users can read item photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'item-photos' and (select private.is_active_user()));

create policy "Owners can add item photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'item-photos' and (select private.is_owner())
    and exists (select 1 from public.items i where i.is_active and i.id::text || '.webp' = storage.objects.name));

create policy "Owners can replace item photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'item-photos' and (select private.is_owner()))
  with check (bucket_id = 'item-photos' and (select private.is_owner())
    and exists (select 1 from public.items i where i.is_active and i.id::text || '.webp' = storage.objects.name));

create policy "Owners can remove item photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'item-photos' and (select private.is_owner()));
