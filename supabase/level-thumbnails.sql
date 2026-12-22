-- Allow staff to set a custom image for each level's ranking thumbnail.
alter table public.zcl_list_entries
    add column if not exists thumbnail_url text;
