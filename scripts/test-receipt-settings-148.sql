-- Receipt settings and the prefix in numbering (migration 148, plan RTP-r1): synthetic local
-- fixtures, fully rolled back. Invariants 3, 4 and 8, and review notes 1, 2 and 4:
--   * the table's boundary (row-level security on, no policy, no privilege for any API role or
--     PUBLIC) and the functions' privileges; anon executes no function of 148;
--   * get_receipt_settings for every real role, a parent and a student included (note 4);
--     refused for a pending account, a missing profile and anon (note 4); the service role reads;
--   * set_receipt_settings: director only, known keys, the checks with a hint per case, PT409,
--     no change, one journal row per change, the same lock order (note 2);
--   * the numbers: the prefix from the settings; counter values 1, 99999 and 100000; across
--     31 December 23:30 UTC; equal to what the 122 body gives for the same counter and clock;
--     the pinned text difference against 122; a missing settings row refuses the receipt with
--     the counter unchanged; guard_receipt_number unchanged;
--   * the prefix lock (note 1): once a receipt exists (voided and soft-deleted ones included),
--     an update of the prefix, an insert, a delete, a truncate and a delete-and-reinsert of the
--     settings row are refused, for the command and for the database owner; the lines still
--     change; the same prefix again is no change. Before the first receipt all of them work.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('7b748000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', pg_temp.id(i)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(i), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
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
create function pg_temp.ts() returns timestamptz language sql security definer as $$
  select updated_at from public.receipt_settings where singleton $$;
create function pg_temp.logs() returns bigint language sql security definer as $$
  select count(*) from public.activity_log where target_table = 'receipt_settings' $$;
create function pg_temp.counter() returns bigint language sql security definer as $$
  select last_value from public.receipt_number_counters where series = 'EH' $$;
-- A receipt inserted by the owner, without an e-mail (no delivery request): → its number.
create function pg_temp.issue() returns text language sql as $$
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Synthétique', current_date, 10, 10, 'Espèces', 'skipped') returning receipt_number $$;
grant execute on all functions in schema pg_temp to public;

-- The migration 122 body of set_receipt_number(), verbatim (its md5 is checked below).
create temporary table body122(t text) on commit drop;
insert into body122 values ($b$
declare v_next bigint;
begin
  if new.receipt_number is not null then
    raise exception 'Receipt numbers are assigned by the database.' using errcode = '22023';
  end if;
  update public.receipt_number_counters set last_value = last_value + 1, updated_at = now()
  where series = 'EH' returning last_value into v_next;
  if v_next is null then
    raise exception 'Receipt number counter is missing.' using errcode = '55000';
  end if;
  new.receipt_number := 'EH-' || to_char(public.business_date(clock_timestamp()), 'YYYY')
    || '-' || lpad(v_next::text, greatest(5, length(v_next::text)), '0');
  return new;
end
$b$);
grant select on body122 to public;

-- ── The pinned difference of set_receipt_number() against 122 (invariant 3) ─────
select pg_temp.ok(md5(t) = '05713de75008fb6a7506b02d68c9884d', 'the embedded text is the 122 body') from body122;
select pg_temp.ok((select prosrc from pg_proc where oid = 'public.set_receipt_number()'::regprocedure) = replace(replace(t,
    E'declare v_next bigint;\n', E'declare v_next bigint;\n  v_prefix text;\n'),
    E'  new.receipt_number := ''EH-'' || to_char(',
    E'  select number_prefix into v_prefix from public.receipt_settings where singleton;\n'
    || E'  if v_prefix is null then\n'
    || E'    raise exception ''Receipt settings are missing.'' using errcode = ''55000'';\n'
    || E'  end if;\n'
    || E'  new.receipt_number := v_prefix || ''-'' || to_char('),
  'set_receipt_number = the 122 body with only the prefix lines changed') from body122;
select pg_temp.ok((select md5(prosrc) from pg_proc where oid = 'public.set_receipt_number()'::regprocedure) = '4b294f53ec0dfbab2139ad417a3a98fb',
  'set_receipt_number at its 148 digest');
select pg_temp.ok((select md5(prosrc) from pg_proc where oid = 'finance_security.guard_receipt_number()'::regprocedure) = 'c0df0a97c1b6a861c2700bead3480277',
  'guard_receipt_number unchanged (122 body)');
select pg_temp.ok((select p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp'] and pg_get_userbyid(p.proowner) = 'postgres'
  from pg_proc p where p.oid = 'public.set_receipt_number()'::regprocedure), 'set_receipt_number keeps owner, definer mode and search_path');
select pg_temp.ok(not has_function_privilege(r, 'public.set_receipt_number()', 'execute'), r || ' cannot execute set_receipt_number')
  from unnest(array['anon','authenticated','service_role']) r;

-- ── Shape, seed and privileges (invariant 8) ────────────────────────────────
select pg_temp.ok((select count(*) from public.receipt_settings) = 1, 'one row');
select pg_temp.ok((select number_prefix = 'EH' and header_line1 = 'Language Center' and header_line2 = 'Centre Almaz, Casablanca' and updated_by is null
  from public.receipt_settings), 'the starting row (D3 = A)');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.receipt_settings'::regclass), 'row-level security on');
select pg_temp.ok(not exists (select 1 from pg_policies where tablename = 'receipt_settings'), 'no policy');
select pg_temp.ok(not has_table_privilege(r, 'public.receipt_settings', p), r || ' has no ' || p)
  from unnest(array['anon','authenticated','service_role']) r, unnest(array['select','insert','update','delete','truncate','references','trigger']) p;
select pg_temp.ok(coalesce((select relacl from pg_class where oid = 'public.receipt_settings'::regclass)::text, '') !~ '(^|[{,])=', 'nothing granted to PUBLIC');
select pg_temp.ok(has_function_privilege('authenticated', 'public.get_receipt_settings()', 'execute')
  and has_function_privilege('service_role', 'public.get_receipt_settings()', 'execute'), 'get_receipt_settings: authenticated and service_role');
select pg_temp.ok(has_function_privilege('authenticated', 'public.set_receipt_settings(jsonb,timestamptz)', 'execute')
  and not has_function_privilege('service_role', 'public.set_receipt_settings(jsonb,timestamptz)', 'execute'), 'set_receipt_settings: authenticated only');
select pg_temp.ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
  from unnest(array['anon','authenticated','service_role']) r,
    unnest(array['finance_security.guard_receipt_prefix()', 'finance_security.receipt_line_ok(text)']) f;
-- anon executes no function of 148 (the anonymous-role rule, migration 143).
select pg_temp.ok(not has_function_privilege('anon', f, 'execute'), 'anon cannot execute ' || f)
  from unnest(array['public.get_receipt_settings()', 'public.set_receipt_settings(jsonb,timestamptz)', 'public.set_receipt_number()',
    'finance_security.guard_receipt_prefix()', 'finance_security.receipt_line_ok(text)']) f;
select pg_temp.ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid in ('public.get_receipt_settings()'::regprocedure,
  'public.set_receipt_settings(jsonb,timestamptz)'::regprocedure, 'finance_security.guard_receipt_prefix()'::regprocedure,
  'finance_security.receipt_line_ok(text)'::regprocedure) and a.grantee = 0), 'nothing executable by PUBLIC');
select pg_temp.ok((select bool_and(p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp']) from pg_proc p
  where p.oid in ('public.get_receipt_settings()'::regprocedure, 'public.set_receipt_settings(jsonb,timestamptz)'::regprocedure,
    'finance_security.guard_receipt_prefix()'::regprocedure)), 'definer functions with a fixed search_path');
select pg_temp.ok((select count(*) from pg_trigger where tgrelid = 'public.receipt_settings'::regclass and not tgisinternal
  and tgfoid = 'finance_security.guard_receipt_prefix()'::regprocedure) = 3, 'the guard: a statement lock trigger, a row trigger and a truncate trigger');
select pg_temp.ok((select string_agg(tgname || ':' || (tgtype & 1)::text || ':' || (tgtype & 2)::text || ':' || (tgtype & 60)::text, ',' order by tgname)
  from pg_trigger where tgrelid = 'public.receipt_settings'::regclass and not tgisinternal)
  = 'receipt_settings_counter_lock:0:2:28,receipt_settings_no_truncate:0:2:32,receipt_settings_prefix_guard:1:2:28',
  'trigger kinds: statement before insert/update/delete, statement before truncate, row before insert/update/delete');
-- The checks of the table.
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'eh' $q$, '23514', null, 'lower-case prefix');
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'E' $q$, '23514', null, 'one-letter prefix');
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'ABCDEFG' $q$, '23514', null, 'seven-letter prefix');
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = '1A' $q$, '23514', null, 'prefix starting with a digit');
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'E-H' $q$, '23514', null, 'prefix with a dash');
select pg_temp.refused($q$ update public.receipt_settings set header_line1 = repeat('a', 81) $q$, '23514', null, 'line of 81 characters');
select pg_temp.refused($q$ update public.receipt_settings set header_line2 = E'a\nb' $q$, '23514', null, 'line with a line break');
select pg_temp.refused($q$ update public.receipt_settings set header_line2 = 'مركز' $q$, '23514', null, 'Arabic script (D10 = A)');
select pg_temp.refused($q$ insert into public.receipt_settings(singleton, number_prefix) values (false, 'XX') $q$, '23514', null, 'a second row');
-- The line rule: the same cases as pdfPrintable() in scripts/test-receipt-template.mjs.
select pg_temp.ok(finance_security.receipt_line_ok(v), 'printable: ' || v)
  from unnest(array['', 'Language Center', 'Centre Almaz, Casablanca', 'Éèàçù ÂÊÎÔÛ œ Œ € … ’ « » – —', repeat('a', 80), chr(160) || chr(255), '™ • Ÿ ž']) v;
select pg_temp.ok(not finance_security.receipt_line_ok(v), 'not printable: ' || coalesce(v, 'null'))
  from unnest(array[null, repeat('a', 81), E'tab\there', chr(127), chr(128), chr(159), chr(256), 'مركز', '中文', 'ﬁ', '😀']) v;

-- ── Fixture: one account per role, one pending, one auth user without profile ─
insert into auth.users(id, email, aud, role, created_at, updated_at)
select pg_temp.id(i), 'receipt-settings-' || i || '@example.invalid', 'authenticated', 'authenticated', now(), now() from generate_series(1, 8) i;
update public.profiles set role = (array['director','admin','receptionist','teacher','parent','student','pending'])[right(id::text, 1)::integer],
  full_name = 'Synthetic ' || right(id::text, 1) where id::text like '7b748000-%' and right(id::text, 1)::integer <= 7;
delete from public.profiles where id = pg_temp.id(8);
select pg_temp.ok((select count(*) from public.profiles where id::text like '7b748000-%') = 7, 'seven synthetic profiles');
select pg_temp.ok(not exists (select 1 from public.receipts), 'no receipt yet in the fixture database');

-- ── Reading the settings (review note 4) ─────────────────────────────────────
select pg_temp.act(i), pg_temp.ok((select number_prefix = 'EH' and header_line1 = 'Language Center' and header_line2 = 'Centre Almaz, Casablanca'
    and prefix_locked = false and updated_at is not null and count(*) over () = 1 from public.get_receipt_settings()),
  (array['director','admin','receptionist','teacher','parent','student'])[i] || ' reads the settings')
  from generate_series(1, 6) i;
select pg_temp.act(7);
select pg_temp.refused('select public.get_receipt_settings()', '42501', null, 'a pending account is refused');
select pg_temp.act(8);
select pg_temp.refused('select public.get_receipt_settings()', '42501', null, 'an account without a profile is refused');
select pg_temp.as_anon();
select pg_temp.refused('select public.get_receipt_settings()', '42501', null, 'anon is refused');
select pg_temp.refused($q$ select public.set_receipt_settings('{}', now()) $q$, '42501', null, 'anon cannot change');
select pg_temp.as_service();
select pg_temp.ok((select number_prefix = 'EH' and not prefix_locked from public.get_receipt_settings()), 'the service role reads the settings');
select pg_temp.refused($q$ select public.set_receipt_settings('{"header_line1":"x"}', now()) $q$, '42501', null, 'the service role cannot change');
select pg_temp.refused('select * from public.receipt_settings', '42501', null, 'the service role has no direct read');
select pg_temp.act(1);
select pg_temp.refused('select * from public.receipt_settings', '42501', null, 'no direct read');
select pg_temp.refused($q$ update public.receipt_settings set header_line1 = 'x' $q$, '42501', null, 'no direct write');
select pg_temp.refused($q$ delete from public.receipt_settings $q$, '42501', null, 'no direct delete');

-- ── Changing the settings ────────────────────────────────────────────────────
select pg_temp.act(i), pg_temp.refused(format($q$ select public.set_receipt_settings('{"header_line1":"Autre"}', %L) $q$, pg_temp.ts()),
  '42501', null, 'role ' || i || ' cannot change') from generate_series(2, 8) i;
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 0, 'no journal row yet');
select pg_temp.act(1);
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"colour":"red"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.unknown_key', 'unknown key');
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"header_line1":1}', %L) $q$, pg_temp.ts()), '22023', 'receipts.value_invalid', 'not a string');
select pg_temp.refused(format($q$ select public.set_receipt_settings('[]', %L) $q$, pg_temp.ts()), '22023', 'receipts.value_invalid', 'not an object');
select pg_temp.refused(format($q$ select public.set_receipt_settings(null, %L) $q$, pg_temp.ts()), '22023', 'receipts.value_invalid', 'null data');
select pg_temp.refused($q$ select public.set_receipt_settings('{"header_line1":"Autre"}', now() - interval '1 day') $q$, 'PT409', 'receipts.stale', 'stale version');
select pg_temp.refused($q$ select public.set_receipt_settings('{"header_line1":"Autre"}', null) $q$, 'PT409', 'receipts.stale', 'missing version');
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"number_prefix":"eh"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.prefix_invalid', 'lower-case prefix');
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"number_prefix":"ABCDEFG"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.prefix_invalid', 'long prefix');
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"number_prefix":"9X"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.prefix_invalid', 'prefix starting with a digit');
select pg_temp.refused(format($q$ select public.set_receipt_settings(%L, %L) $q$, jsonb_build_object('header_line1', repeat('a', 81)), pg_temp.ts()), '22023', 'receipts.line_too_long', 'long line');
select pg_temp.refused(format($q$ select public.set_receipt_settings(%L, %L) $q$, jsonb_build_object('header_line2', E'a\u0007b'), pg_temp.ts()), '22023', 'receipts.line_invalid', 'control character');
select pg_temp.refused(format($q$ select public.set_receipt_settings(%L, %L) $q$, jsonb_build_object('header_line2', 'مركز اللغات'), pg_temp.ts()), '22023', 'receipts.line_invalid', 'Arabic script');
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"header_line1":"  Language Center\t"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.no_change', 'no change (spaces trimmed)');
select pg_temp.ok((public.set_receipt_settings('{"header_line2":"  Centre Synthétique, Rabat  "}', pg_temp.ts())) -> 'changed' = '["header_line2"]', 'the director changes line 2 (trimmed)');
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 1, 'one journal row');
select pg_temp.ok((select actor_id = pg_temp.id(1) and action = 'UPDATE' and target_id is null and changed_columns = array['header_line2']
  and before = '{"header_line2":"Centre Almaz, Casablanca"}'::jsonb and after = '{"header_line2":"Centre Synthétique, Rabat","kind":"receipt_settings"}'::jsonb
  and actor_email = 'receipt-settings-1@example.invalid' from public.activity_log where target_table = 'receipt_settings'), 'the journal row: who, old and new value');
select pg_temp.ok((select header_line2 = 'Centre Synthétique, Rabat' and updated_by = pg_temp.id(1) from public.receipt_settings), 'row written');
select pg_temp.act(5);
select pg_temp.ok((select header_line2 = 'Centre Synthétique, Rabat' from public.get_receipt_settings()), 'a parent reads the change');
-- Before the first receipt the prefix may change (D1 = A), and an empty line is allowed.
select pg_temp.act(1);
select pg_temp.ok((public.set_receipt_settings('{"number_prefix":"ATL","header_line1":""}', pg_temp.ts())) -> 'changed' = '["number_prefix", "header_line1"]', 'prefix and line 1 changed before the first receipt');
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 2, 'one journal row per change');
-- One lock order (review note 2): the command and the guard lock the counter row first.
select pg_temp.ok(position('from public.receipt_number_counters where series = ''EH'' for update' in prosrc) > 0
  and position('from public.receipt_number_counters where series = ''EH'' for update' in prosrc)
    < position('from public.receipt_settings where singleton for update' in prosrc), 'set_receipt_settings: counter row before settings row')
  from pg_proc where oid = 'public.set_receipt_settings(jsonb,timestamptz)'::regprocedure;
select pg_temp.ok(position('from public.receipt_number_counters where series = ''EH'' for update' in prosrc)
    < position('exists (select 1 from public.receipts)' in prosrc), 'the guard locks the counter row before it looks')
  from pg_proc where oid = 'finance_security.guard_receipt_prefix()'::regprocedure;
-- A direct UPDATE or DELETE locks its settings row before a row trigger runs: the statement
-- trigger takes the counter row first (kinds checked above; the waits are proved in
-- scripts/test-receipt-prefix-concurrency.py).

-- ── Before the first receipt: delete and re-insert are allowed ───────────────
do $$ begin
  delete from public.receipt_settings;
  insert into public.receipt_settings(number_prefix, header_line1, header_line2) values ('ATL', '', 'Centre Synthétique, Rabat');
end $$;
select pg_temp.ok((select number_prefix from public.receipt_settings) = 'ATL', 'delete and re-insert before the first receipt');

-- ── Numbers (invariant 3) ────────────────────────────────────────────────────
-- A missing settings row refuses the receipt; the counter is unchanged.
do $$ declare before bigint := pg_temp.counter(); begin
  delete from public.receipt_settings;
  perform pg_temp.refused('select pg_temp.issue()', '55000', null, 'a missing settings row refuses the receipt');
  perform pg_temp.ok(pg_temp.counter() = before, 'the counter is unchanged after the refusal');
  perform pg_temp.ok(not exists (select 1 from public.receipts), 'no receipt written');
  raise exception 'rollback' using errcode = 'P0099';
exception when sqlstate 'P0099' then null;
end $$;
select pg_temp.ok((select count(*) from public.receipt_settings) = 1, 'the row is back after the rolled-back block');
-- Counter values 1, 99999 and 100000, with the settings' prefix and with « EH »; and the 122
-- body gives the same number for the same counter value and clock (prefix « EH »).
do $$ declare n text; m text; v bigint; p text; body text := (select t from body122);
  def148 text := pg_get_functiondef('public.set_receipt_number()'::regprocedure); begin
  foreach p in array array['ATL', 'EH'] loop
    update public.receipt_settings set number_prefix = p;
    foreach v in array array[0, 99998, 99999] loop
      update public.receipt_number_counters set last_value = v where series = 'EH';
      n := pg_temp.issue();
      perform pg_temp.ok(n = p || '-' || to_char(public.business_date(), 'YYYY') || '-' || lpad((v + 1)::text, greatest(5, length((v + 1)::text)), '0'),
        format('counter %s, prefix %s → %s', v + 1, p, n));
      perform pg_temp.ok(pg_temp.counter() = v + 1, 'the counter moved by one');
      set local english_hills.receipt_test_cleanup = 'on';
      delete from public.receipts;
      set local english_hills.receipt_test_cleanup = 'off';
      if p = 'EH' then
        update public.receipt_number_counters set last_value = v where series = 'EH';
        execute replace(def148, substring(def148 from position(E'\ndeclare' in def148) for position(E'\nend\n' in def148) - position(E'\ndeclare' in def148) + 5), body);
        m := pg_temp.issue();
        execute def148;
        perform pg_temp.ok(m = n, format('the 122 body gives the same number: %s = %s', m, n));
        set local english_hills.receipt_test_cleanup = 'on';
        delete from public.receipts;
        set local english_hills.receipt_test_cleanup = 'off';
      end if;
    end loop;
  end loop;
  perform pg_temp.ok(md5((select prosrc from pg_proc where oid = 'public.set_receipt_number()'::regprocedure)) = '4b294f53ec0dfbab2139ad417a3a98fb', 'the 148 body is back');
  raise exception 'rollback' using errcode = 'P0099';
exception when sqlstate 'P0099' then null;
end $$;
-- Across 31 December: issued at 23:30 UTC on 31 December the number takes 2026; at 00:00 UTC on
-- 1 January it takes 2027; the counter continues across the year.
do $$ declare body text := pg_get_functiondef('public.business_date(timestamptz)'::regprocedure); a text; b text; begin
  update public.receipt_settings set number_prefix = 'EH';
  update public.receipt_number_counters set last_value = 470 where series = 'EH';
  execute replace(body, '(p_at at time zone public.centre_utc_offset())', '(timestamptz ''2026-12-31 23:30:00+00'' at time zone public.centre_utc_offset())');
  a := pg_temp.issue();
  execute replace(body, '(p_at at time zone public.centre_utc_offset())', '(timestamptz ''2027-01-01 00:00:00+00'' at time zone public.centre_utc_offset())');
  b := pg_temp.issue();
  execute body;
  perform pg_temp.ok(a = 'EH-2026-00471' and b = 'EH-2027-00472', format('across 31 December: %s then %s', a, b));
  raise exception 'rollback' using errcode = 'P0099';
exception when sqlstate 'P0099' then null;
end $$;
select pg_temp.ok(public.business_date() = (now() at time zone 'UTC')::date, 'business_date restored');
-- A supplied number is still refused.
select pg_temp.refused($q$ insert into public.receipts(nom_prenom, date, montant_paye, receipt_number) values ('x', current_date, 1, 'ATL-2026-00001') $q$,
  '22023', null, 'a supplied number is refused');

-- ── The prefix lock (D1 = A; review note 1) ──────────────────────────────────
select pg_temp.ok(pg_temp.issue() like 'ATL-%', 'the first receipt takes the settings'' prefix');
select pg_temp.act(3);
select pg_temp.ok((select prefix_locked and number_prefix = 'ATL' from public.get_receipt_settings()), 'prefix_locked once a receipt exists');
select pg_temp.act(1);
select pg_temp.refused(format($q$ select public.set_receipt_settings('{"number_prefix":"NEW"}', %L) $q$, pg_temp.ts()), '22023', 'receipts.prefix_locked', 'the command refuses a prefix change');
select pg_temp.ok((public.set_receipt_settings('{"header_line1":"Centre Synthétique"}', pg_temp.ts())) -> 'changed' = '["header_line1"]', 'the lines still change');
select pg_temp.ok((public.set_receipt_settings('{"number_prefix":"ATL","header_line1":"Centre Synthétique bis"}', pg_temp.ts())) -> 'changed' = '["header_line1"]', 'the same prefix again is no change');
select pg_temp.owner();
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'NEW' $q$, '22023', 'receipts.prefix_locked', 'the owner cannot change the prefix');
select pg_temp.refused($q$ delete from public.receipt_settings $q$, '22023', 'receipts.prefix_locked', 'the owner cannot delete the row');
select pg_temp.refused($q$ insert into public.receipt_settings(number_prefix) values ('NEW') $q$, '22023', 'receipts.prefix_locked', 'the owner cannot insert a row');
select pg_temp.refused($q$ truncate public.receipt_settings $q$, '22023', 'receipts.prefix_locked', 'the owner cannot truncate');
select pg_temp.refused($q$ do $d$ begin delete from public.receipt_settings; insert into public.receipt_settings(number_prefix) values ('NEW'); end $d$ $q$,
  '22023', 'receipts.prefix_locked', 'delete-and-reinsert is refused');
select pg_temp.ok((select number_prefix = 'ATL' and count(*) over () = 1 from public.receipt_settings), 'the prefix and the row are unchanged');
update public.receipt_settings set number_prefix = number_prefix, header_line2 = 'Ligne opérateur';
select pg_temp.ok((select header_line2 = 'Ligne opérateur' and number_prefix = 'ATL' from public.receipt_settings), 'the owner may change a line, the same prefix is no change');
-- A voided or soft-deleted receipt still locks it.
update public.receipts set voided_at = now(), voided_by = pg_temp.id(1), void_reason = 'Annulation synthétique', deleted_at = now();
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'NEW' $q$, '22023', 'receipts.prefix_locked', 'a voided, deleted receipt still locks the prefix');
select pg_temp.ok(pg_temp.issue() like 'ATL-%', 'the next receipt keeps the series');
-- The service role has no direct path either.
select pg_temp.as_service();
select pg_temp.refused($q$ update public.receipt_settings set number_prefix = 'NEW' $q$, '42501', null, 'the service role cannot write the table');
select pg_temp.owner();

rollback;
\echo PASS receipt settings and the prefix in numbering (migration 148)
