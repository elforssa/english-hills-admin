-- Editable lists (migration 149, plan EDL-r2, PR 2): a RETIRED LEVEL through the real payment and
-- enrollment functions, beside the retired-programme cases of scripts/test-lists-follows.sql.
-- Synthetic local fixtures, fully rolled back. The level « Advanced 5 » of the programme « Adults »
-- is retired by the director after its balances exist (the programme stays offered):
--   * a payment on a balance whose level is retired records the enrollment (create_charge_payment);
--   * a payment completes an existing enrollment that had no level;
--   * a new charge with the retired level is refused;
--   * save_enrollment_changes and a direct file change to the retired level are refused.
\set ON_ERROR_STOP on
begin;
alter table public.receipts disable trigger on_receipt_created;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('14920000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
create function pg_temp.lvl(p text, l text) returns bigint language sql security definer as $$
  select version from public.programme_levels where programme_code = p and level = l $$;
create function pg_temp.year() returns text language sql stable security definer as $$
  select academic_security.school_year_on(academic_security.today()) $$;
create function pg_temp.pay(s uuid, c uuid, amount numeric default 100) returns jsonb language sql as $$
  select jsonb_build_object('student_id', s, 'charge_id', c, 'payment_amount', amount, 'payment_method', 'Espèces',
    'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid()) $$;
grant execute on all functions in schema pg_temp to public;

-- ── Fixture ──────────────────────────────────────────────────────────────────
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'lists-retired-level-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now() from generate_series(1, 3) i;
update public.profiles p set role = r.role from (values (1, 'director'), (2, 'admin'), (3, 'receptionist')) r(i, role)
where p.id = pg_temp.id(r.i);
insert into public.students(id, full_name, date_naissance, status, session_type, niveau_cefr) values
  (pg_temp.id(501), 'Retired level balance learner', '1990-01-01', 'Prospect', 'Adults', 'Advanced 5'),
  (pg_temp.id(502), 'Retired level enrollment learner', '1990-01-01', 'Prospect', 'Adults', null),
  (pg_temp.id(503), 'Other level learner', '1990-01-01', 'Prospect', 'Adults', 'Advanced 4');
-- Balances at the level before it is retired: one with no enrollment (501), one whose enrollment
-- has no level yet (502).
insert into public.charges(id, student_id, session_type, school_year, level, service_description, gross_amount, created_by) values
  (pg_temp.id(601), pg_temp.id(501), 'Adults', pg_temp.year(), 'Advanced 5', 'Adults', 3000, pg_temp.id(1)),
  (pg_temp.id(602), pg_temp.id(502), 'Adults', pg_temp.year(), 'Advanced 5', 'Adults', 3000, pg_temp.id(1));
insert into public.enrollments(id, student_id, status, session_type, school_year, level) values
  (pg_temp.id(702), pg_temp.id(502), 'Confirmed', 'Adults', pg_temp.year(), null),
  (pg_temp.id(703), pg_temp.id(503), 'Confirmed', 'Adults', pg_temp.year(), 'Advanced 4');
-- The level is retired by the director; the programme stays offered.
select pg_temp.act(1);
select public.catalogue_save_level('Adults', 'Advanced 5', pg_temp.lvl('Adults', 'Advanced 5'), '{"active":false}');
select pg_temp.owner();
select pg_temp.ok((select not active from public.programme_levels where programme_code = 'Adults' and level = 'Advanced 5'), 'Adults · Advanced 5 retired');
select pg_temp.ok((select active from public.programmes where code = 'Adults'), 'the programme stays offered');

-- ── 1. A payment on a balance whose level is retired records the enrollment ──
select pg_temp.act(3);
select pg_temp.ok(public.create_charge_payment(pg_temp.pay(pg_temp.id(501), pg_temp.id(601)))->>'receipt_id' is not null, 'the payment on the balance');
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(e.status = 'Confirmed' and e.session_type = 'Adults' and e.level = 'Advanced 5'
    and e.school_year = pg_temp.year()) from public.enrollments e where e.student_id = pg_temp.id(501)),
  'a payment on a balance whose level is retired records the enrollment at that level');
select pg_temp.ok((select enrollment_id is not null from public.charges where id = pg_temp.id(601)), 'the balance is linked to it');
\echo PASS a payment on a balance whose level is retired records the enrollment

-- ── 2. A payment completes an existing enrollment that had no level ──────────
select pg_temp.act(3);
select pg_temp.ok(public.create_charge_payment(pg_temp.pay(pg_temp.id(502), pg_temp.id(602)))->>'receipt_id' is not null, 'the payment on the second balance');
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(e.id = pg_temp.id(702) and e.level = 'Advanced 5')
  from public.enrollments e where e.student_id = pg_temp.id(502)),
  'the existing enrollment with no level takes the balance''s retired level (no second enrollment)');
\echo PASS a payment completes an existing enrollment that had no level

-- ── 3. A new charge with the retired level is refused ───────────────────────
select pg_temp.act(3);
-- Control: the same new charge at an offered level of the programme works.
select pg_temp.ok(public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(503), 'session_type', 'Adults',
  'school_year', pg_temp.year(), 'level', 'Advanced 4', 'gross_amount', 3000, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid()))->>'receipt_id' is not null, 'control: a new charge at an offered level');
select pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', pg_temp.id(503), 'session_type', 'Adults',
  'school_year', pg_temp.year(), 'level', 'Advanced 5', 'gross_amount', 3000, 'payment_amount', 100, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())), '23514', 'lists.retired', 'a new charge with the retired level');
select pg_temp.owner();
select pg_temp.refused(format($q$insert into public.charges(student_id, session_type, school_year, level, service_description, gross_amount, created_by)
  values (%L, 'Adults', %L, 'Advanced 5', 'Adults', 3000, %L)$q$, pg_temp.id(503), pg_temp.year(), pg_temp.id(1)), '23514', 'lists.retired',
  'direct write: a new charge with the retired level');
\echo PASS a new charge with the retired level is refused, by the function and by a direct write

-- ── 4. save_enrollment_changes and a direct change to the retired level are refused ─
do $$ declare i integer; begin
  foreach i in array array[1, 3] loop
    perform pg_temp.act(i);
    perform pg_temp.refused(format('select public.save_enrollment_changes(%L, %L, %L)', pg_temp.id(703), pg_temp.eupd(pg_temp.id(703)),
      '{"level":"Advanced 5"}'), '23514', 'lists.retired', 'save_enrollment_changes to the retired level, role ' || i);
  end loop;
end $$;
select pg_temp.owner();
select pg_temp.refused(format($q$update public.enrollments set level = 'Advanced 5' where id = %L$q$, pg_temp.id(703)), '23514', 'lists.retired',
  'direct write: an enrollment moved to the retired level');
select pg_temp.refused(format($q$update public.students set niveau_cefr = 'Advanced 5' where id = %L$q$, pg_temp.id(503)), '23514', 'lists.retired',
  'direct write: a learner file moved to the retired level');
select pg_temp.ok((select level = 'Advanced 4' from public.enrollments where id = pg_temp.id(703))
  and (select niveau_cefr = 'Advanced 4' from public.students where id = pg_temp.id(503)), 'the enrollment and the file are unchanged');
-- Rows that already carry it stay editable.
update public.students set telephone = '0611223344' where id = pg_temp.id(501);
select pg_temp.act(3);
select pg_temp.ok(public.save_enrollment_changes(pg_temp.id(702), pg_temp.eupd(pg_temp.id(702)), '{"notes":"Synthétique"}') is not null,
  'an enrollment at the retired level stays editable');
select pg_temp.owner();
\echo PASS save_enrollment_changes and direct writes to the retired level are refused; rows that carry it stay editable
\echo PASS test-lists-retired-level.sql
rollback;
