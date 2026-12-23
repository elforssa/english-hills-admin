-- Online learning pilot (migrations 117, 118, 129 and 130, plans OL-r4 / OL-r6 / ORR-r2): synthetic local fixtures, fully
-- rolled back. Covers the vocabulary, the three triggers, course/pattern/lesson
-- commands, capacity on every assignment path, consent, the join matrix (role x
-- window x status), passes and revocation, the teacher boundary, the staff role
-- matrix, the cross-role denial suite (review of PR #145), the receptionist (096) and
-- CRM (112) paths and anonymous denial.
\set ON_ERROR_STOP on
begin;
alter table public.receipts disable trigger on_receipt_created;

create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$ begin
  if value is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('11700000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid
$$;
-- Act as a stored-role user (or anonymous) through the API role, as PostgREST does.
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', case when i is null then '' else pg_temp.id(i)::text end, true);
  perform set_config('request.jwt.claims', case when i is null then '{"role":"anon"}'
    else json_build_object('sub', pg_temp.id(i), 'role', 'authenticated')::text end, true);
  execute case when i is null then 'set local role anon' else 'set local role authenticated' end;
end $$;
create function pg_temp.owner() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
-- Expects one SQLSTATE and, when given, one exact hint; the statement's effects roll back.
create function pg_temp.fails(statement text, code text, hint text default null) returns void language plpgsql as $$
declare st text; h text; msg text; begin
  begin execute statement;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, h = pg_exception_hint, msg = message_text;
    if st is distinct from code or (hint is not null and nullif(h, '') is distinct from hint) then
      raise exception 'FAIL: expected %/% from %, got %/% (%)', code, hint, statement, st, h, msg;
    end if;
    return;
  end;
  raise exception 'FAIL: expected %/% from %', code, hint, statement;
end $$;
create function pg_temp.rpc(statement text) returns jsonb language plpgsql as $$
declare r jsonb; begin execute 'select (' || statement || ')::jsonb' into r; return r; end $$;
-- Fixture readers run as the owner whatever the acting role.
create function pg_temp.lesson_version(p uuid) returns bigint language sql security definer as $$
  select version from public.online_lessons where id = p $$;
create function pg_temp.course_version(p uuid) returns bigint language sql security definer as $$
  select version from public.online_courses where group_id = p $$;
create function pg_temp.open_to_api(t text) returns void language plpgsql as $$ begin
  execute format('grant select on %s to public', t);
end $$;

-- Users: 1 director, 2 admin, 3 receptionist, 4 teacher A, 5 teacher B (substitute),
-- 6 mixed teacher, 7 parent of two children, 8 adult student, 9 pending,
-- 10 unrelated parent, 11 trial student, 12 guest student, 13 teacher without a row.
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'ol-user-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now()
from generate_series(1, 13) i;
update public.profiles set role = (array['director','admin','receptionist','teacher','teacher','teacher','parent',
  'student','pending','parent','student','student','teacher'])[('x' || right(id::text, 4))::bit(16)::integer]
where id::text like '11700000-%';
select pg_temp.ok((select count(*) from public.profiles where id::text like '11700000-%' and role <> 'pending') = 12, 'fixture roles');

insert into public.teachers(id, full_name, email, contract_type) values
  (pg_temp.id(101), 'Sara Lahlou', 'ol-user-4@example.test', 'Freelance'),
  (pg_temp.id(102), 'Karim Naciri', 'ol-user-5@example.test', 'Freelance'),
  (pg_temp.id(103), 'Mona Fassi', 'ol-user-6@example.test', 'Employé');

insert into public.students(id, full_name, email, parent_email, telephone, date_naissance, status, session_type, niveau_cefr) values
  (pg_temp.id(201), 'Amal Bennani', 'ol-user-8@example.test', null, '0611000201', '1990-01-01', 'Enrolled', 'Online', 'B1'),
  (pg_temp.id(202), 'Amal Berrada', 'l202@example.test', null, '0611000202', '1991-01-01', 'Enrolled', 'Online', 'B1'),
  (pg_temp.id(203), 'Youssef Alaoui', 'l203@example.test', 'l203p@example.test', '0611000203', '1992-01-01', 'Enrolled', 'Online One-to-One', 'B2'),
  (pg_temp.id(204), 'Trial Learner', 'ol-user-11@example.test', null, '0611000204', '1993-01-01', 'Trial', 'Online', 'B1'),
  (pg_temp.id(205), 'Guest Person', 'ol-user-12@example.test', null, '0611000205', '1994-01-01', 'Prospect', 'Online', 'B1'),
  (pg_temp.id(206), 'Lina Tazi', null, 'ol-user-7@example.test', '0611000206', '2016-01-01', 'Enrolled', 'Online', 'A1'),
  (pg_temp.id(207), 'Omar Tazi', null, 'ol-user-7@example.test', '0611000207', '2017-01-01', 'Enrolled', 'Online', 'A1'),
  (pg_temp.id(208), 'Other Child', null, 'ol-user-10@example.test', '0611000208', '2016-02-01', 'Enrolled', 'Online', 'A1'),
  (pg_temp.id(209), 'Inperson Kid', 'p209@example.test', 'p209p@example.test', '0611000209', '2015-01-01', 'Enrolled', 'Yearly', 'Child 1'),
  (pg_temp.id(210), 'Inperson Two', 'p210@example.test', null, '0611000210', '2015-02-01', 'Enrolled', 'Yearly', 'Child 1'),
  (pg_temp.id(222), 'Existing Yearly', 'e222@example.test', null, '0611000222', '2014-02-01', 'Prospect', 'Yearly', 'Child 2');
insert into public.students(id, full_name, email, parent_email, status, session_type, niveau_cefr)
select pg_temp.id(210 + i), 'Seat Learner ' || i, 'seat' || i || '@example.test', 'seat' || i || 'p@example.test',
  'Enrolled', 'Online', 'A2' from generate_series(1, 8) i;
-- Portal readiness (PRF-r2 D3/D4): families reach a learner only through an active
-- link, and teacher accounts are bound to their records; the matching addresses
-- above no longer grant anything by themselves.
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at) values
  (pg_temp.id(201), 'self', pg_temp.id(8), 'ol-user-8@example.test', 'active', now()),
  (pg_temp.id(204), 'self', pg_temp.id(11), 'ol-user-11@example.test', 'active', now()),
  (pg_temp.id(205), 'self', pg_temp.id(12), 'ol-user-12@example.test', 'active', now()),
  (pg_temp.id(206), 'parent', pg_temp.id(7), 'ol-user-7@example.test', 'active', now()),
  (pg_temp.id(207), 'parent', pg_temp.id(7), 'ol-user-7@example.test', 'active', now()),
  (pg_temp.id(208), 'parent', pg_temp.id(10), 'ol-user-10@example.test', 'active', now());
update public.profiles p set linked_teacher_id = t.id from public.teachers t
  where p.id in (pg_temp.id(4), pg_temp.id(5), pg_temp.id(6)) and t.email = p.email;

-- ---------------------------------------------------------------------------
-- D1 vocabulary: the five session_type columns accept both online values and refuse others.
-- Since 149 (EDL-r2) the typed checks are a foreign key to programmes plus « not Legacy »
-- on groups, students and enrollments. The accepted set of each column is evaluated from
-- those constraints and must equal its 148 list; NULL behaves as in 148.
-- ---------------------------------------------------------------------------
do $$
declare
  t text; x text; expr text; ok boolean; fk_ok boolean; got text[]; want text[];
  base text[] := array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One',
    'Online','Online One-to-One','Other','Summer Camp','Yearly'];
  nullable_148 jsonb := '{"groups":true,"students":true,"enrollments":false,"charges":true,"receipts":false}';
begin
  perform pg_temp.ok((select count(*) from public.programmes
    where code in ('Online', 'Online One-to-One') and system_line = 'online') = 2, 'both online lines seeded as online');
  foreach t in array array['groups','students','enrollments','charges','receipts'] loop
    select exists (select 1 from pg_constraint c where c.conname = t || '_session_type_fkey' and c.contype = 'f'
        and c.conrelid = ('public.' || t)::regclass and c.confrelid = 'public.programmes'::regclass
        and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = 'session_type')]
        and c.confkey = array[(select attnum from pg_attribute where attrelid = c.confrelid and attname = 'code')])
      into fk_ok;
    perform pg_temp.ok(fk_ok, t || '_session_type_fkey references programmes(code)');
    perform pg_temp.ok((select attnotnull from pg_attribute where attrelid = ('public.' || t)::regclass
      and attname = 'session_type') = (nullable_148->>t)::boolean, t || '.session_type nullability as in 148');
    got := array[]::text[];
    foreach x in array (select array_agg(code) from public.programmes) || array['Online Plus', null] loop
      ok := x is null or exists (select 1 from public.programmes where code = x);
      for expr in select pg_get_expr(c.conbin, c.conrelid) from pg_constraint c
          where c.conrelid = ('public.' || t)::regclass and c.contype = 'c'
            and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = 'session_type')] loop
        execute format('select coalesce((%s), true) from (select $1::text as session_type) s', expr) into strict fk_ok using x;
        ok := ok and fk_ok;
      end loop;
      if x is null then
        perform pg_temp.ok(ok, t || ' accepts NULL in its constraints, as in 148');
      elsif ok then got := got || x;
      end if;
    end loop;
    want := base || case when t in ('charges', 'receipts') then array['Legacy'] else array[]::text[] end;
    perform pg_temp.ok((select array_agg(v order by v) from unnest(got) v) = (select array_agg(v order by v) from unnest(want) v),
      t || '.session_type accepts exactly its 148 list');
  end loop;
end $$;
-- Writes: both online values pass and an unknown one is refused by the column's own key.
create function pg_temp.accepts(statement text) returns void language plpgsql as $$ begin
  begin execute statement; raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then return;
    when others then raise exception 'FAIL: % refused: %', statement, sqlerrm;
  end;
end $$;
create function pg_temp.refused_by(statement text, constraint_name text) returns void language plpgsql as $$
declare c text; begin
  begin execute statement;
  exception when others then
    get stacked diagnostics c = constraint_name;
    if c is distinct from refused_by.constraint_name then
      raise exception 'FAIL: % refused by %, expected %', statement, c, refused_by.constraint_name;
    end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', statement;
end $$;
do $$ declare v text; begin
  foreach v in array array['Online', 'Online One-to-One', 'Online Plus'] loop
    perform (case when v = 'Online Plus' then pg_temp.refused_by(s, c) else pg_temp.accepts(s) end)
    from (values
      (format($q$insert into public.groups(name, session_type, niveau) values ('Probe', %L, 'B1')$q$, v), 'groups_session_type_fkey'),
      (format($q$insert into public.students(full_name, session_type) values ('Probe', %L)$q$, v), 'students_session_type_fkey'),
      (format($q$update public.students set session_type = %L where id = %L$q$, v, pg_temp.id(201)), 'students_session_type_fkey'),
      (format($q$insert into public.enrollments(student_id, status, session_type, school_year) values (%L, 'Confirmed', %L, '2026/2027')$q$, pg_temp.id(201), v), 'enrollments_session_type_fkey')
    ) w(s, c);
  end loop;
end $$;
select pg_temp.fails($$insert into public.groups(name, session_type, niveau) values ('Bogus', 'Online Plus', 'A1')$$, '23503');
select pg_temp.fails($$insert into public.students(full_name, session_type) values ('Bogus', 'Online Plus')$$, '23503');
select pg_temp.fails($$insert into public.enrollments(student_id, session_type) values ('11700000-0000-4000-8000-0000000000c9', 'Online Plus')$$, '23514');
select pg_temp.ok((select pg_get_constraintdef(oid) from pg_constraint where conname = 'notifications_type_check')
  like '%''general''::text, ''online_lesson_cancelled''::text, ''online_lesson_rescheduled''::text]%', 'notification types appended');

-- ---------------------------------------------------------------------------
-- Groups and courses. D2 triggers.
-- ---------------------------------------------------------------------------
insert into public.groups(id, name, session_type, niveau, teacher_id) values
  (pg_temp.id(304), 'IP Yearly', 'Yearly', 'Child 1', pg_temp.id(103)),
  (pg_temp.id(307), 'Plain Yearly', 'Yearly', 'Child 2', null);
insert into public.groups(id, name, session_type, niveau) values
  (pg_temp.id(301), 'OL Window B1', 'Online', 'B1'),
  (pg_temp.id(302), 'OL Kids A1', 'Online', 'A1'),
  (pg_temp.id(303), 'OL Solo B2', 'Online One-to-One', 'B2'),
  (pg_temp.id(305), 'OL Cap A2', 'Online', 'A2'),
  (pg_temp.id(306), 'OL Pattern B2', 'Online', 'B2'),
  (pg_temp.id(308), 'OL Draft B1', 'Online', 'B1'),
  (pg_temp.id(309), 'OL Closed B1', 'Online', 'B1'),
  (pg_temp.id(310), 'OL CRM B1', 'Online', 'B1'),
  (pg_temp.id(311), 'OL CRM Solo B1', 'Online One-to-One', 'B1'),
  (pg_temp.id(312), 'OL Notices B1', 'Online', 'B1');
-- Batch H (H5): a placement's school year is its group's; these courses run in other years.
update public.groups set annee = case id when pg_temp.id(312) then '2025-2026' when pg_temp.id(308) then '2027-2028'
  else '2028-2029' end where id in (pg_temp.id(312), pg_temp.id(308), pg_temp.id(309));
select pg_temp.fails(format($$insert into public.groups(name, session_type, niveau, teacher_id) values ('T', 'Online', 'B1', %L)$$, pg_temp.id(101)),
  '23514', 'online.teacher_on_course');
select pg_temp.fails(format($$update public.groups set teacher_id = %L where id = %L$$, pg_temp.id(101), pg_temp.id(301)),
  '23514', 'online.teacher_on_course');
select pg_temp.fails(format($$update public.groups set session_type = 'Online' where id = %L$$, pg_temp.id(304)),
  '23514', 'online.teacher_on_course');
select pg_temp.fails(format($$insert into public.online_courses(group_id, teacher_id, audience, term_start, term_end)
  values (%L, %L, 'adult', current_date, current_date + 30)$$, pg_temp.id(307), pg_temp.id(101)), '23514', 'online.group_not_online');

-- Course commands: management only.
select pg_temp.act(3);
select pg_temp.fails(format($$select public.online_save_course(%L, null, '{"teacher_id":"%s","audience":"adult","term_start":"2026-01-01","term_end":"2026-02-01"}')$$,
  pg_temp.id(306), pg_temp.id(101)), '42501', 'online.forbidden');
select pg_temp.act(4);
select pg_temp.fails(format($$select public.online_save_course(%L, null, '{}')$$, pg_temp.id(306)), '42501', 'online.forbidden');
select pg_temp.act(1);
do $$ declare g uuid; r jsonb; begin
  foreach g in array array[pg_temp.id(301), pg_temp.id(302), pg_temp.id(303), pg_temp.id(305), pg_temp.id(306),
    pg_temp.id(308), pg_temp.id(309), pg_temp.id(310), pg_temp.id(311), pg_temp.id(312)] loop
    r := public.online_save_course(g, null, jsonb_build_object('teacher_id', case when g = pg_temp.id(303) then pg_temp.id(103) else pg_temp.id(101) end,
      'audience', case when g = pg_temp.id(302) then 'child' else 'adult' end,
      'capacity', case when g = pg_temp.id(305) then 2 when g = pg_temp.id(301) then 5 else null end,
      'term_start', (now() at time zone public.centre_utc_offset())::date - 7, 'term_end', (now() at time zone public.centre_utc_offset())::date + 70));
    perform pg_temp.ok((r->>'version')::bigint = 1 and r->>'status' = 'draft', 'course created as draft');
  end loop;
end $$;
select pg_temp.ok((select capacity from public.online_courses where group_id = pg_temp.id(303)) = 1, 'one-to-one capacity defaults to 1');
select pg_temp.ok((select capacity from public.online_courses where group_id = pg_temp.id(306)) = 10, 'group capacity defaults to 10');
select pg_temp.fails(format($$select public.online_save_course(%L, null, '{"teacher_id":"%s","audience":"adult","term_start":"2026-01-01","term_end":"2026-02-01"}')$$,
  pg_temp.id(306), pg_temp.id(101)), '23505', 'online.course_exists');
select pg_temp.fails(format($$select public.online_save_course(%L, 1, '{"term_end":"2099-01-01"}')$$, pg_temp.id(306)), '22023', 'online.term_invalid');
select pg_temp.fails(format($$select public.online_save_course(%L, 1, '{"capacity":13}')$$, pg_temp.id(306)), '22023', 'online.invalid_input');
select pg_temp.fails(format($$select public.online_save_course(%L, 7, '{"capacity":8}')$$, pg_temp.id(306)), 'PT409', 'online.stale');
select pg_temp.owner();
-- A group with a course keeps an online programme; online to online is allowed.
select pg_temp.fails(format($$update public.groups set session_type = 'Yearly', niveau = 'Child 1' where id = %L$$, pg_temp.id(308)),
  '23514', 'online.course_type_locked');
update public.groups set session_type = 'Online One-to-One' where id = pg_temp.id(308);
update public.groups set session_type = 'Online' where id = pg_temp.id(308);

-- Activation (RPC level; the route adds the live gate and provider checks).
select pg_temp.act(3);
select pg_temp.fails(format($$select public.online_activate_course(%L, 1, 'fake', 'fake-room-x')$$, pg_temp.id(301)), '42501', 'online.forbidden');
select pg_temp.act(1);
select pg_temp.fails(format($$select public.online_activate_course(%L, 1, 'fake', 'https://rooms.example/x')$$, pg_temp.id(301)), '22023', 'online.room_ref_invalid');
select pg_temp.fails(format($$select public.online_activate_course(%L, 1, 'fake', 'room/x')$$, pg_temp.id(301)), '22023', 'online.room_ref_invalid');
do $$ declare g uuid; begin
  foreach g in array array[pg_temp.id(301), pg_temp.id(302), pg_temp.id(303), pg_temp.id(305), pg_temp.id(306),
    pg_temp.id(309), pg_temp.id(310), pg_temp.id(311), pg_temp.id(312)] loop
    perform public.online_activate_course(g, pg_temp.course_version(g), 'fake', 'fake-room-' || right(g::text, 4));
  end loop;
end $$;
select pg_temp.fails(format($$select public.online_activate_course(%L, %s, 'fake', 'fake-room-again')$$,
  pg_temp.id(301), pg_temp.course_version(pg_temp.id(301))), '23514', 'online.course_not_draft');
select pg_temp.ok((select provider_room_ref from public.online_courses where group_id = pg_temp.id(301)) = 'fake-room-' || right(pg_temp.id(301)::text, 4), 'opaque room reference stored');
select pg_temp.owner();

-- ---------------------------------------------------------------------------
-- Enrolments and window fixtures (inserted as the owner; commands tested below).
-- Window course 301 (open 15, grace 10, host 30). Lessons are placed relative to
-- the fixed transaction time so every window boundary is a separate lesson.
-- ---------------------------------------------------------------------------
insert into public.enrollments(id, student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(401), pg_temp.id(201), pg_temp.id(301), 'Validated', 'Online', '2026/2027', 'B1'),
  (pg_temp.id(402), pg_temp.id(202), pg_temp.id(301), 'Confirmed', 'Online', '2026/2027', 'B1'),
  (pg_temp.id(404), pg_temp.id(206), pg_temp.id(302), 'Validated', 'Online', '2026/2027', 'A1'),
  (pg_temp.id(405), pg_temp.id(207), pg_temp.id(302), 'Validated', 'Online', '2026/2027', 'A1'),
  (pg_temp.id(406), pg_temp.id(203), pg_temp.id(303), 'Validated', 'Online One-to-One', '2026/2027', 'B2'),
  (pg_temp.id(407), pg_temp.id(209), pg_temp.id(304), 'Validated', 'Yearly', '2026/2027', 'Child 1'),
  (pg_temp.id(408), pg_temp.id(210), pg_temp.id(304), 'Validated', 'Yearly', '2026/2027', 'Child 1'),
  (pg_temp.id(409), pg_temp.id(215), pg_temp.id(306), 'Validated', 'Online', '2026/2027', null);
-- EAP (127): the trial enrolment is history (an old row the unchanged join, roster and
-- notice readers must still refuse), seeded under the two-flag exemption.
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(id, student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(403), pg_temp.id(204), pg_temp.id(301), 'Trial', 'Online', '2026/2027', 'B1');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
select pg_temp.ok((select status from public.enrollments where id = pg_temp.id(402)) = 'Validated', 'confirmed with a group becomes validated (072)');
insert into public.online_lessons(id, group_id, starts_at, ends_at, teacher_id, status, cancelled_at, completed_at, is_substitute) values
  (pg_temp.id(501), pg_temp.id(301), now() + interval '14 minutes', now() + interval '74 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(502), pg_temp.id(301), now() + interval '20 minutes', now() + interval '80 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(503), pg_temp.id(301), now() + interval '31 minutes', now() + interval '91 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(504), pg_temp.id(301), now() - interval '69 minutes', now() - interval '9 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(505), pg_temp.id(301), now() - interval '71 minutes', now() - interval '11 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(506), pg_temp.id(301), now() + interval '5 minutes', now() + interval '65 minutes', pg_temp.id(101), 'cancelled', now(), null, false),
  (pg_temp.id(507), pg_temp.id(301), now() - interval '30 minutes', now() + interval '30 minutes', pg_temp.id(101), 'completed', null, now(), false),
  (pg_temp.id(508), pg_temp.id(301), now() + interval '10 minutes', now() + interval '70 minutes', pg_temp.id(102), 'scheduled', null, null, true),
  (pg_temp.id(509), pg_temp.id(312), now() + interval '3 days', now() + interval '3 days 1 hour', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(511), pg_temp.id(302), now() + interval '10 minutes', now() + interval '70 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(512), pg_temp.id(303), now() + interval '10 minutes', now() + interval '70 minutes', pg_temp.id(103), 'scheduled', null, null, false),
  (pg_temp.id(513), pg_temp.id(308), now() + interval '10 minutes', now() + interval '70 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(514), pg_temp.id(309), now() + interval '10 minutes', now() + interval '70 minutes', pg_temp.id(101), 'scheduled', null, null, false),
  (pg_temp.id(515), pg_temp.id(305), now() + interval '2 days', now() + interval '2 days 1 hour', pg_temp.id(101), 'scheduled', null, null, false);
-- One live enrollment per programme and school year (EGC I3, D8 = A): the same
-- learner's other online courses use other school years; seats ignore the year.
insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(201), pg_temp.id(312), 'Validated', 'Online', '2025/2026', 'B1'),
  (pg_temp.id(202), pg_temp.id(312), 'Validated', 'Online', '2025/2026', 'B1'),
  (pg_temp.id(201), pg_temp.id(308), 'Validated', 'Online', '2027/2028', 'B1'),
  (pg_temp.id(201), pg_temp.id(309), 'Validated', 'Online', '2028/2029', 'B1');
-- EAP (127): the trial enrolment is history, seeded under the two-flag exemption.
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(204), pg_temp.id(312), 'Trial', 'Online', '2025/2026', 'B1');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
select pg_temp.act(1);
select public.online_close_course(pg_temp.id(309), pg_temp.course_version(pg_temp.id(309)));
select pg_temp.owner();

-- Display labels: first name + last initial, numbered on collision, mirrored in label.mjs.
select pg_temp.ok(online_security.base_label('  amal   el  idrissi ') = 'Amal I.', 'label whitespace and casing');
select pg_temp.ok(online_security.base_label('Élodie') = 'Élodie', 'single-token label keeps diacritics');
select pg_temp.ok(online_security.base_label(E'Ömer\tÇelik') = 'Ömer Ç.', 'tab separator and diacritic initial');
select pg_temp.ok(online_security.base_label('jean-pierre écrivain') = 'Jean-pierre É.', 'diacritic initial');
select pg_temp.ok(online_security.base_label('') = 'Participant' and online_security.base_label(null) = 'Participant', 'empty label');
select pg_temp.ok(online_security.base_label(repeat('b', 40) || ' z') = 'B' || repeat('b', 29) || ' Z.', 'first token capped at 30');
select pg_temp.ok(online_security.student_label(pg_temp.id(201), pg_temp.id(301)) = 'Amal B.'
  and online_security.student_label(pg_temp.id(202), pg_temp.id(301)) = 'Amal B. 2', 'collision suffix inside one course');

-- ---------------------------------------------------------------------------
-- Join matrix: roles x windows x states (D4, D6, Q4, Q6).
-- ---------------------------------------------------------------------------
create function pg_temp.join_reason(who integer, lesson integer, student integer default null) returns text language plpgsql as $$
declare st text; h text; begin
  perform pg_temp.act(who);
  begin
    perform public.online_issue_join(pg_temp.id(lesson), case when student is null then null else pg_temp.id(student) end);
  exception when others then
    get stacked diagnostics st = returned_sqlstate, h = pg_exception_hint;
    perform pg_temp.owner();
    return coalesce(nullif(h, ''), st);
  end;
  perform pg_temp.owner();
  return 'ok';
end $$;
-- Adult learner (student 8 = learner 201, Validated).
select pg_temp.ok(pg_temp.join_reason(8, 501) = 'ok', 'learner inside the open window');
select pg_temp.ok(pg_temp.join_reason(8, 502) = 'online.window_closed', 'learner before the 15-minute opening');
select pg_temp.ok(pg_temp.join_reason(8, 504) = 'ok', 'learner inside the grace period');
select pg_temp.ok(pg_temp.join_reason(8, 505) = 'online.window_closed', 'learner after the grace period');
select pg_temp.ok(pg_temp.join_reason(8, 506) = 'online.lesson_cancelled', 'cancelled lesson');
select pg_temp.ok(pg_temp.join_reason(8, 507) = 'ok', 'a completed lesson stays joinable inside its window');
select pg_temp.ok(pg_temp.join_reason(8, 513) = 'online.course_inactive', 'draft course');
-- D8 = A (EGC): closing the course ended the learner's seat; seated again after
-- the close, the closed state still refuses the join.
select pg_temp.ok(pg_temp.join_reason(8, 514) = 'online.not_eligible', 'closing the course ended its enrollments');
-- CDC (128, D4): no placement enters a closed course; the stale seat is seeded the way
-- only the Batch D two-flag restore can write it.
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(201), pg_temp.id(309), 'Validated', 'Online', '2028/2029', 'B1');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
select pg_temp.ok(pg_temp.join_reason(8, 514) = 'online.course_inactive', 'closed course');
select pg_temp.ok(pg_temp.join_reason(8, 511) = 'online.not_eligible', 'not seated in that course');
select pg_temp.ok(pg_temp.join_reason(8, 501, 202) = 'online.not_eligible', 'another learner is not visible to this student');
-- Trial enrolment alone does not open the room (Q4); a guest row does.
select pg_temp.ok(pg_temp.join_reason(11, 501) = 'online.not_eligible', 'trial enrolment alone does not qualify');
select pg_temp.ok(pg_temp.join_reason(12, 501) = 'online.not_eligible', 'no seat before the guest row');
-- Host: the lesson's effective teacher, own 30-minute window.
select pg_temp.ok(pg_temp.join_reason(4, 502) = 'ok', 'host inside the 30-minute opening');
select pg_temp.ok(pg_temp.join_reason(4, 503) = 'online.window_closed', 'host before the 30-minute opening');
select pg_temp.ok(pg_temp.join_reason(4, 508) = 'online.not_eligible', 'course teacher is not the host of a substituted lesson');
select pg_temp.ok(pg_temp.join_reason(5, 508) = 'ok', 'substitute hosts the one lesson');
select pg_temp.ok(pg_temp.join_reason(5, 501) = 'online.not_eligible', 'substitute has no other lesson');
select pg_temp.ok(pg_temp.join_reason(6, 501) = 'online.not_eligible', 'other teacher');
select pg_temp.ok(pg_temp.join_reason(13, 501) = 'online.not_eligible', 'teacher role without a teacher row');
-- PRF-r2 (owner decision 2026-10-26, "Fix it inside F"): the online teacher identity is
-- the bound record. With the binding removed, the matching e-mail no longer hosts.
savepoint ol_unbound;
update public.profiles set linked_teacher_id = null where id = pg_temp.id(4);
select pg_temp.ok(pg_temp.join_reason(4, 502) = 'online.not_eligible', 'an unbound teacher account with the record''s e-mail cannot host');
select pg_temp.act(4);
select pg_temp.ok(jsonb_array_length(public.online_list_my_lessons()) = 0, 'an unbound teacher account lists no lesson');
select pg_temp.owner();
rollback to savepoint ol_unbound;
-- Bound to another teacher's record, the account hosts only that teacher's lessons.
savepoint ol_other;
update public.profiles set linked_teacher_id = pg_temp.id(102) where id = pg_temp.id(4);
select pg_temp.ok(pg_temp.join_reason(4, 502) = 'online.not_eligible' and pg_temp.join_reason(4, 508) = 'ok',
  'the bound record, not the e-mail, decides which lessons an account hosts');
rollback to savepoint ol_other;
-- Re-review N5: an archived teacher record hosts nothing, even while still bound.
savepoint ol_archived;
update public.teachers set deleted_at = now() where id = (select linked_teacher_id from public.profiles where id = pg_temp.id(4));
select pg_temp.ok(pg_temp.join_reason(4, 502) = 'online.not_eligible', 'an archived teacher record cannot host');
select pg_temp.act(4);
select pg_temp.ok(jsonb_array_length(public.online_list_my_lessons()) = 0, 'an archived teacher record lists no lesson');
select pg_temp.owner();
rollback to savepoint ol_archived;
-- Observers (Q6): director and admin; never the receptionist.
select pg_temp.ok(pg_temp.join_reason(1, 501) = 'ok' and pg_temp.join_reason(2, 501) = 'ok', 'management observes');
select pg_temp.ok(pg_temp.join_reason(1, 502) = 'online.window_closed', 'observer uses the learner window');
select pg_temp.ok(pg_temp.join_reason(3, 501) = 'online.not_eligible', 'receptionist does not join');
select pg_temp.ok(pg_temp.join_reason(9, 501) = 'online.forbidden', 'pending role');
select pg_temp.act(null);
select pg_temp.fails(format('select public.online_issue_join(%L)', pg_temp.id(501)), '42501');
select pg_temp.owner();

-- Pass content: per person, per lesson, expiring at the end plus grace; no room reference.
select pg_temp.act(8);
do $$ declare r jsonb; t public.online_join_tokens%rowtype; begin
  r := public.online_issue_join(pg_temp.id(501));
  perform pg_temp.ok(not (r ? 'room_ref') and not (r ? 'provider') and r->>'provider_role' = 'participant'
    and r->>'display_label' = 'Amal B.', 'learner pass shape');
  perform pg_temp.owner();
  select * into t from public.online_join_tokens where jti = (r->>'jti')::uuid;
  perform pg_temp.ok(t.expires_at = (select ends_at + interval '10 minutes' from public.online_lessons where id = pg_temp.id(501))
    and t.participant_kind = 'learner' and t.student_id = pg_temp.id(201) and t.profile_id = pg_temp.id(8), 'pass stored and expires at end + grace');
end $$;
select pg_temp.act(4);
select pg_temp.ok((public.online_issue_join(pg_temp.id(502)))->>'provider_role' = 'host'
  and (public.online_issue_join(pg_temp.id(502)))->>'display_label' = 'Sara L.', 'host pass uses the safe teacher label');
select pg_temp.owner();

-- Resolve is service-role only and refuses expired, stale and revoked passes.
select jti as ol_jti from public.online_join_tokens where lesson_id = pg_temp.id(501) and student_id = pg_temp.id(201) limit 1 \gset
select pg_temp.act(8);
select pg_temp.fails(format('select public.online_resolve_join(%L)', :'ol_jti'), '42501');
select pg_temp.owner();
set local role service_role;
select pg_temp.ok((public.online_resolve_join(:'ol_jti'))->>'room_ref' = 'fake-room-' || right(pg_temp.id(301)::text, 4), 'server resolves the opaque room');
reset role;
select jti as ol_old from public.online_join_tokens where lesson_id = pg_temp.id(504) and student_id = pg_temp.id(201) limit 1 \gset
update public.online_join_tokens set issued_at = now() - interval '6 minutes', expires_at = now() + interval '1 minute' where jti = :'ol_old';
set local role service_role;
select pg_temp.fails(format('select public.online_resolve_join(%L)', :'ol_old'), '42501', 'online.pass_invalid');
reset role;
select pg_temp.act(8);
select (public.online_issue_join(pg_temp.id(504)))->>'jti' as ol_expired \gset
select pg_temp.owner();
update public.online_join_tokens set expires_at = now() - interval '1 second', issued_at = now() - interval '1 minute' where jti = :'ol_expired';
set local role service_role;
select pg_temp.fails(format('select public.online_resolve_join(%L)', :'ol_expired'), '42501', 'online.pass_invalid');
reset role;

-- Guests (Q4): an operations command; the guest joins only that lesson.
select pg_temp.act(3);
create temp table ol_guest as select (public.online_add_guest(pg_temp.id(501), pg_temp.id(205), 'trial', 'Essai gratuit'))->>'guest_id' id;
select pg_temp.open_to_api('ol_guest');
select pg_temp.fails(format($$select public.online_add_guest(%L, %L, 'trial')$$, pg_temp.id(501), pg_temp.id(205)), '23505', 'online.guest_exists');
select pg_temp.fails(format($$select public.online_add_guest(%L, %L, 'override')$$, pg_temp.id(501), pg_temp.id(201)), '23514', 'online.already_enrolled');
select pg_temp.fails(format($$select public.online_add_guest(%L, %L, 'visitor')$$, pg_temp.id(501), pg_temp.id(208)), '22023', 'online.invalid_input');
select pg_temp.ok(pg_temp.join_reason(12, 501) = 'ok', 'guest joins the lesson');
select pg_temp.ok(pg_temp.join_reason(12, 502) = 'online.not_eligible', 'guest row covers one lesson only');
-- Removal revokes the open pass, and the join route's re-issue is refused.
select pg_temp.act(3);
select public.online_remove_guest((select id::uuid from ol_guest));
select pg_temp.owner();
select pg_temp.ok((select bool_and(revoked_at is not null and revoke_reason = 'guest_removed') from public.online_join_tokens
  where lesson_id = pg_temp.id(501) and student_id = pg_temp.id(205)), 'guest removal revokes the pass');
select pg_temp.ok(pg_temp.join_reason(12, 501) = 'online.not_eligible', 're-issue refused after removal');
select jti as ol_guest_jti from public.online_join_tokens where lesson_id = pg_temp.id(501) and student_id = pg_temp.id(205) limit 1 \gset
set local role service_role;
select pg_temp.fails(format('select public.online_resolve_join(%L)', :'ol_guest_jti'), '42501', 'online.pass_invalid');
reset role;

-- ---------------------------------------------------------------------------
-- Children and consent (D10, OL-r4 two-children test).
-- ---------------------------------------------------------------------------
select pg_temp.act(3);
select public.online_record_consent(pg_temp.id(206), 'Ligne signée');
select pg_temp.ok((public.online_record_consent(pg_temp.id(206)))->>'created' = 'false', 'consent recording is idempotent');
select pg_temp.ok(pg_temp.join_reason(7, 511) = 'online.student_required', 'a parent names the child');
select pg_temp.ok(pg_temp.join_reason(7, 511, 206) = 'ok', 'child with consent');
select pg_temp.ok(pg_temp.join_reason(7, 511, 207) = 'online.consent_missing', 'child without consent');
select pg_temp.ok(pg_temp.join_reason(10, 511, 206) = 'online.not_eligible', 'another parent');
select pg_temp.act(3);
select public.online_record_consent(pg_temp.id(207));
select pg_temp.ok(pg_temp.join_reason(7, 511, 206) = 'ok' and pg_temp.join_reason(7, 511, 207) = 'ok', 'both children after consent');
select pg_temp.act(3);
select pg_temp.fails(format('select public.online_revoke_consent(%L)', pg_temp.id(207)), '42501', 'online.forbidden');
select pg_temp.act(1);
select pg_temp.ok((public.online_revoke_consent(pg_temp.id(207)))->>'passes_revoked' = '1', 'consent revocation revokes the open pass');
select pg_temp.ok(pg_temp.join_reason(7, 511, 207) = 'online.consent_missing', 'revoked consent closes the room');
-- PRF-r2: a revoked family link refuses new passes at once; the dossier address still matches.
savepoint ol_revoked_link;
update public.family_links set status = 'revoked', revoked_at = now() where student_id = pg_temp.id(206) and profile_id = pg_temp.id(7);
select pg_temp.ok(pg_temp.join_reason(7, 511, 206) = 'online.not_eligible', 'a revoked family link refuses the join');
select pg_temp.act(7);
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_list_lessons_for_my_children()) x
  where x->>'student_id' = pg_temp.id(206)::text) = 0, 'a revoked family link drops the child''s lessons');
select pg_temp.owner();
rollback to savepoint ol_revoked_link;
select pg_temp.act(7);
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_list_lessons_for_my_children())) = 2
  and (select bool_and(not (x ? 'email') and not (x ? 'parent_email') and not (x ? 'telephone'))
       from jsonb_array_elements(public.online_list_lessons_for_my_children()) x), 'parent list: own children, no contact keys');
select pg_temp.fails('select public.online_list_lessons_for_me()', '42501', 'online.forbidden');
select pg_temp.act(8);
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_list_lessons_for_me())) = 9
  and (select bool_and(x->>'student_id' = pg_temp.id(201)::text) from jsonb_array_elements(public.online_list_lessons_for_me()) x),
  'student list: own active-course lessons only');
select pg_temp.owner();

-- ---------------------------------------------------------------------------
-- Teacher boundary (D5, invariant 2, S3).
-- ---------------------------------------------------------------------------
select pg_temp.act(4);
select pg_temp.ok((select count(*) from public.students) = 0, 'online-only teacher reads zero students rows');
select pg_temp.ok((select count(*) from public.enrollments) = 0 and (select count(*) from public.online_courses) = 0
  and (select count(*) from public.online_lessons) = 0 and (select count(*) from public.online_attendance) = 0,
  'online-only teacher reads no enrolment or online table row');
select pg_temp.fails('select count(*) from public.online_join_tokens', '42501');
-- The e-mail recipient check is staff only (PRF-r2 review S3): refused whatever the address.
select pg_temp.fails($$select public.can_message_recipient('l202@example.test')$$, '42501');
select pg_temp.fails($$select public.can_message_recipient('ol-user-7@example.test')$$, '42501');
select pg_temp.ok(not exists (select 1 from public.portal_message_recipients() where recipient_key <> 'office'),
  'no learner or parent message recipient');
select pg_temp.ok((select bool_and(keys = array['attendance_note','attendance_status','display_label','is_guest','niveau_cefr','student_id'])
  and count(*) = 2 from (select array_agg(k order by k) keys from jsonb_array_elements(public.online_get_lesson_roster(pg_temp.id(501))->'roster') r,
  jsonb_object_keys(r) k group by r) x), 'roster rows carry exactly the six projection keys');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_get_lesson_roster(pg_temp.id(501))->'roster')) = 2,
  'roster: Confirmed/Validated learners, no trial enrolment, no removed guest');
select pg_temp.ok(public.online_get_lesson_roster(pg_temp.id(508)) is not null, 'course teacher still sees a substituted lesson');
select pg_temp.ok(public.online_get_lesson_roster(pg_temp.id(509)) is null, 'outside the 24-hour window nothing is returned');
select pg_temp.ok(public.online_get_lesson_roster(pg_temp.id(512)) is null, 'other teacher''s course returns nothing');
select pg_temp.ok(public.online_get_lesson_roster(pg_temp.id(513)) is null, 'draft course returns nothing');
select pg_temp.act(5);
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_list_my_lessons())) = 1, 'substitute lists exactly one lesson');
select pg_temp.ok(public.online_get_lesson_roster(pg_temp.id(508)) is not null and public.online_get_lesson_roster(pg_temp.id(501)) is null,
  'substitute sees exactly one roster');
select pg_temp.ok((select count(*) from public.students) = 0, 'substitute reads zero students rows');
-- Mixed teacher (OL-r4): the class list (PRF-r2 D2) opens exactly the in-person learners.
select pg_temp.act(6);
select pg_temp.ok((select array_agg(distinct student_id order by student_id) from public.portal_teacher_roster())
  = array[pg_temp.id(209), pg_temp.id(210)], 'mixed teacher reads exactly the in-person learners');
select pg_temp.ok((select count(*) from public.students) = 0, 'mixed teacher reads no learner row directly');
select pg_temp.ok((select bool_and(keys = array['attendance_note','attendance_status','display_label','is_guest','niveau_cefr','student_id'])
  and count(*) = 1 from (select array_agg(k order by k) keys from jsonb_array_elements(public.online_get_lesson_roster(pg_temp.id(512))->'roster') r,
  jsonb_object_keys(r) k group by r) x)
  and (public.online_get_lesson_roster(pg_temp.id(512))->'roster'->0->>'display_label') = 'Youssef A.', 'mixed teacher: online projection only');
select pg_temp.ok(not exists (select 1 from public.portal_message_recipients() where recipient_key like '%' || pg_temp.id(203)),
  'mixed teacher cannot message the online learner or parent');
select pg_temp.ok(public.teacher_can_access_student_group(pg_temp.id(209), null), 'in-person teacher messaging scope unchanged');
select pg_temp.fails($$select public.can_message_recipient('p209@example.test')$$, '42501');
-- Teachers write attendance only as the lesson's effective teacher, inside the window.
select pg_temp.act(4);
select pg_temp.fails(format($$select public.online_save_attendance(%L, %s, '[]')$$, pg_temp.id(508), pg_temp.lesson_version(pg_temp.id(508))),
  '42501', 'online.forbidden');
select pg_temp.fails(format($$select public.online_save_attendance(%L, %s, '[]')$$, pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509))),
  '42501', 'online.forbidden');
select pg_temp.fails(format($$select public.online_save_attendance(%L, %s, '[{"student_id":"%s","status":"Présent"}]')$$,
  pg_temp.id(501), pg_temp.lesson_version(pg_temp.id(501)), pg_temp.id(204)), '23514', 'online.not_on_roster');
select pg_temp.ok((public.online_save_attendance(pg_temp.id(501), pg_temp.lesson_version(pg_temp.id(501)),
  jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(201), 'status', 'Présent', 'note', 'Bien'),
    jsonb_build_object('student_id', pg_temp.id(202), 'status', 'Retard')), 'Leçon 4 vue.'))->>'status' = 'scheduled',
  'attendance before the start keeps the lesson scheduled');
select pg_temp.ok((public.online_save_attendance(pg_temp.id(504), pg_temp.lesson_version(pg_temp.id(504)),
  jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(201), 'status', 'Absent')), 'Révisions.'))->>'status' = 'completed',
  'attendance after the start completes the lesson');
select pg_temp.fails(format($$select public.online_save_attendance(%L, 1, '[]')$$, pg_temp.id(501)), 'PT409', 'online.stale');
select pg_temp.ok((public.online_get_lesson_roster(pg_temp.id(501))->'roster') @> jsonb_build_array(jsonb_build_object(
  'student_id', pg_temp.id(201), 'attendance_status', 'Présent', 'attendance_note', 'Bien')), 'roster shows the teacher''s own note');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.attendance where student_id in (pg_temp.id(201), pg_temp.id(202))) = 0, 'in-person attendance untouched');
select pg_temp.ok((select report from public.online_lessons where id = pg_temp.id(504)) = 'Révisions.', 'lesson report stored');

-- ---------------------------------------------------------------------------
-- Room reliability (migration 129, plan ORR-r2, reliability PR): one current pass per
-- lesson and person; an earlier pass is superseded only when a later-issued pass is
-- confirmed from inside the room (B2). No leftover list: the platform never removes a
-- participant (D15, 2026-11-18).
-- ---------------------------------------------------------------------------
savepoint orr;
delete from public.online_join_tokens where lesson_id in (pg_temp.id(501), pg_temp.id(502), pg_temp.id(511));
-- User 14: the child 206's own account (to prove a parent taking the child's place).
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
values (pg_temp.id(14), 'ol-user-14@example.test', 'authenticated', 'authenticated', now(), now(), now());
update public.profiles set role = 'student' where id = pg_temp.id(14);
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at)
values (pg_temp.id(206), 'self', pg_temp.id(14), 'ol-user-14@example.test', 'active', now());
create function pg_temp.issue(who integer, lesson integer, student integer default null) returns uuid language plpgsql as $$
declare r jsonb; begin
  perform pg_temp.act(who);
  r := public.online_issue_join(pg_temp.id(lesson), case when student is null then null else pg_temp.id(student) end);
  perform pg_temp.owner();
  return (r->>'jti')::uuid;
end $$;
create function pg_temp.confirm(who integer, jti uuid) returns jsonb language plpgsql as $$
declare r jsonb; begin perform pg_temp.act(who); r := public.online_confirm_pass(jti); perform pg_temp.owner(); return r; end $$;
create function pg_temp.check_pass(who integer, jti uuid) returns jsonb language plpgsql as $$
declare r jsonb; begin perform pg_temp.act(who); r := public.online_check_pass(jti); perform pg_temp.owner(); return r; end $$;
create function pg_temp.is_current(p uuid) returns boolean language sql security definer as $$
  select superseded_at is null and revoked_at is null from public.online_join_tokens where jti = p $$;

-- Issue: provider recorded from the course; issued_at in the order of issue, even inside
-- one transaction (where now() is constant); the issue supersedes nothing.
select pg_temp.issue(8, 501) as orr_a \gset
select pg_temp.issue(8, 501) as orr_b \gset
select pg_temp.ok((select provider from public.online_join_tokens where jti = :'orr_a') = 'fake', 'the pass records the course''s provider');
select pg_temp.ok((select issued_at from public.online_join_tokens where jti = :'orr_b') > (select issued_at from public.online_join_tokens where jti = :'orr_a'),
  'two issues are ordered by issued_at (clock_timestamp after the lesson lock)');
select pg_temp.ok(pg_temp.is_current(:'orr_a') and pg_temp.is_current(:'orr_b'), 'issuing supersedes nothing');
set local role service_role;
select pg_temp.ok((public.online_resolve_join(:'orr_b'))->>'provider' = 'fake', 'resolve returns the pass''s provider');
reset role;
update public.online_join_tokens set provider = null where jti = :'orr_b';
set local role service_role;
select pg_temp.ok((public.online_resolve_join(:'orr_b'))->>'provider' = 'fake', 'a pass without a provider reads as the course''s');
reset role;

-- The first device confirms: nothing older to supersede.
select pg_temp.ok((pg_temp.confirm(8, :'orr_a'))->>'superseded_others' = '0' and (pg_temp.confirm(8, :'orr_a'))->>'ok' = 'true',
  'the first device confirms and supersedes nothing');
-- Mint fails, old pass stays current: b was issued and never confirmed.
select pg_temp.issue(4, 501) as orr_h1 \gset
select pg_temp.ok((pg_temp.confirm(4, :'orr_h1'))->>'superseded_others' = '0', 'the host confirms');
select pg_temp.ok((pg_temp.check_pass(8, :'orr_a'))->>'superseded' = 'false' and pg_temp.is_current(:'orr_a'),
  'mint fails, old pass stays current: an issued, unconfirmed pass takes nothing');
-- The newer device confirms from inside the room: the older pass is superseded.
select pg_temp.confirm(8, :'orr_b') as orr_b_confirm \gset
select pg_temp.ok((:'orr_b_confirm'::jsonb)->>'superseded_others' = '1'
  and (:'orr_b_confirm'::jsonb)->>'took_over_other_account' = 'false', 'confirming the newer pass supersedes the older one');
select pg_temp.ok(not pg_temp.is_current(:'orr_a') and pg_temp.is_current(:'orr_b'), 'only the newest confirmed pass is current');
select pg_temp.ok((pg_temp.check_pass(8, :'orr_a'))->>'superseded' = 'true' and (pg_temp.check_pass(8, :'orr_a'))->>'revoked' = 'false'
  and (pg_temp.check_pass(8, :'orr_b'))->>'superseded' = 'false', 'check_pass tells the older page');
select pg_temp.ok(pg_temp.check_pass(8, :'orr_b') ?& array['ok', 'reason', 'opens_at', 'closes_at', 'superseded', 'revoked']
  and not (pg_temp.check_pass(8, :'orr_b') ? 'provider'), 'check_pass is the evaluation plus superseded and revoked, provider-neutral');
set local role service_role;
select pg_temp.fails(format('select public.online_resolve_join(%L)', :'orr_a'), '42501', 'online.superseded');
reset role;
-- An older device that confirms late is told so and takes nothing.
select pg_temp.ok((pg_temp.confirm(8, :'orr_a'))->>'superseded' = 'true' and (pg_temp.confirm(8, :'orr_a'))->>'superseded_others' = '0'
  and pg_temp.is_current(:'orr_b'), 'an older pass confirming after a newer one is told superseded and supersedes nothing');
-- Two newer issues: the first confirmed (older of the two) takes b; the newest then takes it.
select pg_temp.issue(8, 501) as orr_c \gset
select pg_temp.issue(8, 501) as orr_d \gset
select pg_temp.ok((pg_temp.confirm(8, :'orr_c'))->>'superseded_others' = '1' and pg_temp.is_current(:'orr_d'), 'confirmation supersedes only earlier-issued passes');
select pg_temp.ok((pg_temp.confirm(8, :'orr_d'))->>'superseded_others' = '1' and not pg_temp.is_current(:'orr_c') and pg_temp.is_current(:'orr_d'),
  'the newest issued pass that reaches the room wins');
-- Capacity unchanged: many passes of one learner hold one seat.
select pg_temp.ok((select count(distinct student_id) from public.online_join_tokens where lesson_id = pg_temp.id(501) and participant_kind = 'learner') = 1
  and pg_temp.join_reason(8, 501) = 'ok', 'several passes of one learner use one seat');
-- Revoked and expired passes take nothing.
select pg_temp.issue(8, 501) as orr_r \gset
update public.online_join_tokens set revoked_at = now(), revoke_reason = 'guest_removed' where jti = :'orr_r';
select pg_temp.ok((pg_temp.confirm(8, :'orr_r'))->>'revoked' = 'true' and (pg_temp.confirm(8, :'orr_r'))->>'superseded_others' = '0'
  and pg_temp.is_current(:'orr_d'), 'a revoked pass supersedes nothing and says revoked');
select pg_temp.issue(8, 501) as orr_x \gset
update public.online_join_tokens set expires_at = now() - interval '1 second', issued_at = now() - interval '1 minute' where jti = :'orr_x';
select pg_temp.ok((pg_temp.confirm(8, :'orr_x'))->>'superseded_others' = '0' and pg_temp.is_current(:'orr_d'), 'an expired pass supersedes nothing');
-- Own pass only, for both reads: another account, an unknown id and staff are refused alike.
select pg_temp.act(7);
select pg_temp.fails(format('select public.online_check_pass(%L)', :'orr_d'), '42501', 'online.forbidden');
select pg_temp.fails(format('select public.online_confirm_pass(%L)', :'orr_d'), '42501', 'online.forbidden');
select pg_temp.act(1);
select pg_temp.fails(format('select public.online_check_pass(%L)', :'orr_d'), '42501', 'online.forbidden');
select pg_temp.fails(format('select public.online_confirm_pass(%L)', :'orr_d'), '42501', 'online.forbidden');
select pg_temp.act(8);
select pg_temp.fails(format('select public.online_check_pass(%L)', gen_random_uuid()), '42501', 'online.forbidden');
select pg_temp.fails(format('select public.online_confirm_pass(%L)', :'orr_h1'), '42501', 'online.forbidden');
select pg_temp.act(9);
select pg_temp.fails(format('select public.online_check_pass(%L)', :'orr_d'), '42501', 'online.forbidden');
select pg_temp.owner();
select pg_temp.ok(pg_temp.is_current(:'orr_d'), 'refused confirmations wrote nothing');

-- Host: the teacher's own double.
select pg_temp.issue(4, 501) as orr_h2 \gset
select pg_temp.ok((pg_temp.confirm(4, :'orr_h2'))->>'superseded_others' = '1' and not pg_temp.is_current(:'orr_h1'), 'the teacher''s new connection supersedes the old host pass');

-- Observers: per signed-in account; a learner's pass is never taken by an observer's.
select pg_temp.issue(1, 501) as orr_o1 \gset
select pg_temp.issue(2, 501) as orr_o2 \gset
select pg_temp.issue(1, 501) as orr_o3 \gset
select pg_temp.ok((pg_temp.confirm(1, :'orr_o3'))->>'superseded_others' = '1' and not pg_temp.is_current(:'orr_o1')
  and pg_temp.is_current(:'orr_o2') and pg_temp.is_current(:'orr_d') and pg_temp.is_current(:'orr_h2'),
  'an observer replaces only the same account''s observer pass');

-- A parent who opens the room for a child replaces the child's own connection (D2).
select pg_temp.issue(14, 511) as orr_k1 \gset
select pg_temp.ok((pg_temp.confirm(14, :'orr_k1'))->>'superseded_others' = '0', 'the child''s own connection');
select pg_temp.issue(7, 511, 206) as orr_k2 \gset
select pg_temp.confirm(7, :'orr_k2') as orr_k2_confirm \gset
select pg_temp.ok((:'orr_k2_confirm'::jsonb)->>'took_over_other_account' = 'true' and (:'orr_k2_confirm'::jsonb)->>'superseded_others' = '1'
  and not pg_temp.is_current(:'orr_k1'), 'a parent''s confirmed pass supersedes the child''s and says it took another account''s place');
select pg_temp.ok((pg_temp.confirm(7, :'orr_k2'))->>'superseded_others' = '0', 'a second confirmation of the same pass takes nothing more');
select pg_temp.ok((pg_temp.check_pass(14, :'orr_k1'))->>'superseded' = 'true', 'the child''s page is told');
select pg_temp.issue(7, 511, 206) as orr_k3 \gset
select pg_temp.ok((pg_temp.confirm(7, :'orr_k3'))->>'took_over_other_account' = 'false', 'replacing one''s own pass is not another account''s place');

-- Catalog: the two functions are authenticated-only security definer; the private
-- helper is executable by no API role; the service role cannot call them; no leftover
-- list exists (D15).
select pg_temp.ok((select bool_and(p.prosecdef and p.proacl::text = '{postgres=X/postgres,authenticated=X/postgres}') from pg_proc p
  where p.oid in ('public.online_check_pass(uuid)'::regprocedure, 'public.online_confirm_pass(uuid)'::regprocedure)),
  'new pass functions: security definer, authenticated only');
select pg_temp.ok((select proacl::text from pg_proc where oid = 'online_security.own_pass_state(uuid)'::regprocedure) = '{postgres=X/postgres}', 'own_pass_state is private');
select pg_temp.ok(to_regprocedure('public.online_list_room_leftovers(uuid)') is null, 'no leftover list function (D15)');
set local role service_role;
select pg_temp.fails(format('select public.online_check_pass(%L)', :'orr_d'), '42501');
select pg_temp.fails(format('select public.online_confirm_pass(%L)', :'orr_d'), '42501');
reset role;
rollback to savepoint orr;

-- ---------------------------------------------------------------------------
-- Session evidence (migration 130, plan ORR-r2 section 3, webhook PR): session events
-- verified against the room reference and idempotent; the 60-second write ceiling;
-- the refusal counter (D16); the status read; the pairing rule of the monthly minutes;
-- the last leave on the staff course read; the 12-month purge. Never attendance.
-- ---------------------------------------------------------------------------
savepoint owe;
create function pg_temp.ts(t text) returns timestamptz language sql immutable as $$ select (t || '+00')::timestamptz $$;
create function pg_temp.room_name(lesson integer, grp integer) returns text language sql as $$
  select 'fake-room-' || right(pg_temp.id(grp)::text, 4) || '.' || pg_temp.id(lesson)::text $$;
create function pg_temp.attendance_snapshot() returns text language sql security definer as $$
  select count(*) || ':' || coalesce(md5(string_agg(to_jsonb(a)::text, '' order by a.id)), '') from public.online_attendance a $$;
select pg_temp.attendance_snapshot() as owe_attendance \gset

-- Session events: service role only; verified against the course's room reference plus
-- the lesson id and the course's provider; idempotent; unknown lessons dropped.
set local role service_role;
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:00'), pg_temp.room_name(501, 301), 'sess-1'))->>'recorded' = 'true',
  'a started event for the lesson''s own session name is recorded');
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:00'), pg_temp.room_name(501, 301), 'sess-1'))->>'recorded' = 'false',
  'a replay of the same event writes nothing (unique lesson, kind, time)');
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'ended', pg_temp.ts('2026-01-10 18:10'), upper(pg_temp.room_name(501, 301)), null))->>'recorded' = 'true',
  'the session name is compared without case (Zoom lowercases it)');
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:20'), pg_temp.room_name(502, 301), null))->>'recorded' = 'false',
  'another lesson''s session name is dropped');
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:20'), pg_temp.room_name(501, 302), null))->>'recorded' = 'false',
  'another course''s room reference is dropped');
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'zoom-video', 'started', pg_temp.ts('2026-01-10 18:20'), pg_temp.room_name(501, 301), null))->>'recorded' = 'false',
  'a provider other than the course''s is dropped');
select pg_temp.ok((public.online_record_session_event(gen_random_uuid(), 'fake', 'started', pg_temp.ts('2026-01-10 18:20'), pg_temp.room_name(501, 301), null))->>'recorded' = 'false',
  'an unknown lesson is dropped');
select pg_temp.fails(format($f$select public.online_record_session_event(%L, 'fake', 'paused', now(), 'x')$f$, pg_temp.id(501)), '22023', 'online.invalid_input');
select pg_temp.fails(format($f$select public.online_record_session_event(%L, 'fake', 'started', now() + interval '6 minutes', 'x')$f$, pg_temp.id(501)), '22023', 'online.invalid_input');
select pg_temp.fails(format($f$select public.online_record_session_event(%L, 'fake', 'started', now(), %L)$f$, pg_temp.id(501), repeat('a', 201)), '22023', 'online.invalid_input');
select pg_temp.fails(format($f$select public.online_record_session_event(%L, 'Fake!', 'started', now(), 'x')$f$, pg_temp.id(501)), '22023', 'online.invalid_input');
reset role;
select pg_temp.ok((select count(*) from public.online_session_events) = 2
  and (select provider from public.online_session_events where kind = 'started') = 'fake'
  and (select provider_session_ref from public.online_session_events where kind = 'started') = 'sess-1', 'exactly the two verified events are stored, with fixed fields');

-- The write ceiling: at most 600 evidence rows received in any 60 seconds, both tables.
savepoint owe_ceiling;
insert into public.online_session_events(lesson_id, provider, kind, at)
select pg_temp.id(502), 'fake', 'started', pg_temp.ts('2025-06-01 00:00') + make_interval(secs => i)
from generate_series(1, 599 - (select (select count(*) from public.online_join_events where received_at > now() - interval '60 seconds')
  + (select count(*) from public.online_session_events where received_at > now() - interval '60 seconds'))::integer) i;
select jti as owe_ceiling_jti from public.online_join_tokens limit 1 \gset
set local role service_role;
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:20'), pg_temp.room_name(501, 301), null))->>'recorded' = 'true',
  'the 600th row in 60 seconds is written');
select pg_temp.fails(format($f$select public.online_record_session_event(%L, 'fake', 'ended', %L, %L)$f$, pg_temp.id(501), pg_temp.ts('2026-01-10 19:30'), pg_temp.room_name(501, 301)),
  '53400', 'online.rate_limited');
select pg_temp.fails(format($f$select public.online_record_join_event(%L, 'joined', %L)$f$, :'owe_ceiling_jti', pg_temp.ts('2026-01-10 18:21')), '53400', 'online.rate_limited');
reset role;
-- Rows received more than 60 seconds ago do not count.
update public.online_session_events set received_at = now() - interval '61 seconds' where lesson_id = pg_temp.id(502);
set local role service_role;
select pg_temp.ok((public.online_record_session_event(pg_temp.id(501), 'fake', 'ended', pg_temp.ts('2026-01-10 19:30'), pg_temp.room_name(501, 301), null))->>'recorded' = 'true',
  'older rows leave the 60-second window');
reset role;
rollback to savepoint owe_ceiling;

-- Refusal counter (D16): one row per deployment and reason, service role only.
set local role service_role;
select public.online_note_webhook_refusal('dpl_test1', 'unavailable');
select public.online_note_webhook_refusal('dpl_test1', 'unavailable');
select public.online_note_webhook_refusal('dpl_test1', 'rate_limited');
select public.online_note_webhook_refusal('dpl_older', 'unavailable');
select pg_temp.fails($f$select public.online_note_webhook_refusal('dpl test', 'unavailable')$f$, '22023', 'online.invalid_input');
select pg_temp.fails($f$select public.online_note_webhook_refusal('dpl_test1', 'forbidden')$f$, '22023', 'online.invalid_input');
reset role;
select pg_temp.ok((select count(*) from public.online_webhook_refusals) = 3
  and (select refused from public.online_webhook_refusals where deployment = 'dpl_test1' and reason = 'unavailable') = 2, 'refusals are counted, one row per deployment and reason');

-- Status read: director and admin only; times and counts for the given deployment.
select pg_temp.act(1);
select pg_temp.ok((public.online_room_status('dpl_test1'))->>'refused_unavailable' = '2' and (public.online_room_status('dpl_test1'))->>'refused_rate_limited' = '1'
  and (public.online_room_status('dpl_test1'))->>'last_event_at' is not null, 'director: refusals of this deployment and the last event time');
select pg_temp.act(2);
select pg_temp.ok((public.online_room_status('dpl_new'))->>'refused_unavailable' = '0' and (public.online_room_status(null))->>'refused_rate_limited' = '0',
  'admin: a new deployment starts at zero');
select pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(public.online_room_status('dpl_test1')) k)
  = array['last_event_at', 'refused_rate_limited', 'refused_unavailable'], 'the status read carries a time and two counts only');
select pg_temp.owner();

-- Pairing rule (section 3, B4, binding correction 5). Lesson 501 of course 301, January 2026 (UTC).
-- Sessions: 18:00–18:10 (an earlier session), 18:20–19:30, and a third 19:40–19:50 (review
-- finding 4: a later end inside pass B's validity, so « first ended after the join » differs from
-- « last ended »).
insert into public.online_session_events(lesson_id, provider, kind, at) values
  (pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 18:20')),
  (pg_temp.id(501), 'fake', 'ended', pg_temp.ts('2026-01-10 19:30')),
  (pg_temp.id(501), 'fake', 'started', pg_temp.ts('2026-01-10 19:40')),
  (pg_temp.id(501), 'fake', 'ended', pg_temp.ts('2026-01-10 19:50'));
insert into public.online_join_tokens(id, jti, lesson_id, participant_kind, profile_id, display_label, issued_at, expires_at) values
  (pg_temp.id(901), pg_temp.id(911), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass A', pg_temp.ts('2026-01-10 17:50'), pg_temp.ts('2026-01-10 20:00')),
  (pg_temp.id(902), pg_temp.id(912), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass B', pg_temp.ts('2026-01-10 17:55'), pg_temp.ts('2026-01-10 20:00')),
  (pg_temp.id(903), pg_temp.id(913), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass C', pg_temp.ts('2026-01-10 18:00'), pg_temp.ts('2026-01-10 19:00')),
  (pg_temp.id(904), pg_temp.id(914), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass D', pg_temp.ts('2026-01-10 18:00'), pg_temp.ts('2026-01-10 20:00')),
  (pg_temp.id(905), pg_temp.id(915), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass E', pg_temp.ts('2026-01-10 18:05'), pg_temp.ts('2026-01-10 20:00')),
  (pg_temp.id(906), pg_temp.id(916), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass F', pg_temp.ts('2026-01-10 18:00'), pg_temp.ts('2026-01-10 20:00')),
  (pg_temp.id(907), pg_temp.id(917), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass G', pg_temp.ts('2026-01-31 23:30'), pg_temp.ts('2026-02-01 01:00')),
  (pg_temp.id(908), pg_temp.id(918), pg_temp.id(501), 'observer', pg_temp.id(1), 'Pass H', pg_temp.ts('2026-01-10 18:30'), pg_temp.ts('2026-01-10 20:00'));
insert into public.online_join_events(token_id, kind, at) values
  -- A: joined then left → 40 exact.
  (pg_temp.id(901), 'joined', pg_temp.ts('2026-01-10 18:21')), (pg_temp.id(901), 'left', pg_temp.ts('2026-01-10 19:01')),
  -- B: joined, no leave → ends at the first ended AFTER the join (19:30; not the earlier 18:10, not the
  -- later 19:50 before the pass expires at 20:00) → 60 estimated (80 if the last ended were taken).
  (pg_temp.id(902), 'joined', pg_temp.ts('2026-01-10 18:30')),
  -- C: joined, no leave, the pass expires first (19:00) → 20 estimated.
  (pg_temp.id(903), 'joined', pg_temp.ts('2026-01-10 18:40')),
  -- D: a second join closes the first (10 estimated), then joined → left (15 exact).
  (pg_temp.id(904), 'joined', pg_temp.ts('2026-01-10 18:25')), (pg_temp.id(904), 'joined', pg_temp.ts('2026-01-10 18:35')),
  (pg_temp.id(904), 'left', pg_temp.ts('2026-01-10 18:50')),
  -- E: leave without join → starts at the later of the issue (18:05) and the last started BEFORE the leave (18:20; not 19:40) → 25 estimated.
  (pg_temp.id(905), 'left', pg_temp.ts('2026-01-10 18:45')),
  -- F: joined → left (10 exact), then a second left with nothing open is ignored.
  (pg_temp.id(906), 'joined', pg_temp.ts('2026-01-10 18:22')), (pg_temp.id(906), 'left', pg_temp.ts('2026-01-10 18:32')),
  (pg_temp.id(906), 'left', pg_temp.ts('2026-01-10 18:42')),
  -- G: across the month end → 20 exact in January, 20 in February.
  (pg_temp.id(907), 'joined', pg_temp.ts('2026-01-31 23:40')), (pg_temp.id(907), 'left', pg_temp.ts('2026-02-01 00:20')),
  -- H: leave without join, issued after the last started → starts at the issue (18:30) → 15 estimated.
  (pg_temp.id(908), 'left', pg_temp.ts('2026-01-10 18:45'));
select pg_temp.act(1);
select public.online_usage_month('2026-01-17') as owe_jan \gset
select public.online_usage_month('2026-02-01') as owe_feb \gset
select pg_temp.owner();
select pg_temp.ok((:'owe_jan'::jsonb)->>'month' = '2026-01' and (:'owe_jan'::jsonb)->>'time_zone' = 'UTC'
  and jsonb_array_length((:'owe_jan'::jsonb)->'courses') = 1 and (:'owe_jan'::jsonb)->'courses'->0->>'group_id' = pg_temp.id(301)::text,
  'January: one course, month and time zone stated');
select pg_temp.ok(((:'owe_jan'::jsonb)->'courses'->0->>'minutes')::numeric = 215 and ((:'owe_jan'::jsonb)->'courses'->0->>'estimated_minutes')::numeric = 130
  and ((:'owe_jan'::jsonb)->'courses'->0->>'passes')::integer = 8 and ((:'owe_jan'::jsonb)->'courses'->0->>'intervals')::integer = 9
  and ((:'owe_jan'::jsonb)->'courses'->0->>'estimated_intervals')::integer = 5,
  'pairing rule: exact 40 + 15 + 10 + 20 = 85, estimated 60 + 20 + 10 + 25 + 15 = 130, nine intervals, five estimated, eight passes');
select pg_temp.ok(((:'owe_jan'::jsonb)->'totals'->>'minutes')::numeric = 215 and ((:'owe_jan'::jsonb)->'totals'->>'estimated_minutes')::numeric = 130,
  'January totals');
select pg_temp.ok(((:'owe_feb'::jsonb)->'courses'->0->>'minutes')::numeric = 20 and ((:'owe_feb'::jsonb)->'courses'->0->>'estimated_minutes')::numeric = 0
  and ((:'owe_feb'::jsonb)->'courses'->0->>'passes')::integer = 1, 'February: only the clipped part of G');
select pg_temp.ok((:'owe_jan'::jsonb)::text not like '%Pass %' and (:'owe_jan'::jsonb)::text not like '%fake-room-%'
  and not ((:'owe_jan'::jsonb)->'courses'->0 ? 'student_id'), 'the minutes carry no pass label, learner or room reference');
-- The read time closes a join still open: a pass connected now in the current month.
insert into public.online_join_tokens(id, jti, lesson_id, participant_kind, profile_id, display_label, issued_at, expires_at) values
  (pg_temp.id(909), pg_temp.id(919), pg_temp.id(502), 'observer', pg_temp.id(1), 'Pass now', now() - interval '7 minutes', now() + interval '1 hour');
insert into public.online_join_events(token_id, kind, at) values (pg_temp.id(909), 'joined', now() - interval '6 minutes');
select pg_temp.act(2);
select pg_temp.ok((select (c->>'minutes')::numeric = round(extract(epoch from now() - greatest(now() - interval '6 minutes',
    date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')) / 60.0, 1) and (c->>'estimated_intervals')::integer = 1
  from jsonb_array_elements((public.online_usage_month((now() at time zone 'UTC')::date))->'courses') c where c->>'group_id' = pg_temp.id(301)::text),
  'a join still open ends at the time of the read, estimated');
select pg_temp.fails('select public.online_usage_month(null)', '22023', 'online.invalid_input');
select pg_temp.owner();

-- Staff course read: first join and last leave per learner; evidence never writes attendance.
insert into public.online_join_tokens(id, jti, lesson_id, participant_kind, student_id, profile_id, display_label, issued_at, expires_at) values
  (pg_temp.id(921), pg_temp.id(931), pg_temp.id(507), 'learner', pg_temp.id(201), pg_temp.id(8), 'Amal B.', now() - interval '35 minutes', now() + interval '40 minutes');
set local role service_role;
select public.online_record_join_event(pg_temp.id(931), 'joined', now() - interval '28 minutes');
select public.online_record_join_event(pg_temp.id(931), 'left', now() - interval '20 minutes');
select public.online_record_join_event(pg_temp.id(931), 'joined', now() - interval '18 minutes');
select public.online_record_join_event(pg_temp.id(931), 'left', now() - interval '2 minutes');
select pg_temp.ok((public.online_record_join_event(pg_temp.id(931), 'left', now() - interval '2 minutes'))->>'recorded' = 'false', 'a join-event replay writes nothing');
reset role;
select pg_temp.act(3);
select pg_temp.ok((select (r->>'joined_at')::timestamptz = now() - interval '28 minutes' and (r->>'left_at')::timestamptz = now() - interval '2 minutes'
  from jsonb_array_elements((public.online_get_course(pg_temp.id(301), pg_temp.id(507)))->'lesson'->'attendance') r where r->>'student_id' = pg_temp.id(201)::text),
  'the staff course read shows the first join and the last leave');
select pg_temp.ok((select bool_and(r ? 'left_at') from jsonb_array_elements((public.online_get_course(pg_temp.id(301), pg_temp.id(507)))->'lesson'->'attendance') r),
  'every learner row carries left_at');
select pg_temp.owner();
select pg_temp.ok(pg_temp.attendance_snapshot() = :'owe_attendance', 'no evidence written here touched attendance (D7, invariant 1)');

-- Retention (D13): exactly the rows older than 12 months are deleted, owner only.
insert into public.online_session_events(lesson_id, provider, kind, at) values
  (pg_temp.id(502), 'fake', 'started', now() - interval '13 months'), (pg_temp.id(502), 'fake', 'ended', now() - interval '11 months');
insert into public.online_join_events(token_id, kind, at) values
  (pg_temp.id(909), 'joined', now() - interval '13 months'), (pg_temp.id(909), 'left', now() - interval '12 months' + interval '1 day');
insert into public.online_webhook_refusals(deployment, reason, first_at, last_at) values ('dpl_ancient', 'unavailable', now() - interval '14 months', now() - interval '13 months');
select (select count(*) from public.online_join_events where at < now() - interval '12 months') as owe_old_j,
  (select count(*) from public.online_session_events where at < now() - interval '12 months') as owe_old_s,
  (select count(*) from public.online_join_events) as owe_all_j, (select count(*) from public.online_session_events) as owe_all_s,
  (select count(*) from public.online_webhook_refusals) as owe_all_r \gset
select pg_temp.act(1);
select pg_temp.fails('select public.online_purge_session_evidence()', '42501');
set local role service_role;
select pg_temp.fails('select public.online_purge_session_evidence()', '42501');
reset role;
select pg_temp.owner();
select public.online_purge_session_evidence() as owe_purge \gset
select pg_temp.ok((:'owe_purge'::jsonb)->>'join_events' = :'owe_old_j' and (:'owe_purge'::jsonb)->>'session_events' = :'owe_old_s'
  and (:'owe_purge'::jsonb)->>'refusals' = '1' and :'owe_old_j'::integer >= 1 and :'owe_old_s'::integer >= 1, 'the purge returns its counts');
select pg_temp.ok((select count(*) from public.online_join_events) = :'owe_all_j'::integer - :'owe_old_j'::integer
  and (select count(*) from public.online_session_events) = :'owe_all_s'::integer - :'owe_old_s'::integer
  and not exists (select 1 from public.online_join_events where at < now() - interval '12 months')
  and not exists (select 1 from public.online_session_events where at < now() - interval '12 months')
  and exists (select 1 from public.online_session_events where at = now() - interval '11 months')
  and exists (select 1 from public.online_join_events where at = now() - interval '12 months' + interval '1 day')
  and (select count(*) from public.online_webhook_refusals) = :'owe_all_r'::integer - 1,
  'the purge deletes exactly the rows older than 12 months');
select pg_temp.ok(pg_temp.attendance_snapshot() = :'owe_attendance' and (select count(*) from public.online_join_tokens where id = pg_temp.id(909)) = 1,
  'the purge touches neither passes nor attendance');

-- Catalog: the two tables have row security and no API grant; the writers are service
-- role only, the reads authenticated only, the purge and the helper no API role; the job.
select pg_temp.ok((select bool_and(c.relrowsecurity and (c.relacl is null or c.relacl::text = '{postgres=arwdDxtm/postgres}')) from pg_class c
  where c.oid in ('public.online_session_events'::regclass, 'public.online_webhook_refusals'::regclass)), 'new tables: row security on, no API grant');
select pg_temp.ok((select bool_and(p.prosecdef and p.proacl::text = '{postgres=X/postgres,service_role=X/postgres}') from pg_proc p
  where p.oid in ('public.online_record_session_event(uuid,text,text,timestamptz,text,text)'::regprocedure, 'public.online_note_webhook_refusal(text,text)'::regprocedure)),
  'evidence writers: security definer, service role only');
select pg_temp.ok((select bool_and(p.prosecdef and p.proacl::text = '{postgres=X/postgres,authenticated=X/postgres}') from pg_proc p
  where p.oid in ('public.online_usage_month(date)'::regprocedure, 'public.online_room_status(text)'::regprocedure)), 'director reads: security definer, authenticated only');
select pg_temp.ok((select proacl::text from pg_proc where oid = 'public.online_purge_session_evidence()'::regprocedure) = '{postgres=X/postgres}'
  and (select proacl::text from pg_proc where oid = 'online_security.evidence_ceiling_reached()'::regprocedure) = '{postgres=X/postgres}',
  'the purge and the ceiling helper: no API role');
select pg_temp.ok(to_regnamespace('cron') is null or exists (select 1 from cron.job where jobname = 'online-evidence-purge'
  and schedule = '17 3 1 * *' and command = 'select public.online_purge_session_evidence()' and active), 'the monthly purge job is scheduled');
rollback to savepoint owe;

-- ---------------------------------------------------------------------------
-- Staff role matrix (OL-r4): receptionist denials write nothing; operations succeed.
-- ---------------------------------------------------------------------------
create temp table ol_snapshot as select
  (select md5(string_agg(to_jsonb(p)::text, '' order by p.id)) from public.online_lesson_patterns p) patterns,
  (select md5(string_agg(to_jsonb(l)::text, '' order by l.id)) from public.online_lessons l) lessons,
  (select md5(string_agg(to_jsonb(c)::text, '' order by c.group_id)) from public.online_courses c) courses,
  (select md5(string_agg(to_jsonb(c)::text, '' order by c.id)) from public.online_consents c) consents;
select pg_temp.open_to_api('ol_snapshot');
select pg_temp.act(3);
select pg_temp.fails(format($$select public.online_save_pattern(%L, '[{"weekday":1,"start_time":"18:00"}]', null, %s)$$,
  pg_temp.id(306), pg_temp.course_version(pg_temp.id(306))), '42501', 'online.forbidden');
select pg_temp.fails(format($$select public.online_set_lesson_teacher(%L, %s, %L)$$, pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509)), pg_temp.id(102)),
  '42501', 'online.forbidden');
select pg_temp.fails(format($$select public.online_activate_course(%L, %s, 'fake', 'fake-room-r')$$, pg_temp.id(308), pg_temp.course_version(pg_temp.id(308))),
  '42501', 'online.forbidden');
select pg_temp.fails(format('select public.online_revoke_consent(%L)', pg_temp.id(206)), '42501', 'online.forbidden');
select pg_temp.fails(format($$select public.online_close_course(%L, %s)$$, pg_temp.id(301), pg_temp.course_version(pg_temp.id(301))), '42501', 'online.forbidden');
select pg_temp.fails('select public.online_teacher_lesson_counts(current_date)', '42501', 'online.forbidden');
select pg_temp.fails('select public.online_usage_month(current_date)', '42501', 'online.forbidden');
select pg_temp.fails($f$select public.online_room_status('dpl_x')$f$, '42501', 'online.forbidden');
select pg_temp.owner();
select pg_temp.ok((select patterns from ol_snapshot) is not distinct from (select md5(string_agg(to_jsonb(p)::text, '' order by p.id)) from public.online_lesson_patterns p)
  and (select lessons from ol_snapshot) = (select md5(string_agg(to_jsonb(l)::text, '' order by l.id)) from public.online_lessons l)
  and (select courses from ol_snapshot) = (select md5(string_agg(to_jsonb(c)::text, '' order by c.group_id)) from public.online_courses c)
  and (select consents from ol_snapshot) = (select md5(string_agg(to_jsonb(c)::text, '' order by c.id)) from public.online_consents c),
  'receptionist denials wrote nothing');
select pg_temp.act(3);
select pg_temp.ok((public.online_save_attendance(pg_temp.id(507), pg_temp.lesson_version(pg_temp.id(507)),
  jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(202), 'status', 'Justifié')))) ? 'version', 'receptionist records attendance');
select pg_temp.ok((public.online_update_lesson(pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509)),
  jsonb_build_object('start_time', to_char((now() + interval '3 days 2 hours') at time zone public.centre_utc_offset(), 'HH24:MI')), 'this')) ? 'version',
  'receptionist moves one lesson');
select pg_temp.fails(format($$select public.online_update_lesson(%L, %s, '{"minutes":60}', 'following')$$, pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509))),
  '42501', 'online.forbidden');
select pg_temp.ok((select count(*) from public.online_lessons where id = pg_temp.id(509) and detached) = 1, 'moved lesson is detached');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.notifications where type = 'online_lesson_rescheduled'
  and recipient_email in ('ol-user-8@example.test', 'l202@example.test')) = 2
  and (select bool_and(message like 'Le cours en ligne « OL Notices B1 » du % est déplacé au %.') from public.notifications
    where type = 'online_lesson_rescheduled'), 'rescheduled notices for every seated learner, in French');
select pg_temp.ok(not exists (select 1 from public.notifications where type like 'online_%' and recipient_email = 'ol-user-11@example.test'),
  'trial enrolment receives no lesson notice');
select pg_temp.act(3);
select public.online_add_guest(pg_temp.id(509), pg_temp.id(205), 'override');
select pg_temp.ok((public.online_cancel_lesson(pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509)), 'Enseignante malade', 'this'))->>'cancelled' = '1',
  'receptionist cancels one lesson');
select pg_temp.fails(format($$select public.online_cancel_lesson(%L, %s, 'x', 'this')$$, pg_temp.id(509), pg_temp.lesson_version(pg_temp.id(509))),
  '23514', 'online.lesson_cancelled');
select pg_temp.fails(format($$select public.online_cancel_lesson(%L, %s, '  ', 'this')$$, pg_temp.id(501), pg_temp.lesson_version(pg_temp.id(501))),
  '22023', 'online.invalid_input');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.notifications where type = 'online_lesson_cancelled') = 3
  and (select bool_and(message like '% est annulé. Motif : Enseignante malade.') from public.notifications where type = 'online_lesson_cancelled'),
  'cancellation notices include the guest');

-- Cancelling revokes every open pass; the route cannot re-issue.
select pg_temp.act(8);
select public.online_issue_join(pg_temp.id(501));
select pg_temp.act(1);
select public.online_cancel_lesson(pg_temp.id(501), pg_temp.lesson_version(pg_temp.id(501)), 'Coupure', 'this');
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from public.online_join_tokens where lesson_id = pg_temp.id(501) and revoked_at is null), 'cancel revokes open passes');
select pg_temp.ok(pg_temp.join_reason(8, 501) = 'online.lesson_cancelled', 'no re-issue after cancellation');
-- Course close revokes every open pass of the course.
select pg_temp.act(8);
select public.online_issue_join(pg_temp.id(507));
select pg_temp.act(1);
select pg_temp.ok((select r ? 'revoked' and not (r ? 'room_ref') and not (r ? 'provider') and r::text not like '%fake-room-%'
  from public.online_close_course(pg_temp.id(301), pg_temp.course_version(pg_temp.id(301))) r), 'close returns no room reference or provider (N1, 118)');
select pg_temp.fails(format('select public.online_resolve_room(%L)', pg_temp.id(301)), '42501');
set local role service_role;
select pg_temp.ok((public.online_resolve_room(pg_temp.id(301)))->>'room_ref' = 'fake-room-' || right(pg_temp.id(301)::text, 4)
  and (public.online_resolve_room(pg_temp.id(301)))->>'provider' = 'fake' and (public.online_resolve_room(pg_temp.id(301)))->>'status' = 'closed',
  'the service role resolves the closed course''s room for the route');
select pg_temp.fails(format('select public.online_resolve_room(%L)', pg_temp.id(304)), '22023', 'online.not_found');
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from public.online_join_tokens t join public.online_lessons l on l.id = t.lesson_id
  where l.group_id = pg_temp.id(301) and t.revoked_at is null and t.expires_at > now()), 'course close revokes open passes');
-- D8 = A (EGC): the close ended the course's enrollments (learners left with
-- nothing active become Alumni); seated again, the closed state still refuses.
select pg_temp.ok(not exists (select 1 from public.enrollments where group_id = pg_temp.id(301))
  and (select count(*) from public.enrollments where ended_group_id = pg_temp.id(301) and status = 'Ended'
    and end_reason = 'Cours en ligne clôturé') = 3, 'course close ends its enrollments');
select pg_temp.ok(pg_temp.join_reason(8, 507) = 'online.not_eligible', 'no seat after close');
-- CDC (128, D4, Q9): a placement into a closed online course is refused; the stale seat
-- is seeded the way only the Batch D two-flag restore can write it.
select pg_temp.fails(format($$insert into public.enrollments(student_id, group_id, status, session_type, school_year, level)
  values (%L, %L, 'Validated', 'Online', '2026/2027', 'B1')$$, pg_temp.id(201), pg_temp.id(301)), '23514', 'course.closed');
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(201), pg_temp.id(301), 'Validated', 'Online', '2026/2027', 'B1');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
select pg_temp.ok(pg_temp.join_reason(8, 507) = 'online.course_inactive', 'no re-issue after close');

-- ---------------------------------------------------------------------------
-- Pattern → lessons, this-only / following edits, overlap, stale (D3).
-- ---------------------------------------------------------------------------
create temp table ol_dates as select (now() at time zone public.centre_utc_offset())::date + 1 as from_date,
  (select term_end from public.online_courses where group_id = pg_temp.id(306)) as term_end;
select pg_temp.open_to_api('ol_dates');
select pg_temp.act(1);
select pg_temp.fails(format($$select public.online_save_pattern(%L, '[{"weekday":8,"start_time":"18:00"}]', null, %s)$$,
  pg_temp.id(306), pg_temp.course_version(pg_temp.id(306))), '22023', 'online.pattern_invalid');
select pg_temp.fails(format($$select public.online_save_pattern(%L, '[{"weekday":1,"start_time":"18:00"},{"weekday":1,"start_time":"18:00"}]', null, %s)$$,
  pg_temp.id(306), pg_temp.course_version(pg_temp.id(306))), '22023', 'online.pattern_invalid');
select pg_temp.fails(format($$select public.online_save_pattern(%L, '[{"weekday":1,"start_time":"18:00"},{"weekday":1,"start_time":"19:00"}]', null, %s)$$,
  pg_temp.id(306), pg_temp.course_version(pg_temp.id(306))), '23514', 'online.lesson_overlap');
select public.online_save_pattern(pg_temp.id(306), '[{"weekday":1,"start_time":"18:00","minutes":90},{"weekday":3,"start_time":"18:00"}]',
  (select from_date from ol_dates), pg_temp.course_version(pg_temp.id(306)));
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.online_lessons where group_id = pg_temp.id(306)) =
  (select count(*) from generate_series((select from_date from ol_dates), (select term_end from ol_dates), interval '1 day') d
   where extract(dow from d) in (1, 3)), 'one lesson per Monday and Wednesday of the term');
select pg_temp.ok((select bool_and(to_char(starts_at at time zone public.centre_utc_offset(), 'HH24:MI') = '18:00'
  and ends_at - starts_at = interval '90 minutes' and teacher_id = pg_temp.id(101) and status = 'scheduled')
  from public.online_lessons where group_id = pg_temp.id(306)), '18:00 Casablanca, 90 minutes, course teacher');
select pg_temp.ok((select jours = 'Lun, Mer' and horaire = '18:00–19:30' from public.groups where id = pg_temp.id(306)), 'derived group schedule text');
create temp table ol_first as select array_agg(id order by starts_at) ids from public.online_lessons where group_id = pg_temp.id(306);
select pg_temp.act(1);
select pg_temp.ok((public.online_save_pattern(pg_temp.id(306), '[{"weekday":1,"start_time":"18:00","minutes":90},{"weekday":3,"start_time":"18:00"}]',
  (select from_date from ol_dates), pg_temp.course_version(pg_temp.id(306))))->>'created' = '0', 'pattern save is idempotent');
select pg_temp.owner();
select pg_temp.ok((select ids from ol_first) = (select array_agg(id order by starts_at) from public.online_lessons where group_id = pg_temp.id(306)),
  'same lesson identities after a repeated save');
-- Following: the second Monday moves to Tuesday 17:00 from its date on; Wednesdays keep their rows.
create temp table ol_mon as select l.id, l.starts_at from public.online_lessons l join public.online_lesson_patterns p on p.id = l.pattern_id
  where l.group_id = pg_temp.id(306) and p.weekday = 1 order by l.starts_at offset 1 limit 1;
create temp table ol_wed as select array_agg(l.id order by l.starts_at) ids from public.online_lessons l join public.online_lesson_patterns p on p.id = l.pattern_id
  where l.group_id = pg_temp.id(306) and p.weekday = 3;
select pg_temp.open_to_api('ol_mon'); select pg_temp.open_to_api('ol_wed');
select pg_temp.act(1);
select public.online_update_lesson((select id from ol_mon), pg_temp.lesson_version((select id from ol_mon)),
  jsonb_build_object('date', ((select starts_at from ol_mon) at time zone public.centre_utc_offset())::date + 1, 'start_time', '17:00'), 'following');
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from public.online_lessons where group_id = pg_temp.id(306) and starts_at >= (select starts_at from ol_mon)
  and extract(dow from starts_at at time zone public.centre_utc_offset()) = 1), 'no Monday lesson from that date on');
select pg_temp.ok(exists (select 1 from public.online_lessons where group_id = pg_temp.id(306) and starts_at > (select starts_at from ol_mon)
  and extract(dow from starts_at at time zone public.centre_utc_offset()) = 2
  and to_char(starts_at at time zone public.centre_utc_offset(), 'HH24:MI') = '17:00'), 'Tuesday 17:00 lessons generated');
select pg_temp.ok((select count(*) from public.online_lessons where group_id = pg_temp.id(306) and starts_at < (select starts_at from ol_mon)
  and extract(dow from starts_at at time zone public.centre_utc_offset()) = 1) = 1, 'the earlier Monday is kept');
select pg_temp.ok((select ids from ol_wed) <@ (select array_agg(id) from public.online_lessons where group_id = pg_temp.id(306)), 'Wednesday lessons untouched');
select pg_temp.ok((select jours from public.groups where id = pg_temp.id(306)) = 'Lun, Mar, Mer', 'derived text follows the patterns');
select pg_temp.ok((select count(*) from public.notifications where type = 'online_lesson_rescheduled' and recipient_email in ('seat5@example.test', 'seat5p@example.test')) = 2,
  'pattern move notifies learner and parent once');
-- This-only edit next to another lesson is refused (gap shorter than grace + opening).
create temp table ol_wed1 as select id, starts_at from public.online_lessons where id = (select ids[1] from ol_wed);
create temp table ol_following as select count(*) n from public.online_lessons where group_id = pg_temp.id(306) and status = 'scheduled'
  and starts_at >= (select starts_at from public.online_lessons where id = (select ids[3] from ol_wed));
select pg_temp.open_to_api('ol_wed1'); select pg_temp.open_to_api('ol_following');
select pg_temp.act(3);
select pg_temp.fails(format($$select public.online_update_lesson(%L, %s, %L, 'this')$$, (select ids[2] from ol_wed),
  pg_temp.lesson_version((select ids[2] from ol_wed)), jsonb_build_object('date', ((select starts_at from ol_wed1) at time zone public.centre_utc_offset())::date,
  'start_time', '20:00')), '23514', 'online.lesson_overlap');
select pg_temp.fails(format($$select public.online_update_lesson(%L, %s, '{"date":"2000-01-01"}', 'this')$$,
  (select ids[2] from ol_wed), pg_temp.lesson_version((select ids[2] from ol_wed))), '23514', 'online.lesson_past');
select pg_temp.fails(format($$select public.online_update_lesson(%L, 99, '{"minutes":60}', 'this')$$, (select ids[2] from ol_wed)), 'PT409', 'online.stale');
-- Following cancellation: this and every later scheduled lesson of the course.
select pg_temp.ok((public.online_cancel_lesson((select ids[3] from ol_wed), pg_temp.lesson_version((select ids[3] from ol_wed)), 'Fin anticipée', 'following'))->>'cancelled'
  = (select n::text from ol_following) and (select n from ol_following) > 1, 'following cancellation');
select pg_temp.act(1);
select public.online_save_pattern(pg_temp.id(306), '[{"weekday":3,"start_time":"18:00"}]', (select from_date from ol_dates), pg_temp.course_version(pg_temp.id(306)));
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from public.online_lessons where group_id = pg_temp.id(306) and status = 'scheduled'
  and starts_at >= (select starts_at from public.online_lessons where id = (select ids[3] from ol_wed))), 'cancelled lessons are kept, never regenerated');
-- Substitute for one lesson; course teacher change follows future lessons.
select pg_temp.act(1);
select pg_temp.ok((public.online_set_lesson_teacher((select ids[2] from ol_wed), pg_temp.lesson_version((select ids[2] from ol_wed)), pg_temp.id(102)))->>'is_substitute' = 'true',
  'substitute set for one lesson');
select public.online_save_course(pg_temp.id(306), pg_temp.course_version(pg_temp.id(306)), jsonb_build_object('teacher_id', pg_temp.id(103)));
select pg_temp.owner();
select pg_temp.ok((select teacher_id from public.online_lessons where id = (select ids[2] from ol_wed)) = pg_temp.id(102)
  and not exists (select 1 from public.online_lessons where group_id = pg_temp.id(306) and status = 'scheduled' and not is_substitute
    and teacher_id <> pg_temp.id(103)), 'course teacher change keeps the substitute');

-- ---------------------------------------------------------------------------
-- Capacity at group assignment on every path (D4, I1, I7), course 305 = 2 seats.
-- ---------------------------------------------------------------------------
-- EAP (127): the two seats are Confirmed (paid) enrolments (Validated with the group,
-- 072) where they were pre-enrolments; the waiting enrolment is Confirmed; the rejected
-- row is history, seeded under the two-flag exemption.
insert into public.enrollments(id, student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(601), pg_temp.id(211), pg_temp.id(305), 'Confirmed', 'Online', '2026/2027', 'A2'),
  (pg_temp.id(602), pg_temp.id(212), pg_temp.id(305), 'Confirmed', 'Online', '2026/2027', 'A2'),
  (pg_temp.id(603), pg_temp.id(213), null, 'Confirmed', 'Online', '2026/2027', 'A2'),
  (pg_temp.id(605), pg_temp.id(216), null, 'Confirmed', 'Online', '2026/2027', 'A2');
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(id, student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(604), pg_temp.id(214), pg_temp.id(305), 'Rejected', 'Online', '2026/2027', 'A2');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
select pg_temp.act(2);
-- EAP (127): the retired statuses are refused before the online capacity is read.
do $do$ declare s text; begin
  foreach s in array array['Confirmed', 'Validated'] loop
    perform pg_temp.fails(format($$insert into public.enrollments(student_id, group_id, status, session_type, school_year, level)
      values (%L, %L, %L, 'Online', '2026/2027', 'A2')$$, pg_temp.id(217), pg_temp.id(305), s), '23514', 'online.capacity');
  end loop;
  foreach s in array array['Submitted', 'Under Review', 'Trial', 'Rejected'] loop
    perform pg_temp.fails(format($$insert into public.enrollments(student_id, group_id, status, session_type, school_year, level)
      values (%L, %L, %L, 'Online', '2026/2027', 'A2')$$, pg_temp.id(217), pg_temp.id(305), s), '23514', 'eap.status_retired');
  end loop;
end $do$;
select pg_temp.fails(format('update public.enrollments set group_id = %L where id = %L', pg_temp.id(305), pg_temp.id(603)), '23514', 'online.capacity');
-- EAP (127): a rejected row comes back live as Confirmed (Submitted is retired).
select pg_temp.fails(format($$update public.enrollments set status = 'Confirmed' where id = %L$$, pg_temp.id(604)), '23514', 'online.capacity');
-- Student-form placement: the 074 sync is gone (EGC); a file-group write is refused
-- before any enrollment is touched, and the placement command meets the online capacity.
select pg_temp.fails(format('update public.students set groupe_id = %L where id = %L', pg_temp.id(305), pg_temp.id(216)), '23514', 'egc.group_from_enrollment');
select pg_temp.fails(format('select public.place_learner_in_group(%L, %L, %L, %L, null, %L)', pg_temp.id(216), pg_temp.id(305),
  (select updated_at from public.students where id = pg_temp.id(216)), pg_temp.id(605),
  (select updated_at from public.enrollments where id = pg_temp.id(605))), '23514', 'online.capacity');
select pg_temp.owner();
select pg_temp.ok((select groupe_id from public.students where id = pg_temp.id(216)) is null
  and (select group_id from public.enrollments where id = pg_temp.id(605)) is null, 'student-form placement left everything unchanged');
-- Reception commands (096).
select pg_temp.act(3);
-- EAP (127): reception no longer creates a pre-enrolment; its group assignment of a
-- Confirmed enrolment meets the online capacity.
select pg_temp.fails(format($$select public.save_receptionist_enrollment(%L, null, %L, 'Submitted', 'A2', current_date, null, 'Online', '2026/2027')$$,
  pg_temp.id(218), pg_temp.id(305)), '42501', 'eap.status_retired');
select pg_temp.fails(format($$select public.save_receptionist_enrollment(%L, %L, %L, 'Confirmed', 'A2', current_date, null, 'Online', '2026/2027')$$,
  pg_temp.id(216), pg_temp.id(605), pg_temp.id(305)), '23514', 'online.capacity');
select pg_temp.fails(format($$select public.assign_receptionist_student_group(%L, %L, %L, %L, %L)$$, pg_temp.id(213), pg_temp.id(603), pg_temp.id(305),
  (select updated_at from public.students where id = pg_temp.id(213)), (select updated_at from public.enrollments where id = pg_temp.id(603))), '23514', 'online.capacity');
-- The guest command counts enrolments plus guests.
select pg_temp.fails(format($$select public.online_add_guest(%L, %L, 'trial')$$, pg_temp.id(515), pg_temp.id(218)), '23514', 'online.capacity');
select pg_temp.owner();
-- Status-only transitions never evaluate capacity, even over capacity.
-- EAP (127): the pre-enrolment transition is refused as retired; the payment on a
-- seated enrolment still passes over capacity.
update public.online_courses set capacity = 1 where group_id = pg_temp.id(305);
select pg_temp.act(2);
select pg_temp.fails(format($$update public.enrollments set status = 'Under Review' where id = %L$$, pg_temp.id(601)), '23514', 'eap.status_retired');
select pg_temp.act(1);
create temp table ol_paid as select public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(212),
  'enrollment_id', pg_temp.id(602), 'session_type', 'Online', 'school_year', '2026/2027', 'gross_amount', 1200,
  'payment_amount', 300, 'payment_method', 'Espèces', 'idempotency_key', pg_temp.id(699))) r;
select pg_temp.open_to_api('ol_paid');
select pg_temp.owner();
select pg_temp.ok((select status from public.enrollments where id = pg_temp.id(602)) = 'Validated', 'payment-driven confirmation passes over capacity');
select pg_temp.ok((select service_description from public.charges where id = (select (r->>'charge_id')::uuid from ol_paid)) = 'Online · 2026/2027',
  'finance text for an online charge (113, unchanged)');
select pg_temp.ok((select session_type from public.receipts where id = (select (r->>'receipt_id')::uuid from ol_paid)) = 'Online', 'receipt carries the online programme');
update public.online_courses set capacity = 2 where group_id = pg_temp.id(305);

-- ---------------------------------------------------------------------------
-- Receptionist learner-file path (B3, Q16 = A).
-- ---------------------------------------------------------------------------
select pg_temp.act(3);
select public.save_receptionist_student(pg_temp.id(220), null, '{"full_name":"Reception Online","session_type":"Online","niveau_cefr":"B1","email":"r220@example.test"}');
select pg_temp.ok((select session_type = 'Online' and niveau_cefr = 'B1' from public.students where id = pg_temp.id(220)), 'receptionist creates an Online learner');
select pg_temp.fails(format($$select public.save_receptionist_student(%L, null, '{"full_name":"Bad","session_type":"Online","niveau_cefr":"Child 1"}')$$, pg_temp.id(221)),
  '22023');
-- The 096 edit allowlist still excludes programme fields (management-only); an existing learner
-- moves to an online programme through enrolment, whose 070 sync carries programme and level.
select pg_temp.fails(format($$select public.save_receptionist_student(%L, %L, '{"session_type":"Online One-to-One"}')$$,
  pg_temp.id(209), (select updated_at from public.students where id = pg_temp.id(209))), '22023');
-- RWR-r5 C2 (141, OD-9 A, NF-16): reception no longer creates online groups (course setup
-- is management-only); the direction creates them (here the owner) and reception places
-- learners in them. online.teacher_on_course stays covered above (lines 136-140).
select pg_temp.fails(format($$select public.save_receptionist_group(%L, null, '{"name":"Reception Solo","session_type":"Online One-to-One","niveau":"C1"}')$$,
  pg_temp.id(320)), '42501', 'group.online_management_only');
select pg_temp.fails(format($$select public.save_receptionist_group(%L, null, '{"name":"Reception T","session_type":"Online","niveau":"B1","teacher_id":"%s"}')$$,
  pg_temp.id(321), pg_temp.id(101)), '42501', 'group.online_management_only');
select pg_temp.fails(format($$select public.save_receptionist_group(%L, null, '{"name":"Reception Group","session_type":"Online","niveau":"B1"}')$$,
  pg_temp.id(322)), '42501', 'group.online_management_only');
select pg_temp.owner();
insert into public.groups(id, name, session_type, niveau) values
  (pg_temp.id(320), 'Reception Solo', 'Online One-to-One', 'C1'), (pg_temp.id(322), 'Reception Group', 'Online', 'B1');
select pg_temp.ok((select teacher_id is null and session_type = 'Online' from public.groups where id = pg_temp.id(322)), 'the direction creates an online group without a teacher');
select pg_temp.act(3);
-- EAP (127): no Submitted or Trial enrolment from reception; the enrolment is born at
-- the payment (Confirmed) and then placed.
select pg_temp.fails(format($$select public.save_receptionist_enrollment(%L, null, %L, 'Submitted', 'B1', current_date, null, 'Online', '2026/2027')$$,
  pg_temp.id(220), pg_temp.id(322)), '42501', 'eap.status_retired');
select pg_temp.fails(format($$select public.save_receptionist_enrollment(%L, null, %L, 'Trial', 'C1', current_date, null, 'Online One-to-One', '2026/2027')$$,
  pg_temp.id(222), pg_temp.id(320)), '42501', 'eap.status_retired');
create temp table ol_rec as select (public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(220), 'session_type', 'Online',
  'school_year', '2026/2027', 'level', 'B1', 'gross_amount', 1200, 'payment_amount', 300, 'payment_method', 'Espèces',
  'idempotency_key', pg_temp.id(698)))->>'enrollment_id')::uuid confirmed;
select pg_temp.open_to_api('ol_rec');
select pg_temp.ok((select status = 'Confirmed' and group_id is null from public.enrollments where id = (select confirmed from ol_rec)),
  'the payment creates a Confirmed online enrolment');
select public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(222), 'session_type', 'Online One-to-One',
  'school_year', '2026/2027', 'level', 'C1', 'gross_amount', 1200, 'payment_amount', 300, 'payment_method', 'Espèces',
  'idempotency_key', pg_temp.id(697)));
select public.assign_receptionist_student_group(pg_temp.id(222), null, pg_temp.id(320),
  (select updated_at from public.students where id = pg_temp.id(222)), null);
select pg_temp.owner();
select pg_temp.ok((select session_type = 'Online One-to-One' and niveau_cefr = 'C1' from public.students where id = pg_temp.id(222)),
  'existing learner moved to Online One-to-One with a CEFR level through enrolment');
select pg_temp.act(3);
select public.save_receptionist_enrollment(pg_temp.id(220), (select confirmed from ol_rec), pg_temp.id(322), 'Validated', 'B1',
  current_date, null, 'Online', '2026/2027');
select pg_temp.ok((select status = 'Validated' and group_id = pg_temp.id(322) from public.enrollments where id = (select confirmed from ol_rec)),
  'Validated assignment of a Confirmed enrolment');
select pg_temp.fails(format($$select public.save_receptionist_enrollment(%L, null, null, 'Submitted', 'B1', current_date, null, 'Online Plus', '2026/2027')$$,
  pg_temp.id(220)), '22023');
select pg_temp.owner();

-- ---------------------------------------------------------------------------
-- CRM path (Q2 = C1): a qualified lead enrolled into an online group converts.
-- EAP (127): « Inscrire et encaisser » (crm_enroll_and_collect) converts at once and
-- never places; reception then places the paid enrolment in the online group.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', pg_temp.id(1)::text, true);
create temp table ol_policy as select (public.crm_create_followup_policy(gen_random_uuid(),
  '{"weekly_hours":{"1":[["08:00","22:00"]],"2":[["08:00","22:00"]],"3":[["08:00","22:00"]],"4":[["08:00","22:00"]],"5":[["08:00","22:00"]],"6":[["08:00","22:00"]],"7":[["08:00","22:00"]]},"attempt_offsets":[0,0,1,3,5]}')->>'policy_id')::uuid id;
create temp sequence ol_n;
create function pg_temp.qualified_lead() returns uuid language plpgsql as $$ declare l uuid; n bigint := nextval('ol_n'); begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(3)::text, true);
  l := (public.crm_create_manual_lead(gen_random_uuid(), jsonb_build_object('display_name', 'OL parent ' || n,
    'learner_name', 'OLn' || n || ' Learner', 'phone', '06' || lpad((71700000 + n)::text, 8, '0'), 'source_label', 'Manual'))->'lead'->>'id')::uuid;
  perform public.crm_qualify_lead(gen_random_uuid(), jsonb_build_object('lead_id', l, 'expected_version', (select version from public.crm_leads where id = l),
    'conversation_channel', 'phone', 'note', 'OL synthetic', 'qualification_step', 'placement_test',
    'next_task', jsonb_build_object('task_type', 'confirm_placement_test', 'due_at', now() + interval '2 days')));
  return l;
end $$;
create function pg_temp.crm_data(l uuid, session text, grp uuid default null) returns jsonb language sql security definer as $$
  select jsonb_build_object('enrollment', jsonb_build_object('lead_id', l, 'expected_version', x.version, 'student_choice', 'new',
    'learner_name', x.learner_name, 'candidate_review', crm_security.candidate_token(l, x.learner_name, null), 'session_type', session,
    'school_year', '2026/2027') || case when grp is null then '{}'::jsonb else jsonb_build_object('group_id', grp) end,
    'payment', jsonb_build_object('gross_amount', 1200, 'payment_amount', 300, 'payment_method', 'Espèces'))
  from public.crm_leads x where x.id = l
$$;
create function pg_temp.lead_student(l uuid) returns uuid language sql security definer as $$
  select student_id from public.crm_leads where id = l $$;
create function pg_temp.student_version(p uuid) returns timestamptz language sql security definer as $$
  select updated_at from public.students where id = p $$;
create temp table ol_crm as select pg_temp.qualified_lead() lead, pg_temp.qualified_lead() solo, pg_temp.qualified_lead() bad;
select pg_temp.open_to_api('ol_crm');
select pg_temp.act(3);
select public.crm_enroll_and_collect(gen_random_uuid(), pg_temp.crm_data((select lead from ol_crm), 'Online'));
select public.crm_enroll_and_collect(gen_random_uuid(), pg_temp.crm_data((select solo from ol_crm), 'Online One-to-One'));
select public.place_learner_in_group(pg_temp.lead_student((select lead from ol_crm)), pg_temp.id(310),
  pg_temp.student_version(pg_temp.lead_student((select lead from ol_crm))));
select public.place_learner_in_group(pg_temp.lead_student((select solo from ol_crm)), pg_temp.id(311),
  pg_temp.student_version(pg_temp.lead_student((select solo from ol_crm))));
-- EAP (127): the CRM command takes no group any more (the group compatibility and the
-- full group are met by the placement), so each grouped request is refused first.
select pg_temp.fails(format('select public.crm_enroll_and_collect(gen_random_uuid(), %L)', pg_temp.crm_data((select bad from ol_crm), 'Adults', pg_temp.id(310))),
  '22023', 'crm_enrollment.request_invalid');
select pg_temp.fails(format('select public.crm_enroll_and_collect(gen_random_uuid(), %L)', pg_temp.crm_data((select bad from ol_crm), 'Online', pg_temp.id(307))),
  '22023', 'crm_enrollment.request_invalid');
select pg_temp.fails(format('select public.crm_enroll_and_collect(gen_random_uuid(), %L)', pg_temp.crm_data((select bad from ol_crm), 'Online Plus')),
  '22023', 'crm_enrollment.program_invalid');
select pg_temp.fails(format('select public.crm_enroll_and_collect(gen_random_uuid(), %L)', pg_temp.crm_data((select bad from ol_crm), 'Online', pg_temp.id(305))),
  '22023', 'crm_enrollment.request_invalid');
select pg_temp.owner();
select pg_temp.ok((select enrollment_id is null from public.crm_leads where id = (select bad from ol_crm)), 'refused CRM attempts wrote nothing');
select pg_temp.ok((select l.status = 'CONVERTED' and e.group_id = pg_temp.id(310) and e.session_type = 'Online' and e.status = 'Validated'
  from public.crm_leads l join public.enrollments e on e.id = l.enrollment_id where l.id = (select lead from ol_crm)),
  'lead linked to the paid online enrolment, converted, then placed in the online group');
select pg_temp.ok((select e.session_type = 'Online One-to-One' and e.group_id = pg_temp.id(311) from public.crm_leads l join public.enrollments e on e.id = l.enrollment_id
  where l.id = (select solo from ol_crm)), 'one-to-one CRM enrolment');
select pg_temp.ok((select status from public.crm_leads where id = (select lead from ol_crm)) = 'CONVERTED'
  and exists (select 1 from public.crm_activities where lead_id = (select lead from ol_crm) and event_type = 'lead_converted'),
  'the paid enrolment converts through the unchanged 084 path');

-- ---------------------------------------------------------------------------
-- Cross-role denial suite (independent review of PR #145, folded in by the
-- real-provider PR): teacher, parent and student calls to staff-only and
-- other-role functions raise 42501 and write nothing; the online-only teacher
-- reads no learner, enrolment, notice, pass or event row; the 071 helper and
-- can_message_recipient refuse; the staff course reads carry no room reference.
-- ---------------------------------------------------------------------------
create temp table ol_cross_snapshot as select
  (select md5(string_agg(to_jsonb(c)::text, '' order by c.group_id)) from public.online_courses c) courses,
  (select md5(string_agg(to_jsonb(l)::text, '' order by l.id)) from public.online_lessons l) lessons,
  (select md5(string_agg(to_jsonb(g)::text, '' order by g.id)) from public.online_lesson_guests g) guests,
  (select md5(string_agg(to_jsonb(c)::text, '' order by c.id)) from public.online_consents c) consents,
  (select md5(string_agg(to_jsonb(a)::text, '' order by a.lesson_id, a.student_id)) from public.online_attendance a) attendance,
  (select count(*) from public.online_join_tokens) tokens,
  (select count(*) from public.notifications) notices;
select pg_temp.open_to_api('ol_cross_snapshot');
do $$ declare who integer; call_text text; staff text[] := array[
    format($f$public.online_save_course(%L, null, '{}')$f$, pg_temp.id(306)),
    format($f$public.online_save_pattern(%L, '[]', null, 1)$f$, pg_temp.id(306)),
    format($f$public.online_update_lesson(%L, 1, '{}', 'this')$f$, pg_temp.id(503)),
    format($f$public.online_set_lesson_teacher(%L, 1, %L)$f$, pg_temp.id(503), pg_temp.id(102)),
    format($f$public.online_cancel_lesson(%L, 1, 'x', 'this')$f$, pg_temp.id(503)),
    format($f$public.online_add_guest(%L, %L, 'trial')$f$, pg_temp.id(503), pg_temp.id(205)),
    format($f$public.online_remove_guest(%L)$f$, gen_random_uuid()),
    format($f$public.online_record_consent(%L)$f$, pg_temp.id(206)),
    format($f$public.online_revoke_consent(%L)$f$, pg_temp.id(206)),
    format($f$public.online_activate_course(%L, 1, 'fake', 'fake-room-z')$f$, pg_temp.id(308)),
    format($f$public.online_close_course(%L, 1)$f$, pg_temp.id(306)),
    'public.online_list_courses()',
    format($f$public.online_get_course(%L)$f$, pg_temp.id(301)),
    'public.online_teacher_lesson_counts(current_date)',
    'public.online_usage_month(current_date)',
    $f$public.online_room_status('dpl_x')$f$];
begin
  foreach who in array array[4, 7, 8] loop
    perform pg_temp.act(who);
    foreach call_text in array staff loop
      perform pg_temp.fails('select ' || call_text, '42501', 'online.forbidden');
    end loop;
    -- Other-role functions: a teacher is not a learner or a parent, and the reverse.
    if who <> 8 then perform pg_temp.fails('select public.online_list_lessons_for_me()', '42501', 'online.forbidden'); end if;
    if who <> 7 then perform pg_temp.fails('select public.online_list_lessons_for_my_children()', '42501', 'online.forbidden'); end if;
    if who <> 4 then
      perform pg_temp.fails('select public.online_list_my_lessons()', '42501', 'online.forbidden');
      perform pg_temp.fails(format('select public.online_get_lesson_roster(%L)', pg_temp.id(501)), '42501', 'online.forbidden');
      perform pg_temp.fails(format($f$select public.online_save_attendance(%L, 1, '[]')$f$, pg_temp.id(503)), '42501', 'online.forbidden');
    end if;
    -- Service-role-only functions are not callable by any signed-in role.
    perform pg_temp.fails(format('select public.online_resolve_join(%L)', gen_random_uuid()), '42501');
    perform pg_temp.fails(format($f$select public.online_record_join_event(%L, 'joined', now())$f$, gen_random_uuid()), '42501');
    perform pg_temp.fails(format('select public.online_resolve_room(%L)', pg_temp.id(301)), '42501');
    perform pg_temp.fails(format($f$select public.online_record_session_event(%L, 'fake', 'started', now(), 'x')$f$, pg_temp.id(501)), '42501');
    perform pg_temp.fails($f$select public.online_note_webhook_refusal('dpl_x', 'unavailable')$f$, '42501');
    perform pg_temp.fails('select public.online_purge_session_evidence()', '42501');
    -- Direct table writes through the API role are refused.
    perform pg_temp.fails(format($f$insert into public.online_lesson_guests(lesson_id, student_id, kind, added_by) values (%L, %L, 'trial', %L)$f$,
      pg_temp.id(503), pg_temp.id(205), pg_temp.id(who)), '42501');
    perform pg_temp.fails(format($f$update public.online_courses set status = 'closed' where group_id = %L$f$, pg_temp.id(306)), '42501');
    perform pg_temp.fails(format($f$delete from public.online_lessons where id = %L$f$, pg_temp.id(503)), '42501');
  end loop;
  perform pg_temp.owner();
end $$;
select pg_temp.ok((select courses from ol_cross_snapshot) = (select md5(string_agg(to_jsonb(c)::text, '' order by c.group_id)) from public.online_courses c)
  and (select lessons from ol_cross_snapshot) = (select md5(string_agg(to_jsonb(l)::text, '' order by l.id)) from public.online_lessons l)
  and (select guests from ol_cross_snapshot) is not distinct from (select md5(string_agg(to_jsonb(g)::text, '' order by g.id)) from public.online_lesson_guests g)
  and (select consents from ol_cross_snapshot) = (select md5(string_agg(to_jsonb(c)::text, '' order by c.id)) from public.online_consents c)
  and (select attendance from ol_cross_snapshot) = (select md5(string_agg(to_jsonb(a)::text, '' order by a.lesson_id, a.student_id)) from public.online_attendance a)
  and (select tokens from ol_cross_snapshot) = (select count(*) from public.online_join_tokens)
  and (select notices from ol_cross_snapshot) = (select count(*) from public.notifications), 'cross-role denials wrote nothing');
-- The online-only teacher (user 4, course teacher of 301) reads nothing beyond the projection.
select pg_temp.act(4);
select pg_temp.ok((select count(*) from public.students) = 0 and (select count(*) from public.enrollments) = 0
  and (select count(*) from public.notifications) = 0 and (select count(*) from public.messages) = 0
  and (select count(*) from public.online_lesson_guests) = 0 and (select count(*) from public.online_consents) = 0,
  'online-only teacher reads no learner, enrolment, notice, message, guest or consent row');
select pg_temp.fails('select count(*) from public.online_join_tokens', '42501');
select pg_temp.fails('select count(*) from public.online_join_events', '42501');
select pg_temp.fails('select count(*) from public.online_session_events', '42501');
select pg_temp.fails('select count(*) from public.online_webhook_refusals', '42501');
select pg_temp.ok(public.teacher_can_see_student(pg_temp.id(201)) is not true and public.teacher_can_see_student(pg_temp.id(202)) is not true
  and public.teacher_can_see_student(pg_temp.id(206)) is not true, '071 helper grants the online teacher no learner');
select pg_temp.fails($$select public.can_message_recipient('ol-user-8@example.test')$$, '42501');
select pg_temp.ok(not exists (select 1 from public.portal_message_recipients() where recipient_key <> 'office'),
  'online teacher can message no learner or parent address');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.online_list_my_lessons()) l where l::text like '%fake-room-%' or l ? 'room_ref' or l ? 'provider_room_ref') = 0,
  'teacher lesson list carries no room reference');
-- Parent and student projections carry no room reference either.
select pg_temp.act(7);
select pg_temp.ok(public.online_list_lessons_for_my_children()::text not like '%fake-room-%', 'parent lesson list carries no room reference');
select pg_temp.act(8);
select pg_temp.ok(public.online_list_lessons_for_me()::text not like '%fake-room-%', 'student lesson list carries no room reference');
-- Staff course reads: the room reference stays on the server (invariant 3, N1).
select pg_temp.act(1);
select pg_temp.ok(public.online_list_courses()::text not like '%fake-room-%' and public.online_get_course(pg_temp.id(301))::text not like '%fake-room-%'
  and public.online_get_course(pg_temp.id(301), pg_temp.id(507))::text not like '%fake-room-%'
  and not (public.online_get_course(pg_temp.id(301))->'course' ? 'provider_room_ref') and not (public.online_get_course(pg_temp.id(301))->'course' ? 'room_ref')
  and (public.online_get_course(pg_temp.id(301))->'course'->>'room_ready')::boolean, 'staff course reads expose readiness, never the room reference');
select pg_temp.act(3);
select pg_temp.ok(public.online_list_courses()::text not like '%fake-room-%' and public.online_get_course(pg_temp.id(301))::text not like '%fake-room-%',
  'receptionist course reads carry no room reference');
select pg_temp.owner();

-- ---------------------------------------------------------------------------
-- Anonymous denial and the catalog boundary.
-- ---------------------------------------------------------------------------
select pg_temp.act(null);
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.pronargs from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname like 'online\_%' loop
    perform pg_temp.fails(format('select %s(%s)', split_part(f.sig::text, '(', 1),
      (select string_agg('null', ',') from generate_series(1, f.pronargs))), '42501');
  end loop;
end $$;
select pg_temp.fails('select count(*) from public.online_courses', '42501');
select pg_temp.fails('select count(*) from public.online_join_events', '42501');
select pg_temp.fails('select count(*) from public.online_session_events', '42501');
select pg_temp.fails('select count(*) from public.online_webhook_refusals', '42501');
select pg_temp.act(8);
select pg_temp.fails('insert into public.online_attendance(lesson_id, student_id, status, marked_by) values (gen_random_uuid(), gen_random_uuid(), ''Présent'', gen_random_uuid())', '42501');
select pg_temp.fails('update public.online_lessons set report = ''x''', '42501');
set local role service_role;
select pg_temp.fails('select count(*) from public.online_join_tokens', '42501');
select pg_temp.fails('select count(*) from public.online_session_events', '42501');
select pg_temp.fails('select count(*) from public.online_webhook_refusals', '42501');
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'online_security'::regnamespace
  and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee <> p.proowner))), 'no API role executes a private helper');
select pg_temp.ok((select count(*) from pg_proc p, aclexplode(p.proacl) a where p.pronamespace = 'public'::regnamespace
  and p.proname like 'online\_%' and a.grantee = 'service_role'::regrole) = 5,
  'five service-role-only functions (resolve_join, record_join_event, resolve_room; 130: record_session_event, note_webhook_refusal)');
select pg_temp.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'online_security' or (n.nspname = 'public' and p.proname like 'online\_%'))
    and (p.prosrc ilike '%prem' || 'ium%' or not p.proconfig @> array['search_path=pg_catalog, pg_temp'])),
  'online functions: fixed search path, no retired workshop reference');
select pg_temp.ok(not exists (select 1 from public.groups where session_type in ('Online', 'Online One-to-One') and teacher_id is not null),
  'no online group carries a group teacher');

rollback;
\echo 'PASS online learning SQL acceptance'
