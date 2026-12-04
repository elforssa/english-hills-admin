-- Unused features removal (plan unused-features-removal.md UFR-r1, Release B, migration 144):
-- permanent rollback-only acceptance on a database at the current migrations. Synthetic
-- local fixtures only; everything is rolled back.
--   1. the catalogue scan of the migration: no schema but the system ones names a removed
--      object, except the two request-fingerprint lines of create_charge_payment_financial;
--   2. the capability list has no payroll or leave capability, for any role;
--   3. the homework purpose is refused everywhere (reserve command, write check, registry
--      check, notification type check);
--   4. search_students_page has no formule filter: the 12-argument signature is gone, the
--      11-argument one keeps its posture and answers;
--   5. the removed tables and columns are gone; the teacher visibility is the group link only;
--   6. an old client that still sends plan_type in a payment payload is accepted and nothing
--      stores it.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('f1449000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
  perform pg_temp.ok(exists (select 1 from supabase_migrations.schema_migrations where version = '144'), 'migration 144 is applied');
end $$;

-- ── 1. Catalogue scan (the same query as step 12 of the migration) ────────────
do $$
declare
  tokens constant text := 'premium|plan_type|p_plan|payroll|leave_request|learning_assessment';
  hits text; lines text[];
begin
  with schemas as (
    select n.oid, n.nspname from pg_namespace n
    where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'),
  found(what) as (
    select 'schema '||s.nspname from schemas s where s.nspname ~* tokens
    union all select 'relation '||s.nspname||'.'||c.relname from pg_class c join schemas s on s.oid = c.relnamespace where c.relname ~* tokens
    union all select 'type '||s.nspname||'.'||t.typname from pg_type t join schemas s on s.oid = t.typnamespace where t.typname ~* tokens
    union all select 'column '||c.oid::regclass||'.'||a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid join schemas s on s.oid = c.relnamespace
      where a.attnum > 0 and not a.attisdropped and a.attname ~* tokens
    union all select 'column default '||c.oid::regclass||'.'||a.attname from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
      join pg_class c on c.oid = d.adrelid join schemas s on s.oid = c.relnamespace where pg_get_expr(d.adbin, d.adrelid) ~* tokens
    union all select 'constraint '||k.conname||' on '||coalesce(k.conrelid::regclass::text, k.contypid::regtype::text) from pg_constraint k join schemas s on s.oid = k.connamespace
      where k.conname ~* tokens or pg_get_constraintdef(k.oid) ~* tokens
    union all select 'index '||i.indexrelid::regclass from pg_index i join pg_class c on c.oid = i.indexrelid join schemas s on s.oid = c.relnamespace
      where pg_get_indexdef(i.indexrelid) ~* tokens
    union all select 'trigger '||t.tgname||' on '||t.tgrelid::regclass from pg_trigger t join pg_class c on c.oid = t.tgrelid join schemas s on s.oid = c.relnamespace
      where t.tgname ~* tokens or pg_get_triggerdef(t.oid) ~* tokens
    union all select 'policy '||p.polname||' on '||p.polrelid::regclass from pg_policy p join pg_class c on c.oid = p.polrelid join schemas s on s.oid = c.relnamespace
      where p.polname ~* tokens or coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~* tokens or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~* tokens
    union all select 'view '||c.oid::regclass from pg_class c join schemas s on s.oid = c.relnamespace
      where c.relkind in ('v', 'm') and pg_get_viewdef(c.oid) ~* tokens
    union all select 'function '||p.oid::regprocedure||case when p.prosrc ~* tokens then ' body' else ' name or arguments' end
      from pg_proc p join schemas s on s.oid = p.pronamespace
      where (p.proname ~* tokens or pg_get_function_arguments(p.oid) ~* tokens or coalesce(p.prosrc, '') ~* tokens)
        and p.oid <> 'public.create_charge_payment_financial(jsonb)'::regprocedure
    union all select 'comment on '||d.classoid::regclass||' '||d.objoid from pg_description d where d.description ~* tokens
      and not (d.classoid = 'pg_proc'::regclass and exists (select 1 from pg_proc p where p.oid = d.objoid and p.pronamespace in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace))))
  select string_agg(what, '; ' order by what) into hits from found;
  perform pg_temp.ok(hits is null, 'catalogue scan: ' || coalesce(hits, ''));
  select array_agg(btrim(l) order by o) into lines
  from pg_proc p, regexp_split_to_table(p.prosrc, E'\n') with ordinality as x(l, o)
  where p.oid = 'public.create_charge_payment_financial(jsonb)'::regprocedure and l ~* tokens;
  perform pg_temp.ok(lines is not distinct from array[
      'v_fingerprint_plan text := nullif(btrim(p_payload->>''plan_type''),'''');',
      '''plan_type'',case when v_charge_id is null and v_session = ''Yearly'' then v_fingerprint_plan end,'],
    'the payment command names plan_type only in its two replay-fingerprint lines: ' || coalesce(array_to_string(lines, ' | '), ''));
end $$;

-- ── 2. Capability list ────────────────────────────────────────────────────────
do $$
declare r text; c text; begin
  perform pg_temp.ok(not exists (select 1 from operational_security.capability_roles() x
    where x.capability in ('manage_payroll', 'view_leave_requests', 'decide_leave_requests')), 'no payroll or leave capability row');
  foreach r in array array['director', 'admin', 'receptionist', 'teacher', 'parent', 'student', 'pending'] loop
    foreach c in array array['manage_payroll', 'view_leave_requests', 'decide_leave_requests'] loop
      perform pg_temp.ok(operational_security.role_has_capability(r, c) is false, r || ' has no ' || c);
    end loop;
  end loop;
  -- The kept capabilities of the same roles still answer (the list was not emptied).
  perform pg_temp.ok(operational_security.role_has_capability('director', 'view_teacher_compensation')
    and operational_security.role_has_capability('receptionist', 'add_teacher')
    and not operational_security.role_has_capability('receptionist', 'view_teacher_compensation'), 'kept capabilities unchanged');
end $$;

-- ── Fixture: one account per role, a teacher, a group, two learners ─────────
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'ufr144-t-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now()
from generate_series(1, 6) i;
update public.profiles p set role = r.role
from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student')) r(i, role)
where p.id = pg_temp.id(r.i);
insert into public.teachers(id, full_name, email) values (pg_temp.id(100), 'UFR144 Teacher', 'ufr144-t-4@example.test');
update public.profiles set linked_teacher_id = pg_temp.id(100) where id = pg_temp.id(4);
insert into public.students(id, full_name, status, session_type) values
  (pg_temp.id(200), 'Permanent144 Member', 'Enrolled', 'Yearly'),
  (pg_temp.id(201), 'Permanent144 Other', 'Enrolled', 'Yearly');
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at) values
  (pg_temp.id(200), 'parent', pg_temp.id(5), 'ufr144-t-5@example.test', 'active', now()),
  (pg_temp.id(200), 'self', pg_temp.id(6), 'ufr144-t-6@example.test', 'active', now());
set local session_replication_role = replica;
insert into public.groups(id, name, session_type, niveau, annee, teacher_id) values
  (pg_temp.id(300), 'UFR144 group', 'Yearly', 'Child 1', '2026-2027', pg_temp.id(100));
insert into public.enrollments(id, student_id, group_id, status, session_type, level, school_year) values
  (pg_temp.id(400), pg_temp.id(200), pg_temp.id(300), 'Validated', 'Yearly', 'Child 1', '2026/2027');
set local session_replication_role = origin;

-- ── 3. The homework purpose is refused everywhere ─────────────────────────────
do $$ declare i integer; begin
  for i in 1..6 loop
    perform pg_temp.ok(storage_security.can_write(pg_temp.id(i), 'premium_homework', pg_temp.id(200), null, null) is false,
      'can_write refuses the homework purpose for account ' || i);
    perform pg_temp.act(i);
    perform pg_temp.refused(format('select public.reserve_storage_asset(%L, %L)', 'premium_homework', pg_temp.id(200)), '42501',
      'reserve_storage_asset refuses the homework purpose for account ' || i);
    perform pg_temp.owner();
  end loop;
  -- The kept purposes still answer as before for the same accounts.
  perform pg_temp.ok(storage_security.can_write(pg_temp.id(1), 'student_photo', pg_temp.id(200), null, null)
    and storage_security.can_write(pg_temp.id(3), 'student_photo', pg_temp.id(200), null, null)
    and storage_security.can_write(pg_temp.id(4), 'portfolio', pg_temp.id(200), null, null)
    and not storage_security.can_write(pg_temp.id(4), 'portfolio', pg_temp.id(201), null, null)
    and storage_security.can_write(pg_temp.id(6), 'portfolio', pg_temp.id(200), null, null)
    and not storage_security.can_write(pg_temp.id(5), 'student_photo', pg_temp.id(200), null, null), 'kept purposes unchanged');
end $$;
select pg_temp.refused($q$insert into public.storage_assets(bucket_id, object_path, purpose, student_id, uploader_id)
  values ('documents', 'assets/ufr144-probe', 'premium_homework', 'f1449000-0000-4000-8000-0000000000c8', 'f1449000-0000-4000-8000-000000000001')$q$,
  '23514', 'the registry check refuses the homework purpose');
select pg_temp.refused($q$insert into public.notifications(type, recipient_email, subject, message) values ('premium_homework', 'x@example.test', 's', 'm')$q$,
  '23514', 'the notification type check refuses the homework type');
insert into public.notifications(type, recipient_email, subject, message) values ('general', 'ufr144@example.test', 's', 'm');

-- ── 4. search_students_page without a formule filter ──────────────────────────
do $$ declare f regprocedure := to_regprocedure('public.search_students_page(text,text,text,text,text,boolean,text,integer,integer,text,text)'); begin
  perform pg_temp.ok(to_regprocedure('public.search_students_page(text,text,text,text,text,boolean,text,text,integer,integer,text,text)') is null,
    'the 12-argument signature is gone');
  perform pg_temp.ok(f is not null, 'the 11-argument signature exists');
  perform pg_temp.ok((select count(*) from pg_proc where proname = 'search_students_page' and pronamespace = 'public'::regnamespace) = 1, 'one signature only');
  perform pg_temp.ok(pg_get_function_arguments(f) !~* 'plan', 'no formule argument');
  -- Same posture as the 143 function: security invoker (row policies apply), stable, fixed search_path.
  perform pg_temp.ok((select not prosecdef and provolatile = 's' and proconfig = array['search_path=pg_catalog, pg_temp'] from pg_proc where oid = f),
    'invoker, stable, fixed search_path');
  perform pg_temp.ok(has_function_privilege('authenticated', f, 'execute') and has_function_privilege('service_role', f, 'execute')
    and not has_function_privilege('anon', f, 'execute'), 'authenticated and service_role, not anon');
end $$;
select pg_temp.act(1);
select pg_temp.ok((public.search_students_page(p_search => 'Permanent144', p_status => 'all_shown', p_page_size => 50)->>'count')::integer = 2,
  'the director finds both learners');
select pg_temp.refused($q$select public.search_students_page(p_search => 'Permanent144', p_plan => 'Premium')$q$, '42883', 'a p_plan argument is refused');
select pg_temp.act(3);
select pg_temp.ok((public.search_students_page(p_search => 'Permanent144', p_status => 'all_shown', p_page_size => 50)->>'count')::integer = 2,
  'reception finds both learners');
select pg_temp.owner();

-- ── 5. Removed objects and the teacher visibility ─────────────────────────────
do $$ declare t text; begin
  foreach t in array array['premium_groups', 'premium_group_memberships', 'premium_sessions', 'premium_attendance',
      'premium_homework_submissions', 'payroll', 'leave_requests', 'learning_assessments'] loop
    perform pg_temp.ok(to_regclass('public.' || t) is null, t || ' is gone');
  end loop;
  perform pg_temp.ok(not exists (select 1 from pg_attribute where not attisdropped and attnum > 0 and (
      (attrelid = 'public.students'::regclass and attname in ('plan_type', 'premium_start_date', 'premium_end_date'))
      or (attrelid in ('public.charges'::regclass, 'public.receipts'::regclass, 'public.charge_balances'::regclass) and attname = 'plan_type')
      or (attrelid = 'public.storage_assets'::regclass and attname = 'premium_session_id')
      or (attrelid = 'public.storage_asset_bindings'::regclass and attname = 'premium_submission_id'))), 'the removed columns are gone');
  perform pg_temp.ok(to_regprocedure('public.report_payroll_by_teacher(integer)') is null
    and to_regprocedure('public.reserve_premium_homework_asset(uuid,uuid)') is null
    and to_regprocedure('public.can_access_premium_group(uuid)') is null, 'the removed functions are gone');
  -- 144 kept the teacher pay columns (owner decision); migration 145 (plan TPF-r1) removes
  -- them. contract_type stays in both. This suite also runs at 144 in the 143 → 144
  -- rehearsal, so the expectation follows the ledger.
  perform pg_temp.ok((select count(*) from pg_attribute where attrelid = 'public.teachers'::regclass and not attisdropped
    and attname = 'contract_type') = 1, 'contract_type kept');
  perform pg_temp.ok((select count(*) from pg_attribute where attrelid = 'public.teachers'::regclass and not attisdropped
    and attname in ('taux_horaire', 'salaire_mensuel', 'iban'))
    = case when exists (select 1 from supabase_migrations.schema_migrations where version = '145') then 0 else 3 end,
    'teacher pay columns: kept by 144, absent once 145 is applied');
end $$;
select pg_temp.act(4);
select pg_temp.ok(public.teacher_can_see_student(pg_temp.id(200)) and not public.teacher_can_see_student(pg_temp.id(201)),
  'a teacher sees the learner of the group, not another learner');
select pg_temp.act(1);
select pg_temp.ok(not public.teacher_can_see_student(pg_temp.id(200)), 'the director has no teacher link');
select pg_temp.owner();

-- ── 6. An old client still sends plan_type ────────────────────────────────────
alter table public.receipts disable trigger on_receipt_created;
select pg_temp.act(1);
do $$ declare r jsonb; k uuid := gen_random_uuid(); r2 jsonb; begin
  r := public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(201), 'session_type', 'Yearly', 'school_year', '2026/2027',
    'plan_type', 'Premium', 'gross_amount', 3000, 'payment_amount', 500, 'payment_date', public.business_date(),
    'payment_method', 'Espèces', 'idempotency_key', k));
  perform pg_temp.ok(r->>'charge_id' is not null and r->>'receipt_id' is not null, 'a payload with plan_type is accepted');
  r2 := public.create_charge_payment(jsonb_build_object('student_id', pg_temp.id(201), 'session_type', 'Yearly', 'school_year', '2026/2027',
    'plan_type', 'Premium', 'gross_amount', 3000, 'payment_amount', 500, 'payment_date', public.business_date(),
    'payment_method', 'Espèces', 'idempotency_key', k));
  perform pg_temp.ok((r2->>'replayed')::boolean and r2->>'receipt_id' = r->>'receipt_id', 'the same request replays');
  perform pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', pg_temp.id(201),
    'session_type', 'Yearly', 'school_year', '2026/2027', 'plan_type', 'Standard', 'gross_amount', 3000, 'payment_amount', 500,
    'payment_date', public.business_date(), 'payment_method', 'Espèces', 'idempotency_key', k)), 'P0001',
    'the same key with another plan value is a conflict (the fingerprint keeps the old field)');
  perform pg_temp.ok((select service_description from public.charges where id = (r->>'charge_id')::uuid) = 'Yearly · 2026/2027'
    and not ((select to_jsonb(c) from public.charges c where id = (r->>'charge_id')::uuid) ? 'plan_type')
    and not ((select to_jsonb(x) from public.receipts x where id = (r->>'receipt_id')::uuid) ? 'plan_type')
    and (select balance from public.charge_balances where id = (r->>'charge_id')::uuid) = 2500, 'nothing stores the formule; the balance holds');
end $$;
select pg_temp.owner();

\echo 'PASS unused features removal (144): catalogue scan, capabilities, homework purpose, search without formule, removed objects, old payloads'
rollback;
