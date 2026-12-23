-- Add custom thumbnails and Pointercrate-style detail metadata to staff-managed levels.
alter table public.zcl_list_entries
    add column if not exists thumbnail_url text not null default '',
    add column if not exists quote text not null default '',
    add column if not exists level_length text not null default '',
    add column if not exists object_count text not null default '',
    add column if not exists difficulty text not null default '',
    add column if not exists version text not null default '',
    add column if not exists song text not null default '';
