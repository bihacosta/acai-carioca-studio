-- Only people who can edit (owner, admin, editor) in at least one client can upload files.
-- Viewers, approvers, Events and people without a client can no longer upload. RLS stays on.
create or replace function public.can_upload_files()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.workspace_members m
    where m.user_id = auth.uid() and m.role in ('owner','admin','editor')) $$;

drop policy if exists "authenticated users can upload their creative assets" on storage.objects;
create policy "authenticated users can upload their creative assets" on storage.objects for insert
  with check (bucket_id = 'creative-assets' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload_files());

drop policy if exists "authenticated users can update their creative assets" on storage.objects;
create policy "authenticated users can update their creative assets" on storage.objects for update
  using (bucket_id = 'creative-assets' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload_files())
  with check (bucket_id = 'creative-assets' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload_files());
