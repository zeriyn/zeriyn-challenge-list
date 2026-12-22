-- ZCL member accounts, editable profiles, and authenticated-only submissions.
-- Run this ONCE in the SQL Editor of the Supabase project used by zeriyn-challenge-list.
-- This migration is safe to run again.

-- 1) Member profiles. Each member may read and edit only their own profile.
create table if not exists public.zcl_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    display_name text not null default '',
    gd_username text not null default '',
    bio text not null default '',
    avatar_url text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.zcl_profiles enable row level security;

drop policy if exists "ZCL members can read own profile" on public.zcl_profiles;
create policy "ZCL members can read own profile"
on public.zcl_profiles for select to authenticated
using (auth.uid() = id);

drop policy if exists "ZCL members can create own profile" on public.zcl_profiles;
create policy "ZCL members can create own profile"
on public.zcl_profiles for insert to authenticated
with check (auth.uid() = id);

drop policy if exists "ZCL members can update own profile" on public.zcl_profiles;
create policy "ZCL members can update own profile"
on public.zcl_profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

grant select, insert, update on public.zcl_profiles to authenticated;

-- Create a profile automatically whenever someone signs up through Supabase Auth.
create or replace function public.zcl_create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.zcl_profiles (id, display_name, gd_username)
    values (
        new.id,
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, 'member'), '@', 1)),
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'gd_username'), ''), '')
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists zcl_create_profile_on_signup on auth.users;
create trigger zcl_create_profile_on_signup
after insert on auth.users
for each row execute function public.zcl_create_profile_for_auth_user();

-- Backfill a profile for accounts that already existed before this migration.
insert into public.zcl_profiles (id, display_name, gd_username)
select
    users.id,
    coalesce(nullif(trim(users.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(users.email, 'member'), '@', 1)),
    coalesce(nullif(trim(users.raw_user_meta_data ->> 'gd_username'), ''), '')
from auth.users as users
on conflict (id) do nothing;

-- 2) Add account ownership to previously-created submissions.
-- Existing submissions remain in place; new submissions must belong to a signed-in user.
alter table public.record_submissions
    add column if not exists user_id uuid references auth.users(id) on delete set null;

alter table public.level_submissions
    add column if not exists user_id uuid references auth.users(id) on delete set null;

alter table public.record_submissions enable row level security;
alter table public.level_submissions enable row level security;

create index if not exists record_submissions_user_id_idx
    on public.record_submissions(user_id);
create index if not exists level_submissions_user_id_idx
    on public.level_submissions(user_id);

-- Remove old permissive submission policies so an old anonymous INSERT policy
-- cannot override the new account requirement.
do $$
declare
    policy_row record;
begin
    for policy_row in
        select schemaname, tablename, policyname
        from pg_policies
        where schemaname = 'public'
          and tablename in ('record_submissions', 'level_submissions')
    loop
        execute format(
            'drop policy if exists %I on %I.%I',
            policy_row.policyname,
            policy_row.schemaname,
            policy_row.tablename
        );
    end loop;
end;
$$;

-- Public visitors can see approved entries only.
create policy "ZCL public can view approved records"
on public.record_submissions for select to anon, authenticated
using (status = 'approved');

create policy "ZCL public can view approved levels"
on public.level_submissions for select to anon, authenticated
using (status = 'approved');

-- Staff can view all submissions, review them, and remove submissions.
create policy "ZCL staff can view all record submissions"
on public.record_submissions for select to authenticated
using (public.is_zcl_admin());

create policy "ZCL staff can update record submissions"
on public.record_submissions for update to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

create policy "ZCL staff can delete record submissions"
on public.record_submissions for delete to authenticated
using (public.is_zcl_admin());

create policy "ZCL staff can view all level submissions"
on public.level_submissions for select to authenticated
using (public.is_zcl_admin());

create policy "ZCL staff can update level submissions"
on public.level_submissions for update to authenticated
using (public.is_zcl_admin())
with check (public.is_zcl_admin());

create policy "ZCL staff can delete level submissions"
on public.level_submissions for delete to authenticated
using (public.is_zcl_admin());

-- Only a signed-in account may create a submission, and user_id must be its own Auth ID.
create policy "ZCL signed-in members can submit records"
on public.record_submissions for insert to authenticated
with check (auth.uid() = user_id);

create policy "ZCL signed-in members can submit levels"
on public.level_submissions for insert to authenticated
with check (auth.uid() = user_id);

-- Remove any old anonymous write grants and explicitly allow authenticated writes.
revoke insert, update, delete on public.record_submissions from anon, public;
revoke insert, update, delete on public.level_submissions from anon, public;
grant select on public.record_submissions to anon, authenticated;
grant select on public.level_submissions to anon, authenticated;
grant insert, update, delete on public.record_submissions to authenticated;
grant insert, update, delete on public.level_submissions to authenticated;

-- 3) Staff-managed Discord invite link shown in the site header.
alter table public.zcl_site_settings
    add column if not exists discord_url text not null default '';

update public.zcl_site_settings
set discord_url = ''
where discord_url is null;
