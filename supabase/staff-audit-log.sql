-- ZCL owner-only staff activity audit log.
-- Run this entire file once in the Supabase SQL Editor for zeriyn-challenge-list.

create table if not exists public.zcl_staff_audit_log (
    id bigint generated always as identity primary key,
    actor_id uuid,
    actor_email text not null default '',
    table_name text not null,
    operation text not null,
    row_id text,
    old_data jsonb,
    new_data jsonb,
    created_at timestamptz not null default now()
);

create index if not exists zcl_staff_audit_log_created_at_idx
    on public.zcl_staff_audit_log (created_at desc);

alter table public.zcl_staff_audit_log enable row level security;

drop policy if exists "Only site owner can view staff audit log" on public.zcl_staff_audit_log;
create policy "Only site owner can view staff audit log"
on public.zcl_staff_audit_log
for select to authenticated
using (public.zcl_is_site_owner());

revoke all on public.zcl_staff_audit_log from anon, authenticated;
grant select on public.zcl_staff_audit_log to authenticated;

create or replace function public.zcl_capture_staff_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    before_row jsonb;
    after_row jsonb;
    row_value jsonb;
    row_identifier text;
begin
    -- Only record authenticated staff activity, not public member submissions.
    if auth.uid() is null or not coalesce(public.is_zcl_admin(), false) then
        if tg_op = 'DELETE' then return old; else return new; end if;
    end if;

    if tg_op = 'INSERT' then
        after_row := to_jsonb(new);
        row_value := after_row;
    elsif tg_op = 'UPDATE' then
        before_row := to_jsonb(old);
        after_row := to_jsonb(new);
        row_value := after_row;
    else
        before_row := to_jsonb(old);
        row_value := before_row;
    end if;

    row_identifier := coalesce(
        row_value ->> 'id',
        row_value ->> 'user_id',
        row_value ->> 'name',
        row_value ->> 'level_id',
        row_value ->> 'bucket_id',
        ''
    );

    insert into public.zcl_staff_audit_log (
        actor_id, actor_email, table_name, operation, row_id, old_data, new_data
    ) values (
        auth.uid(),
        coalesce(auth.jwt() ->> 'email', ''),
        case when tg_table_schema = 'storage' then 'storage.' || tg_table_name else tg_table_name end,
        tg_op,
        row_identifier,
        before_row,
        after_row
    );

    if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Capture changes in the tables used by the staff control panel and its staff RPCs.
do $$
declare
    target_table text;
    target_tables text[] := array[
        'zcl_list_entries',
        'zcl_records',
        'zcl_site_settings',
        'zcl_bans',
        'record_submissions',
        'level_submissions',
        'zcl_level_reviews',
        'zcl_account_bans',
        'zcl_profiles',
        'zcl_notifications',
        'zcl_admins'
    ];
begin
    foreach target_table in array target_tables loop
        if to_regclass('public.' || target_table) is not null then
            execute format('drop trigger if exists zcl_staff_audit_change on public.%I', target_table);
            execute format(
                'create trigger zcl_staff_audit_change after insert or update or delete on public.%I for each row execute function public.zcl_capture_staff_change()',
                target_table
            );
        end if;
    end loop;
end;
$$;

-- Also record staff uploads/removals/metadata changes made through Supabase Storage.
do $$
begin
    if to_regclass('storage.objects') is not null then
        drop trigger if exists zcl_staff_audit_change on storage.objects;
        create trigger zcl_staff_audit_change
        after insert or update or delete on storage.objects
        for each row execute function public.zcl_capture_staff_change();
    end if;
end;
$$;
