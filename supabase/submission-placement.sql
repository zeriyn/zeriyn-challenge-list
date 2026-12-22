-- Add requested placement to level submissions.
-- Run this once in the Supabase SQL Editor for this project.
alter table public.level_submissions
add column if not exists requested_placement integer;

alter table public.level_submissions
drop constraint if exists level_submissions_requested_placement_check;

alter table public.level_submissions
add constraint level_submissions_requested_placement_check
check (requested_placement is null or requested_placement >= 1);
