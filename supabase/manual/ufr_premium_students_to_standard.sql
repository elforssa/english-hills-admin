-- MANUAL, SEPARATELY APPROVED PRODUCTION DATA STEP (plan unused-features-removal.md UFR-r1,
-- data step S1 / release step B6). Do not run during rollout. Run only with the owner's
-- explicit approval of this step and of the counted target (expected on 2026-11-28: 1 student),
-- before migration 144, which refuses to start while a student is still on the workshop
-- formule or has a workshop date.
--
-- What it changes: on every student with plan_type = 'Premium' or a non-null
-- premium_start_date / premium_end_date, plan_type becomes 'Standard' and both dates become
-- null. Nothing else is written by this file. Side effects of the existing triggers, expected:
-- updated_at moves, log_activity writes one activity-log row per student, and the 054
-- entitlement trigger ends the student's started workshop memberships (active = false,
-- end_date = today) and deletes the ones that had not started yet.
--
-- Mandatory export first (owner-controlled private storage only, never the repository, a PR,
-- a log or a chat), taken immediately before the run, in the same psql session:
--
--   \copy (select 'student' as kind, s.id, s.id as student_id, s.plan_type, s.premium_start_date, s.premium_end_date, s.updated_at, s.status, s.session_type, s.deleted_at, null::uuid as premium_group_id, null::date as start_date, null::date as end_date, null::boolean as active, null::timestamptz as created_at from public.students s where s.plan_type = 'Premium' or s.premium_start_date is not null or s.premium_end_date is not null union all select 'membership', m.id, m.student_id, null, null, null, m.updated_at, null, null, null, m.premium_group_id, m.start_date, m.end_date, m.active, m.created_at from public.premium_group_memberships m join public.students s on s.id = m.student_id where s.plan_type = 'Premium' or s.premium_start_date is not null or s.premium_end_date is not null order by 1 desc, 2) to 'ufr_premium_students_export.csv' with (format csv, header)
--   \! shasum -a 256 ufr_premium_students_export.csv
--
-- Then declare the number of « student » rows of the export and the file's checksum, and run:
--
--   set ufr.export_rows = '<student rows in the export>';
--   set ufr.export_sha256 = '<64 hex characters>';
--   \i supabase/manual/ufr_premium_students_to_standard.sql
--
-- The step raises and changes nothing when a setting is missing or malformed, when the
-- declared count differs from the current target, or when an after-check fails. When no
-- student is targeted (a second run) it changes zero rows and needs no declaration.
-- Reversible until migration 144: supabase/manual/ufr_premium_students_restore.sql, from the
-- same export file. The release record keeps only counts and the checksum.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if to_regclass('public.premium_group_memberships') is null or not exists (select 1 from pg_attribute
      where attrelid = 'public.students'::regclass and attname = 'plan_type' and not attisdropped) then
    raise exception 'S1: migration 144 is applied; nothing to change' using errcode = '55000';
  end if;
end $$;

-- A save of a learner file or a membership cannot slip between the count and the update.
lock table public.students, public.premium_group_memberships in share row exclusive mode;

create temp table ufr_s1_target on commit drop as
select s.id from public.students s
where s.plan_type = 'Premium' or s.premium_start_date is not null or s.premium_end_date is not null;

do $$
declare
  n bigint := (select count(*) from ufr_s1_target);
  declared text := nullif(btrim(coalesce(current_setting('ufr.export_rows', true), '')), '');
  sha text := nullif(btrim(coalesce(current_setting('ufr.export_sha256', true), '')), '');
  changed bigint;
begin
  if n = 0 then
    raise notice 'S1: 0 students targeted, 0 rows changed';
    return;
  end if;
  if declared is null or declared !~ '^[0-9]+$' then
    raise exception 'S1: ufr.export_rows is missing or not a count (target: % students)', n using errcode = '22023';
  end if;
  if sha is null or sha !~ '^[0-9a-f]{64}$' then
    raise exception 'S1: ufr.export_sha256 is missing or not 64 hex characters' using errcode = '22023';
  end if;
  if declared::bigint <> n then
    raise exception 'S1: the export declares % students, the target is %', declared, n using errcode = '55000';
  end if;

  update public.students s set plan_type = 'Standard', premium_start_date = null, premium_end_date = null
  where s.id in (select id from ufr_s1_target);
  get diagnostics changed = row_count;

  if changed <> n then
    raise exception 'S1: % rows changed, % targeted', changed, n using errcode = 'XX000';
  end if;
  if exists (select 1 from public.students s where s.plan_type = 'Premium'
      or s.premium_start_date is not null or s.premium_end_date is not null) then
    raise exception 'S1: a targeted student is still on the workshop formule' using errcode = 'XX000';
  end if;
  if exists (select 1 from public.premium_group_memberships m where m.active
      and m.student_id in (select id from ufr_s1_target)) then
    raise exception 'S1: an active workshop membership remains' using errcode = 'XX000';
  end if;
  raise notice 'S1: % students changed to Standard, export % (% rows)', changed, sha, declared;
end $$;

commit;
