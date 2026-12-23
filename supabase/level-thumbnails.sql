-- Add a custom thumbnail URL to staff-managed list entries.
alter table public.zcl_list_entries
    add column if not exists thumbnail_url text not null default '';

