-- Editable lists (migration 149, plan EDL-r2, ADR-024): synthetic local fixtures, fully rolled
-- back. Invariants 3, 4, 5, 7, 8, 10 and 14:
--   * the boundary: row security on the three new tables, no API write privilege on any list
--     table, the read of age bands only, lists_security without API privilege, every 149
--     function with its owner, security mode, search path and grants; no check reads a table;
--   * every column of the inventory: the set of values its constraints accept, evaluated from
--     its link and its plain checks, equals the set its 148 typed check accepted (the 148 lists
--     are embedded below, from the census); NULL as in 148; the two new links (enrollments.level,
--     charges.level) accept exactly the level names; a teacher's list as the 148 check;
--   * get_centre_lists for every real role and the service role, refused for pending, no profile
--     and anon; get_centre_list_usage and every command for the director only;
--   * the commands: add, rename, order, retire, delete and their refusals (version PT409, names,
--     system lines, the default programme, the term « en cours », in use: a level stored only on
--     an enrollment or only on a charge), one journal row per change; a stored code never changes;
--   * the four « offered » triggers: a retired item refused on a new row and on a change, a row
--     that already carries it stays editable; exactly one default programme and one current term.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('14900000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
-- Expects one SQLSTATE and, when given, one hint; the statement's effects roll back.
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
-- Runs a statement and rolls its effects back; fails if it raises.
create function pg_temp.passes(q text, label text) returns void language plpgsql as $$ begin
  begin execute q; raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then return;
    when others then raise exception 'FAIL: % refused: % (%)', label, sqlerrm, sqlstate;
  end;
end $$;
create function pg_temp.logs() returns bigint language sql security definer as $$
  select count(*) from public.activity_log where after->>'kind' = 'centre_lists' $$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$
  select version from public.programmes where code = p $$;
create function pg_temp.lver(p text, l text) returns bigint language sql security definer as $$
  select version from public.programme_levels where programme_code = p and level = l $$;
create function pg_temp.bver(c text) returns bigint language sql security definer as $$
  select version from public.age_bands where code = c $$;
create function pg_temp.tver(n text) returns bigint language sql security definer as $$
  select version from public.terms where name = n $$;
create function pg_temp.has_level(n text) returns boolean language sql security definer as $$
  select exists (select 1 from public.levels where name = n) $$;
grant execute on all functions in schema pg_temp to public;

-- Synthetic staff: 1 director, 2 admin, 3 receptionist, 4 teacher, 5 pending, 6 parent; 7 has no profile.
insert into auth.users(id, email, aud, role, created_at, updated_at)
select pg_temp.id(i), 'lists-149-' || i || '@example.invalid', 'authenticated', 'authenticated', now(), now() from generate_series(1, 7) i;
update public.profiles set role = (array['director','admin','receptionist','teacher','pending','parent'])[right(id::text, 1)::integer],
  full_name = 'Synthetic lists ' || right(id::text, 1) where id in (select pg_temp.id(i) from generate_series(1, 6) i);
delete from public.profiles where id = pg_temp.id(7);

-- ── A. The boundary (invariants 10 and 14) ──────────────────────────────────
do $$
declare t text; r text; bad text;
begin
  foreach t in array array['levels','age_bands','terms'] loop
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), t || ': row security on');
  end loop;
  foreach t in array array['programmes','programme_levels','levels','age_bands','terms'] loop
    foreach r in array array['anon','authenticated','service_role','public'] loop
      perform pg_temp.ok(not has_table_privilege(r, 'public.' || t, 'insert, update, delete, truncate, references, trigger'),
        r || ' holds no write privilege on ' || t);
    end loop;
  end loop;
  foreach t in array array['levels','terms'] loop
    foreach r in array array['anon','authenticated','service_role'] loop
      perform pg_temp.ok(not has_table_privilege(r, 'public.' || t, 'select'), r || ' cannot read ' || t || ' directly');
    end loop;
  end loop;
  perform pg_temp.ok(has_table_privilege('authenticated', 'public.age_bands', 'select')
    and not has_table_privilege('anon', 'public.age_bands', 'select') and not has_table_privilege('service_role', 'public.age_bands', 'select'),
    'age_bands: read by authenticated only (the learner rule runs as the caller)');
  perform pg_temp.ok((select string_agg(polname || ':' || polcmd::text, ',') from pg_policy where polrelid = 'public.age_bands'::regclass) = 'age_bands_read:r'
    and not exists (select 1 from pg_policy where polrelid in ('public.levels'::regclass, 'public.terms'::regclass)),
    'one read policy on age_bands; none on levels and terms');
  perform pg_temp.ok(not has_schema_privilege(x.rl, 'lists_security', 'usage'), x.rl || ': no usage on lists_security')
    from unnest(array['anon','authenticated','service_role','public']) x(rl);
  select string_agg(p.oid::regprocedure::text, ', ') into bad from pg_proc p, unnest(array['anon','authenticated','service_role']) x(rl)
  where p.pronamespace = 'lists_security'::regnamespace and has_function_privilege(x.rl, p.oid, 'execute');
  perform pg_temp.ok(bad is null, 'lists_security functions executable by an API role: ' || coalesce(bad, ''));
  -- Every 149 function: owner postgres, fixed search path; the public ones security definer.
  select string_agg(p.oid::regprocedure::text, ', ') into bad from pg_proc p
  where (p.pronamespace = 'lists_security'::regnamespace or p.oid in (select unnest(array[
      'public.get_centre_lists()','public.get_centre_list_usage()','public.centre_default_programme()',
      'public.catalogue_add_programme(jsonb)','public.catalogue_delete_programme(text,bigint)','public.catalogue_add_level(text,bigint,text)',
      'public.catalogue_save_level(text,text,bigint,jsonb)','public.catalogue_remove_level(text,text,bigint)','public.catalogue_add_age_band(jsonb)',
      'public.catalogue_save_age_band(text,bigint,jsonb)','public.catalogue_delete_age_band(text,bigint)','public.catalogue_add_term(jsonb)',
      'public.catalogue_save_term(text,bigint,jsonb)','public.catalogue_delete_term(text,bigint)','public.catalogue_save_programme(text,bigint,jsonb)']::regprocedure[])))
    and (pg_get_userbyid(p.proowner) <> 'postgres' or p.proconfig is distinct from array['search_path=pg_catalog, pg_temp']
         or (p.pronamespace = 'public'::regnamespace and not p.prosecdef));
  perform pg_temp.ok(bad is null, 'owner, search path or security mode differs: ' || coalesce(bad, ''));
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.get_centre_lists()', 'execute')
    and has_function_privilege('service_role', 'public.get_centre_lists()', 'execute')
    and has_function_privilege('service_role', 'public.centre_default_programme()', 'execute')
    and not has_function_privilege('service_role', 'public.catalogue_add_programme(jsonb)', 'execute')
    and not has_function_privilege('service_role', 'public.get_centre_list_usage()', 'execute'), 'grants of the reads and commands');
  -- Invariant 14: no check constraint depends on a function that is not immutable (none reads a table).
  select string_agg(c.conrelid::regclass || '.' || c.conname || ' → ' || p.oid::regprocedure::text, ', ') into bad
  from pg_constraint c join pg_depend d on d.classid = 'pg_constraint'::regclass and d.objid = c.oid and d.refclassid = 'pg_proc'::regclass
  join pg_proc p on p.oid = d.refobjid
  where c.contype = 'c' and p.provolatile <> 'i';
  perform pg_temp.ok(bad is null, 'check constraints calling a non-immutable function: ' || coalesce(bad, ''));
  perform pg_temp.ok(not exists (select 1 from pg_constraint where conname in ('programme_levels_valid','teachers_niveaux_autorises_check',
      'students_session_type_check','groups_session_type_check','enrollments_session_type_check','charges_session_type_check',
      'receipts_session_type_check','crm_form_mappings_default_session_type_check','groups_niveau_check','students_niveau_cefr_check',
      'assessments_niveau_actuel_check','assessments_niveau_cible_check','receipts_niveau_check','placement_tests_niveau_recommande_check',
      'portfolios_niveau_check','certificates_niveau_complete_check','students_age_category_check','groups_terme_check','portfolios_terme_check')),
    'the nineteen typed checks and programme_levels_valid are gone');
  perform pg_temp.ok((select count(*) from pg_constraint c where c.contype = 'f' and not c.convalidated and c.connamespace = 'public'::regnamespace) = 0,
    'every link is validated');
end $$;
\echo PASS boundary: privileges, row security, lists_security, function modes, no check reads a table

-- ── B. Accepted sets (invariant 4: nothing widened, nothing narrowed for English Hills) ─────
create temp table old_sets(t text, col text, kind text, accepted text[]);
insert into old_sets values
  ('students','session_type','programmes',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('groups','session_type','programmes',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('enrollments','session_type','programmes',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('charges','session_type','programmes',array['Adults','Communication Adult','Communication Junior','Legacy','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('receipts','session_type','programmes',array['Adults','Communication Adult','Communication Junior','Legacy','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('crm_form_mappings','default_session_type','programmes',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Other','Summer Camp','Yearly']::text[]),
  ('groups','niveau','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('students','niveau_cefr','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('assessments','niveau_actuel','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('assessments','niveau_cible','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('receipts','niveau','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','CECRL','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('placement_tests','niveau_recommande','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('portfolios','niveau','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('certificates','niveau_complete','levels',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
  ('students','age_category','age_bands',array['Adults (18+)','Corporate','Teens (13-17)','Young Learners (6-12)']::text[]),
  ('groups','terme','terms',array['Avr–Juin','Jan–Mar','Sept–Déc','Été']::text[]),
  ('portfolios','terme','terms',array['Avr–Juin','Jan–Mar','Sept–Déc','Été']::text[]),
  ('enrollments','level','levels',null::text[]),
  ('charges','level','levels',null::text[]);;
do $$
declare s record; x text; expr text; ok boolean; good boolean; got text[]; want text[]; cands text[]; fk record;
begin
  for s in select * from old_sets loop
    select c.conname, c.confrelid::regclass::text tgt into fk from pg_constraint c
    where c.conrelid = ('public.' || s.t)::regclass and c.contype = 'f'
      and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = s.col)];
    perform pg_temp.ok(fk.tgt = 'public.' || s.kind or fk.tgt = s.kind, s.t || '.' || s.col || ' is linked to ' || s.kind || ' (' || coalesce(fk.tgt, 'none') || ')');
    cands := case s.kind
      when 'programmes' then (select array_agg(code) from public.programmes)
      when 'levels' then (select array_agg(name) from public.levels)
      when 'age_bands' then (select array_agg(code) from public.age_bands)
      else (select array_agg(name) from public.terms) end || coalesce(s.accepted, '{}') || array['Unknown probe', 'CECRL', 'Legacy'];
    got := '{}';
    foreach x in array (select array_agg(distinct v) from unnest(cands) v) || array[null::text] loop
      ok := x is null or case s.kind
        when 'programmes' then exists (select 1 from public.programmes where code = x)
        when 'levels' then exists (select 1 from public.levels where name = x)
        when 'age_bands' then exists (select 1 from public.age_bands where code = x)
        else exists (select 1 from public.terms where name = x) end;
      for expr in select pg_get_expr(c.conbin, c.conrelid) from pg_constraint c
          where c.conrelid = ('public.' || s.t)::regclass and c.contype = 'c'
            and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = s.col)] loop
        execute format('select coalesce((%s), true) from (select $1::text as %I) q', expr, s.col) into strict good using x;
        ok := ok and good;
      end loop;
      if x is null then perform pg_temp.ok(ok, s.t || '.' || s.col || ' accepts NULL, as before');
      elsif ok then got := got || x; end if;
    end loop;
    -- New links: charges.level takes every level name (an old balance may carry CECRL);
    -- enrollments.level every name but the history level (its plain check).
    want := coalesce(s.accepted, (select array_agg(name) from public.levels where not (history and s.t = 'enrollments')));
    perform pg_temp.ok((select array_agg(v order by v) from unnest(got) v) = (select array_agg(distinct v order by v) from unnest(want) v),
      s.t || '.' || s.col || ' accepts exactly ' || case when s.accepted is null then 'the level names (new link; CECRL on charges only)' else 'its 148 list' end
      || ': got ' || array_to_string(got, '|'));
  end loop;
end $$;
-- A teacher's list: each name of the 148 check passes, the history level and an unknown name are refused.
insert into public.teachers(id, full_name, email) values (pg_temp.id(40), 'Lists teacher', 'lists-teacher@example.invalid');
select pg_temp.passes(format('update public.teachers set niveaux_autorises = %L where id = %L', array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child'], pg_temp.id(40)), 'teacher: all 36 levels of the 148 check');
select pg_temp.refused(format($q$update public.teachers set niveaux_autorises = array['A1','CECRL'] where id = %L$q$, pg_temp.id(40)), '23514', 'lists.level_unknown', 'teacher: the history level');
select pg_temp.refused(format($q$update public.teachers set niveaux_autorises = array['Bogus'] where id = %L$q$, pg_temp.id(40)), '23514', 'lists.level_unknown', 'teacher: an unknown level');
select pg_temp.refused(format($q$update public.teachers set niveaux_autorises = array['A1', null] where id = %L$q$, pg_temp.id(40)), '23514', 'lists.level_unknown', 'teacher: a null in the list');
select pg_temp.passes(format('update public.teachers set niveaux_autorises = null where id = %L', pg_temp.id(40)), 'teacher: no list');
-- Direct writes: the link's or the plain check's refusal.
select pg_temp.refused($q$insert into public.students(full_name, session_type) values ('Probe', 'Unknown probe')$q$, '23503', null, 'student: unknown programme');
select pg_temp.refused($q$insert into public.students(full_name, session_type) values ('Probe', 'Legacy')$q$, '23514', null, 'student: Legacy');
select pg_temp.refused($q$insert into public.students(full_name, session_type, niveau_cefr) values ('Probe', 'Yearly', 'CECRL')$q$, '23514', null, 'student: CECRL');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('Probe', 'Legacy', 'A1')$q$, '23514', null, 'group: Legacy');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau, terme) values ('Probe', 'Yearly', 'Child 1', 'Printemps')$q$, '23503', null, 'group: unknown term');
\echo PASS accepted sets: every inventory column accepts exactly its 148 list; enrollments.level and charges.level the level names; teachers as 148

-- ── C. Reading the lists ─────────────────────────────────────────────────────
do $$ declare i integer; begin
  foreach i in array array[1, 2, 3, 4, 6] loop
    perform pg_temp.act(i);
    perform pg_temp.ok(jsonb_array_length(public.get_centre_lists()->'programmes') = 11, 'role ' || i || ' reads the lists');
  end loop;
  perform pg_temp.as_service();
  perform pg_temp.ok(jsonb_array_length(public.get_centre_lists()->'terms') = 4, 'the service role reads the lists');
  perform pg_temp.owner();
end $$;
select pg_temp.act(5);
select pg_temp.refused('select public.get_centre_lists()', '42501', null, 'pending account');
select pg_temp.act(7);
select pg_temp.refused('select public.get_centre_lists()', '42501', null, 'no profile');
select pg_temp.as_anon();
select pg_temp.refused('select public.get_centre_lists()', '42501', null, 'anon');
select pg_temp.act(2);
select pg_temp.refused('select public.get_centre_list_usage()', '42501', null, 'usage: admin refused');
select pg_temp.act(1);
select pg_temp.ok(public.get_centre_list_usage() ?& array['programmes','levels','programme_levels','age_bands','terms'], 'usage: director reads');
select pg_temp.owner();
\echo PASS reads: every real role and the service role; pending, no profile and anon refused; usage director only

-- ── D. Director only, for every command ──────────────────────────────────────
do $$ declare i integer; q text; begin
  foreach i in array array[2, 3, 4, 6] loop
    perform pg_temp.act(i);
    foreach q in array array[
      $q$select public.catalogue_add_programme('{"label":"Probe","audience":"tous"}')$q$,
      $q$select public.catalogue_delete_programme('Summer Camp', 1)$q$,
      $q$select public.catalogue_save_programme('Summer Camp', 1, '{"label":"Été"}')$q$,
      $q$select public.catalogue_add_level('Adults', 1, 'Probe')$q$,
      $q$select public.catalogue_save_level('Adults', 'Advanced 1', 1, '{"sort_order":5}')$q$,
      $q$select public.catalogue_remove_level('Adults', 'Advanced 1', 1)$q$,
      $q$select public.catalogue_add_age_band('{"label":"Probe","min_age":1,"max_age":2}')$q$,
      $q$select public.catalogue_save_age_band('Corporate', 1, '{"label":"Entreprises"}')$q$,
      $q$select public.catalogue_delete_age_band('Corporate', 1)$q$,
      $q$select public.catalogue_add_term('{"name":"Probe"}')$q$,
      $q$select public.catalogue_save_term('Été', 1, '{"sort_order":5}')$q$,
      $q$select public.catalogue_delete_term('Été', 1)$q$] loop
      perform pg_temp.refused(q, '42501', null, 'role ' || i || ': ' || q);
    end loop;
  end loop;
  perform pg_temp.owner();
end $$;
\echo PASS commands: refused with 42501 for admin, reception, teacher and parent

-- ── E. Programmes ────────────────────────────────────────────────────────────
select pg_temp.act(1);
create temp table n0 as select pg_temp.logs() n;
select pg_temp.refused($q$select public.catalogue_add_programme('{"label":"yearly","audience":"tous"}')$q$, '22023', 'catalogue.name_taken', 'a code taken, ignoring case');
select pg_temp.refused($q$select public.catalogue_add_programme('{"label":"Programme Annuel","audience":"tous"}')$q$, '22023', 'catalogue.name_taken', 'a name taken');
select pg_temp.refused($q$select public.catalogue_add_programme('{"label":"A · B","audience":"tous"}')$q$, '22023', 'catalogue.name_invalid', 'a code with « · »');
select pg_temp.refused(format($q$select public.catalogue_add_programme('{"label":"%s","audience":"tous"}')$q$, repeat('x', 41)), '22023', 'catalogue.name_invalid', 'a code over 40 characters');
select pg_temp.refused($q$select public.catalogue_add_programme(jsonb_build_object('label', 'Bad' || chr(7), 'audience', 'tous'))$q$, '22023', 'catalogue.name_invalid', 'a control character');
select pg_temp.refused($q$select public.catalogue_add_programme('{"label":"Probe","audience":"bébés"}')$q$, '22023', 'catalogue.value_invalid', 'an unknown public');
select pg_temp.refused($q$select public.catalogue_add_programme('{"label":"Probe","audience":"tous","price":5}')$q$, '22023', 'catalogue.unsupported_change', 'an unknown key');
select pg_temp.ok(public.catalogue_add_programme('{"label":"Conversation Club","audience":"adultes","dates_required":true}')->>'code' = 'Conversation Club', 'a programme added');
select pg_temp.ok(pg_temp.logs() = (select n from n0) + 1, 'one journal row for the addition');
select pg_temp.ok((select row(active, enrollable, crm_selectable, dates_required, individual, is_default, system_line is null, sort_order)
  = row(true, true, true, true, false, false, true, 120) from public.programmes where code = 'Conversation Club'), 'its properties');
select pg_temp.ok(public.catalogue_add_level('Conversation Club', pg_temp.ver('Conversation Club'), 'Club 1')->>'level' = 'Club 1', 'a level added');
select pg_temp.ok((select min_age = 18 and max_age is null from public.programme_levels where programme_code = 'Conversation Club' and level = 'Club 1'), 'its ages follow the public');
select pg_temp.refused(format($q$select public.catalogue_add_level('Conversation Club', %s, 'club 1')$q$, pg_temp.ver('Conversation Club')), '22023', 'catalogue.name_taken', 'a level name taken, ignoring case');
select pg_temp.refused(format($q$select public.catalogue_add_level('Conversation Club', %s, 'CECRL')$q$, pg_temp.ver('Conversation Club')), '22023', 'catalogue.name_taken', 'the history level is no level of a programme');
select pg_temp.refused($q$select public.catalogue_add_level('Conversation Club', 1, 'Club 2')$q$, 'PT409', 'catalogue.programme_stale', 'a stale programme version');
select pg_temp.refused(format($q$select public.catalogue_add_level('Online', %s, 'Club 2')$q$, pg_temp.ver('Online')), '22023', 'catalogue.system_line', 'the online lines are not edited');
select pg_temp.refused(format($q$select public.catalogue_add_level('Legacy', %s, 'Club 2')$q$, pg_temp.ver('Legacy')), '22023', 'catalogue.system_line', 'the history line is not edited');
-- A level shared by two programmes: rename refused; unused level renamed; then the used one.
select pg_temp.ok(public.catalogue_save_level('Conversation Club', 'Club 1', pg_temp.lver('Conversation Club', 'Club 1'), '{"name":"Club Un"}')->>'level' = 'Club Un', 'an unused level renamed');
select pg_temp.ok(not pg_temp.has_level('Club 1') and pg_temp.has_level('Club Un'), 'the name follows');
select pg_temp.refused(format($q$select public.catalogue_save_level('Summer Camp', 'B1', %s, '{"name":"B One"}')$q$, pg_temp.lver('Summer Camp', 'B1')),
  '22023', 'catalogue.name_locked', 'a level shared with another programme keeps its name');
select pg_temp.refused($q$select public.catalogue_save_level('Adults', 'Advanced 1', 99, '{"sort_order":5}')$q$, 'PT409', 'catalogue.level_stale', 'a stale level version');
-- Label, order, rules while unused, the default.
select pg_temp.ok(public.catalogue_save_programme('Conversation Club', pg_temp.ver('Conversation Club'), '{"label":"Club de conversation","sort_order":115,"individual":true}')->>'label'
  = 'Club de conversation', 'name, order and a rule changed while unused');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Conversation Club', %s, '{"label":"programme annuel"}')$q$, pg_temp.ver('Conversation Club')),
  '22023', 'catalogue.name_taken', 'a rename onto another name');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Conversation Club', %s, '{"label":"%s"}')$q$, pg_temp.ver('Conversation Club'), repeat('y', 81)),
  '22023', 'catalogue.name_invalid', 'a name over 80 characters');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Yearly', %s, '{"active":false}')$q$, pg_temp.ver('Yearly')),
  '22023', 'catalogue.default_retire', 'the default programme is not retired');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Yearly', %s, '{"is_default":false}')$q$, pg_temp.ver('Yearly')),
  '22023', 'catalogue.default_required', 'the default is moved, never cleared');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Other', %s, '{"is_default":true}')$q$, pg_temp.ver('Other')),
  '22023', 'catalogue.system_line', 'the free line is never the default');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Online', %s, '{"label":"En ligne"}')$q$, pg_temp.ver('Online')),
  '22023', 'catalogue.system_line', 'the online lines change only « proposé aux prospects »');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Legacy', %s, '{"crm_selectable":true}')$q$, pg_temp.ver('Legacy')),
  '22023', 'catalogue.system_line', 'the history line changes nothing');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Adults', %s, '{"crm_selectable":false,"label":"x"}')$q$, pg_temp.ver('Adults')),
  '22023', 'catalogue.unsupported_change', '« proposé aux prospects » is changed alone (140)');
select pg_temp.ok(public.catalogue_save_programme('Adults', pg_temp.ver('Adults'), '{"is_default":true}')->>'is_default' = 'true', 'the default moved to Adults');
select pg_temp.ok(public.centre_default_programme() = 'Adults' and (select count(*) from public.programmes where is_default) = 1, 'one default, read by the column default');
set constraints all immediate;
set constraints all deferred;
select pg_temp.ok(public.catalogue_save_programme('Yearly', pg_temp.ver('Yearly'), '{"is_default":true}')->>'is_default' = 'true', 'the default back to Yearly');
select pg_temp.ok(public.catalogue_save_programme('Other', pg_temp.ver('Other'), '{"label":"Autre service","active":false}')->>'active' = 'false', 'the free line renamed and retired');
select pg_temp.ok(public.catalogue_save_programme('Other', pg_temp.ver('Other'), '{"label":"Autre","active":true}')->>'active' = 'true', 'and brought back');
-- Delete: unused only; never a system line or the default.
select pg_temp.refused(format($q$select public.catalogue_delete_programme('Other', %s)$q$, pg_temp.ver('Other')), '22023', 'catalogue.system_line', 'a system line is not deleted');
select pg_temp.refused(format($q$select public.catalogue_delete_programme('Yearly', %s)$q$, pg_temp.ver('Yearly')), '22023', 'catalogue.system_line', 'the default is not deleted');
select pg_temp.owner();
-- Owner-side guards: a stored code never changes, a system line never moves, the history rows never change.
select pg_temp.refused($q$update public.programmes set code = 'Yearly 2' where code = 'Yearly'$q$, '23514', 'catalogue.code_fixed', 'a programme code never changes (owner)');
select pg_temp.refused($q$update public.programmes set system_line = null where code = 'Other'$q$, '23514', 'catalogue.system_line', 'a system line keeps its role (owner)');
select pg_temp.refused($q$delete from public.programmes where code = 'Online'$q$, '23514', 'catalogue.system_line', 'a system line is never deleted (owner)');
select pg_temp.refused($q$update public.levels set name = 'CEFR' where name = 'CECRL'$q$, '23514', 'catalogue.system_line', 'the history level never changes (owner)');
select pg_temp.refused($q$insert into public.programme_levels(programme_code, level) values ('Adults', 'CECRL')$q$, '23514', 'catalogue.system_line', 'the history level joins no programme (owner)');
select pg_temp.refused($q$update public.age_bands set code = 'Adults' where code = 'Adults (18+)'$q$, '23514', 'catalogue.code_fixed', 'a band code never changes (owner)');
select pg_temp.refused($q$update public.programmes set active = true where code = 'Legacy'$q$, '23514', null, 'the history line is never offered (owner)');
select pg_temp.refused($q$update public.programmes set is_default = false where code = 'Yearly'; set constraints all immediate$q$, '23514', 'catalogue.default_required', 'no default at commit (owner)');
select pg_temp.refused($q$update public.terms set is_current = false where is_current; set constraints all immediate$q$, '23514', 'catalogue.current_term_required', 'no current term at commit (owner)');
set constraints all deferred;
select pg_temp.act(1);
select pg_temp.ok(public.catalogue_delete_programme('Conversation Club', pg_temp.ver('Conversation Club'))->>'deleted' = 'true', 'an unused programme deleted');
select pg_temp.ok(not pg_temp.has_level('Club Un'), 'its unused level name left with it');
\echo PASS programmes: add, levels, rename, order, rules, default, retire, delete and every refusal; owner-side guards

-- ── F. Retired means no new use; in use cannot be deleted ────────────────────
select public.catalogue_add_programme('{"label":"Retired Probe","audience":"adultes"}');
select public.catalogue_add_level('Retired Probe', pg_temp.ver('Retired Probe'), 'RP 1');
select public.catalogue_add_level('Retired Probe', pg_temp.ver('Retired Probe'), 'RP 2');
select public.catalogue_add_term('{"name":"Hiver"}');
select public.catalogue_add_age_band('{"label":"Seniors","min_age":60,"max_age":120}');
select pg_temp.owner();
insert into public.groups(id, name, session_type, niveau, terme) values (pg_temp.id(50), 'RP group', 'Retired Probe', 'RP 1', 'Hiver');
insert into public.students(id, full_name, session_type, niveau_cefr, age_category) values (pg_temp.id(51), 'RP learner', 'Retired Probe', 'RP 1', 'Seniors');
insert into public.students(id, full_name, session_type) values (pg_temp.id(52), 'Plain learner', 'Adults');
insert into public.groups(id, name, session_type, niveau) values (pg_temp.id(55), 'Plain group', 'Yearly', 'Child 2');
insert into public.enrollments(id, student_id, status, session_type, school_year, level)
  values (pg_temp.id(53), pg_temp.id(52), 'Confirmed', 'Retired Probe', academic_security.school_year_on(academic_security.today()), 'RP 2');
insert into public.charges(id, student_id, session_type, school_year, service_description, gross_amount, level, created_by)
  values (pg_temp.id(54), pg_temp.id(52), 'Retired Probe', academic_security.school_year_on(academic_security.today()), 'RP charge', 100, 'RP 2', pg_temp.id(1));
select pg_temp.act(1);
select pg_temp.refused(format($q$select public.catalogue_delete_programme('Retired Probe', %s)$q$, pg_temp.ver('Retired Probe')), '23503', 'catalogue.in_use', 'a used programme is not deleted');
select pg_temp.refused(format($q$select public.catalogue_save_programme('Retired Probe', %s, '{"audience":"tous"}')$q$, pg_temp.ver('Retired Probe')),
  '22023', 'catalogue.rules_locked', 'D6: the public and rules of a used programme are fixed');
select pg_temp.refused(format($q$select public.catalogue_remove_level('Retired Probe', 'RP 2', %s)$q$, pg_temp.lver('Retired Probe', 'RP 2')), '23503', 'catalogue.in_use',
  'a level stored on an enrollment and a charge is not removed');
select pg_temp.refused(format($q$select public.catalogue_save_level('Retired Probe', 'RP 2', %s, '{"name":"RP Deux"}')$q$, pg_temp.lver('Retired Probe', 'RP 2')), '22023', 'catalogue.name_locked',
  'a used level keeps its name');
select pg_temp.refused(format($q$select public.catalogue_delete_age_band('Seniors', %s)$q$, pg_temp.bver('Seniors')), '23503', 'catalogue.in_use', 'a used band is not deleted');
select pg_temp.refused(format($q$select public.catalogue_save_age_band('Seniors', %s, '{"min_age":65}')$q$, pg_temp.bver('Seniors')), '22023', 'catalogue.rules_locked', 'a used band keeps its ages');
select pg_temp.refused(format($q$select public.catalogue_delete_term('Hiver', %s)$q$, pg_temp.tver('Hiver')), '23503', 'catalogue.in_use', 'a used term is not deleted');
select pg_temp.refused(format($q$select public.catalogue_save_term('Hiver', %s, '{"name":"Hivers"}')$q$, pg_temp.tver('Hiver')), '22023', 'catalogue.name_locked', 'a used term keeps its name');
select pg_temp.owner();
-- Only an enrollment stores the level, then only a charge: the level name cannot leave its list.
update public.charges set level = null where id = pg_temp.id(54);
select pg_temp.refused($q$delete from public.levels where name = 'RP 2'$q$, '23503', null, 'a level stored only on an enrollment cannot be deleted (link)');
update public.charges set level = 'RP 2' where id = pg_temp.id(54);
update public.enrollments set level = null where id = pg_temp.id(53);
select pg_temp.refused($q$delete from public.levels where name = 'RP 2'$q$, '23503', null, 'a level stored only on a charge cannot be deleted (link)');
update public.enrollments set level = 'RP 2' where id = pg_temp.id(53);
select pg_temp.act(1);
create temp table n1 as select pg_temp.logs() n;
select public.catalogue_save_programme('Retired Probe', pg_temp.ver('Retired Probe'), '{"active":false}');
select public.catalogue_save_term('Hiver', pg_temp.tver('Hiver'), '{"active":false}');
select public.catalogue_save_age_band('Seniors', pg_temp.bver('Seniors'), '{"active":false}');
select pg_temp.ok(pg_temp.logs() = (select n from n1) + 3, 'one journal row per change (three retirements)');
-- New rows and changes refused, for staff and for the owner alike (the triggers apply to every path).
select pg_temp.owner();
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('New RP', 'Retired Probe', 'RP 1')$q$, '23514', 'lists.retired', 'a new group in a retired programme');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau, terme) values ('New term', 'Yearly', 'Child 1', 'Hiver')$q$, '23514', 'lists.retired', 'a new group in a retired term');
select pg_temp.refused($q$insert into public.students(full_name, session_type) values ('New RP', 'Retired Probe')$q$, '23514', 'lists.retired', 'a new learner in a retired programme');
select pg_temp.refused($q$insert into public.students(full_name, session_type, age_category) values ('New band', 'Yearly', 'Seniors')$q$, '23514', 'lists.retired', 'a new learner in a retired band');
select pg_temp.refused(format($q$insert into public.charges(student_id, session_type, school_year, service_description, gross_amount, created_by) values (%L, 'Retired Probe', '2026/2027', 'New', 1, %L)$q$, pg_temp.id(52), pg_temp.id(1)),
  '23514', 'lists.retired', 'a new charge in a retired programme');
select pg_temp.refused(format($q$update public.groups set session_type = 'Retired Probe', niveau = 'RP 1' where id = %L$q$, pg_temp.id(55)),
  '23514', 'lists.retired', 'a group moved into a retired programme');
-- Rows that already carry a retired item stay editable.
select pg_temp.passes(format($q$update public.groups set name = 'RP group renamed' where id = %L$q$, pg_temp.id(50)), 'a group in a retired programme stays editable');
select pg_temp.passes(format($q$update public.students set full_name = 'RP learner renamed' where id = %L$q$, pg_temp.id(51)), 'a learner in a retired programme and band stays editable');
select pg_temp.passes(format($q$update public.charges set service_description = 'RP charge edited' where id = %L$q$, pg_temp.id(54)), 'a charge in a retired programme stays editable');
-- A level retired in one programme only.
select pg_temp.act(1);
select public.catalogue_save_level('Yearly', 'Child 6', pg_temp.lver('Yearly', 'Child 6'), '{"active":false}');
select pg_temp.owner();
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau) values ('New C6', 'Yearly', 'Child 6')$q$, '23514', 'lists.retired', 'a retired level of a programme');
select pg_temp.act(1);
select public.catalogue_save_level('Yearly', 'Child 6', pg_temp.lver('Yearly', 'Child 6'), '{"active":true}');
select pg_temp.owner();
select pg_temp.passes($q$insert into public.groups(name, session_type, niveau) values ('New C6', 'Yearly', 'Child 6')$q$, 'the level brought back');
\echo PASS retired: no new use on every table and path, rows that carry it stay editable; in use refuses delete and rename

-- ── G. Terms and age bands ───────────────────────────────────────────────────
select pg_temp.act(1);
select public.catalogue_add_term('{"name":"Printemps"}');
select pg_temp.refused($q$select public.catalogue_add_term('{"name":"printemps"}')$q$, '22023', 'catalogue.name_taken', 'a term name taken');
select pg_temp.ok(public.catalogue_save_term('Printemps', pg_temp.tver('Printemps'), '{"name":"Printemps 2"}')->>'name' = 'Printemps 2', 'an unused term renamed');
select pg_temp.ok(public.catalogue_save_term('Printemps 2', pg_temp.tver('Printemps 2'), '{"is_current":true}')->>'is_current' = 'true', 'the term « en cours » moved');
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(name = 'Printemps 2') from public.terms where is_current), 'one current term');
select pg_temp.act(1);
select pg_temp.refused(format($q$select public.catalogue_save_term('Printemps 2', %s, '{"active":false}')$q$, pg_temp.tver('Printemps 2')), '22023', 'catalogue.current_term_retire', 'the current term is not retired');
select pg_temp.refused(format($q$select public.catalogue_delete_term('Printemps 2', %s)$q$, pg_temp.tver('Printemps 2')), '22023', 'catalogue.current_term_retire', 'the current term is not deleted');
select public.catalogue_save_term('Sept–Déc', pg_temp.tver('Sept–Déc'), '{"is_current":true}');
select pg_temp.ok(public.catalogue_delete_term('Printemps 2', pg_temp.tver('Printemps 2'))->>'deleted' = 'true', 'an unused term deleted');
select pg_temp.refused($q$select public.catalogue_add_age_band('{"label":"Bad","min_age":12,"max_age":6}')$q$, '22023', 'catalogue.value_invalid', 'min above max');
select pg_temp.refused($q$select public.catalogue_add_age_band('{"label":"Bad","min_age":12,"max_age":121}')$q$, '22023', 'catalogue.value_invalid', 'an age over 120');
select pg_temp.ok(public.catalogue_save_age_band('Corporate', pg_temp.bver('Corporate'), '{"label":"Entreprises"}')->>'label' = 'Entreprises', 'a band renamed (D3: its code is fixed)');
select pg_temp.ok((select code from public.age_bands where label_fr = 'Entreprises') = 'Corporate', 'the code stays');
select pg_temp.owner();
\echo PASS terms and age bands: add, rename, current term, delete, refusals
\echo PASS test-lists-149.sql
rollback;
