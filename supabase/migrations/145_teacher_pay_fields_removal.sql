-- Removing the teacher pay fields (plan TPF-r1, approved by the owner on 2026-11-30 with
-- D1–D6 = A; Tier 3: a destructive change of Production data on the teachers table that the
-- HR isolation of migration 043 protects). Migration 145, after Release B (144).
-- Plan and record: docs/architecture/plans/teacher-pay-fields-removal.md (« Migration 145 »
-- and « Requirements bound by the review »).
--
-- What goes: the columns taux_horaire, salaire_mensuel and iban of public.teachers. Nothing
-- else in the database names them (no dependency, function, view, policy, constraint,
-- index, trigger, default, comment or column grant: checked below, fail closed). No
-- CASCADE. No function, policy, grant, trigger or capability is created, changed or dropped.
-- contract_type, its check and the capability view_teacher_compensation stay.
--
-- Dropping a column rewrites no row. The migration proves it: the twelve kept columns of
-- every record, the row versions (xmin, ctid), the activity-log count, the table ACL, its
-- policies and its trigger definitions are compared before and after.
--
-- One transaction: the file holds its own begin and commit (as 122 and 144 do), because the
-- CLI runs a migration file statement by statement. A release wrapper that adds its own
-- transaction (dry run, ledger row) strips these two lines and keeps everything between.
-- No psql-only command appears in this file.
--
-- Data guard (requirement T-N2). Records that hold a value: taux_horaire not null;
-- salaire_mensuel not null; iban with at least one character after trimming. With none, the
-- migration needs no declaration. Otherwise the operator declares, in the same session,
--   set tpf.acknowledged_values = '{"taux_horaire": 1, "salaire_mensuel": 0, "iban": 0, "sha256": "<64 hex>"}'
-- with the counts the owner approved and the SHA-256 that the read-only query below returned
-- at step T2. The migration recomputes both under its lock and refuses on any difference, so
-- a value added, moved to another teacher or changed after the approval stops the release.
-- The T2 query (read-only; counts and the hash only, never a value; the rehearsal checks
-- that it equals the migration's own computation):
--   select jsonb_build_object('taux_horaire', count(*) filter (where taux_horaire is not null), 'salaire_mensuel', count(*) filter (where salaire_mensuel is not null), 'iban', count(*) filter (where btrim(coalesce(iban, '')) <> ''), 'sha256', encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(id, taux_horaire, salaire_mensuel, iban)::text, E'\n' order by id) filter (where taux_horaire is not null or salaire_mensuel is not null or btrim(coalesce(iban, '')) <> ''), ''), 'UTF8')), 'hex')) as tpf_t2 from public.teachers;
--
-- After commit the values exist only in the backup dump (D1 = A: no export). The shape can
-- come back empty with scripts/rollback/145_teacher_pay_fields_restore.sql (its own owner
-- approval; read its header for what follows on Production).

begin;

-- ---------------------------------------------------------------------------
-- 1. Lock first, so no write lands between the checks and the drop. A busy table stops
--    the migration after the timeout (nothing changed) instead of queueing the desk.
-- ---------------------------------------------------------------------------
set local lock_timeout = '5s';
lock table public.teachers in access exclusive mode;

-- The catalogue search of steps 2 and 7: every place in any schema but the system ones
-- where an object could name a pay column. With columns = true it also looks at column
-- names (after the drop). Temporary function: the pg_temp schemas are outside the search.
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

-- ---------------------------------------------------------------------------
-- 2. Catalogue preconditions (fail closed).
-- ---------------------------------------------------------------------------
do $$
declare shape text; hits text;
begin
  select string_agg(a.attname||' '||format_type(a.atttypid, a.atttypmod), ', ' order by a.attname) into shape
  from pg_attribute a where a.attrelid = 'public.teachers'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname in ('taux_horaire', 'salaire_mensuel', 'iban');
  if shape is distinct from 'iban text, salaire_mensuel numeric(12,2), taux_horaire numeric(12,2)' then
    raise exception 'Migration 145: public.teachers does not have the three pay columns with their 001 types (found: %)', coalesce(shape, 'none')
      using errcode = '55000';
  end if;
  if exists (select 1 from pg_depend d join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
      where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.teachers'::regclass
        and a.attname in ('taux_horaire', 'salaire_mensuel', 'iban')) then
    raise exception 'Migration 145: an object depends on a teacher pay column' using errcode = '55000';
  end if;
  hits := pg_temp.tpf145_names(false);
  if hits is not null then
    raise exception 'Migration 145: the catalogue names a teacher pay column: %', hits using errcode = '55000';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.teachers'::regclass and a.attacl is not null) then
    raise exception 'Migration 145: public.teachers has a column-level grant' using errcode = '55000';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Data guard (fail closed, requirement T-N2).
-- ---------------------------------------------------------------------------
do $$
declare
  raw text := btrim(coalesce(current_setting('tpf.acknowledged_values', true), ''));
  declared jsonb;
  actual jsonb;
  k text;
begin
  select jsonb_build_object('taux_horaire', count(*) filter (where taux_horaire is not null), 'salaire_mensuel', count(*) filter (where salaire_mensuel is not null), 'iban', count(*) filter (where btrim(coalesce(iban, '')) <> ''), 'sha256', encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(id, taux_horaire, salaire_mensuel, iban)::text, E'\n' order by id) filter (where taux_horaire is not null or salaire_mensuel is not null or btrim(coalesce(iban, '')) <> ''), ''), 'UTF8')), 'hex')) into actual from public.teachers;
  if raw = '' then
    if (actual->>'taux_horaire')::bigint + (actual->>'salaire_mensuel')::bigint + (actual->>'iban')::bigint > 0 then
      raise exception 'Migration 145: % teacher records hold an hourly rate, % a monthly salary, % an IBAN, and no count is declared (tpf.acknowledged_values)',
        actual->>'taux_horaire', actual->>'salaire_mensuel', actual->>'iban' using errcode = '55000';
    end if;
    return;
  end if;
  begin
    declared := raw::jsonb;
  exception when others then
    raise exception 'Migration 145: tpf.acknowledged_values is not a JSON object' using errcode = '22023';
  end;
  if jsonb_typeof(declared) <> 'object' then
    raise exception 'Migration 145: tpf.acknowledged_values is not a JSON object' using errcode = '22023';
  end if;
  select string_agg(d, ', ' order by d) into k from jsonb_object_keys(declared) d where d not in ('taux_horaire', 'salaire_mensuel', 'iban', 'sha256');
  if k is not null then
    raise exception 'Migration 145: tpf.acknowledged_values names an unknown key: %', k using errcode = '22023';
  end if;
  foreach k in array array['taux_horaire', 'salaire_mensuel', 'iban'] loop
    if not declared ? k or jsonb_typeof(declared->k) <> 'number' or (declared->>k) !~ '^[0-9]+$' then
      raise exception 'Migration 145: tpf.acknowledged_values.% is missing or not a count', k using errcode = '22023';
    end if;
  end loop;
  if (declared->>'taux_horaire')::bigint + (declared->>'salaire_mensuel')::bigint + (declared->>'iban')::bigint > 0
     and (jsonb_typeof(declared->'sha256') is distinct from 'string' or (declared->>'sha256') !~ '^[0-9a-f]{64}$') then
    raise exception 'Migration 145: tpf.acknowledged_values declares values without their SHA-256 (64 lower-case hex)' using errcode = '22023';
  end if;
  foreach k in array array['taux_horaire', 'salaire_mensuel', 'iban'] loop
    if (declared->>k)::bigint <> (actual->>k)::bigint then
      raise exception 'Migration 145: % records hold a value of %, tpf.acknowledged_values declares %', actual->>k, k, declared->>k using errcode = '55000';
    end if;
  end loop;
  if (actual->>'taux_horaire')::bigint + (actual->>'salaire_mensuel')::bigint + (actual->>'iban')::bigint > 0
     and declared->>'sha256' <> actual->>'sha256' then
    raise exception 'Migration 145: the records that hold a value differ from the approved ones (SHA-256 mismatch)' using errcode = '55000';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Starting picture. The twelve kept columns are named, so the same function reads the
--    table before and after the drop.
-- ---------------------------------------------------------------------------
create temporary table tpf145_picture(phase text primary key, state jsonb not null) on commit drop;
create function pg_temp.tpf145_state() returns jsonb language sql stable as $f$
  select jsonb_build_object(
    'teachers', (select count(*) from public.teachers),
    'kept_columns', (select encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(t.id, t.created_at, t.updated_at, t.full_name, t.photo_url,
        t.telephone, t.email, t.contract_type, t.certifications, t.niveaux_autorises, t.notes, t.deleted_at)::text, E'\n' order by t.id), ''), 'UTF8')), 'hex') from public.teachers t),
    'row_versions', (select encode(sha256(convert_to(coalesce(string_agg(t.id||':'||t.xmin||':'||t.ctid, E'\n' order by t.id), ''), 'UTF8')), 'hex') from public.teachers t),
    'activity_log', (select count(*) from public.activity_log l where l.target_table = 'teachers'),
    'acl', (select jsonb_build_array(c.relowner::regrole::text, c.relrowsecurity, c.relforcerowsecurity,
        (select jsonb_agg(a::text order by a::text) from unnest(c.relacl) a)) from pg_class c where c.oid = 'public.teachers'::regclass),
    'policies', (select encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check)::text, E'\n' order by p.policyname), ''), 'UTF8')), 'hex')
        from pg_policies p where p.schemaname = 'public' and p.tablename = 'teachers'),
    'triggers', (select encode(sha256(convert_to(coalesce(string_agg(g.tgname||':'||g.tgenabled::text||':'||pg_get_triggerdef(g.oid), E'\n' order by g.tgname), ''), 'UTF8')), 'hex')
        from pg_trigger g where g.tgrelid = 'public.teachers'::regclass and not g.tgisinternal))
$f$;
insert into tpf145_picture values ('start', pg_temp.tpf145_state());

-- ---------------------------------------------------------------------------
-- 5. The drop (catalogue only: no row is written, no row trigger fires).
-- ---------------------------------------------------------------------------
alter table public.teachers drop column taux_horaire, drop column salaire_mensuel, drop column iban;

-- ---------------------------------------------------------------------------
-- 6. Ending picture: equal to the starting one, or the migration rolls back.
-- ---------------------------------------------------------------------------
do $$
declare a jsonb := (select state from tpf145_picture where phase = 'start'); b jsonb := pg_temp.tpf145_state(); k text;
begin
  for k in select jsonb_object_keys(a) loop
    if a->k is distinct from b->k then
      raise exception 'Migration 145: teachers % changed (% → %)', k, a->k, b->k using errcode = 'XX000';
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Catalogue scan, now over column names too: nothing, with no exception. teachers has
--    exactly the twelve kept columns and the contract_type check.
-- ---------------------------------------------------------------------------
do $$
declare hits text := pg_temp.tpf145_names(true); kept text;
begin
  if hits is not null then
    raise exception 'Migration 145: the catalogue still names a teacher pay column: %', hits using errcode = 'XX000';
  end if;
  select string_agg(a.attname, ',' order by a.attname) into kept from pg_attribute a
  where a.attrelid = 'public.teachers'::regclass and a.attnum > 0 and not a.attisdropped;
  if kept is distinct from 'certifications,contract_type,created_at,deleted_at,email,full_name,id,niveaux_autorises,notes,photo_url,telephone,updated_at' then
    raise exception 'Migration 145: public.teachers does not have exactly the twelve kept columns (%)', kept using errcode = 'XX000';
  end if;
  if not exists (select 1 from pg_constraint k where k.conrelid = 'public.teachers'::regclass and k.conname = 'teachers_contract_type_check'
      and pg_get_constraintdef(k.oid) = 'CHECK ((contract_type = ANY (ARRAY[''Employé''::text, ''Freelance''::text])))') then
    raise exception 'Migration 145: the contract_type check is missing or changed' using errcode = 'XX000';
  end if;
end $$;
drop function pg_temp.tpf145_state();
drop function pg_temp.tpf145_names(boolean);

-- ---------------------------------------------------------------------------
-- 8. PostgREST reads the new schema.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;
