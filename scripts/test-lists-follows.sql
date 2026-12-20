-- Editable lists (migration 149, plan EDL-r2), invariants 5 and 8 through the real functions:
-- synthetic local fixtures, fully rolled back. The programme « Communication Adult » (no course
-- dates, not individual) is retired after its rows exist:
--   * a payment on an existing balance succeeds and records the enrollment (create_charge_payment);
--     review note 1: a balance with no school year (pre-057) records it for the current school
--     year, the rule's « same school year » for such a charge;
--   * a placement of an existing enrollment in its group succeeds (place_learner_in_group);
--   * a direct placement of a learner with no enrollment and no charge in the retired programme's
--     group is refused for director, admin and reception (D5 = A, not A′), and accepted once the
--     programme is brought back;
--   * a new charge, a new enrollment by each command (payment, CRM start, CRM reservation,
--     reception's enrollment form) and a portal re-enrollment are refused;
--   * Legacy and CECRL (review note 2): a learner whose only charges are old balances, one with
--     Legacy and one with a real programme code and CECRL, cannot get either value on the file,
--     on a new or existing enrollment or on a group, by a function or a direct write; both old
--     balances stay payable.
\set ON_ERROR_STOP on
begin;
alter table public.receipts disable trigger on_receipt_created;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('14910000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', pg_temp.id(i)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(i), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.owner() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.refused(q text, st text, h text, label text) returns void language plpgsql as $$
declare s text; hh text; m text; begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics s = returned_sqlstate, hh = pg_exception_hint, m = message_text;
    if s is distinct from st or (h is not null and hh is distinct from h) then
      raise exception 'FAIL: % raised % / % / %', label, s, hh, m;
    end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', label;
end $$;
create function pg_temp.upd(s uuid) returns timestamptz language sql security definer as $$
  select updated_at from public.students where id = s $$;
create function pg_temp.eupd(e uuid) returns timestamptz language sql security definer as $$
  select updated_at from public.enrollments where id = e $$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$
  select version from public.programmes where code = p $$;
create function pg_temp.lver(l uuid) returns bigint language sql security definer as $$
  select version from public.crm_leads where id = l $$;
create function pg_temp.tok(l uuid, n text, b date) returns text language sql security definer as $$
  select crm_security.candidate_token(l, n, b) $$;
create function pg_temp.year() returns text language sql stable security definer as $$
  select academic_security.school_year_on(academic_security.today()) $$;
create function pg_temp.pay(s uuid, c uuid, amount numeric default 100) returns jsonb language sql as $$
  select jsonb_build_object('student_id', s, 'charge_id', c, 'payment_amount', amount, 'payment_method', 'Espèces',
    'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid()) $$;
create temp table fx(k text primary key, v jsonb);
grant all on fx to public;
create function pg_temp.put(k text, v jsonb) returns void language sql as $$
  insert into fx values (k, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.get(k text) returns jsonb language sql as $$ select v from fx where fx.k = $1 $$;
grant execute on all functions in schema pg_temp to public;

-- ── Fixture ──────────────────────────────────────────────────────────────────
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'lists-follows-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now() from generate_series(1, 5) i;
update public.profiles p set role = r.role from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (5, 'parent')) r(i, role)
where p.id = pg_temp.id(r.i);
select pg_temp.act(1);
select crm_create_followup_policy(gen_random_uuid(), '{"weekly_hours":{"1":[["00:00","23:59"]],"2":[["00:00","23:59"]],"3":[["00:00","23:59"]],"4":[["00:00","23:59"]],"5":[["00:00","23:59"]],"6":[["00:00","23:59"]],"7":[["00:00","23:59"]]}}');
select pg_temp.owner();
insert into public.groups(id, name, session_type, niveau, annee, capacite_max) values
  (pg_temp.id(100), 'Follows CA B1', 'Communication Adult', 'B1', '2026-2027', 20),
  (pg_temp.id(101), 'Follows CJ B1', 'Communication Junior', 'B1', '2026-2027', 20);
insert into public.students(id, full_name, date_naissance, status, session_type, niveau_cefr) values
  (pg_temp.id(201), 'Balance learner', '1990-01-01', 'Prospect', 'Communication Adult', 'B1'),
  (pg_temp.id(202), 'Undated balance learner', '1990-01-01', 'Prospect', 'Communication Adult', 'B1'),
  (pg_temp.id(203), 'Enrolled learner', '1990-01-01', 'Enrolled', 'Communication Adult', 'B1'),
  (pg_temp.id(204), 'Unplaced learner', '1990-01-01', 'Prospect', 'Yearly', null),
  (pg_temp.id(205), 'New charge learner', '1990-01-01', 'Prospect', 'Yearly', null),
  (pg_temp.id(206), 'Old balances learner', '1990-01-01', 'Prospect', 'Yearly', null);
-- Balances in the programme before it is retired: dated (201) and undated, pre-057 shape (202).
insert into public.charges(id, student_id, session_type, school_year, level, service_description, gross_amount, created_by) values
  (pg_temp.id(301), pg_temp.id(201), 'Communication Adult', pg_temp.year(), 'B1', 'Communication Adult', 3000, pg_temp.id(1)),
  (pg_temp.id(302), pg_temp.id(202), 'Communication Adult', null, 'B1', 'Communication Adult', 3000, pg_temp.id(1));
-- An existing enrollment, no group yet (203).
insert into public.enrollments(id, student_id, status, session_type, school_year, level)
  values (pg_temp.id(401), pg_temp.id(203), 'Confirmed', 'Communication Adult', pg_temp.year(), 'B1');
-- Review note 2: two imported old balances (055) on one learner: Legacy, and a real code with CECRL.
insert into public.charges(id, student_id, session_type, level, service_description, gross_amount, legacy) values
  (pg_temp.id(310), pg_temp.id(206), 'Legacy', 'CECRL', 'Ancien solde', 500, true),
  (pg_temp.id(311), pg_temp.id(206), 'Adults', 'CECRL', 'Ancien solde Adultes', 400, true);
-- The programme is retired by the director.
select pg_temp.act(1);
select public.catalogue_save_programme('Communication Adult', pg_temp.ver('Communication Adult'), '{"active":false}');
select pg_temp.owner();
select pg_temp.ok((select not active from public.programmes where code = 'Communication Adult'), 'Communication Adult retired');

-- ── 1. A payment on an existing balance records the enrollment ───────────────
select pg_temp.act(3);
select pg_temp.put('p201', public.create_charge_payment(pg_temp.pay(pg_temp.id(201), pg_temp.id(301))));
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(e.status = 'Confirmed' and e.session_type = 'Communication Adult' and e.level = 'B1'
    and e.school_year = pg_temp.year()) from public.enrollments e where e.student_id = pg_temp.id(201)),
  'a payment on a dated balance in a retired programme records the enrollment');
select pg_temp.ok((select enrollment_id is not null from public.charges where id = pg_temp.id(301)), 'the balance is linked to it');
-- Review note 1: no school year on the charge → the enrollment takes the current school year.
select pg_temp.act(3);
select pg_temp.put('p202', public.create_charge_payment(pg_temp.pay(pg_temp.id(202), pg_temp.id(302))));
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(e.status = 'Confirmed' and e.session_type = 'Communication Adult' and e.school_year = pg_temp.year())
  from public.enrollments e where e.student_id = pg_temp.id(202)),
  'review note 1: a payment on an undated (pre-057) balance records the enrollment for the current school year');
-- The rule itself: an undated charge counts for the current year only.
select pg_temp.refused(format($q$insert into public.enrollments(student_id, status, session_type, school_year, level)
  values (%L, 'Confirmed', 'Communication Adult', '2019/2020', 'B1')$q$, pg_temp.id(202)), '23514', 'lists.retired',
  'review note 1: an undated charge does not open another school year');
-- A second payment on the same balance (the enrollment exists): still accepted.
select pg_temp.act(3);
select pg_temp.ok(public.create_charge_payment(pg_temp.pay(pg_temp.id(201), pg_temp.id(301), 50))->>'receipt_id' is not null, 'a second payment on the balance');
\echo PASS payments on existing balances in a retired programme record or complete the enrollment (note 1 included)

-- ── 2. Placements ────────────────────────────────────────────────────────────
-- An existing enrollment placed in its programme's group (reception, with the enrollment).
select pg_temp.ok(public.place_learner_in_group(p_student => pg_temp.id(203), p_group => pg_temp.id(100), p_student_updated_at => pg_temp.upd(pg_temp.id(203)),
  p_enrollment => pg_temp.id(401), p_enrollment_updated_at => pg_temp.eupd(pg_temp.id(401))) is not null, 'an existing enrollment placed in its group');
select pg_temp.owner();
select pg_temp.ok((select group_id = pg_temp.id(100) from public.enrollments where id = pg_temp.id(401)), 'it is in the group');
-- The enrollment recorded by the payment is placed too.
select pg_temp.act(3);
select pg_temp.ok(public.place_learner_in_group(p_student => pg_temp.id(201), p_group => pg_temp.id(100), p_student_updated_at => pg_temp.upd(pg_temp.id(201)),
  p_enrollment => (pg_temp.get('p201')->>'enrollment_id')::uuid, p_enrollment_updated_at => pg_temp.eupd((pg_temp.get('p201')->>'enrollment_id')::uuid)) is not null,
  'the enrollment recorded by a payment placed in the retired programme''s group');
-- A learner with no enrollment and no charge there: refused for every role (D5 = A, not A′).
do $$ declare i integer; begin
  foreach i in array array[1, 2, 3] loop
    perform pg_temp.act(i);
    perform pg_temp.refused(format('select public.place_learner_in_group(p_student => %L, p_group => %L, p_student_updated_at => %L, p_without_enrollment_reason => %L)',
      pg_temp.id(204), pg_temp.id(100), pg_temp.upd(pg_temp.id(204)), 'Bourse'), '23514', 'lists.retired', 'direct placement, role ' || i);
  end loop;
end $$;
-- Brought back: the same placement is accepted; then retired again.
select pg_temp.act(1);
select public.catalogue_save_programme('Communication Adult', pg_temp.ver('Communication Adult'), '{"active":true}');
select pg_temp.ok(public.place_learner_in_group(p_student => pg_temp.id(204), p_group => pg_temp.id(100), p_student_updated_at => pg_temp.upd(pg_temp.id(204)),
  p_without_enrollment_reason => 'Bourse') is not null, 'direct placement accepted once the programme is brought back');
select public.catalogue_save_programme('Communication Adult', pg_temp.ver('Communication Adult'), '{"active":false}');
select pg_temp.owner();
\echo PASS placements: existing enrollments follow their group; a direct placement in a retired programme is refused for every role, accepted once it is back

-- ── 3. New uses are refused on every path ────────────────────────────────────
select pg_temp.act(3);
-- Control: a new charge with payment in an offered programme works for the same learner.
select pg_temp.ok(public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(205), 'session_type', 'Communication Junior',
  'school_year', pg_temp.year(), 'level', 'B1', 'gross_amount', 3000, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid()))->>'receipt_id' is not null, 'control: a new charge in an offered programme');
select pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', pg_temp.id(205), 'session_type', 'Communication Adult',
  'school_year', pg_temp.year(), 'level', 'B1', 'gross_amount', 3000, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())), '23514', 'lists.retired', 'a new charge (and its enrollment) in a retired programme');
-- Reception's enrollment form: an existing enrollment moved into the retired programme.
select pg_temp.owner();
create temp table e205 as select id from public.enrollments where student_id = pg_temp.id(205);
grant select on e205 to public;
select pg_temp.act(3);
-- (A new enrollment through the form is refused since 127 whatever the programme; 149's condition
-- answers first for a programme that is not offered. An existing enrollment never changes programme.)
select pg_temp.refused(format($q$select public.save_receptionist_enrollment(%L, null, null, 'Confirmed', 'B1', current_date, null, 'Communication Adult', %L)$q$,
  pg_temp.id(205), pg_temp.year()), '22023', null, 'reception form: a new enrollment in a retired programme');
select pg_temp.refused(format($q$select public.save_receptionist_enrollment(%L, %L, null, 'Confirmed', 'B1', current_date, null, 'Communication Adult', %L)$q$,
  pg_temp.id(205), (select id from e205), pg_temp.year()), '42501', null, 'reception form: an existing enrollment moved into a retired programme');
select pg_temp.owner();
select pg_temp.refused(format($q$update public.enrollments set session_type = 'Communication Adult' where id = %L$q$, (select id from e205)), '23514', 'lists.retired',
  'direct write: an enrollment moved into a retired programme');
select pg_temp.refused(format($q$insert into public.enrollments(student_id, status, session_type, school_year, level) values (%L, 'Confirmed', 'Communication Adult', %L, 'B1')$q$,
  pg_temp.id(205), pg_temp.year()), '23514', 'lists.retired', 'direct write: a new enrollment in a retired programme');
-- CRM: a new enrollment and a reservation (their own refusal of a programme that is not offered).
create function pg_temp.lead(n integer) returns uuid language plpgsql as $$ declare l uuid; begin
  perform pg_temp.act(3);
  l := (public.crm_create_prospect(gen_random_uuid(), jsonb_build_object('display_name', 'Follows parent ' || n,
    'learner_name', 'Follows learner ' || n, 'phone', '06' || lpad((72000000 + n)::text, 8, '0'), 'source_label', 'Phone'))->'lead'->>'id')::uuid;
  perform public.crm_log_exchange(gen_random_uuid(), jsonb_build_object('lead_id', l, 'expected_version', pg_temp.lver(l),
    'channel', 'phone', 'result', 'spoke', 'note', 'x', 'next', jsonb_build_object('enrol', jsonb_build_object('due_at', now() + interval '1 day'))));
  return l;
end $$;
select pg_temp.put('l1', to_jsonb(pg_temp.lead(1)));
select pg_temp.act(3);
-- « Inscrire et encaisser » (crm_enroll_and_collect, which runs crm_start_enrollment).
select pg_temp.refused(format('select public.crm_enroll_and_collect(gen_random_uuid(), %L)', jsonb_build_object('enrollment', jsonb_build_object(
  'lead_id', (pg_temp.get('l1') #>> '{}')::uuid,
  'expected_version', pg_temp.lver((pg_temp.get('l1') #>> '{}')::uuid), 'student_choice', 'new', 'learner_name', 'Follows learner 1', 'birth_date', '1990-01-01',
  'session_type', 'Communication Adult', 'school_year', pg_temp.year(), 'level', 'B1',
  'candidate_review', pg_temp.tok((pg_temp.get('l1') #>> '{}')::uuid, 'Follows learner 1', '1990-01-01'), 'confirm_new', true),
  'payment', jsonb_build_object('gross_amount', 3000, 'payment_amount', 100, 'payment_method', 'Espèces', 'payment_date', public.business_date()))),
  '22023', 'crm_enrollment.program_invalid', 'CRM: « Inscrire et encaisser » in a retired programme');
select pg_temp.refused(format('select public.crm_reserve_without_payment(gen_random_uuid(), %L)', jsonb_build_object('lead_id', (pg_temp.get('l1') #>> '{}')::uuid,
  'expected_version', pg_temp.lver((pg_temp.get('l1') #>> '{}')::uuid), 'student_choice', 'new', 'learner_name', 'Follows learner 1', 'birth_date', '1990-01-01',
  'session_type', 'Communication Adult', 'school_year', pg_temp.year(), 'level', 'B1',
  'candidate_review', pg_temp.tok((pg_temp.get('l1') #>> '{}')::uuid, 'Follows learner 1', '1990-01-01'), 'confirm_new', true)),
  '22023', 'crm_enrollment.program_invalid', 'CRM: a reservation in a retired programme');
-- Portal: a re-enrollment is refused (127: through reception only), so it never carries a retired programme.
select pg_temp.owner();
update public.students set parent_email = 'lists-follows-5@example.test' where id = pg_temp.id(203);
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at)
values (pg_temp.id(203), 'parent', pg_temp.id(5), 'lists-follows-5@example.test', 'active', now());
select pg_temp.act(5);
select pg_temp.refused(format('select public.portal_request_reenrollment(%L)', pg_temp.id(203)), '42501', 'eap.status_retired', 'portal re-enrollment');
-- A new learner file and a new group in the retired programme.
select pg_temp.owner();
select pg_temp.refused($q$insert into public.students(full_name, session_type) values ('New CA', 'Communication Adult')$q$, '23514', 'lists.retired', 'a new learner file');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('New CA group', 'Communication Adult', 'B1')$q$, '23514', 'lists.retired', 'a new group');
-- Rows that carry it stay editable, closable and payable.
select pg_temp.ok((select count(*) from public.groups where id = pg_temp.id(100)) = 1, 'the group stays');
update public.groups set capacite_max = 21 where id = pg_temp.id(100);
update public.students set telephone = '0611223344' where id = pg_temp.id(203);
select academic_security.end_enrollment(pg_temp.id(401), 'Fin');
select pg_temp.ok((select status = 'Ended' from public.enrollments where id = pg_temp.id(401)), 'an enrollment in a retired programme closes');
\echo PASS new uses refused: new charge, enrollment form, direct writes, CRM start and reservation, portal, new file and group; existing rows stay editable

-- ── 4. Legacy and CECRL never reach a learner, an enrollment or a group (note 2) ────
select pg_temp.refused(format($q$update public.students set session_type = 'Legacy' where id = %L$q$, pg_temp.id(206)), '23514', null, 'file: Legacy (direct)');
select pg_temp.refused(format($q$update public.students set niveau_cefr = 'CECRL' where id = %L$q$, pg_temp.id(206)), '23514', null, 'file: CECRL (direct)');
select pg_temp.refused(format($q$update public.students set session_type = 'Adults', niveau_cefr = 'CECRL' where id = %L$q$, pg_temp.id(206)), '23514', null,
  'file: the real code of the old balance with CECRL (direct)');
select pg_temp.refused(format($q$insert into public.enrollments(student_id, status, session_type, school_year) values (%L, 'Confirmed', 'Legacy', %L)$q$, pg_temp.id(206), pg_temp.year()),
  '23514', null, 'new enrollment: Legacy (direct)');
select pg_temp.refused(format($q$insert into public.enrollments(student_id, status, session_type, school_year, level) values (%L, 'Confirmed', 'Adults', %L, 'CECRL')$q$, pg_temp.id(206), pg_temp.year()),
  '23514', null, 'new enrollment: Adults with CECRL, following the old balance (direct)');
insert into public.enrollments(id, student_id, status, session_type, school_year, level) values (pg_temp.id(406), pg_temp.id(206), 'Confirmed', 'Yearly', pg_temp.year(), 'Child 2');
select pg_temp.refused(format($q$update public.enrollments set session_type = 'Legacy' where id = %L$q$, pg_temp.id(406)), '23514', null, 'existing enrollment: Legacy (direct)');
select pg_temp.refused(format($q$update public.enrollments set level = 'CECRL' where id = %L$q$, pg_temp.id(406)), '23514', null, 'existing enrollment: CECRL (direct)');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('CECRL group', 'Yearly', 'CECRL')$q$, '23514', null, 'group: CECRL (direct)');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('Legacy group', 'Legacy', 'A1')$q$, '23514', null, 'group: Legacy (direct)');
-- Through the functions.
select pg_temp.act(3);
select pg_temp.refused(format($q$select public.save_receptionist_enrollment(%L, null, null, 'Confirmed', null, current_date, null, 'Legacy', %L)$q$,
  pg_temp.id(206), pg_temp.year()), '22023', null, 'reception form: a new enrollment in Legacy');
select pg_temp.refused(format($q$select public.save_receptionist_enrollment(%L, %L, null, 'Confirmed', 'CECRL', current_date, null, 'Yearly', %L)$q$,
  pg_temp.id(206), pg_temp.id(406), pg_temp.year()), '23514', null, 'reception form: CECRL (its level rule)');
select pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', pg_temp.id(206), 'session_type', 'Legacy',
  'school_year', pg_temp.year(), 'gross_amount', 100, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())), '23514', null, 'a new charge in Legacy');
select pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', pg_temp.id(206), 'session_type', 'Adults',
  'school_year', pg_temp.year(), 'level', 'CECRL', 'gross_amount', 100, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())), '23514', null, 'a new charge with CECRL');
-- Both old balances stay payable, and the payments change nothing on the file or the enrollments.
select pg_temp.ok(public.create_charge_payment(pg_temp.pay(pg_temp.id(206), pg_temp.id(310)))->>'receipt_id' is not null, 'the Legacy old balance stays payable');
select pg_temp.ok(public.create_charge_payment(pg_temp.pay(pg_temp.id(206), pg_temp.id(311)))->>'receipt_id' is not null, 'the Adults · CECRL old balance stays payable');
select pg_temp.owner();
select pg_temp.ok((select session_type = 'Yearly' and niveau_cefr is null from public.students where id = pg_temp.id(206)), 'the file is unchanged');
select pg_temp.ok((select count(*) = 1 and bool_and(session_type = 'Yearly' and level = 'Child 2') from public.enrollments where student_id = pg_temp.id(206)),
  'no enrollment took Legacy or CECRL');
select pg_temp.ok(not exists (select 1 from public.students where session_type = 'Legacy' or niveau_cefr = 'CECRL')
  and not exists (select 1 from public.enrollments where session_type = 'Legacy' or level = 'CECRL')
  and not exists (select 1 from public.groups where session_type = 'Legacy' or niveau = 'CECRL'), 'no learner, enrollment or group carries a history value');
\echo PASS Legacy and CECRL: refused on file, enrollment and group by every path; both kinds of old balance stay payable
\echo PASS test-lists-follows.sql
rollback;
