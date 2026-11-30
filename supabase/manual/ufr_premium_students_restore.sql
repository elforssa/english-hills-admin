-- MANUAL, SEPARATELY APPROVED RESTORE of data step S1 (plan unused-features-removal.md UFR-r1).
-- Only with the owner's explicit approval, and only before migration 144: once 144 is applied
-- the workshop columns and tables are gone and this file refuses to run.
--
-- It puts back, from the export taken before S1 (supabase/manual/ufr_premium_students_to_standard.sql):
--   1. the students first: plan_type, premium_start_date and premium_end_date of every
--      « student » row of the export;
--   2. then the workshop membership rows of those students, with their ids and every column
--      (a row the entitlement trigger ended is replaced, a row it deleted is inserted again).
-- Expected side effects: students.updated_at moves again and log_activity writes one row per
-- student (a restore cannot bring back the old updated_at). Membership rows come back exactly.
--
-- It refuses and changes nothing when: the export count or checksum is not declared, the file
-- holds another number of « student » rows, a student of the export is missing, or is not in
-- the state S1 left (plan_type 'Standard' and no workshop date), which also refuses a second run.
--
--   set ufr.export_rows = '<student rows in the export>';
--   set ufr.export_sha256 = '<64 hex characters, as recorded for the export>';
--   \set export_file 'ufr_premium_students_export.csv'
--   \i supabase/manual/ufr_premium_students_restore.sql
\set ON_ERROR_STOP on
begin;

do $$
begin
  if to_regclass('public.premium_group_memberships') is null or not exists (select 1 from pg_attribute
      where attrelid = 'public.students'::regclass and attname = 'plan_type' and not attisdropped) then
    raise exception 'S1 restore: migration 144 is applied; restore the full dump instead' using errcode = '55000';
  end if;
end $$;

lock table public.students, public.premium_group_memberships in share row exclusive mode;

create temp table ufr_s1_export (
  kind text not null check (kind in ('student', 'membership')),
  id uuid not null,
  student_id uuid not null,
  plan_type text,
  premium_start_date date,
  premium_end_date date,
  updated_at timestamptz not null,
  status text,
  session_type text,
  deleted_at timestamptz,
  premium_group_id uuid,
  start_date date,
  end_date date,
  active boolean,
  created_at timestamptz,
  primary key (kind, id)
) on commit drop;
-- psql does not expand variables inside \copy: the command is built in a variable first.
\set ufr_s1_copy '\\copy ufr_s1_export from ' :'export_file' ' with (format csv, header)'
:ufr_s1_copy

do $$
declare
  n bigint := (select count(*) from ufr_s1_export where kind = 'student');
  m bigint := (select count(*) from ufr_s1_export where kind = 'membership');
  declared text := nullif(btrim(coalesce(current_setting('ufr.export_rows', true), '')), '');
  sha text := nullif(btrim(coalesce(current_setting('ufr.export_sha256', true), '')), '');
  changed bigint; inserted bigint;
begin
  if declared is null or declared !~ '^[0-9]+$' or sha is null or sha !~ '^[0-9a-f]{64}$' then
    raise exception 'S1 restore: declare ufr.export_rows and ufr.export_sha256 of the export' using errcode = '22023';
  end if;
  if declared::bigint <> n or n = 0 then
    raise exception 'S1 restore: the export file holds % student rows, % declared', n, declared using errcode = '55000';
  end if;
  if exists (select 1 from ufr_s1_export e where e.kind = 'membership'
      and not exists (select 1 from ufr_s1_export x where x.kind = 'student' and x.id = e.student_id)) then
    raise exception 'S1 restore: a membership row belongs to no student of the export' using errcode = '55000';
  end if;
  if exists (select 1 from ufr_s1_export e left join public.students s on s.id = e.id where e.kind = 'student'
      and (s.id is null or s.plan_type is distinct from 'Standard' or s.premium_start_date is not null or s.premium_end_date is not null)) then
    raise exception 'S1 restore: a student of the export is missing or not in the state S1 left (already restored?)' using errcode = '55000';
  end if;

  -- 1. Students first: the membership guard reads their formule and dates.
  update public.students s set plan_type = e.plan_type, premium_start_date = e.premium_start_date, premium_end_date = e.premium_end_date
  from ufr_s1_export e where e.kind = 'student' and s.id = e.id;
  get diagnostics changed = row_count;
  if changed <> n then raise exception 'S1 restore: % students restored, % expected', changed, n using errcode = 'XX000'; end if;

  -- 2. Memberships with their ids: the current row (ended by the trigger) is replaced.
  delete from public.premium_group_memberships g using ufr_s1_export e where e.kind = 'membership' and g.id = e.id;
  insert into public.premium_group_memberships(id, created_at, updated_at, premium_group_id, student_id, start_date, end_date, active)
  select e.id, e.created_at, e.updated_at, e.premium_group_id, e.student_id, e.start_date, e.end_date, e.active
  from ufr_s1_export e where e.kind = 'membership';
  get diagnostics inserted = row_count;
  if inserted <> m then raise exception 'S1 restore: % memberships restored, % expected', inserted, m using errcode = 'XX000'; end if;

  -- After-checks: every exported value is back.
  if exists (select 1 from ufr_s1_export e join public.students s on s.id = e.id where e.kind = 'student'
      and (s.plan_type, s.premium_start_date, s.premium_end_date) is distinct from (e.plan_type, e.premium_start_date, e.premium_end_date))
     or exists (select 1 from ufr_s1_export e left join public.premium_group_memberships g on g.id = e.id where e.kind = 'membership'
      and (g.id is null or (g.created_at, g.updated_at, g.premium_group_id, g.student_id, g.start_date, g.end_date, g.active)
        is distinct from (e.created_at, e.updated_at, e.premium_group_id, e.student_id, e.start_date, e.end_date, e.active))) then
    raise exception 'S1 restore: an exported value did not come back' using errcode = 'XX000';
  end if;
  raise notice 'S1 restore: % students and % memberships restored from export %', changed, inserted, sha;
end $$;

commit;
