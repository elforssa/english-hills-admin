-- The mark in each database and the receipt rule (migration 150, plan NCS-r3 « The mark in each
-- database », acceptance 1, review note 6). Local Supabase only; synthetic rows; everything rolls
-- back. Run as the operator (postgres) on a database at the current ceiling with no account and no
-- business row (a clean reset), as CI does:
--   psql -X -q -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f scripts/test-centre-mark.sql
-- Every forbidden change is tried twice: with triggers on, and with session_replication_role = replica.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$ begin
  if value is not true then raise exception 'FAIL: %', label; end if;
end $$;

-- p_setup runs first with triggers off (to place a row), then p_stmt runs with triggers on and
-- again with session_replication_role = replica; each run must raise an error matching p_pattern.
-- Both runs are rolled back, the setup included.
create function pg_temp.refused(p_label text, p_stmt text, p_pattern text, p_setup text default null) returns void language plpgsql as $$
declare v_mode text; v_accepted boolean;
begin
  foreach v_mode in array array['origin', 'replica'] loop
    v_accepted := false;
    begin
      if p_setup is not null then
        execute 'set local session_replication_role = replica';
        execute p_setup;
      end if;
      execute format('set local session_replication_role = %s', v_mode);
      execute p_stmt;
      raise exception 'accepted' using errcode = 'P0098';
    exception when others then
      if sqlstate = 'P0098' then v_accepted := true;
      elsif sqlerrm !~ p_pattern then
        raise exception 'FAIL: % (%): refused with « % », expected « % »', p_label, v_mode, sqlerrm, p_pattern;
      end if;
    end;
    if v_accepted then raise exception 'FAIL: % (%): the change was accepted', p_label, v_mode; end if;
  end loop;
end $$;

create function pg_temp.mark() returns centre_security.deployment language sql as $$ select * from centre_security.deployment $$;
create function pg_temp.step(p_name text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('name', p_name, 'at', now()::text, 'commit', repeat('c', 40))) $$;

-- ===== A. Catalogue, privileges, guard declaration
select pg_temp.ok(to_regclass('centre_security.deployment') is not null, 'the mark table exists');
select pg_temp.ok((select relrowsecurity and not relforcerowsecurity from pg_class where oid = 'centre_security.deployment'::regclass), 'row security on');
select pg_temp.ok(not exists (select 1 from pg_policy where polrelid = 'centre_security.deployment'::regclass), 'no policy on the mark');
select pg_temp.ok((select count(*) from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal) = 2
  and (select bool_and(tgenabled = 'A') from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal),
  'two guard triggers, both ENABLE ALWAYS');
select pg_temp.ok((select prosecdef and proconfig = array['search_path=pg_catalog, pg_temp'] and prosrc !~* 'current_setting|set_config'
  from pg_proc where oid = 'centre_security.guard_deployment()'::regprocedure), 'the guard runs as definer, fixed search path, no setting read');
do $$ declare bad text; begin
  select string_agg(r || ' ' || o, ', ') into bad from unnest(array['public', 'anon', 'authenticated', 'service_role']) r,
    lateral (values
      ('schema usage', has_schema_privilege(r, 'centre_security', 'usage') or has_schema_privilege(r, 'centre_security', 'create')),
      ('table', has_table_privilege(r, 'centre_security.deployment', 'select, insert, update, delete, truncate, references, trigger')),
      ('column', has_any_column_privilege(r, 'centre_security.deployment', 'select, insert, update, references')),
      ('guard', has_function_privilege(r, 'centre_security.guard_deployment()', 'execute')),
      ('step_ok', has_function_privilege(r, 'centre_security.step_ok(jsonb)', 'execute'))) v(o, granted)
  where granted;
  perform pg_temp.ok(bad is null, 'no API role or PUBLIC holds a privilege on the mark: ' || coalesce(bad, ''));
  perform pg_temp.ok((select relacl from pg_class where oid = 'centre_security.deployment'::regclass)::text !~ '(anon|authenticated|service_role)=',
    'the table ACL names no API role');
end $$;
\echo PASS catalogue: table with row security and no policy, two ENABLE ALWAYS guard triggers, definer guard, no API privilege

-- ===== B. The receipt rule
select pg_temp.ok((select convalidated and pg_get_constraintdef(oid) = 'CHECK ((receipt_number IS NOT NULL))' from pg_constraint
  where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required'), 'receipts_number_required exists, validated, Production''s definition');
select pg_temp.refused('an unnumbered receipt with the numbering trigger off',
  $s$alter table public.receipts disable trigger set_receipt_number_t;
     insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement) values ('Mark test', current_date, 10, 10, 'Espèces')$s$,
  'receipts_number_required');
\echo PASS receipt rule: present, validated, refuses an unnumbered receipt with the numbering trigger off and with all triggers off

-- ===== C. The starting mark, on a database without accounts or business rows
select pg_temp.ok((select state = 'live' and centre_key is null and sheet_sha256 is null and steps = '[]'::jsonb and opened_at is null and sealed_at is null
  from centre_security.deployment) and (select count(*) = 1 from centre_security.deployment), 'one row: live, no key');
do $$ begin
  if exists (select 1 from auth.users) or exists (select 1 from public.profiles) or exists (select 1 from public.students)
     or exists (select 1 from public.groups) or exists (select 1 from public.enrollments) or exists (select 1 from public.charges)
     or exists (select 1 from public.receipts) or exists (select 1 from public.receipt_number_counters where last_value > 1) then
    raise exception 'Run on a database with no account and no business row (a clean reset): the opening cases need it';
  end if;
end $$;

-- ===== D. Forbidden on the starting mark (live, no key)
select pg_temp.refused('delete', 'delete from centre_security.deployment', 'the mark cannot be deleted');
select pg_temp.refused('truncate', 'truncate centre_security.deployment', 'the mark cannot be truncated');
select pg_temp.refused('replace the row', 'update centre_security.deployment set id = false', 'the row cannot be replaced');
select pg_temp.refused('an update that gives no key', $s$update centre_security.deployment set state = 'live'$s$, 'enrolling gives a key');
select pg_temp.refused('enrol and record a step', $s$update centre_security.deployment set centre_key = 'home', steps = pg_temp.step('N0')$s$, 'enrolling gives a key and changes nothing else');
select pg_temp.refused('enrol and set a fingerprint', $s$update centre_security.deployment set centre_key = 'home', sheet_sha256 = repeat('a', 64)$s$, 'changes nothing else');
select pg_temp.refused('enrol and set a seal time', $s$update centre_security.deployment set centre_key = 'home', sealed_at = now()$s$, 'changes nothing else');
select pg_temp.refused('a key of the wrong form', $s$update centre_security.deployment set centre_key = 'Home'$s$, 'deployment_key_form');
select pg_temp.refused('open without a fingerprint', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup'$s$, 'opening needs a key and the sheet');
select pg_temp.refused('open without a key', $s$update centre_security.deployment set state = 'setup', sheet_sha256 = repeat('a', 64)$s$, 'opening needs a key');
select pg_temp.refused('open with a step', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64), steps = pg_temp.step('N3')$s$, 'records no step');
-- Opening is refused when any counted table holds a row (each placed alone, triggers off).
select pg_temp.refused('open with an account', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(auth\.users\)', $s$insert into auth.users(id) values ('15000000-0000-4000-8000-000000000001')$s$);
select pg_temp.refused('open with a profile', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(profiles\)', $s$insert into public.profiles(id) values ('15000000-0000-4000-8000-000000000002')$s$);
select pg_temp.refused('open with a learner', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(students\)', $s$insert into public.students(full_name) values ('Mark test learner')$s$);
select pg_temp.refused('open with a group', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(groups\)', $s$insert into public.groups(name, niveau) values ('Mark test group', 'A1')$s$);
select pg_temp.refused('open with an enrollment', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(enrollments\)', $s$insert into public.enrollments(student_id) values ('15000000-0000-4000-8000-000000000003')$s$);
select pg_temp.refused('open with a charge', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(charges\)', $s$insert into public.charges(student_id, session_type, service_description, gross_amount, legacy) values ('15000000-0000-4000-8000-000000000003', 'Adults', 'Mark test', 100, true)$s$);
select pg_temp.refused('open with a receipt', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(receipts\)', $s$insert into public.receipts(receipt_number, nom_prenom, date, montant_total, montant_paye, mode_paiement) values ('MARK-TEST-0001', 'Mark test', current_date, 10, 10, 'Espèces')$s$);
select pg_temp.refused('open with a used counter', $s$update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)$s$,
  'not empty \(receipt_number_counters\)', $s$update public.receipt_number_counters set last_value = 2$s$);
select pg_temp.ok((select state = 'live' and centre_key is null from centre_security.deployment), 'the refusals changed nothing');
\echo PASS starting mark: live without key; delete, truncate, replacement, malformed enrolments and openings refused; opening refused with a row in any counted table

-- ===== E. Allowed paths, each run with triggers on and again with triggers off, then rolled back
create function pg_temp.paths(p_mode text) returns void language plpgsql as $$
declare m centre_security.deployment;
begin
  -- E1. Enrol: a key for a live database that has none; then nothing more can change.
  begin
    execute format('set local session_replication_role = %s', p_mode);
    update centre_security.deployment set centre_key = 'home';
    m := pg_temp.mark();
    perform pg_temp.ok(m.state = 'live' and m.centre_key = 'home' and m.steps = '[]'::jsonb and m.sheet_sha256 is null and m.opened_at is null and m.sealed_at is null,
      p_mode || ': enrolled as home, nothing else changed');
    perform pg_temp.refused('enrolled: change the key', $s$update centre_security.deployment set centre_key = 'c03'$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('enrolled: remove the key', $s$update centre_security.deployment set centre_key = null$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('enrolled: open for set-up', $s$update centre_security.deployment set state = 'setup', sheet_sha256 = repeat('a', 64)$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('enrolled: record a step', $s$update centre_security.deployment set steps = steps || pg_temp.step('N4')$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('enrolled: the same values again', $s$update centre_security.deployment set state = state$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('enrolled: delete', 'delete from centre_security.deployment', 'cannot be deleted');
    perform pg_temp.refused('enrolled: truncate', 'truncate centre_security.deployment', 'cannot be truncated');
    raise exception 'rollback' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;

  -- E2. Open, progress, seal together with the last step (review note 6).
  begin
    execute format('set local session_replication_role = %s', p_mode);
    update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64), opened_at = '2000-01-01';
    m := pg_temp.mark();
    perform pg_temp.ok(m.state = 'setup' and m.centre_key = 'c03' and m.steps = '[]'::jsonb and m.opened_at = now() and m.sealed_at is null,
      p_mode || ': opened on an empty database; the guard stamps the opening time');
    perform pg_temp.refused('setup: change the key', $s$update centre_security.deployment set centre_key = 'c04', steps = steps || pg_temp.step('N4')$s$, 'never change');
    perform pg_temp.refused('setup: remove the key', $s$update centre_security.deployment set centre_key = null, state = 'live'$s$, 'never change');
    perform pg_temp.refused('setup: change the fingerprint', $s$update centre_security.deployment set sheet_sha256 = repeat('b', 64), steps = steps || pg_temp.step('N4')$s$, 'never change');
    perform pg_temp.refused('setup: change the opening time', $s$update centre_security.deployment set opened_at = now() - interval '1 day', steps = steps || pg_temp.step('N4')$s$, 'never change');
    perform pg_temp.refused('setup: no step', $s$update centre_security.deployment set state = 'setup'$s$, 'records exactly one step');
    perform pg_temp.refused('setup: two steps at once', $s$update centre_security.deployment set steps = steps || pg_temp.step('N3') || pg_temp.step('N4')$s$, 'one step is recorded at a time');
    perform pg_temp.refused('setup: a step and a seal time', $s$update centre_security.deployment set steps = steps || pg_temp.step('N3'), sealed_at = now()$s$, 'records exactly one step');
    perform pg_temp.refused('setup: a step without commit', $s$update centre_security.deployment set steps = steps || jsonb_build_array(jsonb_build_object('name', 'N3', 'at', now()::text))$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: a short commit', $s$update centre_security.deployment set steps = steps || jsonb_build_array(jsonb_build_object('name', 'N3', 'at', now()::text, 'commit', 'abc123'))$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: an extra field', $s$update centre_security.deployment set steps = steps || jsonb_build_array(jsonb_build_object('name', 'N3', 'at', now()::text, 'commit', repeat('c', 40), 'note', 'x'))$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: a time that is not a time', $s$update centre_security.deployment set steps = steps || jsonb_build_array(jsonb_build_object('name', 'N3', 'at', 'yesterday-ish', 'commit', repeat('c', 40)))$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: a name with a space', $s$update centre_security.deployment set steps = steps || jsonb_build_array(jsonb_build_object('name', 'N 3', 'at', now()::text, 'commit', repeat('c', 40)))$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: a step that is not an object', $s$update centre_security.deployment set steps = steps || '["N3"]'::jsonb$s$, 'a step record is exactly');
    perform pg_temp.refused('setup: delete', 'delete from centre_security.deployment', 'cannot be deleted');
    perform pg_temp.refused('setup: truncate', 'truncate centre_security.deployment', 'cannot be truncated');
    update centre_security.deployment set steps = steps || pg_temp.step('N3');
    update centre_security.deployment set steps = steps || pg_temp.step('N4');
    perform pg_temp.ok(jsonb_array_length((pg_temp.mark()).steps) = 2 and (pg_temp.mark()).state = 'setup', p_mode || ': two steps recorded one at a time');
    perform pg_temp.refused('setup: remove a recorded step', $s$update centre_security.deployment set steps = (steps - 0) || pg_temp.step('N5')$s$, 'never changed or removed');
    perform pg_temp.refused('setup: rewrite a recorded step', $s$update centre_security.deployment set steps = jsonb_set(steps, '{0,name}', '"N9"') || pg_temp.step('N5')$s$, 'never changed or removed');
    perform pg_temp.refused('setup: drop every step', $s$update centre_security.deployment set steps = '[]'::jsonb$s$, 'never changed or removed');
    perform pg_temp.refused('setup: seal and change the key', $s$update centre_security.deployment set state = 'live', centre_key = 'c04'$s$, 'never change');
    perform pg_temp.refused('setup: seal with two steps', $s$update centre_security.deployment set state = 'live', steps = steps || pg_temp.step('N12') || pg_temp.step('N13')$s$, 'one step is recorded at a time');
    -- Review note 6: one update records the last step and seals.
    update centre_security.deployment set state = 'live', steps = steps || pg_temp.step('N13'), sealed_at = '2000-01-01';
    m := pg_temp.mark();
    perform pg_temp.ok(m.state = 'live' and m.centre_key = 'c03' and jsonb_array_length(m.steps) = 3 and m.steps -> 2 ->> 'name' = 'N13'
      and m.sealed_at = now() and m.opened_at = now(), p_mode || ': the last step and the seal in one update; the guard stamps the seal time');
    perform pg_temp.refused('sealed: a step record alone', $s$update centre_security.deployment set steps = steps || pg_temp.step('N14')$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('sealed: back to set-up', $s$update centre_security.deployment set state = 'setup'$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('sealed: back to set-up with a step', $s$update centre_security.deployment set state = 'setup', steps = steps || pg_temp.step('N14')$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('sealed: remove the key', $s$update centre_security.deployment set centre_key = null$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('sealed: seal again', $s$update centre_security.deployment set state = 'live', sealed_at = now()$s$, 'in use with a key cannot be changed');
    perform pg_temp.refused('sealed: delete', 'delete from centre_security.deployment', 'cannot be deleted');
    perform pg_temp.refused('sealed: truncate', 'truncate centre_security.deployment', 'cannot be truncated');
    raise exception 'rollback' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;

  -- E3. Seal without a step record in the same update.
  begin
    execute format('set local session_replication_role = %s', p_mode);
    update centre_security.deployment set centre_key = 'demo', state = 'setup', sheet_sha256 = repeat('d', 64);
    update centre_security.deployment set steps = steps || pg_temp.step('N3');
    update centre_security.deployment set state = 'live';
    m := pg_temp.mark();
    perform pg_temp.ok(m.state = 'live' and m.centre_key = 'demo' and jsonb_array_length(m.steps) = 1 and m.sealed_at is not null,
      p_mode || ': sealed without a step in the same update');
    raise exception 'rollback' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;
end $$;
select pg_temp.paths('origin');
select pg_temp.paths('replica');
select pg_temp.ok((select state = 'live' and centre_key is null and steps = '[]'::jsonb from centre_security.deployment), 'the paths were rolled back');
\echo PASS allowed: enrol, open on an empty database, one step at a time, seal with or without the last step in the same update (note 6), with triggers on and off; every other change refused at each stage

rollback;
\echo PASS centre mark (150)
