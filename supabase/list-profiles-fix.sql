-- ZCL list sync repair, staff level removal, and public member profiles.
-- Run this migration once in the Supabase project connected to zeriyn-challenge-list.
-- Safe to re-run.

-- A one-time marker lets the dashboard repair earlier partial imports without
-- re-adding sample levels after staff intentionally removes them in the future.
alter table public.zcl_site_settings
    add column if not exists list_sync_v2_done boolean not null default false;

-- Approved submissions can be removed from the public list without deleting
-- the accepted submission/history row.
alter table public.level_submissions
    add column if not exists removed_from_list boolean not null default false;

update public.level_submissions
set removed_from_list = false
where removed_from_list is null;

drop policy if exists "ZCL public can view approved levels" on public.level_submissions;
create policy "ZCL public can view approved levels"
on public.level_submissions for select to anon, authenticated
using (status = 'approved' and removed_from_list = false);

-- Public profiles contain only display name, Geometry Dash username and bio.
-- Email addresses remain in Supabase Auth and are never exposed by this table.
alter table public.zcl_profiles
    drop column if exists avatar_url;

drop policy if exists "ZCL members can read own profile" on public.zcl_profiles;
drop policy if exists "ZCL profiles are publicly viewable" on public.zcl_profiles;
create policy "ZCL profiles are publicly viewable"
on public.zcl_profiles for select to anon, authenticated
using (true);

grant select on public.zcl_profiles to anon, authenticated;
grant insert, update on public.zcl_profiles to authenticated;

-- Atomic removal: checks staff status, marks a matching approved submission as
-- removed from the public list, deletes the list entry and re-numbers remaining ranks.
create or replace function public.zcl_staff_delete_level(p_level_entry_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    target_level_id text;
begin
    if not public.is_zcl_admin() then
        raise exception 'You do not have permission to remove levels.';
    end if;

    select level_id
      into target_level_id
      from public.zcl_list_entries
     where id = p_level_entry_id
     for update;

    if target_level_id is null then
        return false;
    end if;

    update public.level_submissions
       set removed_from_list = true
     where status = 'approved'
       and level_id = target_level_id;

    delete from public.zcl_list_entries
     where id = p_level_entry_id;

    with ordered as (
        select id, row_number() over (order by rank asc, created_at asc) as new_rank
          from public.zcl_list_entries
    )
    update public.zcl_list_entries as entries
       set rank = ordered.new_rank
      from ordered
     where entries.id = ordered.id;

    return true;
end;
$$;

revoke all on function public.zcl_staff_delete_level(uuid) from public, anon;
grant execute on function public.zcl_staff_delete_level(uuid) to authenticated;
