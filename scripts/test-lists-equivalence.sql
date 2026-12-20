-- Editable lists (migration 149, plan EDL-r2), invariant 1 for the rules: the 148 bodies of the
-- four value helpers, embedded verbatim (their md5 equals the digests the migration's guard
-- pinned), are kept under temporary names and asked every combination next to the new bodies:
-- each programme (system lines, Legacy, an unknown code and none) with each level (every name,
-- CECRL, an unknown name and none). Equal answers are required, except the one difference the
-- plan names: crm_security.valid_enrollment_level for a programme that is not in the list (Legacy,
-- an unknown code, none), where the old body fell through to A1–C2; both of its callers refuse such
-- a programme first, shown by their text order (test-lists-follows.sql calls them). Also: the rules read by
-- year_close_rows (dates or online), guard_course_group (individual), main_group_for (the default)
-- give the 148 answers for every programme. Synthetic, rolled back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create temp table base(fn text primary key, body text, digest text);
insert into base values
  ('valid_session_level', $body$
  select p_session in ('Yearly','Adults','Summer Camp','Communication Junior','Communication Adult',
    'One-to-One','Mise à niveau','Other','Online','Online One-to-One') and (p_level is null or case
    when p_session='Yearly' then p_level='Pre-Child' or p_level ~ '^(Child|Junior) [1-6]$'
    when p_session='Adults' then p_level ~ '^(Beginning|Intermediate) [1-6]$' or p_level ~ '^Advanced [1-5]$'
    else p_level in ('A1','A2','B1','B2','C1','C2') end)
$body$, 'e949fbea55bf6bd364be0ce68eb9e14e'),
  ('valid_enrollment_level', $body$
 select level is null or case session when 'Yearly' then level='Pre-Child' or level~'^(Child|Junior) [1-6]$'
 when 'Adults' then level~'^(Beginning|Intermediate) [1-6]$' or level~'^Advanced [1-5]$'
 else level=any(array['A1','A2','B1','B2','C1','C2']) end
$body$, '4488467e89f8cc480f48bb65f4f7adcd'),
  ('course_dates_required', $body$
  select coalesce(p_session in ('Mise à niveau', 'Adults', 'Summer Camp', 'One-to-One'), false)
$body$, '95770bab5840b853934477c7063a627d'),
  ('category_ages', $body$
  select case category
    when 'Young Learners (6-12)' then int4range(6, 12, '[]')
    when 'Teens (13-17)' then int4range(13, 17, '[]')
    when 'Adults (18+)' then int4range(18, 120, '[]')
    when 'Corporate' then int4range(18, 120, '[]') end
$body$, '5c280911f9b36fdbaf237900d21b268c');
select pg_temp.ok(md5(body) = digest, fn || ': the embedded body is the 148 body') from base;
-- The base bodies under temporary names (same arguments, same language).
do $$ begin
  execute format('create function pg_temp.old_valid_session_level(p_session text, p_level text) returns boolean language sql immutable as %L',
    (select body from base where fn = 'valid_session_level'));
  execute format('create function pg_temp.old_valid_enrollment_level(session text, level text) returns boolean language sql immutable as %L',
    (select body from base where fn = 'valid_enrollment_level'));
  execute format('create function pg_temp.old_course_dates_required(p_session text) returns boolean language sql immutable as %L',
    (select body from base where fn = 'course_dates_required'));
  execute format('create function pg_temp.old_category_ages(category text) returns int4range language sql immutable as %L',
    (select body from base where fn = 'category_ages'));
end $$;
create temp table sessions as select code s from public.programmes union all select 'Bogus' union all select null;
create temp table lvls as select name l from public.levels union all select 'Bogus' union all select 'a1' union all select null;

-- ── 1. valid_session_level: the same truth for every combination ───────────
-- Its value differs in one place only: no programme with a level of A1–C2, where the 148 body
-- answered NULL and the new one false. Every caller tests it with « is not true » or « case when »,
-- for which NULL and false are the same answer (counted below).
select pg_temp.ok(count(*) = 0, 'valid_session_level truth differs for: ' || coalesce(string_agg(coalesce(s, '∅') || ' · ' || coalesce(l, '∅'), ', '), ''))
from sessions, lvls
where coalesce(operational_security.valid_session_level(s, l), false) is distinct from coalesce(pg_temp.old_valid_session_level(s, l), false);
select pg_temp.ok(coalesce(string_agg(distinct (coalesce(s, '∅') || ' · ' || coalesce(l, '∅')) collate "C", ',' order by (coalesce(s, '∅') || ' · ' || coalesce(l, '∅')) collate "C"), '')
    = '∅ · A1,∅ · A2,∅ · B1,∅ · B2,∅ · C1,∅ · C2', 'valid_session_level: NULL becomes false only for no programme with A1–C2')
from sessions, lvls
where operational_security.valid_session_level(s, l) is distinct from pg_temp.old_valid_session_level(s, l);
select pg_temp.ok(regexp_count(prosrc, 'valid_session_level\(')
    = regexp_count(prosrc, 'valid_session_level\([^;]*?\) is not true') + regexp_count(prosrc, 'when operational_security\.valid_session_level\('),
  proname || ': every call reads the answer with « is not true » or « case when »')
from pg_proc where prosrc ~ 'valid_session_level\(' and proname <> 'valid_session_level';
select pg_temp.ok((select count(*) from pg_proc where prosrc ~ 'valid_session_level\(' and proname <> 'valid_session_level') = 5, 'its five callers');
select pg_temp.ok((select count(*) from sessions) = 13 and (select count(*) from lvls) >= 40, 'every combination asked');
\echo PASS valid_session_level: the same truth for every programme and level; its callers read only the truth

-- ── 2. valid_enrollment_level: equal for every programme of the list ────────
select pg_temp.ok(count(*) = 0, 'valid_enrollment_level differs for a listed programme: ' || coalesce(string_agg(s || ' · ' || coalesce(l, '∅'), ', '), ''))
from sessions, lvls
where s in (select code from public.programmes where system_line is distinct from 'history')
  and crm_security.valid_enrollment_level(s, l) is distinct from pg_temp.old_valid_enrollment_level(s, l);
-- The named difference: Legacy, an unknown code and none (the old body's « else » branch).
select pg_temp.ok((select string_agg(distinct coalesce(s, '∅') collate "C", ',' order by coalesce(s, '∅') collate "C") from sessions, lvls
  where crm_security.valid_enrollment_level(s, l) is distinct from pg_temp.old_valid_enrollment_level(s, l)) = 'Bogus,Legacy,∅',
  'valid_enrollment_level differs only for Legacy, an unknown programme and none');
-- Its two callers refuse such a programme before they ask it.
select pg_temp.ok(strpos(prosrc, $q$session is null or session='Legacy' or not exists(select 1 from public.programmes p where p.code=session and p.active)$q$) between 1
    and strpos(prosrc, 'valid_enrollment_level') - 1, 'crm_start_enrollment refuses the programme before the level rule')
from pg_proc where oid = 'public.crm_start_enrollment(uuid,jsonb)'::regprocedure;
select pg_temp.ok(strpos(prosrc, $q$session is null or session in ('Legacy','Other') or not exists (select 1 from public.programmes p where p.code = session and p.active)$q$) between 1
    and strpos(prosrc, 'valid_enrollment_level') - 1, 'crm_reserve_without_payment refuses the programme before the level rule')
from pg_proc where oid = 'public.crm_reserve_without_payment(uuid,jsonb)'::regprocedure;
\echo PASS valid_enrollment_level: equal for every listed programme; the named difference only where both callers refuse first

-- ── 3. The programme rules and the age bands ─────────────────────────────────
select pg_temp.ok(count(*) = 0, 'course_dates_required differs for: ' || coalesce(string_agg(coalesce(s, '∅'), ', '), ''))
from sessions where academic_security.course_dates_required(s) is distinct from pg_temp.old_course_dates_required(s);
select pg_temp.ok(count(*) = 0, 'category_ages differs for: ' || coalesce(string_agg(coalesce(c, '∅'), ', '), ''))
from (select code c from public.age_bands union all select 'Bogus' union all select null) x
where academic_security.category_ages(c) is distinct from pg_temp.old_category_ages(c);
-- year_close_rows: « dates required or online » per programme, as the 148 text (dates list or the two online codes).
select pg_temp.ok(count(*) = 0, 'year close rule differs for: ' || coalesce(string_agg(code, ', '), ''))
from public.programmes
where (academic_security.course_dates_required(code) or code in ('Online', 'Online One-to-One'))
  is distinct from (code in ('Mise à niveau', 'Adults', 'Summer Camp', 'One-to-One') or code in ('Online', 'Online One-to-One'));
-- guard_course_group: individual means One-to-One only; main_group_for: the default is Yearly.
select pg_temp.ok((select string_agg(code, ',') from public.programmes where individual) = 'One-to-One', 'individual: One-to-One only (148: capacity 1 for One-to-One)');
select pg_temp.ok(public.centre_default_programme() = 'Yearly', 'the default programme is Yearly (148: main_group_for and the column defaults)');
select pg_temp.ok((select pg_get_expr(adbin, adrelid) from pg_attrdef where adrelid = 'public.students'::regclass
  and adnum = (select attnum from pg_attribute where attrelid = 'public.students'::regclass and attname = 'session_type')) = 'centre_default_programme()',
  'students.session_type defaults to the default programme');
-- The learner rule's « enfant » band (check_family_selection): the child band is 6–12, as the 148 text.
select pg_temp.ok((select string_agg(code || ':' || min_age || '-' || max_age, ',') from public.age_bands where is_child) = 'Young Learners (6-12):6-12',
  'the « enfant » band is Young Learners, 6 to 12');
\echo PASS course dates, category ages, year close, individual, default and « enfant » band: the 148 answers
\echo PASS test-lists-equivalence.sql
rollback;
