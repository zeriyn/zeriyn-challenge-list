-- ZCL staff management migration
-- Run this once in Supabase SQL Editor for the zeriyn-challenge-list project.

create table if not exists public.zcl_list_entries (
    id uuid primary key default gen_random_uuid(),
    rank integer not null default 999,
    level_id text not null,
    name text not null,
    author text not null default '',
    creators text[] not null default '{}',
    verifier text not null default '',
    verification_url text not null default '',
    showcase_url text,
    percent_to_qualify numeric not null default 100,
    password text not null default '',
    is_legacy boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.zcl_records (
    id uuid primary key default gen_random_uuid(),
    level_id text not null,
    level_name text not null,
    username text not null,
    progress_percent numeric not null check (progress_percent >= 0 and progress_percent <= 100),
    video_url text not null,
    refresh_rate_hz integer not null default 60,
    mobile boolean not null default false,
    created_at timestamptz not null default now()
);

create table if not exists public.zcl_site_settings (
    id boolean primary key default true check (id = true),
    editors jsonb not null default '[]'::jsonb,
    requirements jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
);

alter table public.zcl_site_settings
    add column if not exists list_initialized boolean not null default false;

create table if not exists public.zcl_bans (
    id uuid primary key default gen_random_uuid(),
    username text not null,
    username_normalized text not null unique,
    reason text not null default '',
    created_at timestamptz not null default now()
);

alter table public.zcl_list_entries enable row level security;
alter table public.zcl_records enable row level security;
alter table public.zcl_site_settings enable row level security;
alter table public.zcl_bans enable row level security;

drop policy if exists "Public can view ZCL list entries" on public.zcl_list_entries;
create policy "Public can view ZCL list entries"
on public.zcl_list_entries for select to anon, authenticated
using (true);

drop policy if exists "Staff can manage ZCL list entries" on public.zcl_list_entries;
create policy "Staff can manage ZCL list entries"
on public.zcl_list_entries for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

drop policy if exists "Public can view ZCL records" on public.zcl_records;
create policy "Public can view ZCL records"
on public.zcl_records for select to anon, authenticated
using (true);

drop policy if exists "Staff can manage ZCL records" on public.zcl_records;
create policy "Staff can manage ZCL records"
on public.zcl_records for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

drop policy if exists "Public can view ZCL site settings" on public.zcl_site_settings;
create policy "Public can view ZCL site settings"
on public.zcl_site_settings for select to anon, authenticated
using (true);

drop policy if exists "Staff can manage ZCL site settings" on public.zcl_site_settings;
create policy "Staff can manage ZCL site settings"
on public.zcl_site_settings for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

drop policy if exists "Staff can manage ZCL bans" on public.zcl_bans;
create policy "Staff can manage ZCL bans"
on public.zcl_bans for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

grant select on public.zcl_list_entries to anon, authenticated;
grant select, insert, update, delete on public.zcl_list_entries to authenticated;
grant select on public.zcl_records to anon, authenticated;
grant select, insert, update, delete on public.zcl_records to authenticated;
grant select on public.zcl_site_settings to anon, authenticated;
grant select, insert, update, delete on public.zcl_site_settings to authenticated;
grant select, insert, update, delete on public.zcl_bans to authenticated;

-- Existing approved submissions remain visible to the public.
-- Staff also need to edit or delete accepted submissions from the Completions tab.
drop policy if exists "Staff can manage record submissions" on public.record_submissions;
create policy "Staff can manage record submissions"
on public.record_submissions for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

drop policy if exists "Staff can manage level submissions" on public.level_submissions;
create policy "Staff can manage level submissions"
on public.level_submissions for all to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

grant select, insert, update, delete on public.record_submissions to anon, authenticated;
grant select, insert, update, delete on public.level_submissions to anon, authenticated;

-- Prevent banned Geometry Dash usernames from creating new submissions.
create or replace function public.zcl_reject_banned_submitter()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    submitted_username text;
begin
    if tg_table_name = 'record_submissions' then
        submitted_username := new.username;
    else
        submitted_username := new.submitter_username;
    end if;

    if exists (
        select 1
        from public.zcl_bans
        where username_normalized = lower(trim(coalesce(submitted_username, '')))
    ) then
        raise exception 'This Geometry Dash username is banned from submitting to ZCL.';
    end if;

    return new;
end;
$$;

drop trigger if exists zcl_check_record_submitter_ban on public.record_submissions;
create trigger zcl_check_record_submitter_ban
before insert on public.record_submissions
for each row execute function public.zcl_reject_banned_submitter();

drop trigger if exists zcl_check_level_submitter_ban on public.level_submissions;
create trigger zcl_check_level_submitter_ban
before insert on public.level_submissions
for each row execute function public.zcl_reject_banned_submitter();

-- Initial public text. Staff can change these from Staff > Site Settings.
insert into public.zcl_site_settings (id, editors, requirements)
values (
    true,
    '[
      {"role":"owner","name":"Zeriyn","link":""}
    ]'::jsonb,
    '[
      "Achieve the record without using hacks. FPS bypass is allowed up to 360 FPS.",
      "Play the exact level listed on the site. Check the level ID before submitting.",
      "Include source audio or clicks/taps. Edited audio alone does not count.",
      "Show a previous attempt and the full death animation before the completion, unless it is on the first attempt. Everyplay records are exempt.",
      "Show the player hitting the end wall.",
      "Do not use secret routes or bug routes.",
      "Do not use easy modes. Only the unmodified level qualifies.",
      "Legacy levels accept records for 24 hours after leaving the main list."
    ]'::jsonb
)
on conflict (id) do nothing;
