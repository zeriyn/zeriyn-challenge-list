-- ZCL file uploads for ranking thumbnails and record/verification evidence.
-- Run once in the Supabase SQL Editor for this project.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'zcl-uploads',
    'zcl-uploads',
    true,
    104857600,
    array[
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'video/mp4', 'video/webm', 'video/quicktime'
    ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ZCL uploads are publicly readable" on storage.objects;
create policy "ZCL uploads are publicly readable"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'zcl-uploads');

drop policy if exists "ZCL members upload their own evidence" on storage.objects;
create policy "ZCL members upload their own evidence"
on storage.objects for insert
to authenticated
with check (
    bucket_id = 'zcl-uploads'
    and (storage.foldername(name))[1] = 'submissions'
    and (storage.foldername(name))[3] = auth.uid()::text
);

drop policy if exists "ZCL staff upload managed files" on storage.objects;
create policy "ZCL staff upload managed files"
on storage.objects for insert
to authenticated
with check (
    bucket_id = 'zcl-uploads'
    and (storage.foldername(name))[1] = 'staff'
    and public.is_zcl_admin()
);
