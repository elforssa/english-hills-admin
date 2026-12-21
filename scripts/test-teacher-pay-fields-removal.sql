-- Teacher pay fields removal (plan teacher-pay-fields-removal.md TPF-r1, migration 145):
-- permanent rollback-only acceptance on a database at the current migrations. Synthetic
-- local fixtures only; everything is rolled back.
--   1. the catalogue scan of the migration (its function, byte for byte: the 144 → 145
--      rehearsal compares the two texts), column names included: nothing, no exception;
--   2. public.teachers has exactly the twelve kept columns and the contract_type check;
--   3. no column-level grant on teachers; the table ACL has no anon and no PUBLIC;
--   4. the six policies and five triggers of teachers, by name;
--   5. view_teacher_compensation is held by director and admin only (capability unchanged);
--   6. the direction creates and edits a teacher without the pay fields; a statement that
--      names a removed column is an unknown column, director included; the activity log of
--      the change carries no pay key.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('f1459000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
create function pg_temp.refused(q text, st text, label text) returns void language plpgsql as $$
declare s text; m text; begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics s = returned_sqlstate, m = message_text;
    if s is distinct from st then raise exception 'FAIL: % raised % / %', label, s, m; end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', label;
end $$;

do $$ begin
  perform pg_temp.ok(exists (select 1 from supabase_migrations.schema_migrations where version = '145'), 'migration 145 is applied');
end $$;

-- ── 1. Catalogue scan (the function of migration 145, unchanged) ───────────────
create function pg_temp.tpf145_names(columns boolean) returns text language sql stable as $f$
  with schemas as (
    select n.oid, n.nspname from pg_namespace n
    where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'),
  tokens(t) as (values ('taux_horaire|salaire_mensuel|\miban\M')),
  found(what) as (
    select 'relation '||s.nspname||'.'||c.relname from pg_class c join schemas s on s.oid = c.relnamespace, tokens where c.relname ~* t
    union all select 'type '||s.nspname||'.'||y.typname from pg_type y join schemas s on s.oid = y.typnamespace, tokens where y.typname ~* t
    union all select 'column '||c.oid::regclass||'.'||a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid join schemas s on s.oid = c.relnamespace, tokens
      where columns and a.attnum > 0 and not a.attisdropped and a.attname ~* t
    union all select 'column default '||c.oid::regclass||'.'||a.attname from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
      join pg_class c on c.oid = d.adrelid join schemas s on s.oid = c.relnamespace, tokens where pg_get_expr(d.adbin, d.adrelid) ~* t
    union all select 'constraint '||k.conname||' on '||coalesce(k.conrelid::regclass::text, k.contypid::regtype::text) from pg_constraint k join schemas s on s.oid = k.connamespace, tokens
      where k.conname ~* t or pg_get_constraintdef(k.oid) ~* t
    union all select 'index '||i.indexrelid::regclass from pg_index i join pg_class c on c.oid = i.indexrelid join schemas s on s.oid = c.relnamespace, tokens
      where pg_get_indexdef(i.indexrelid) ~* t
    union all select 'trigger '||g.tgname||' on '||g.tgrelid::regclass from pg_trigger g join pg_class c on c.oid = g.tgrelid join schemas s on s.oid = c.relnamespace, tokens
      where g.tgname ~* t or pg_get_triggerdef(g.oid) ~* t
    union all select 'policy '||p.polname||' on '||p.polrelid::regclass from pg_policy p join pg_class c on c.oid = p.polrelid join schemas s on s.oid = c.relnamespace, tokens
      where p.polname ~* t or coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~* t or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~* t
    union all select 'view '||c.oid::regclass from pg_class c join schemas s on s.oid = c.relnamespace, tokens
      where c.relkind in ('v', 'm') and pg_get_viewdef(c.oid) ~* t
    union all select 'function '||p.oid::regprocedure from pg_proc p join schemas s on s.oid = p.pronamespace, tokens
      where p.proname ~* t or pg_get_function_arguments(p.oid) ~* t or coalesce(p.prosrc, '') ~* t
    union all select 'comment on '||d.classoid::regclass||' '||d.objoid from pg_description d, tokens where d.description ~* t
      and not (d.classoid = 'pg_proc'::regclass and exists (select 1 from pg_proc p where p.oid = d.objoid and p.pronamespace in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace))))
  select string_agg(what, '; ' order by what) from found
$f$;
select pg_temp.ok(pg_temp.tpf145_names(true) is null, 'the catalogue names no teacher pay column: ' || coalesce(pg_temp.tpf145_names(true), ''));

-- ── 2. The twelve kept columns and the contract_type check ─────────────────────
select pg_temp.ok((select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end, ', ' order by a.attname)
  from pg_attribute a where a.attrelid = 'public.teachers'::regclass and a.attnum > 0 and not a.attisdropped)
  = 'certifications text[], contract_type text, created_at timestamp with time zone not null, deleted_at timestamp with time zone, '
    'email text not null, full_name text not null, id uuid not null, niveaux_autorises text[], notes text, photo_url text, telephone text, '
    'updated_at timestamp with time zone not null', 'teachers has exactly the twelve kept columns');
select pg_temp.ok(exists (select 1 from pg_constraint k where k.conrelid = 'public.teachers'::regclass and k.conname = 'teachers_contract_type_check'
  and pg_get_constraintdef(k.oid) = 'CHECK ((contract_type = ANY (ARRAY[''Employé''::text, ''Freelance''::text])))'), 'the contract_type check is kept');

-- ── 3. Privileges ─────────────────────────────────────────────────────────────
select pg_temp.ok(not exists (select 1 from pg_attribute a where a.attrelid = 'public.teachers'::regclass and a.attacl is not null),
  'no column-level grant on teachers');
select pg_temp.ok(not exists (select 1 from pg_class c, aclexplode(c.relacl) x where c.oid = 'public.teachers'::regclass
    and (x.grantee = 0 or x.grantee = 'anon'::regrole)), 'the teachers ACL has no anon and no PUBLIC');
select pg_temp.ok(has_table_privilege('authenticated', 'public.teachers', 'select, insert, update')
    and not has_table_privilege('anon', 'public.teachers', 'select'), 'table privileges: authenticated as before, anon none');

-- ── 4. Policies and triggers ───────────────────────────────────────────────────
select pg_temp.ok((select string_agg(polname, ',' order by polname) from pg_policy where polrelid = 'public.teachers'::regclass)
  = 'receptionist_deny,teachers HR staff only,teachers admin insert,teachers admin select,teachers admin update,teachers soft delete filter',
  'the six teacher policies');
select pg_temp.ok((select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.teachers'::regclass and not tgisinternal)
  = 'log_activity_t,portal_normalize_emails,receptionist_no_truncate,set_teachers_updated_at,storage_teacher_binding'
    || case when exists (select 1 from supabase_migrations.schema_migrations where version = '149') then ',teachers_levels_guard' else '' end,
  'the five teacher triggers, and teachers_levels_guard once 149 is applied');

-- ── 5. The compensation capability is unchanged ────────────────────────────────
select pg_temp.ok((select roles from operational_security.capability_roles() where capability = 'view_teacher_compensation')
  = array['director', 'admin'], 'view_teacher_compensation: director and admin only');
select pg_temp.ok(operational_security.role_has_capability('director', 'view_teacher_compensation')
  and operational_security.role_has_capability('admin', 'view_teacher_compensation')
  and not operational_security.role_has_capability('receptionist', 'view_teacher_compensation')
  and not operational_security.role_has_capability('teacher', 'view_teacher_compensation')
  and not operational_security.role_has_capability('parent', 'view_teacher_compensation')
  and not operational_security.role_has_capability('student', 'view_teacher_compensation'), 'no other role sees the full teacher record');

-- ── 6. The direction's form path, without the pay fields ───────────────────────
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
values (pg_temp.id(1), 'tpf145-director@example.test', 'authenticated', 'authenticated', now(), now(), now());
update public.profiles set role = 'director' where id = pg_temp.id(1);
select pg_temp.act(1);
insert into public.teachers(id, full_name, email, telephone, contract_type, certifications, niveaux_autorises, photo_url, notes)
values (pg_temp.id(100), 'TPF145 Teacher', 'tpf145-teacher@example.test', '0600000145', 'Employé', array['CELTA'], array['A1'], '', 'TPF145 note');
update public.teachers set contract_type = 'Freelance', notes = 'TPF145 note 2' where id = pg_temp.id(100);
select pg_temp.ok((select contract_type = 'Freelance' and notes = 'TPF145 note 2' from public.teachers where id = pg_temp.id(100)),
  'the director creates and edits a teacher without the pay fields');
select pg_temp.refused(format('update public.teachers set iban = %L where id = %L', 'X', pg_temp.id(100)), '42703', 'iban is an unknown column for the director');
select pg_temp.refused(format('select taux_horaire from public.teachers where id = %L', pg_temp.id(100)), '42703', 'taux_horaire is an unknown column for the director');
select pg_temp.refused(format('insert into public.teachers(full_name, email, salaire_mensuel) values (%L, %L, 1)', 'X', 'tpf145-x@example.test'), '42703',
  'salaire_mensuel is an unknown column for the director');
select pg_temp.owner();
select pg_temp.ok(not exists (select 1 from public.activity_log l where l.target_table = 'teachers' and l.target_id = pg_temp.id(100)
    and (coalesce(l.before, '{}') ?| array['taux_horaire', 'salaire_mensuel', 'iban'] or coalesce(l.after, '{}') ?| array['taux_horaire', 'salaire_mensuel', 'iban']
      or coalesce(l.changed_columns, '{}') && array['taux_horaire', 'salaire_mensuel', 'iban']))
  and (select count(*) from public.activity_log l where l.target_table = 'teachers' and l.target_id = pg_temp.id(100)) = 2,
  'the activity log of the create and the edit carries no pay key');

\echo 'PASS teacher pay fields removal (145): catalogue scan, twelve columns, privileges, policies, triggers, capability, direction path'
rollback;
