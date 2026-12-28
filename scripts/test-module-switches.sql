-- Module switches (migration 146, plan MSW-r2): synthetic local fixtures, fully rolled back.
-- Privileges on the table and the three functions for every role and anon; get_module_switches
-- for every real role, refused for pending, no profile and anon; set_module_switch for the
-- director only; unknown key, unavailable module, stale version, null and no-change refused;
-- one journal row per change; module_security.is_on truth table; the seed (D7 = A: all on).
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('7b746000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
create function pg_temp.ts(k text) returns timestamptz language sql security definer as $$
  select updated_at from public.center_modules where module_key = k $$;
create function pg_temp.logs() returns bigint language sql security definer as $$
  select count(*) from public.activity_log where target_table = 'center_modules' $$;
grant execute on all functions in schema pg_temp to public;

-- ── Shape, seed and privileges ──────────────────────────────────────────────
select pg_temp.ok((select count(*) from public.center_modules) = 9
  and (select bool_and(available and enabled) from public.center_modules), 'seed: nine modules, all available and on (D7 = A; 151: online on where the online programmes are offered)');
select pg_temp.ok((select array_agg(module_key order by module_key) from public.center_modules)
  = array['assessments','certificates','crm','dismissal','family_portal','messages','online','portfolios','teacher_portal'], 'the registry keys');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.center_modules'::regclass), 'row-level security on');
select pg_temp.ok(not exists (select 1 from pg_policies where tablename = 'center_modules'), 'no policy');
select pg_temp.ok(not has_table_privilege(r, 'public.center_modules', p), r || ' has no ' || p)
  from unnest(array['anon','authenticated','service_role','public']) r, unnest(array['select','insert','update','delete','truncate','references','trigger']) p
  where r <> 'public';
select pg_temp.ok((select relacl from pg_class where oid = 'public.center_modules'::regclass)::text !~ '(^|[{,])=', 'nothing granted to PUBLIC');
select pg_temp.ok(has_function_privilege('authenticated', 'public.get_module_switches()', 'execute')
  and has_function_privilege('service_role', 'public.get_module_switches()', 'execute')
  and not has_function_privilege('anon', 'public.get_module_switches()', 'execute'), 'get_module_switches: authenticated and service_role, never anon');
select pg_temp.ok(has_function_privilege('authenticated', 'public.set_module_switch(text,boolean,timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.set_module_switch(text,boolean,timestamptz)', 'execute')
  and not has_function_privilege('service_role', 'public.set_module_switch(text,boolean,timestamptz)', 'execute'), 'set_module_switch: authenticated only');
select pg_temp.ok(not has_function_privilege(r, 'module_security.is_on(text)', 'execute')
  and not has_schema_privilege(r, 'module_security', 'usage'), r || ': no is_on, no schema')
  from unnest(array['anon','authenticated','service_role']) r;
select pg_temp.ok((select bool_and(p.prosecdef and p.proconfig @> array['search_path=pg_catalog, pg_temp']) from pg_proc p
  where p.oid in ('public.get_module_switches()'::regprocedure, 'public.set_module_switch(text,boolean,timestamptz)'::regprocedure,
    'module_security.is_on(text)'::regprocedure)), 'definer functions with a fixed search_path');
select pg_temp.refused($q$ insert into public.center_modules values ('library', true, true) $q$, '23514', null, 'the check refuses an unregistered key');

-- ── Fixture: one account per role, one pending, one auth user without profile ─
insert into auth.users(id, email, aud, role, created_at, updated_at)
select pg_temp.id(i), 'module-switches-' || i || '@example.invalid', 'authenticated', 'authenticated', now(), now() from generate_series(1, 8) i;
update public.profiles set role = (array['director','admin','receptionist','teacher','parent','student','pending'])[right(id::text, 1)::integer],
  full_name = 'Synthetic ' || right(id::text, 1) where id::text like '7b746000-%' and right(id::text, 1)::integer <= 7;
delete from public.profiles where id = pg_temp.id(8);

-- ── Reading the switches ──────────────────────────────────────────────────
select pg_temp.act(i), pg_temp.ok((select count(*) from public.get_module_switches()) = 9, 'role ' || i || ' reads the switches')
  from generate_series(1, 6) i;
select pg_temp.act(7);
select pg_temp.refused('select public.get_module_switches()', '42501', null, 'pending is refused');
select pg_temp.act(8);
select pg_temp.refused('select public.get_module_switches()', '42501', null, 'no profile is refused');
select pg_temp.as_anon();
select pg_temp.refused('select public.get_module_switches()', '42501', null, 'anon has no execute');
select pg_temp.as_service();
select pg_temp.ok((select count(*) from public.get_module_switches()) = 9, 'service_role reads the switches');
select pg_temp.refused($q$ select public.set_module_switch('crm', false, now()) $q$, '42501', null, 'service_role cannot set');
select pg_temp.act(2);
select pg_temp.refused('select * from public.center_modules', '42501', null, 'no direct read');
select pg_temp.refused($q$ update public.center_modules set enabled = false $q$, '42501', null, 'no direct write');

-- ── Setting a switch ──────────────────────────────────────────────────────
select pg_temp.act(i), pg_temp.refused(format($q$ select public.set_module_switch('certificates', false, %L) $q$, pg_temp.ts('certificates')),
  '42501', null, 'role ' || i || ' cannot set') from generate_series(2, 7) i;
select pg_temp.act(8);
select pg_temp.refused(format($q$ select public.set_module_switch('certificates', false, %L) $q$, pg_temp.ts('certificates')), '42501', null, 'no profile cannot set');
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 0, 'no journal row yet');
select pg_temp.act(1);
select pg_temp.refused($q$ select public.set_module_switch('library', false, now()) $q$, '22023', 'modules.unknown', 'unknown key');
select pg_temp.refused($q$ select public.set_module_switch(null, false, now()) $q$, '22023', 'modules.unknown', 'null key');
select pg_temp.refused(format($q$ select public.set_module_switch('certificates', null, %L) $q$, pg_temp.ts('certificates')), '22023', 'modules.value_invalid', 'null value');
select pg_temp.refused($q$ select public.set_module_switch('certificates', false, now() - interval '1 day') $q$, 'PT409', 'modules.stale', 'stale version');
select pg_temp.refused($q$ select public.set_module_switch('certificates', false, null) $q$, 'PT409', 'modules.stale', 'missing version');
select pg_temp.refused(format($q$ select public.set_module_switch('certificates', true, %L) $q$, pg_temp.ts('certificates')), '22023', 'modules.no_change', 'no change');
select pg_temp.ok((public.set_module_switch('certificates', false, pg_temp.ts('certificates')))->>'enabled' = 'false', 'the director turns certificates off');
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 1, 'one journal row');
select pg_temp.ok((select actor_id = pg_temp.id(1) and action = 'UPDATE' and target_id is null and changed_columns = array['enabled']
  and before = '{"module_key":"certificates","enabled":true}'::jsonb and after->>'enabled' = 'false' and after->>'kind' = 'module_switch'
  and actor_email = 'module-switches-1@example.invalid'
  from public.activity_log where target_table = 'center_modules'), 'the journal row: who, which module, old and new value');
select pg_temp.ok((select updated_by = pg_temp.id(1) and not enabled and available from public.center_modules where module_key = 'certificates'), 'row written');
select pg_temp.act(3);
select pg_temp.ok((select not enabled from public.get_module_switches() where module_key = 'certificates'), 'reception reads it off');
select pg_temp.act(1);
select pg_temp.ok((public.set_module_switch('certificates', true, pg_temp.ts('certificates')))->>'enabled' = 'true', 'and back on');
select pg_temp.owner();
select pg_temp.ok(pg_temp.logs() = 2, 'one journal row per change');
-- The supplier lock: no command changes `available`; a module not available cannot be set.
update public.center_modules set available = false where module_key = 'portfolios';
select pg_temp.act(1);
select pg_temp.refused(format($q$ select public.set_module_switch('portfolios', false, %L) $q$, pg_temp.ts('portfolios')), '42501', 'modules.unavailable', 'unavailable module');
select pg_temp.ok((select available = false and enabled from public.get_module_switches() where module_key = 'portfolios'), 'the read shows it unavailable');

-- ── is_on truth table ─────────────────────────────────────────────────────
select pg_temp.owner();
update public.center_modules set available = true, enabled = true where module_key = 'crm';
update public.center_modules set available = true, enabled = false where module_key = 'dismissal';
update public.center_modules set available = false, enabled = true where module_key = 'messages';
update public.center_modules set available = false, enabled = false where module_key = 'assessments';
select pg_temp.ok(module_security.is_on('crm'), 'on and available → on');
select pg_temp.ok(not module_security.is_on('dismissal'), 'off → off');
select pg_temp.ok(not module_security.is_on('messages'), 'not available → off');
select pg_temp.ok(not module_security.is_on('assessments'), 'neither → off');
select pg_temp.ok(not module_security.is_on('library') and not module_security.is_on(null), 'unknown or null → off');
delete from public.center_modules where module_key = 'crm';
select pg_temp.ok(not module_security.is_on('crm'), 'missing row → off');
-- No existing function calls is_on (D1 = A).
select pg_temp.ok(not exists (select 1 from pg_proc p where p.prosrc ilike '%module_security.is_on%' and p.oid <> 'module_security.is_on(text)'::regprocedure),
  'no existing function calls is_on');

rollback;
\echo PASS module switches (migration 146)
