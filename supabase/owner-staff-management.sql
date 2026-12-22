-- ZCL owner-only staff management.
-- Owner account: lorenzoguastellla@gmail.com
-- Run once in the Supabase SQL Editor for the new ZCL project.

create table if not exists public.zcl_staff_members (
    user_id uuid primary key references auth.users(id) on delete cascade,
    role text not null default 'moderator' check (role in ('owner','moderator')),
    created_at timestamptz not null default now()
);
alter table public.zcl_staff_members enable row level security;

-- Preserve existing staff accounts when the earlier zcl_admins table uses a
-- recognizable user-id column. The owner is inserted explicitly below.
do $$
declare
    id_column text;
begin
    select column_name into id_column
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'zcl_admins'
      and column_name in ('user_id','admin_id','id')
    order by case column_name when 'user_id' then 1 when 'admin_id' then 2 else 3 end
    limit 1;

    if id_column is not null then
        execute format(
            'insert into public.zcl_staff_members (user_id, role)
             select %I, ''moderator'' from public.zcl_admins
             where %I is not null
             on conflict (user_id) do nothing',
            id_column, id_column
        );
    end if;
end;
$$;

insert into public.zcl_staff_members (user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('lorenzoguastellla@gmail.com')
on conflict (user_id) do update set role = 'owner';

-- Keep all existing staff-gated features working with the new role table.
create or replace function public.is_zcl_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
    select
        lower(coalesce(auth.jwt() ->> 'email', '')) = lower('lorenzoguastellla@gmail.com')
        or exists (
            select 1 from public.zcl_staff_members s
            where s.user_id = auth.uid()
        );
$$;

create or replace function public.zcl_is_site_owner()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
    select lower(coalesce(auth.jwt() ->> 'email', '')) = lower('lorenzoguastellla@gmail.com');
$$;

create or replace function public.zcl_owner_list_members()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if lower(coalesce(auth.jwt() ->> 'email', '')) <> lower('lorenzoguastellla@gmail.com') then
        raise exception 'Only the site owner can manage staff.';
    end if;

    return coalesce((
        select jsonb_agg(
            jsonb_build_object(
                'user_id', u.id,
                'email', u.email,
                'display_name', coalesce(p.display_name, ''),
                'gd_username', coalesce(p.gd_username, ''),
                'is_staff', exists (select 1 from public.zcl_staff_members s where s.user_id = u.id),
                'is_owner', lower(coalesce(u.email, '')) = lower('lorenzoguastellla@gmail.com')
            )
            order by lower(coalesce(u.email, ''))
        )
        from auth.users u
        left join public.zcl_profiles p on p.id = u.id
    ), '[]'::jsonb);
end;
$$;

create or replace function public.zcl_owner_set_staff(p_user_id uuid, p_make_staff boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if lower(coalesce(auth.jwt() ->> 'email', '')) <> lower('lorenzoguastellla@gmail.com') then
        raise exception 'Only the site owner can manage staff.';
    end if;

    if p_user_id is null then
        raise exception 'Choose a member account.';
    end if;

    if exists (
        select 1 from auth.users
        where id = p_user_id
          and lower(coalesce(email, '')) = lower('lorenzoguastellla@gmail.com')
    ) then
        raise exception 'The owner account cannot be changed.';
    end if;

    if p_make_staff then
        if not exists (select 1 from auth.users where id = p_user_id) then
            raise exception 'Member account not found.';
        end if;
        insert into public.zcl_staff_members (user_id, role)
        values (p_user_id, 'moderator')
        on conflict (user_id) do update set role = 'moderator';
    else
        delete from public.zcl_staff_members
        where user_id = p_user_id and role <> 'owner';
    end if;

    return true;
end;
$$;

revoke all on function public.zcl_is_site_owner() from public;
revoke all on function public.zcl_owner_list_members() from public;
revoke all on function public.zcl_owner_set_staff(uuid, boolean) from public;
grant execute on function public.is_zcl_admin() to authenticated;
grant execute on function public.zcl_is_site_owner() to authenticated;
grant execute on function public.zcl_owner_list_members() to authenticated;
grant execute on function public.zcl_owner_set_staff(uuid, boolean) to authenticated;
