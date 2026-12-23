-- ZCL community level opinions. Run in Supabase SQL Editor.
create table if not exists public.zcl_level_opinions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 level_id text not null, level_name text not null, gd_username text not null,
 placement integer not null check (placement >= 1),
 opinion text not null check (char_length(trim(opinion)) between 1 and 800),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,level_id)
);
alter table public.zcl_level_opinions enable row level security;
drop policy if exists "ZCL opinions are public" on public.zcl_level_opinions;
create policy "ZCL opinions are public" on public.zcl_level_opinions for select to anon,authenticated using(true);
grant select on public.zcl_level_opinions to anon,authenticated;
revoke insert,update,delete on public.zcl_level_opinions from anon,authenticated;

create or replace function public.zcl_submit_level_opinion(p_level_id text,p_level_name text,p_placement integer,p_opinion text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_username text; v_rank integer; v_required numeric; v_ok boolean; v_id uuid;
begin
 if auth.uid() is null then raise exception 'Please log in to submit an opinion.'; end if;
 if p_placement is null or p_placement<1 then raise exception 'Placement must be 1 or higher.'; end if;
 if nullif(trim(p_opinion),'') is null or char_length(trim(p_opinion))>800 then raise exception 'Enter an opinion between 1 and 800 characters.'; end if;
 select nullif(trim(gd_username),'') into v_username from public.zcl_profiles where id=auth.uid();
 if v_username is null then raise exception 'Add your Geometry Dash username to your profile first.'; end if;
 select rank,case when rank<=75 then coalesce(percent_to_qualify,100) else 100 end into v_rank,v_required
 from public.zcl_list_entries where level_id=p_level_id or lower(name)=lower(trim(p_level_name)) order by rank limit 1;
 if not found then v_required:=100; end if;
 select exists(
  select 1 from public.zcl_records r where lower(trim(r.username))=lower(v_username)
   and (r.level_id=p_level_id or lower(trim(r.level_name))=lower(trim(p_level_name)))
   and (r.progress_percent=100 or (coalesce(v_rank,999)<=75 and r.progress_percent>=v_required))
  union all
  select 1 from public.record_submissions r where r.status='approved' and lower(trim(r.username))=lower(v_username)
   and (r.level_id=p_level_id or lower(trim(r.level_name))=lower(trim(p_level_name)))
   and (r.progress_percent=100 or (coalesce(v_rank,999)<=75 and r.progress_percent>=v_required))
 ) into v_ok;
 if not v_ok then raise exception 'You need an approved completion or qualifying record for this level.'; end if;
 insert into public.zcl_level_opinions(user_id,level_id,level_name,gd_username,placement,opinion)
 values(auth.uid(),p_level_id,trim(p_level_name),v_username,p_placement,trim(p_opinion))
 on conflict(user_id,level_id) do update set level_name=excluded.level_name,gd_username=excluded.gd_username,placement=excluded.placement,opinion=excluded.opinion,updated_at=now()
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.zcl_submit_level_opinion(text,text,integer,text) from public;
grant execute on function public.zcl_submit_level_opinion(text,text,integer,text) to authenticated;
