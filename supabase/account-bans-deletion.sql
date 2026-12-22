-- ZCL account bans and owner-only permanent member deletion.
-- Run this migration once in the Supabase SQL Editor for zeriyn-challenge-list.

create table if not exists public.zcl_account_bans (
    user_id uuid primary key references auth.users(id) on delete cascade,
    reason text not null default '',
    banned_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);
alter table public.zcl_account_bans enable row level security;
revoke all on public.zcl_account_bans from anon, authenticated;

create or replace function public.zcl_staff_list_members()
returns jsonb language plpgsql security definer
set search_path = public, auth
as $$
begin
    if not public.is_zcl_admin() then raise exception 'Only ZCL staff can view members.'; end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'user_id', u.id, 'email', u.email,
            'display_name', coalesce(p.display_name, ''),
            'gd_username', coalesce(p.gd_username, ''),
            'is_staff', exists(select 1 from public.zcl_staff_members s where s.user_id=u.id),
            'is_owner', lower(coalesce(u.email,''))=lower('lorenzoguastellla@gmail.com'),
            'is_banned', exists(select 1 from public.zcl_account_bans b where b.user_id=u.id)
        ) order by lower(coalesce(u.email,'')))
        from auth.users u left join public.zcl_profiles p on p.id=u.id
    ), '[]'::jsonb);
end;
$$;

create or replace function public.zcl_staff_list_account_bans()
returns jsonb language plpgsql security definer
set search_path = public, auth
as $$
begin
    if not public.is_zcl_admin() then raise exception 'Only ZCL staff can view account bans.'; end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'user_id', b.user_id, 'email', u.email,
            'display_name', coalesce(p.display_name,''),
            'gd_username', coalesce(p.gd_username,''),
            'reason', b.reason, 'created_at', b.created_at
        ) order by b.created_at desc)
        from public.zcl_account_bans b
        join auth.users u on u.id=b.user_id
        left join public.zcl_profiles p on p.id=b.user_id
    ), '[]'::jsonb);
end;
$$;

create or replace function public.zcl_staff_set_account_ban(p_user_id uuid, p_banned boolean, p_reason text default '')
returns boolean language plpgsql security definer
set search_path = public, auth
as $$
begin
    if not public.is_zcl_admin() then raise exception 'Only ZCL staff can manage account bans.'; end if;
    if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then
        raise exception 'Member account not found.';
    end if;
    if lower(coalesce((select email from auth.users where id=p_user_id),''))=lower('lorenzoguastellla@gmail.com') then
        raise exception 'The site owner cannot be banned.';
    end if;
    if p_banned then
        insert into public.zcl_account_bans(user_id,reason,banned_by)
        values(p_user_id,coalesce(trim(p_reason),''),auth.uid())
        on conflict(user_id) do update set reason=excluded.reason,banned_by=excluded.banned_by,created_at=now();
    else
        delete from public.zcl_account_bans where user_id=p_user_id;
    end if;
    return true;
end;
$$;

-- Storage objects must be removed through the Storage API, not direct SQL deletes.
drop policy if exists "ZCL owner can list member deletion files" on storage.objects;
create policy "ZCL owner can list member deletion files"
on storage.objects for select to authenticated
using (
    bucket_id in ('zcl-private-evidence', 'zcl-uploads')
    and lower(coalesce(auth.jwt()->>'email',''))=lower('lorenzoguastellla@gmail.com')
);

drop policy if exists "ZCL owner can delete member uploads" on storage.objects;
create policy "ZCL owner can delete member uploads"
on storage.objects for delete to authenticated
using (
    bucket_id in ('zcl-private-evidence', 'zcl-uploads')
    and lower(coalesce(auth.jwt()->>'email',''))=lower('lorenzoguastellla@gmail.com')
);

-- Account bans stop new submissions at the database layer, including direct API calls.
create or replace function public.zcl_reject_account_banned_submitter()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
    if exists(select 1 from public.zcl_account_bans where user_id=new.user_id) then
        raise exception 'Your ZCL account is banned from submitting.';
    end if;
    return new;
end;
$$;
drop trigger if exists zcl_reject_banned_account_record on public.record_submissions;
create trigger zcl_reject_banned_account_record before insert on public.record_submissions
for each row execute function public.zcl_reject_account_banned_submitter();
drop trigger if exists zcl_reject_banned_account_level on public.level_submissions;
create trigger zcl_reject_banned_account_level before insert on public.level_submissions
for each row execute function public.zcl_reject_account_banned_submitter();

create or replace function public.zcl_is_account_banned(p_user_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
    select exists(select 1 from public.zcl_account_bans where user_id=p_user_id);
$$;

create or replace function public.zcl_is_username_account_banned(p_username text)
returns boolean language sql stable security definer
set search_path = public
as $$
    select exists(
        select 1 from public.zcl_account_bans b
        join public.zcl_profiles p on p.id=b.user_id
        where lower(trim(coalesce(p.gd_username,'')))=lower(trim(coalesce(p_username,'')))
    );
$$;

-- Hide all approved records belonging to banned accounts. Staff still retain access.
drop policy if exists "ZCL public can view approved records" on public.record_submissions;
create policy "ZCL public can view approved records"
on public.record_submissions for select to anon, authenticated
using (status='approved' and (user_id is null or not public.zcl_is_account_banned(user_id)));

-- Hide staff-managed completion rows for the banned member's profile GD username.
drop policy if exists "Public can view ZCL records" on public.zcl_records;
create policy "Public can view ZCL records"
on public.zcl_records for select to anon, authenticated
using (not public.zcl_is_username_account_banned(username));

create or replace function public.zcl_owner_delete_member(p_user_id uuid)
returns boolean language plpgsql security definer
set search_path = public, auth, storage
as $$
declare
    v_email text;
    v_gd_username text;
begin
    if lower(coalesce(auth.jwt()->>'email','')) <> lower('lorenzoguastellla@gmail.com') then
        raise exception 'Only the site owner can permanently delete member accounts.';
    end if;
    if p_user_id is null then raise exception 'Choose a member account.'; end if;
    select email into v_email from auth.users where id=p_user_id;
    if not found then raise exception 'Member account not found.'; end if;
    if lower(coalesce(v_email,''))=lower('lorenzoguastellla@gmail.com') then
        raise exception 'The owner account is protected and cannot be deleted.';
    end if;

    select gd_username into v_gd_username from public.zcl_profiles where id=p_user_id;

    delete from public.record_submissions where user_id=p_user_id;
    delete from public.level_submissions where user_id=p_user_id;
    delete from public.zcl_records
      where nullif(trim(coalesce(v_gd_username,'')),'') is not null
        and lower(trim(username))=lower(trim(v_gd_username));

    -- Explicit cleanup for tables whose FK may have been created with SET NULL.
    delete from public.zcl_notifications where user_id=p_user_id;
    delete from public.zcl_level_reviews where reviewer_id=p_user_id;
    delete from public.zcl_account_bans where user_id=p_user_id;
    delete from auth.users where id=p_user_id;
    return true;
end;
$$;

revoke all on function public.zcl_staff_list_members() from public;
revoke all on function public.zcl_staff_list_account_bans() from public;
revoke all on function public.zcl_staff_set_account_ban(uuid,boolean,text) from public;
revoke all on function public.zcl_owner_delete_member(uuid) from public;
revoke all on function public.zcl_is_account_banned(uuid) from public;
revoke all on function public.zcl_is_username_account_banned(text) from public;
grant execute on function public.zcl_is_account_banned(uuid) to anon, authenticated;
grant execute on function public.zcl_is_username_account_banned(text) to anon, authenticated;
grant execute on function public.zcl_staff_list_members() to authenticated;
grant execute on function public.zcl_staff_list_account_bans() to authenticated;
grant execute on function public.zcl_staff_set_account_ban(uuid,boolean,text) to authenticated;
grant execute on function public.zcl_owner_delete_member(uuid) to authenticated;
