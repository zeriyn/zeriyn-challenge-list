-- ZCL raw footage, three-moderator level review, and member notifications.
-- Run this migration once in the Supabase SQL Editor for the new ZCL project.

alter table public.level_submissions
    add column if not exists requested_placement integer;
alter table public.level_submissions
    drop constraint if exists level_submissions_requested_placement_check;
alter table public.level_submissions
    add constraint level_submissions_requested_placement_check
    check (requested_placement is null or requested_placement >= 1);

alter table public.record_submissions
    add column if not exists raw_footage_path text;
alter table public.level_submissions
    add column if not exists raw_footage_path text;

-- Raw footage is stored separately in a PRIVATE bucket. Only authenticated
-- submitters can upload into their own folder; ZCL moderators can read it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'zcl-private-evidence',
    'zcl-private-evidence',
    false,
    104857600,
    array['video/mp4','video/webm','video/quicktime','video/x-m4v','video/ogg']
)
on conflict (id) do update
set public = false,
    file_size_limit = 104857600,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ZCL members upload own private raw footage" on storage.objects;
create policy "ZCL members upload own private raw footage"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'zcl-private-evidence'
    and (storage.foldername(name))[1] in ('records','levels')
    and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists "ZCL moderators view private raw footage" on storage.objects;
create policy "ZCL moderators view private raw footage"
on storage.objects for select to authenticated
using (
    bucket_id = 'zcl-private-evidence'
    and public.is_zcl_admin()
);

-- Enforce raw footage at the database layer as well as in the form.
create or replace function public.zcl_require_raw_submission_footage()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if nullif(trim(new.raw_footage_path), '') is null then
        raise exception 'Raw gameplay footage is required for every submission.';
    end if;
    return new;
end;
$$;

drop trigger if exists zcl_require_record_raw_footage on public.record_submissions;
create trigger zcl_require_record_raw_footage
before insert on public.record_submissions
for each row execute function public.zcl_require_raw_submission_footage();

drop trigger if exists zcl_require_level_raw_footage on public.level_submissions;
create trigger zcl_require_level_raw_footage
before insert on public.level_submissions
for each row execute function public.zcl_require_raw_submission_footage();

-- One review per moderator per level submission. A moderator may update
-- their own decision/placement until the submission is finalized.
create table if not exists public.zcl_level_reviews (
    id uuid primary key default gen_random_uuid(),
    submission_id uuid not null references public.level_submissions(id) on delete cascade,
    reviewer_id uuid not null references auth.users(id) on delete cascade,
    decision text not null check (decision in ('approved','rejected')),
    placement integer check (placement is null or placement >= 1),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (submission_id, reviewer_id),
    check (decision <> 'approved' or placement is not null)
);
alter table public.zcl_level_reviews enable row level security;
drop policy if exists "ZCL moderators can view level reviews" on public.zcl_level_reviews;
create policy "ZCL moderators can view level reviews"
on public.zcl_level_reviews for select to authenticated
using (public.is_zcl_admin());
grant select on public.zcl_level_reviews to authenticated;

-- Each level requires three distinct moderator votes. Only 3/3 approvals
-- add it to the list. Placement is the rounded arithmetic mean of all
-- three moderators' submitted placements.
create or replace function public.zcl_cast_level_review(
    p_submission_id uuid,
    p_decision text,
    p_placement integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_submission public.level_submissions%rowtype;
    v_review_count integer;
    v_approval_count integer;
    v_average_placement integer;
    v_target_rank integer;
    v_list_initialized boolean;
    v_existing_id uuid;
begin
    if not public.is_zcl_admin() then
        raise exception 'Only ZCL moderators can review level submissions.';
    end if;
    if p_decision not in ('approved','rejected') then
        raise exception 'Choose approve or reject.';
    end if;
    if p_decision = 'approved' and (p_placement is null or p_placement < 1) then
        raise exception 'Enter a whole-number placement of 1 or higher.';
    end if;

    select * into v_submission
    from public.level_submissions
    where id = p_submission_id
    for update;

    if not found then raise exception 'Level submission not found.'; end if;
    if v_submission.status <> 'pending' then raise exception 'This level submission has already been finalized.'; end if;

    select coalesce(list_initialized, false) into v_list_initialized
    from public.zcl_site_settings where id = true;
    if not coalesce(v_list_initialized, false) then
        raise exception 'Import the current list in Staff > List Editor before reviewing level submissions.';
    end if;

    insert into public.zcl_level_reviews (submission_id, reviewer_id, decision, placement)
    values (p_submission_id, auth.uid(), p_decision, case when p_decision = 'approved' then p_placement else null end)
    on conflict (submission_id, reviewer_id) do update
        set decision = excluded.decision,
            placement = excluded.placement,
            updated_at = now();

    select count(*), count(*) filter (where decision = 'approved')
      into v_review_count, v_approval_count
    from public.zcl_level_reviews
    where submission_id = p_submission_id;

    if v_review_count >= 3 then
        if v_approval_count = 3 then
            select round(avg(placement))::integer into v_average_placement
            from public.zcl_level_reviews
            where submission_id = p_submission_id and decision = 'approved';

            select list_initialized into v_list_initialized
            from public.zcl_site_settings where id = true;

            if coalesce(v_list_initialized, false) then
                select id into v_existing_id
                from public.zcl_list_entries
                where level_id = v_submission.level_id
                   or lower(name) = lower(v_submission.level_name)
                limit 1;

                if v_existing_id is null then
                    select least(v_average_placement, count(*)::integer + 1)
                    into v_target_rank
                    from public.zcl_list_entries;

                    update public.zcl_list_entries
                    set rank = rank + 1, updated_at = now()
                    where rank >= v_target_rank;

                    insert into public.zcl_list_entries (
                        rank, level_id, name, author, creators, verifier,
                        verification_url, percent_to_qualify, password, is_legacy
                    ) values (
                        v_target_rank, v_submission.level_id, v_submission.level_name,
                        coalesce(v_submission.author, ''),
                        string_to_array(coalesce(v_submission.creators::text, ''), ','),
                        coalesce(v_submission.verifier, ''),
                        coalesce(v_submission.verification_url, ''),
                        coalesce(v_submission.percent_to_qualify, 100),
                        coalesce(v_submission.password, ''),
                        false
                    );
                end if;
            end if;

            update public.level_submissions
            set status = 'approved',
                requested_placement = v_average_placement,
                reviewed_at = now(),
                reviewed_by = auth.uid()
            where id = p_submission_id;
        else
            update public.level_submissions
            set status = 'rejected',
                reviewed_at = now(),
                reviewed_by = auth.uid()
            where id = p_submission_id;
        end if;
    end if;

    return jsonb_build_object(
        'review_count', v_review_count,
        'approval_count', v_approval_count,
        'status', case when v_review_count >= 3 and v_approval_count = 3 then 'approved'
                       when v_review_count >= 3 then 'rejected'
                       else 'pending' end,
        'average_placement', v_average_placement
    );
end;
$$;
revoke all on function public.zcl_cast_level_review(uuid,text,integer) from public;
grant execute on function public.zcl_cast_level_review(uuid,text,integer) to authenticated;

-- Member-facing notification inbox. Only the owning member can read or
-- mark their notifications as read.
create table if not exists public.zcl_notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    notification_type text not null,
    title text not null,
    message text not null,
    read_at timestamptz,
    created_at timestamptz not null default now()
);
alter table public.zcl_notifications enable row level security;
drop policy if exists "ZCL members read own notifications" on public.zcl_notifications;
create policy "ZCL members read own notifications"
on public.zcl_notifications for select to authenticated
using (auth.uid() = user_id);
drop policy if exists "ZCL members update own notifications" on public.zcl_notifications;
create policy "ZCL members update own notifications"
on public.zcl_notifications for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
grant select, update on public.zcl_notifications to authenticated;

create or replace function public.zcl_notify_submission_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_title text;
    v_message text;
begin
    if old.status is distinct from new.status and new.status = 'approved' and new.user_id is not null then
        if tg_table_name = 'record_submissions' then
            v_title := 'Completion accepted';
            v_message := 'Your ' || coalesce(new.progress_percent::text, '') || '% record for ' || coalesce(new.level_name, 'a level') || ' was accepted.';
        else
            v_title := 'Level accepted';
            v_message := coalesce(new.level_name, 'Your level submission') || ' was accepted and placed at #' || coalesce(new.requested_placement::text, '?') || '.';
        end if;

        insert into public.zcl_notifications (user_id, notification_type, title, message)
        values (new.user_id, tg_table_name, v_title, v_message);
    end if;
    return new;
end;
$$;

drop trigger if exists zcl_notify_record_approval on public.record_submissions;
create trigger zcl_notify_record_approval
after update of status on public.record_submissions
for each row execute function public.zcl_notify_submission_approval();

drop trigger if exists zcl_notify_level_approval on public.level_submissions;
create trigger zcl_notify_level_approval
after update of status on public.level_submissions
for each row execute function public.zcl_notify_submission_approval();
