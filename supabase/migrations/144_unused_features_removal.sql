-- Removing four unused features, Release B: the database (plan UFR-r1, approved by the
-- owner on 2026-11-28 with D1–D5 = A; Tier 3: finance records, permissions, a destructive
-- change of Production data). Migration 144, after the anonymous privileges of 143.
-- Plan and record: docs/architecture/plans/unused-features-removal.md (« Release B —
-- database », its order of operations, catalogue scan and before/after proof).
--
-- What goes:
--  * eight tables with their 57 policies, triggers, indexes and grants: the five workshop
--    tables, payroll, leave_requests and learning_assessments (plain DROP TABLE, no CASCADE);
--  * fifteen functions (the workshop commands, guards and triggers, the homework storage
--    binding, the payroll report);
--  * on students: the formule column, the two workshop dates, their two checks and the
--    entitlement trigger;
--  * on the storage registry: the homework purpose, the session column of storage_assets
--    and the submission column of storage_asset_bindings (with their keys and index);
--    the homework notification type; the registry rows and notifications of that kind;
--  * D1 = A: the formule column of charges and receipts and of the charge_balances view,
--    with the three checks that constrain it. Dropping a column rewrites no row; the
--    digests below prove that no amount, receipt number, receipt text, balance, counter
--    or row version changes;
--  * the capabilities view_leave_requests, decide_leave_requests and manage_payroll (the
--    JavaScript list loses them in the same pull request; ADR-018 parity).
--
-- Rebuilt from their latest definitions (bodies read with pg_get_functiondef on a database
-- at 143; each one is checked below against the 143 body before it is replaced):
-- teacher_can_see_student (071), storage_security.can_write and resolve_storage_asset (133),
-- reserve_storage_asset and storage_security.immutable_key (052),
-- portal_security.readiness_failures and log_activity (123), report_years (124),
-- operational_security.capability_roles (135), save_receptionist_student (141),
-- search_students_page (140; its p_plan argument goes, so a new 11-argument function takes
-- the grants of the 12-argument one, which is dropped), create_charge_payment_financial
-- (125; its two inserts stop naming the column; the request-fingerprint lines that read the
-- word from the request payload stay byte for byte, so a retry of a request committed
-- before 144 still returns its receipt) and the view charge_balances (122).
--
-- Kept: past activity_log rows (D4); the teacher pay columns; every other function, policy
-- and grant. crm_reserve_without_payment declares charge_balances%rowtype and selects *
-- from the view; it is not rebuilt and resolves the re-created view (rehearsed, including
-- from a session opened before 144).
--
-- One transaction: the file holds its own begin and commit (as 122 does), because the CLI
-- runs a migration file statement by statement. A release wrapper that adds its own
-- transaction (dry run, ledger row) must strip these two lines and keep everything between. It refuses to start while a workshop student, a homework file or an
-- undeclared row of a removed table remains (guards below), and it raises if any finance
-- digest moves or if the catalogue still names a removed object at its end.
-- Export declaration, only when a removed set holds rows (none on a new database):
--   set ufr.exported_rows = '{"payroll": 3, ...}'   (exact count per set, keys listed below)
--   set ufr.export_sha256 = '<sha256 of the export>'
-- There is no restore script: after commit, recovery is a forward fix or the full dump.

begin;

-- ---------------------------------------------------------------------------
-- 0. Preconditions: migration 143 is applied and every body this file replaces is the
--    143 one (a later or hand-made definition stops the migration).
-- ---------------------------------------------------------------------------
do $$
declare
  expected constant jsonb := '{
    "teacher_can_see_student(uuid)": "b536286d8bcf8733d814ce59676a4d20",
    "storage_security.can_write(uuid,text,uuid,uuid,uuid)": "6ff82aad5ee8f0fd84c77cab32fa3846",
    "resolve_storage_asset(uuid)": "7896f75dbf579293b2a8478896cc99e9",
    "reserve_storage_asset(text,uuid,uuid,uuid)": "ce094125b14563e478076c0852974b52",
    "storage_security.immutable_key()": "8b44e7756f3c0dd339ce073dac7b15c9",
    "portal_security.readiness_failures()": "eed4ea8ace8b7cf0b46e91e2a9260f74",
    "log_activity()": "8bffafcf94b7fdf42ff9b2a16f4fda26",
    "report_years()": "49401115cd120a99a416daccd3845a9d",
    "operational_security.capability_roles()": "0a35e8dfd3121129059edbf56dc843d8",
    "save_receptionist_student(uuid,timestamp with time zone,jsonb)": "2619822c81b521ac3f805a2ed579bf6e",
    "search_students_page(text,text,text,text,text,boolean,text,text,integer,integer,text,text)": "28ce062ba32ef5ad6a6158b9b7bb762f",
    "create_charge_payment_financial(jsonb)": "a2bfad67d438f7b539e5f210b4cdabc7"}';
  k text; actual text;
begin
  if has_table_privilege('anon', 'public.students', 'select') then
    raise exception 'Migration 144: needs migration 143 (anon privileges)' using errcode = '55000';
  end if;
  for k in select jsonb_object_keys(expected) loop
    select md5(p.prosrc) into actual from pg_proc p where p.oid = to_regprocedure(k);
    if actual is distinct from expected->>k then
      raise exception 'Migration 144: % is not the 143 definition (md5 %); re-read it before rebuilding', k, actual using errcode = '55000';
    end if;
  end loop;
  if md5(pg_get_viewdef('public.charge_balances'::regclass)) <> 'a82606bda28dc50dd0b4883b09599d5a' then
    raise exception 'Migration 144: the view charge_balances is not the 122 definition' using errcode = '55000';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Review note 2 of the approval record: the finance tables are locked before the first
-- digest, so a payment committed in between cannot make the migration refuse. charges and
-- receipts are altered below anyway (access exclusive from the start: no lock upgrade);
-- the counters and the request ledger only refuse writes. A busy table stops the
-- migration after the timeout instead of queueing the desk behind it.
-- ---------------------------------------------------------------------------
set local lock_timeout = '10s';
lock table public.charges, public.receipts in access exclusive mode;
lock table public.receipt_number_counters, public.financial_requests in share row exclusive mode;

-- ---------------------------------------------------------------------------
-- 1. Guards (fail closed).
-- ---------------------------------------------------------------------------
do $$
declare
  declared jsonb;
  sha text := nullif(btrim(coalesce(current_setting('ufr.export_sha256', true), '')), '');
  counts jsonb; k text; n bigint; unknown text;
begin
  if exists (select 1 from public.students s where s.plan_type = 'Premium'
      or s.premium_start_date is not null or s.premium_end_date is not null) then
    raise exception 'Migration 144: a student is still on the workshop formule or has workshop dates; run supabase/manual/ufr_premium_students_to_standard.sql first'
      using errcode = '55000';
  end if;
  if exists (select 1 from public.storage_assets a join storage.objects o on o.bucket_id = a.bucket_id and o.name = a.object_path
      where a.purpose = 'premium_homework' or a.premium_session_id is not null) then
    raise exception 'Migration 144: a homework file is still in Storage; export it and delete it through the Storage API first'
      using errcode = '55000';
  end if;
  if exists (select 1 from public.storage_assets a where a.premium_session_id is not null and a.purpose <> 'premium_homework')
     or exists (select 1 from public.storage_asset_bindings b join public.storage_assets a on a.id = b.asset_id
       where (b.premium_submission_id is not null) <> (a.purpose = 'premium_homework')) then
    raise exception 'Migration 144: a registry row links a workshop object to a kept purpose (unexpected shape)' using errcode = '55000';
  end if;
  begin
    declared := coalesce(nullif(btrim(coalesce(current_setting('ufr.exported_rows', true), '')), ''), '{}')::jsonb;
  exception when others then
    raise exception 'Migration 144: ufr.exported_rows is not a JSON object' using errcode = '22023';
  end;
  if jsonb_typeof(declared) <> 'object' then
    raise exception 'Migration 144: ufr.exported_rows is not a JSON object' using errcode = '22023';
  end if;
  counts := jsonb_build_object(
    'premium_groups', (select count(*) from public.premium_groups),
    'premium_group_memberships', (select count(*) from public.premium_group_memberships),
    'premium_sessions', (select count(*) from public.premium_sessions),
    'premium_attendance', (select count(*) from public.premium_attendance),
    'premium_homework_submissions', (select count(*) from public.premium_homework_submissions),
    'payroll', (select count(*) from public.payroll),
    'leave_requests', (select count(*) from public.leave_requests),
    'learning_assessments', (select count(*) from public.learning_assessments),
    'premium_homework_assets', (select count(*) from public.storage_assets where purpose = 'premium_homework'),
    'premium_homework_bindings', (select count(*) from public.storage_asset_bindings where premium_submission_id is not null),
    'premium_homework_notifications', (select count(*) from public.notifications where type = 'premium_homework'));
  select string_agg(d, ', ') into unknown from jsonb_object_keys(declared) d where not counts ? d;
  if unknown is not null then
    raise exception 'Migration 144: ufr.exported_rows names an unknown set: %', unknown using errcode = '22023';
  end if;
  for k, n in select key, value::bigint from jsonb_each_text(counts) loop
    if declared ? k and (jsonb_typeof(declared->k) <> 'number' or (declared->>k) !~ '^[0-9]+$') then
      raise exception 'Migration 144: ufr.exported_rows.% is not a row count', k using errcode = '22023';
    end if;
    if n > 0 and not declared ? k then
      raise exception 'Migration 144: % holds % rows and no export is declared (ufr.exported_rows)', k, n using errcode = '55000';
    end if;
    if declared ? k and (declared->>k)::bigint <> n then
      raise exception 'Migration 144: % holds % rows, ufr.exported_rows declares %', k, n, declared->>k using errcode = '55000';
    end if;
  end loop;
  if declared <> '{}'::jsonb and (sha is null or sha !~ '^[0-9a-f]{64}$') then
    raise exception 'Migration 144: an export is declared without its SHA-256 (ufr.export_sha256)' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Starting finance digests (plan « Before/after proof »). The formule column is left
--    out of every digest, so the same function reads the tables before and after.
-- ---------------------------------------------------------------------------
create temporary table ufr144_finance(phase text primary key, state jsonb not null) on commit drop;
create function pg_temp.ufr144_finance_state() returns jsonb language sql stable as $f$
  select jsonb_build_object(
    'charges', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg((to_jsonb(c) - 'plan_type')::text, E'\n' order by c.id), ''), 'UTF8')), 'hex') from public.charges c),
    'receipts', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg((to_jsonb(r) - 'plan_type')::text, E'\n' order by r.id), ''), 'UTF8')), 'hex') from public.receipts r),
    'balances', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(b.id, b.net_amount, b.paid_amount, b.balance, b.settlement_status)::text, E'\n' order by b.id), ''), 'UTF8')), 'hex')
                  ||':'||coalesce(sum(b.net_amount), 0)||':'||coalesce(sum(b.paid_amount), 0)||':'||coalesce(sum(b.balance), 0) from public.charge_balances b),
    'counters', (select coalesce(jsonb_agg(to_jsonb(n) order by n.series), '[]') from public.receipt_number_counters n),
    'sequence', (select jsonb_build_array(s.last_value, s.is_called) from public.receipt_number_seq s),
    'charge_versions', (select encode(sha256(convert_to(coalesce(string_agg(c.id||':'||c.xmin||':'||c.ctid, E'\n' order by c.id), ''), 'UTF8')), 'hex') from public.charges c),
    'receipt_versions', (select encode(sha256(convert_to(coalesce(string_agg(r.id||':'||r.xmin||':'||r.ctid, E'\n' order by r.id), ''), 'UTF8')), 'hex') from public.receipts r),
    'financial_requests', (select count(*) from public.financial_requests),
    'charge_discount_reasons', (select count(*) from public.charge_discount_reasons),
    'view', (select jsonb_build_array(c.relowner::regrole::text, c.reloptions,
               (select jsonb_agg(x order by x) from (select case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type||':'||a.is_grantable x from aclexplode(c.relacl) a) g))
             from pg_class c where c.oid = 'public.charge_balances'::regclass))
$f$;
insert into ufr144_finance values ('start', pg_temp.ufr144_finance_state());

-- ---------------------------------------------------------------------------
-- 3. Retained functions, rebuilt so that none names an object about to go. Owner,
--    security mode, search_path and grants are kept (create or replace keeps them).
-- ---------------------------------------------------------------------------
-- teacher_can_see_student (071): the two workshop clauses go; the group and enrollment
-- link stays.
CREATE OR REPLACE FUNCTION public.teacher_can_see_student(p_student uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select public.teacher_can_access_student_group(p_student,null);
$function$;

-- storage_security.can_write (133): the homework purpose leaves the admin/director list and
-- the student/parent branch that read the workshop formule goes.
CREATE OR REPLACE FUNCTION storage_security.can_write(actor uuid, purpose text, sid uuid, tid uuid, eid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
 select actor is not null and exists (
   select 1 from public.profiles p where p.id=actor and (
     (p.role in ('admin','director') and purpose in ('student_photo','teacher_photo','portfolio','enrollment_document'))
     or (p.role='receptionist' and purpose in ('student_photo','enrollment_document')
       and sid is not null and (purpose='student_photo' and eid is null or
         purpose='enrollment_document' and eid is not null))
     -- RPW-r2 items 17 and 18p: a portfolio file of a learner, a teacher photo (never pay).
     or (operational_security.role_has_capability(p.role, 'manage_learning_records') and purpose='portfolio'
       and sid is not null and eid is null and tid is null)
     or (operational_security.role_has_capability(p.role, 'add_teacher') and purpose='teacher_photo'
       and sid is null and eid is null)
     or (purpose='portfolio' and exists(select 1 from public.students s where s.id=sid and s.deleted_at is null and (
       (p.role='student' and portal_security.family_linked(p.id, s.id)) or
       (p.role='teacher' and portal_security.teacher_member(p.linked_teacher_id, s.id)))))
   )
 ) and (sid is null or exists(select 1 from public.students where id=sid and deleted_at is null))
 and (tid is null or exists(select 1 from public.teachers where id=tid and deleted_at is null))
 and (eid is null or exists(select 1 from public.enrollments where id=eid and student_id=sid))
$function$;

-- resolve_storage_asset (133): the homework purpose and its two workshop joins go.
CREATE OR REPLACE FUNCTION public.resolve_storage_asset(p_asset_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare a public.storage_assets; allowed boolean; caller_role text; begin
 select p.role into caller_role from public.profiles p where p.id=auth.uid();
 select * into a from public.storage_assets where id=p_asset_id;
 if auth.uid() is null or a.id is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if a.state='staff_only' then
   allowed:=a.purpose='legacy_unclassified' and caller_role in ('admin','director')
     and not exists(select 1 from public.storage_asset_bindings b where b.asset_id=a.id);
 elsif a.state='active' and a.purpose in ('student_photo','teacher_photo','portfolio','enrollment_document') then
   select exists(select 1 from public.storage_asset_bindings b
     left join public.students s on s.id=a.student_id
     left join public.portfolios pf on pf.id=b.portfolio_id
     where b.asset_id=a.id and (
       caller_role in ('admin','director') or
       -- RPW-r2 item 17: a portfolio file she may read (her portfolio rows are readable).
       (caller_role='receptionist' and a.purpose='portfolio' and s.deleted_at is null and pf.id is not null) or
       (caller_role='receptionist' and a.purpose in ('student_photo','enrollment_document','teacher_photo')
         and (a.purpose='teacher_photo' and exists(select 1 from public.teachers t
           where t.id=a.teacher_id and t.deleted_at is null) or
           a.purpose in ('student_photo','enrollment_document') and s.deleted_at is null
             and (a.purpose='student_photo' and b.student_photo_id=s.id or
               a.purpose='enrollment_document' and b.enrollment_id=a.enrollment_id
                 and exists(select 1 from public.enrollments e where e.id=a.enrollment_id and e.student_id=s.id)))) or
       (a.purpose in ('student_photo','portfolio') and s.deleted_at is null and (
         (caller_role='parent' and portal_security.family_linked(auth.uid(), s.id) and (a.purpose='student_photo' or pf.visible_to_parent is true)) or
         (caller_role='student' and portal_security.family_linked(auth.uid(), s.id) and (a.purpose='student_photo' or pf.visible_to_student is true)) or
         (caller_role='teacher' and portal_security.teacher_sees(s.id, null))
       ))
     )) into allowed;
 else allowed:=false;
 end if;
 if allowed is not true or not exists(
   select 1 from storage.objects o where o.bucket_id=a.bucket_id and o.name=a.object_path and o.version=a.object_version
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 return jsonb_build_object('bucket',a.bucket_id,'path',a.object_path);
end $function$;

-- reserve_storage_asset (052): the literal refusal of the homework purpose goes (an unknown
-- purpose is refused by can_write, and the registry check no longer admits it).
CREATE OR REPLACE FUNCTION public.reserve_storage_asset(p_purpose text, p_student_id uuid DEFAULT NULL::uuid, p_teacher_id uuid DEFAULT NULL::uuid, p_enrollment_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare a public.storage_assets; begin
  if storage_security.can_write(auth.uid(),p_purpose,p_student_id,p_teacher_id,p_enrollment_id) is not true
    or (p_purpose='portfolio' and p_student_id is null)
    or (p_purpose='enrollment_document' and (p_student_id is null or p_enrollment_id is null))
    or (p_purpose<>'teacher_photo' and p_teacher_id is not null)
    or (p_purpose='teacher_photo' and p_student_id is not null)
    or (p_purpose<>'enrollment_document' and p_enrollment_id is not null) then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  insert into public.storage_assets(bucket_id,object_path,purpose,student_id,teacher_id,enrollment_id,uploader_id)
  values(case when p_purpose='portfolio' then 'portfolios' else 'documents' end,
    'assets/'||gen_random_uuid()::text,p_purpose,p_student_id,p_teacher_id,p_enrollment_id,auth.uid()) returning * into a;
  return jsonb_build_object('id',a.id,'bucket',a.bucket_id,'path',a.object_path);
end $function$;

-- storage_security.immutable_key (052): the workshop session column leaves the compared key.
CREATE OR REPLACE FUNCTION storage_security.immutable_key()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
begin
  if (new.id,new.bucket_id,new.object_path,new.purpose,new.uploader_id) is distinct from
     (old.id,old.bucket_id,old.object_path,old.purpose,old.uploader_id) then
    raise exception 'Immutable asset identity' using errcode='42501';
  end if;
  return new;
end $function$;

-- portal_security.readiness_failures (123): the « workshop tables are not empty » check goes.
CREATE OR REPLACE FUNCTION portal_security.readiness_failures()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select array_remove(array[
    case when portal_security.office_profile() is null then 'office recipient is not configured' end,
    case when exists (select 1 from public.students s where s.deleted_at is null and nullif(btrim(s.email), '') is not null
        group by lower(btrim(s.email)) having count(*) > 10)
      then 'an address is on more than 10 learner files' end,
    case when exists (select 1 from pg_constraint c where c.conname in ('students_email_normalized',
        'students_parent_email_normalized', 'teachers_email_normalized') and not c.convalidated)
      then 'e-mail normalisation constraints are not validated' end], null)
$function$;

-- log_activity (123): the column lists of the three removed staff tables go.
CREATE OR REPLACE FUNCTION public.log_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  v_actor_id     uuid;
  v_actor_email  text;
  v_target_id    uuid;
  v_before       jsonb;
  v_after        jsonb;
  v_changed      text[];
  k              text;
  v_safe_columns text[];
begin
  -- ── Per-table allowlist of columns whose VALUES are safe to snapshot.
  -- Anything not in the allowlist gets '<redacted>' in before/after.
  v_safe_columns := case tg_table_name
    when 'profiles' then
      array['id', 'role', 'created_at', 'updated_at']
    when 'students' then
      array['id', 'status', 'age_category', 'niveau_cefr',
            'groupe_id', 'deleted_at', 'created_at', 'updated_at']
    when 'teachers' then
      array['id', 'contract_type', 'deleted_at', 'created_at', 'updated_at']
    when 'enrollments' then
      array['id', 'student_id', 'group_id', 'status', 'date_inscription',
            'created_at', 'updated_at']
    when 'receipts' then
      array['id', 'student_id', 'statut_paiement', 'mode_paiement',
            'deleted_at', 'created_at', 'updated_at']
    when 'payments' then
      array['id', 'student_id', 'receipt_id', 'mode_paiement',
            'deleted_at', 'created_at', 'updated_at']
    when 'certificates' then
      array['id', 'student_id', 'niveau_complete', 'terme', 'annee',
            'date_emission', 'issued', 'created_at', 'updated_at']
    when 'assessments' then
      array['id', 'student_id', 'group_id', 'terme', 'note_oral', 'note_ecrit',
            'note_devoirs', 'note_finale', 'poids_oral', 'poids_ecrit', 'poids_devoirs',
            'niveau_actuel', 'niveau_cible', 'created_at', 'updated_at']
    when 'placement_tests' then
      array['id', 'student_id', 'date_test', 'heure', 'score', 'niveau_recommande',
            'status', 'groupe_affecte_id', 'crm_lead_id', 'created_at', 'updated_at']
    when 'portfolios' then
      array['id', 'student_id', 'terme', 'annee', 'niveau', 'project_type',
            'teacher_id', 'visible_to_parent', 'visible_to_student', 'created_by',
            'created_at', 'updated_at']
    when 'attendance' then
      array['id', 'student_id', 'group_id', 'session_date', 'status',
            'created_at', 'updated_at']
    else
      array['id', 'created_at', 'updated_at']
  end;

  v_actor_id := auth.uid();
  if v_actor_id is not null then
    select p.email into v_actor_email
      from public.profiles p where p.id = v_actor_id;
  end if;

  if tg_op = 'INSERT' then
    v_before    := null;
    v_after     := to_jsonb(new);
    v_target_id := (v_after->>'id')::uuid;
  elsif tg_op = 'UPDATE' then
    v_before    := to_jsonb(old);
    v_after     := to_jsonb(new);
    v_target_id := (v_after->>'id')::uuid;

    v_changed := array[]::text[];
    for k in select jsonb_object_keys(v_after) loop
      if k = 'updated_at' then continue; end if;
      if (v_before->k) is distinct from (v_after->k) then
        v_changed := array_append(v_changed, k);
      end if;
    end loop;

    if array_length(v_changed, 1) is null then
      return new;
    end if;
  else -- DELETE
    v_before    := to_jsonb(old);
    v_after     := null;
    v_target_id := (v_before->>'id')::uuid;
  end if;

  -- ── PII scrub: replace VALUES of sensitive columns with '<redacted>'.
  -- We rebuild before/after one key at a time so the structure is
  -- preserved for downstream tooling, but only allowlisted columns keep
  -- their real values.
  if v_before is not null then
    declare
      v_scrubbed jsonb := '{}'::jsonb;
    begin
      for k in select jsonb_object_keys(v_before) loop
        if k = any(v_safe_columns) then
          v_scrubbed := v_scrubbed || jsonb_build_object(k, v_before->k);
        else
          v_scrubbed := v_scrubbed || jsonb_build_object(k, to_jsonb('<redacted>'::text));
        end if;
      end loop;
      v_before := v_scrubbed;
    end;
  end if;

  if v_after is not null then
    declare
      v_scrubbed jsonb := '{}'::jsonb;
    begin
      for k in select jsonb_object_keys(v_after) loop
        if k = any(v_safe_columns) then
          v_scrubbed := v_scrubbed || jsonb_build_object(k, v_after->k);
        else
          v_scrubbed := v_scrubbed || jsonb_build_object(k, to_jsonb('<redacted>'::text));
        end if;
      end loop;
      v_after := v_scrubbed;
    end;
  end if;

  insert into public.activity_log
    (actor_id, actor_email, action, target_table,
     target_id, changed_columns, before, after)
  values
    (v_actor_id, v_actor_email, tg_op, tg_table_name,
     v_target_id, v_changed, v_before, v_after);

  return coalesce(new, old);
end;
$function$;

-- report_years (124): the payroll years branch goes.
CREATE OR REPLACE FUNCTION public.report_years()
 RETURNS TABLE(year integer, is_current boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  with current_year as (select extract(year from public.business_date())::integer as y)
  select y.year, y.year = (select c.y from current_year c) from (
    select (select c.y from current_year c) - g as year from pg_catalog.generate_series(0, 2) g
    union
    select distinct extract(year from r.date)::integer from public.receipts r where r.date is not null) y
  order by y.year desc
$function$;

-- operational_security.capability_roles (135): view_leave_requests, decide_leave_requests and
-- manage_payroll go (the JavaScript CAPABILITIES list loses them in the same commit).
CREATE OR REPLACE FUNCTION operational_security.capability_roles()
 RETURNS TABLE(capability text, roles text[])
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select c.capability, c.roles from (values
    ('manage_crm', array['director','admin','receptionist']),
    ('manage_placement', array['director','admin','receptionist']),
    ('manage_students', array['director','admin','receptionist']),
    ('manage_groups', array['director','admin','receptionist']),
    ('manage_academics', array['director','admin','receptionist']),
    ('manage_finance_operations', array['director','admin','receptionist']),
    ('manage_teacher_operations', array['director','admin','receptionist']),
    ('assign_group', array['director','admin','receptionist']),
    ('record_attendance', array['director','admin','receptionist']),
    ('edit_teacher_operations', array['director','admin','receptionist']),
    ('manage_student_documents', array['director','admin','receptionist']),
    ('edit_enrollment', array['director','admin','receptionist']),
    ('override_capacity', array['director','admin','receptionist']),
    ('place_without_paid_enrollment', array['director','admin','receptionist']),
    ('edit_student_email', array['director','admin','receptionist']),
    ('manage_authorized_adults', array['director','admin','receptionist']),
    ('record_dismissal', array['director','admin','receptionist']),
    ('end_learner', array['director','admin','receptionist']),
    ('reopen_enrollment', array['director','admin','receptionist']),
    ('manage_grades', array['director','admin','receptionist']),
    ('manage_learning_records', array['director','admin','receptionist']),
    ('view_certificates', array['director','admin','receptionist']),
    ('add_teacher', array['director','admin','receptionist']),
    ('issue_certificates', array['director','admin']),
    ('write_student_records', array['director','admin']),
    ('view_help', array['director','admin','receptionist']),
    ('manage_online_lessons', array['director','admin','receptionist']),
    ('manage_online_courses', array['director','admin']),
    ('view_finance_analytics', array['director','admin']),
    ('manage_users', array['director','admin']),
    ('manage_system_settings', array['director','admin']),
    ('view_teacher_compensation', array['director','admin']),
    ('manage_integrations', array['director']),
    ('view_marketing_analytics', array['director']),
    ('correct_finance', array['director']),
    ('archive_students', array['director','admin']),
    ('import_students', array['director','admin']),
    ('export_students', array['director','admin']),
    ('edit_student_programme', array['director','admin','receptionist']),
    ('manage_teacher_hr', array['director','admin']),
    ('delete_academic_records', array['director','admin']),
    ('email_families', array['director','admin','receptionist']),
    ('message_office', array['director','admin','receptionist']),
    ('view_payment_notes', array['director','admin','receptionist']),
    ('view_dashboard', array['director','admin','receptionist']),
    ('view_reports', array['director','admin','receptionist']),
    ('invite_family', array['director','admin','receptionist']),
    ('message_any_address', array['director','admin']),
    ('view_portal_conversations', array['director','admin']),
    ('delete_communications', array['director','admin']),
    ('view_finance_corrections', array['director','admin']),
    ('view_teacher_workload', array['director','admin']),
    ('manage_own_account', array['director','admin','receptionist','teacher','parent','student'])
  ) as c(capability, roles)
$function$;

-- save_receptionist_student (141): the formule leaves the insert and the « unchanged
-- prospect » test.
CREATE OR REPLACE FUNCTION public.save_receptionist_student(p_student uuid, p_expected_updated_at timestamp with time zone, p_changes jsonb)
 RETURNS TABLE(id uuid, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ declare s public.students%rowtype; begin
  perform operational_security.require_receptionist();
  -- 141 (§6.4): the category is checked against the programme and level, as for any staff write.
  perform set_config('eh.student_rules', 'on', true);
  if p_student is null then raise exception 'Stable student id required' using errcode='22023'; end if;
  if p_expected_updated_at is null then
    perform operational_security.assert_keys(p_changes,array['full_name','date_naissance','telephone','email',
      'parent_email','age_category','notes','session_type','niveau_cefr','referral_source','photo_url','origin_code']);
    if nullif(btrim(p_changes->>'full_name'),'') is null then raise exception 'Name required' using errcode='22023'; end if;
    if operational_security.valid_session_level(coalesce(p_changes->>'session_type','Yearly'),
      p_changes->>'niveau_cefr') is not true then
      raise exception 'Invalid session/level' using errcode='22023'; end if;
    if p_changes ? 'photo_url' and p_changes->>'photo_url' is not null and
      storage_security.is_asset_reference(p_changes->>'photo_url') is not true then
      raise exception 'Registry photo required' using errcode='42501'; end if;
    -- 140 (§5.4): « Comment avez-vous connu le centre ? » is the origin list.
    if nullif(p_changes->>'origin_code','') is not null and not crm_security.origin_selectable(p_changes->>'origin_code') then
      raise exception 'Origine inconnue.' using errcode='22023', hint='catalogue.origin_unknown'; end if;
    insert into public.students(id,full_name,date_naissance,telephone,email,parent_email,age_category,
      notes,session_type,niveau_cefr,referral_source,photo_url,status,origin_code)
    values(p_student,p_changes->>'full_name',(p_changes->>'date_naissance')::date,p_changes->>'telephone',
      p_changes->>'email',p_changes->>'parent_email',p_changes->>'age_category',p_changes->>'notes',
      coalesce(p_changes->>'session_type','Yearly'),p_changes->>'niveau_cefr',p_changes->>'referral_source',
      p_changes->>'photo_url','Prospect',nullif(p_changes->>'origin_code','')) on conflict on constraint students_pkey do nothing
    returning students.id,students.updated_at into id,updated_at;
    if id is null then
      select * into s from public.students where students.id=p_student for update;
      if s.deleted_at is not null or s.status is distinct from 'Prospect' or
        s.full_name is distinct from p_changes->>'full_name' or
        s.date_naissance is distinct from (p_changes->>'date_naissance')::date or
        s.telephone is distinct from public.require_phone(p_changes->>'telephone') or
        s.email is distinct from p_changes->>'email' or s.parent_email is distinct from p_changes->>'parent_email' or
        s.age_category is distinct from p_changes->>'age_category' or s.notes is distinct from p_changes->>'notes' or
        s.session_type is distinct from coalesce(p_changes->>'session_type','Yearly') or
        s.niveau_cefr is distinct from p_changes->>'niveau_cefr' or
        s.referral_source is distinct from p_changes->>'referral_source' or
        s.origin_code is distinct from nullif(p_changes->>'origin_code','') or
        s.photo_url is distinct from p_changes->>'photo_url' then
        raise exception 'Student create identity conflict' using errcode='23505'; end if;
      id:=s.id; updated_at:=s.updated_at;
    end if;
  else
    -- RPW-r2 items 2 and 3: programme, level and source (the admin rule: guard_student_membership
    -- refuses a programme or level change while the learner is in a group) and the two e-mails
    -- (refused while an active or pending family link uses the old address; every change logged).
    perform operational_security.assert_keys(p_changes,array['full_name','date_naissance','telephone',
      'age_category','notes','photo_url','session_type','niveau_cefr','referral_source','email','parent_email','origin_code']);
    if p_changes='{}'::jsonb then raise exception 'No changes' using errcode='22023'; end if;
    select * into s from public.students where students.id=p_student and deleted_at is null for update;
    if not found or s.updated_at is distinct from p_expected_updated_at then
      raise exception 'Student unavailable or stale' using errcode='PT409'; end if;
    if (p_changes ? 'session_type' or p_changes ? 'niveau_cefr') and operational_security.valid_session_level(
        case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),'Yearly') else s.session_type end,
        case when p_changes ? 'niveau_cefr' then nullif(p_changes->>'niveau_cefr','') else s.niveau_cefr end) is not true then
      raise exception 'Programme ou niveau invalide.' using errcode='22023', hint='rpw.level_invalid'; end if;
    if p_changes ? 'email' and nullif(btrim(p_changes->>'email'),'') is distinct from s.email
       and operational_security.family_link_holds(s.id, 'self', s.email) then
      raise exception 'Un compte famille utilise cet e-mail : la direction le modifie.' using errcode='42501', hint='rpw.family_email_locked'; end if;
    if p_changes ? 'parent_email' and nullif(btrim(p_changes->>'parent_email'),'') is distinct from s.parent_email
       and operational_security.family_link_holds(s.id, 'parent', s.parent_email) then
      raise exception 'Un compte famille utilise cet e-mail : la direction le modifie.' using errcode='42501', hint='rpw.family_email_locked'; end if;
    if p_changes ? 'photo_url' and p_changes->>'photo_url' is not null and
      storage_security.is_asset_reference(p_changes->>'photo_url') is not true then
      raise exception 'Registry photo required' using errcode='42501'; end if;
    if nullif(p_changes->>'origin_code','') is distinct from s.origin_code and nullif(p_changes->>'origin_code','') is not null
       and not crm_security.origin_selectable(p_changes->>'origin_code') then
      raise exception 'Origine inconnue.' using errcode='22023', hint='catalogue.origin_unknown'; end if;
    update public.students set
      full_name=case when p_changes ? 'full_name' then p_changes->>'full_name' else s.full_name end,
      date_naissance=case when p_changes ? 'date_naissance' then (p_changes->>'date_naissance')::date else s.date_naissance end,
      telephone=case when p_changes ? 'telephone' then p_changes->>'telephone' else s.telephone end,
      age_category=case when p_changes ? 'age_category' then p_changes->>'age_category' else s.age_category end,
      notes=case when p_changes ? 'notes' then p_changes->>'notes' else s.notes end,
      photo_url=case when p_changes ? 'photo_url' then p_changes->>'photo_url' else s.photo_url end,
      session_type=case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),'Yearly') else s.session_type end,
      niveau_cefr=case when p_changes ? 'niveau_cefr' then nullif(p_changes->>'niveau_cefr','') else s.niveau_cefr end,
      referral_source=case when p_changes ? 'referral_source' then nullif(p_changes->>'referral_source','') else s.referral_source end,
      origin_code=case when p_changes ? 'origin_code' then nullif(p_changes->>'origin_code','') else s.origin_code end,
      email=case when p_changes ? 'email' then nullif(btrim(p_changes->>'email'),'') else s.email end,
      parent_email=case when p_changes ? 'parent_email' then nullif(btrim(p_changes->>'parent_email'),'') else s.parent_email end
    where students.id=p_student returning students.id,students.updated_at into id,updated_at;
  end if;
  -- 141: the check is for this command only.
  perform set_config('eh.student_rules', '', true);
  return next;
end $function$;

-- search_students_page (140): the p_plan argument and its filter go; this changes the
-- signature, so the 11-argument function is created, takes exactly the grants of the
-- 12-argument one, and the 12-argument one is dropped. Its rows lose the three student keys.
CREATE FUNCTION public.search_students_page(p_search text DEFAULT ''::text, p_status text DEFAULT ''::text, p_age_category text DEFAULT ''::text, p_session text DEFAULT ''::text, p_level text DEFAULT ''::text, p_incomplete boolean DEFAULT false, p_source text DEFAULT ''::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 20, p_group text DEFAULT ''::text, p_payment text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare v_result jsonb;
begin
  if p_page < 1 or p_page_size < 0 or p_page_size > 100
    or pg_catalog.length(p_search) > 120
    or coalesce(p_payment, '') not in ('', 'due', 'unpaid', 'partial', 'overdue', 'paid', 'none') then
    raise exception 'Invalid student page request' using errcode = '22023';
  end if;
  if p_page_size = 0 and public.get_my_role()='receptionist' then
    raise exception 'Student export forbidden' using errcode='42501';
  end if;
  if p_page_size = 0 and p_page <> 1 then
    raise exception 'Export page must be first page' using errcode = '22023';
  end if;

  -- Batch G: the learner filters run first; the finance aggregate covers only the
  -- learners it can affect (the page when no payment filter is set, else the candidates).
  with candidates as materialized (
    select s.*
    from public.students s
    where (
      p_status = 'all_shown'
      or (coalesce(p_status,'') = '' and s.status in ('Enrolled','Trial'))
      or (p_status not in ('','all_shown') and s.status = p_status)
    )
    and (coalesce(p_group,'') = '' or
      (p_group = 'unassigned' and (
        exists (select 1 from public.enrollments e where e.student_id = s.id
          and e.status = 'Confirmed' and e.group_id is null)
        or (s.status in ('Enrolled','Trial') and not exists (select 1 from public.enrollments e
          where e.student_id = s.id and e.group_id is not null and e.status in ('Validated','Trial'))
          and not exists (select 1 from public.enrollments e where e.student_id = s.id
            and e.status in ('Submitted','Under Review','Confirmed'))))))
    and (coalesce(p_age_category,'') = '' or s.age_category = p_age_category)
    and (coalesce(p_session,'') = '' or s.session_type = p_session)
    and (coalesce(p_level,'') = '' or s.niveau_cefr = p_level)
    and (not coalesce(p_incomplete,false) or (s.email is null or s.email = '') and (s.parent_email is null or s.parent_email = ''))
    -- 140 (§5.4): the source filter is the origin list; a file D4 has not mapped yet
    -- reads its old answer (the same five values as crm_security.referral_origin).
    and (coalesce(p_source,'') = '' or coalesce(s.origin_code, case s.referral_source
      when 'Réseaux sociaux (Facebook / Instagram)' then 'social_media'
      when 'Recherche Google' then 'google'
      when 'Famille / Ami(e)' then 'recommendation'
      when 'Passage devant le centre (walk-in)' then 'walk_by'
      when 'Ancien élève / Réinscription' then 'former_student' end) = p_source)
    and (coalesce(p_search,'') = '' or pg_catalog.strpos(pg_catalog.lower(coalesce(s.full_name,'')),pg_catalog.lower(p_search)) > 0
      or pg_catalog.strpos(pg_catalog.lower(coalesce(s.email,'')),pg_catalog.lower(p_search)) > 0
      -- 139 (§5.1): a phone in any format, from 6 significant digits.
      or (public.phone_search_key(p_search) is not null
        and pg_catalog.strpos(coalesce(public.phone_key(s.telephone),''),public.phone_search_key(p_search)) > 0))
    -- 139 (§5.3): a student merged into another is shown through the one kept.
    and s.merged_into_student_id is null
  ), scope as materialized (
    select c.id from candidates c where coalesce(p_payment, '') <> ''
    union all
    select p.id from (select c.id from candidates c where coalesce(p_payment, '') = ''
      order by c.created_at desc, c.id asc
      limit nullif(p_page_size,0)
      offset case when p_page_size = 0 then 0 else (p_page - 1) * p_page_size end) p
  ), finance as materialized (
    select sc.id as student_id, f.charge_count, f.payment_balance, f.has_overdue, f.has_partial
    from scope sc
    cross join lateral (
      select count(*) as charge_count,
        sum(c.balance)::numeric(12,2) as payment_balance,
        bool_or(c.balance > 0 and c.settlement_status = 'En retard') as has_overdue,
        bool_or(c.balance > 0 and c.paid_amount > 0) as has_partial
      from public.charge_balances c
      where c.voided_at is null and c.student_id = sc.id
      having count(*) > 0) f
  ), priced as materialized (
    select s.*,
      coalesce(f.payment_balance, 0)::numeric(12,2) as payment_balance,
      case
        when f.charge_count is null then 'Aucun engagement'
        when f.payment_balance <= 0 then 'Soldé'
        when f.has_overdue then 'En retard'
        when f.has_partial then 'Acompte versé'
        else 'En attente'
      end as payment_status
    from candidates s
    left join finance f on f.student_id = s.id
  ), filtered as materialized (
    select * from priced
    where coalesce(p_payment, '') = ''
      or (p_payment = 'due' and payment_balance > 0)
      or (p_payment = 'unpaid' and payment_status = 'En attente')
      or (p_payment = 'partial' and payment_status = 'Acompte versé')
      or (p_payment = 'overdue' and payment_status = 'En retard')
      or (p_payment = 'paid' and payment_status = 'Soldé')
      or (p_payment = 'none' and payment_status = 'Aucun engagement')
  ), rows as (
    select s.*,
      (select g.name from public.groups g where g.id = s.groupe_id) as group_name,
      (select count(*) from public.enrollments e where e.student_id = s.id and e.group_id is not null
        and e.status in ('Validated','Trial') and e.group_id is distinct from s.groupe_id) as extra_group_count,
      coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at, e.id)
        from public.enrollments e where e.student_id = s.id
          and e.status = 'Confirmed' and e.group_id is null), '[]'::jsonb) as pending_enrollments
    from (select * from filtered order by created_at desc, id asc
      limit nullif(p_page_size,0)
      offset case when p_page_size = 0 then 0 else (p_page - 1) * p_page_size end) s
  )
  select pg_catalog.jsonb_build_object(
    'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.created_at desc,r.id asc) from rows r),'[]'::jsonb),
    'count',(select count(*) from filtered),
    'total',(select count(*) from public.students),
    'active_count',(select count(*) from public.students where status in ('Enrolled','Trial'))
  ) into v_result;
  return v_result;
end;
$function$;
do $$
declare g record;
begin
  revoke all on function public.search_students_page(text,text,text,text,text,boolean,text,integer,integer,text,text) from public, anon, authenticated, service_role;
  for g in select case a.grantee when 0 then 'public' else quote_ident(a.grantee::regrole::text) end grantee, a.is_grantable from pg_proc p, aclexplode(p.proacl) a
      where p.oid = 'public.search_students_page(text,text,text,text,text,boolean,text,text,integer,integer,text,text)'::regprocedure
        and a.grantee <> p.proowner and a.privilege_type = 'EXECUTE' loop
    execute format('grant execute on function public.search_students_page(text,text,text,text,text,boolean,text,integer,integer,text,text) to %s%s',
      g.grantee, case when g.is_grantable then ' with grant option' else '' end);
  end loop;
  if (select jsonb_agg(x order by x) from (select case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type||':'||a.is_grantable x
        from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.search_students_page(text,text,text,text,text,boolean,text,integer,integer,text,text)'::regprocedure) g)
     is distinct from
     (select jsonb_agg(x order by x) from (select case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type||':'||a.is_grantable x
        from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.search_students_page(text,text,text,text,text,boolean,text,text,integer,integer,text,text)'::regprocedure) g) then
    raise exception 'Migration 144: search_students_page grants differ between the two signatures' using errcode = 'XX000';
  end if;
end $$;
drop function public.search_students_page(text,text,text,text,text,boolean,text,text,integer,integer,text,text);

-- create_charge_payment_financial (125): the charges insert stops writing the fixed formule
-- value (with its comment) and the receipts insert stops naming the column. Amount,
-- discount, balance, numbering, snapshot, e-mail and replay logic are the 125 text.
CREATE OR REPLACE FUNCTION public.create_charge_payment_financial(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_student public.students%rowtype;
  v_charge public.charges%rowtype;
  v_receipt public.receipts%rowtype;
  v_existing public.financial_requests%rowtype;
  v_student_id uuid := nullif(p_payload->>'student_id','')::uuid;
  v_charge_id uuid := nullif(p_payload->>'charge_id','')::uuid;
  v_key uuid := (p_payload->>'idempotency_key')::uuid;
  v_session text := nullif(btrim(p_payload->>'session_type'),'');
  v_school_year text := nullif(btrim(p_payload->>'school_year'),'');
  v_service_detail text := nullif(btrim(p_payload->>'service_detail'),'');
  v_service text;
  v_receipt_service text;
  -- Replay compatibility only: the payload plan value, normalized exactly as
  -- migration 096 did, feeds the request fingerprint of a new Yearly charge so
  -- a request committed before 113 replays. It is never stored or validated.
  v_fingerprint_plan text := nullif(btrim(p_payload->>'plan_type'),'');
  v_level text := nullif(btrim(p_payload->>'level'),'');
  v_student_name text := nullif(btrim(p_payload->>'student_name'),'');
  v_phone text := nullif(btrim(p_payload->>'phone'),'');
  v_student_email text := nullif(lower(btrim(p_payload->>'student_email')),'');
  v_parent_email text := nullif(lower(btrim(p_payload->>'parent_email')),'');
  v_update_contacts boolean := coalesce((p_payload->>'update_contacts')::boolean, false);
  v_request_email boolean := coalesce((p_payload->>'request_email')::boolean, false);
  v_email_recipient text := nullif(lower(btrim(p_payload->>'email_recipient')),'');
  v_gross numeric(12,2) := round(coalesce(nullif(p_payload->>'gross_amount','')::numeric, 0), 2);
  v_discount numeric(12,2) := round(coalesce(nullif(p_payload->>'discount_amount','')::numeric, 0), 2);
  v_payment numeric(12,2) := round(coalesce(nullif(p_payload->>'payment_amount','')::numeric, 0), 2);
  v_due_date date := nullif(p_payload->>'due_date','')::date;
  v_payment_date date := coalesce(nullif(p_payload->>'payment_date','')::date,public.business_date());
  v_payment_method text := nullif(btrim(p_payload->>'payment_method'),'');
  v_transaction_reference text := nullif(btrim(p_payload->>'transaction_reference'),'');
  v_note text := nullif(btrim(p_payload->>'note'),'');
  v_reason_code text := nullif(btrim(p_payload->>'discount_reason_code'),'');
  v_reason text := nullif(btrim(p_payload->>'discount_reason'),'');
  v_role text;
  v_today date := public.business_date();
  v_back_days integer;
  v_normalized_request jsonb;
  v_request_fingerprint text;
  v_paid numeric(12,2);
  v_net numeric(12,2);
  v_balance numeric(12,2);
  v_status text;
  v_actor_name text;
  v_new_charge boolean := false;
begin
  perform operational_security.require_capability('manage_finance_operations');
  if v_key is null then raise exception 'An idempotency key is required.'; end if;
  if v_payment < 0 then raise exception 'Payment amount cannot be negative.'; end if;
  if v_payment = 0 then
    v_request_email := false;
    v_email_recipient := null;
  end if;
  if not v_request_email then v_email_recipient := null; end if;
  if v_request_email and (
    v_email_recipient is null
    or v_email_recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ) then
    raise exception 'A valid email recipient is required when email delivery is requested.';
  end if;
  v_normalized_request := jsonb_strip_nulls(jsonb_build_object(
    'student_id',v_student_id,
    'student_name',case when v_student_id is null then v_student_name end,
    'phone',case when v_student_id is null or v_update_contacts then v_phone end,
    'student_email',case when v_student_id is null or v_update_contacts then v_student_email end,
    'parent_email',case when v_student_id is null or v_update_contacts then v_parent_email end,
    'update_contacts',case when v_student_id is not null then v_update_contacts else false end,
    'charge_id',v_charge_id,
    'session_type',case when v_charge_id is null then v_session end,
    'school_year',case when v_charge_id is null then v_school_year end,
    'service_detail',case when v_charge_id is null and v_session = 'Other' then v_service_detail end,
    'plan_type',case when v_charge_id is null and v_session = 'Yearly' then v_fingerprint_plan end,
    'level',case when v_charge_id is null then v_level end,
    'gross_amount',case when v_charge_id is null then v_gross end,
    'discount_amount',case when v_charge_id is null then v_discount end,
    'discount_reason_code',case when v_charge_id is null then v_reason_code end,
    'discount_reason',case when v_charge_id is null then v_reason end,
    'due_date',case when v_charge_id is null then v_due_date end,
    'payment_amount',v_payment,
    'payment_date',v_payment_date,
    'payment_method',v_payment_method,
    'transaction_reference',v_transaction_reference,
    'note',v_note,
    'request_email',v_request_email,
    'email_recipient',case when v_request_email then v_email_recipient end
  ));
  v_request_fingerprint := encode(extensions.digest(v_normalized_request::text, 'sha256'), 'hex');

  perform pg_advisory_xact_lock(hashtext(v_key::text));
  select * into v_existing from public.financial_requests where idempotency_key = v_key;
  if found then
    if v_existing.actor_id is distinct from v_actor then
      raise exception 'Idempotency key conflict: this key belongs to another actor.';
    end if;
    if v_existing.request_fingerprint is distinct from v_request_fingerprint then
      raise exception 'Idempotency key conflict: request contents changed.';
    end if;
    return jsonb_build_object('charge_id',v_existing.charge_id,'receipt_id',v_existing.receipt_id,'replayed',true);
  end if;

  -- E-2 desk guardrails (P3.1–P3.3), after the replay above. The role is the stored one.
  v_role := public.get_my_role();
  if v_charge_id is null and v_discount > 0 then
    -- Q2 = A: a reason from the short list; free text for "Autre".
    if v_reason_code is null then
      raise exception 'Indiquez le motif de la remise.' using errcode = '22023';
    end if;
    if v_reason_code not in ('sibling','former_student','promotion','director_approval','other') then
      raise exception 'Motif de remise inconnu.' using errcode = '22023';
    end if;
    if v_reason_code = 'other' and char_length(coalesce(v_reason,'')) < 3 then
      raise exception 'Précisez le motif de la remise « Autre ».' using errcode = '22023';
    end if;
    if char_length(coalesce(v_reason,'')) > 200 then
      raise exception 'Le motif de la remise ne doit pas dépasser 200 caractères.' using errcode = '22023';
    end if;
    -- Batch H (H1): no discount cap for reception; the reason above stays mandatory.
  end if;
  if v_charge_id is not null or v_discount = 0 then
    -- A reason belongs to a new discount only.
    v_reason_code := null; v_reason := null;
  end if;
  if v_payment > 0 then
    -- Q4 = A: never in the future; reception 7 days back, admin and director 31.
    -- Names the Casablanca date: a browser with time-zone data older than tzdata 2026c
    -- (Morocco as UTC+1) proposes tomorrow between 23:00 and 24:00.
    if v_payment_date > v_today then
      raise exception 'La date du paiement ne peut pas être dans le futur (aujourd’hui à Casablanca : %).',
        to_char(v_today, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_back_days := case when v_role = 'receptionist' then 7 else 31 end;
    if v_payment_date < v_today - v_back_days then
      raise exception 'La date du paiement ne peut pas être antérieure de plus de % jours.', v_back_days
        using errcode = '22023';
    end if;
  end if;

  if v_student_id is null then
    if char_length(coalesce(v_student_name,'')) < 2 then raise exception 'Student name is required.'; end if;
    insert into public.students(full_name, telephone, email, parent_email, status)
    values (v_student_name, v_phone, v_student_email, v_parent_email, 'Prospect')
    returning * into v_student;
    v_student_id := v_student.id;
  else
    select * into v_student from public.students where id = v_student_id and deleted_at is null;
    if not found then raise exception 'Student not found.'; end if;
    if v_update_contacts then
      if public.get_my_role()='receptionist' and
        (v_student_email is distinct from v_student.email or v_parent_email is distinct from v_student.parent_email) then
        raise exception 'Contact identity cannot be changed' using errcode='42501';
      end if;
      update public.students set telephone=v_phone,email=v_student_email,parent_email=v_parent_email
      where id=v_student_id returning * into v_student;
    end if;
  end if;

  if v_charge_id is null then
    if v_session is null or v_school_year is null then
      raise exception 'Session and school year are required for a new charge.';
    end if;
    if v_school_year !~ '^[0-9]{4}/[0-9]{4}$' then raise exception 'Invalid school year.'; end if;
    if v_session = 'Other' and char_length(coalesce(v_service_detail,'')) < 3 then
      raise exception 'A service description is required for Other.';
    end if;
    if char_length(coalesce(v_service_detail,'')) > 120 then raise exception 'Service description is too long.'; end if;
    if v_gross < 0 or v_discount < 0 or v_discount > v_gross then raise exception 'Invalid price or discount.'; end if;

    v_service := case
      when v_session = 'Other' then concat_ws(' · ', 'Autre', v_service_detail, v_school_year)
      else concat_ws(' · ', v_session, v_school_year)
    end;
    insert into public.charges(student_id,session_type,school_year,service_description,
      level,gross_amount,discount_amount,due_date,created_by)
    values (v_student_id,v_session,v_school_year,v_service,
      v_level,v_gross,v_discount,v_due_date,v_actor)
    returning * into v_charge;
    v_new_charge := true;
    if v_reason_code is not null then
      insert into public.charge_discount_reasons(charge_id, reason_code, reason)
      values (v_charge.id, v_reason_code, case when v_reason_code = 'other' then v_reason end);
    end if;
  else
    select * into v_charge from public.charges
    where id=v_charge_id and student_id=v_student_id and voided_at is null for update;
    if not found then raise exception 'Open charge not found for this student.'; end if;
  end if;

  v_net := v_charge.gross_amount - v_charge.discount_amount;
  select coalesce(sum(montant_paye),0) into v_paid from public.receipts
  where charge_id=v_charge.id and voided_at is null and deleted_at is null;
  v_balance := round(v_net-v_paid,2);
  if v_payment > v_balance then raise exception 'Payment exceeds the remaining balance of % MAD.', v_balance; end if;

  insert into public.financial_requests(idempotency_key,actor_id,request_fingerprint,charge_id)
  values (v_key,v_actor,v_request_fingerprint,v_charge.id);
  if v_new_charge then
    insert into public.financial_events(event_type,charge_id,actor_id,metadata)
    values ('charge_created',v_charge.id,v_actor,jsonb_build_object('gross_amount',v_charge.gross_amount,'discount_amount',v_charge.discount_amount,'school_year',v_charge.school_year)
      || jsonb_strip_nulls(jsonb_build_object('discount_reason_code',v_reason_code,'discount_reason',case when v_reason_code = 'other' then v_reason end)));
  end if;
  if v_payment = 0 then
    return jsonb_build_object('charge_id',v_charge.id,'receipt_id',null,'balance',v_balance,'replayed',false);
  end if;

  v_balance := round(v_balance-v_payment,2);
  v_status := case when v_balance=0 then 'Soldé' when v_charge.due_date<v_today then 'En retard' else 'Acompte versé' end;
  select coalesce(full_name,email) into v_actor_name from public.profiles where id=v_actor;
  -- A receipt on a dated non-legacy Yearly charge gets its text from session
  -- type and school year, never from the charge text; every other charge
  -- (undated Yearly, legacy balance, other sessions) keeps copying its own
  -- text. Receipts never store a plan.
  v_receipt_service := case
    when v_charge.session_type = 'Yearly' and not v_charge.legacy and v_charge.school_year is not null
      then concat_ws(' · ', 'Yearly', v_charge.school_year)
    else v_charge.service_description
  end;
  insert into public.receipts(
    student_id,charge_id,date,nom_prenom,telephone,email,date_naissance,
    session_type,niveau,school_year_snapshot,service_description,montant_total,remise,
    montant_paye,mode_paiement,statut_paiement,transaction_reference,payment_note,observation,
    actor_id,actor_name,gross_amount_snapshot,discount_amount_snapshot,net_amount_snapshot,
    paid_before_snapshot,balance_after_snapshot,idempotency_key,email_delivery_status
  ) values (
    v_student.id,v_charge.id,v_payment_date,v_student.full_name,v_student.telephone,
    coalesce(v_email_recipient,v_student.parent_email,v_student.email),v_student.date_naissance,
    v_charge.session_type,v_charge.level,v_charge.school_year,v_receipt_service,
    v_charge.gross_amount,case when v_charge.gross_amount=0 then 0 else round(v_charge.discount_amount*100/v_charge.gross_amount,2) end,
    v_payment,v_payment_method,v_status,v_transaction_reference,v_note,v_note,v_actor,v_actor_name,
    v_charge.gross_amount,v_charge.discount_amount,v_net,v_paid,v_balance,v_key,
    case when v_request_email then 'pending' else 'skipped' end
  ) returning * into v_receipt;
  update public.financial_requests set receipt_id=v_receipt.id where idempotency_key=v_key;
  insert into public.financial_events(event_type,charge_id,receipt_id,actor_id,metadata)
  values ('payment_recorded',v_charge.id,v_receipt.id,v_actor,jsonb_build_object('amount',v_payment,'balance_after',v_balance,'email_requested',v_request_email));
  return jsonb_build_object('charge_id',v_charge.id,'receipt_id',v_receipt.id,'balance',v_balance,'replayed',false);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. The cross-table trigger.
-- ---------------------------------------------------------------------------
drop trigger students_sync_premium_membership_entitlement on public.students;

-- ---------------------------------------------------------------------------
-- 5. Registry rows and notifications of the homework kind (counted in the guards).
-- ---------------------------------------------------------------------------
delete from public.storage_asset_bindings where premium_submission_id is not null;
delete from public.storage_assets where purpose = 'premium_homework';
delete from public.notifications where type = 'premium_homework';

-- ---------------------------------------------------------------------------
-- 6. Storage registry and notification shapes.
-- ---------------------------------------------------------------------------
do $$
declare v_def text; v_values text[]; v_expected text;
begin
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
  where c.conrelid = 'public.storage_asset_bindings'::regclass and c.conname = 'storage_asset_bindings_check';
  if v_def is distinct from 'CHECK ((num_nonnulls(student_photo_id, teacher_photo_id, portfolio_id, enrollment_id, premium_submission_id) = 1))' then
    raise exception 'Migration 144: unexpected storage_asset_bindings_check: %', v_def using errcode = '55000';
  end if;
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
  where c.conrelid = 'public.storage_assets'::regclass and c.conname = 'storage_assets_purpose_check';
  if v_def is distinct from 'CHECK ((purpose = ANY (ARRAY[''student_photo''::text, ''teacher_photo''::text, ''portfolio''::text, ''enrollment_document''::text, ''premium_homework''::text, ''legacy_unclassified''::text])))' then
    raise exception 'Migration 144: unexpected storage_assets_purpose_check: %', v_def using errcode = '55000';
  end if;
  -- notifications_type_check: its current list minus the homework value, read from the
  -- catalogue as 117 did, so the online types (and any later one) are kept.
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
  where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_type_check';
  select array_agg(m.v[1] order by m.n) into v_values
  from regexp_matches(v_def, '''([a-z_]+)''::text', 'g') with ordinality as m(v, n);
  select 'CHECK ((type = ANY (ARRAY[' || string_agg(quote_literal(x.v) || '::text', ', ' order by x.n) || '])))'
    into v_expected from unnest(v_values) with ordinality as x(v, n);
  if v_values is null or v_def is distinct from v_expected or 'general' <> all(v_values)
     or array_position(v_values, 'premium_homework') is null
     or array_length(array_remove(v_values, 'premium_homework'), 1) <> array_length(v_values, 1) - 1 then
    raise exception 'Migration 144: unexpected notifications_type_check definition: %', v_def using errcode = '55000';
  end if;
  v_values := array_remove(v_values, 'premium_homework');
  alter table public.notifications drop constraint notifications_type_check;
  execute format('alter table public.notifications add constraint notifications_type_check check (type in (%s))',
    (select string_agg(quote_literal(x.v), ',' order by x.n) from unnest(v_values) with ordinality as x(v, n)));
end $$;

alter table public.storage_asset_bindings drop constraint storage_asset_bindings_check;
alter table public.storage_asset_bindings drop constraint storage_asset_bindings_premium_submission_id_fkey;
drop index public.storage_asset_bindings_premium_submission_idx;
alter table public.storage_asset_bindings drop column premium_submission_id;
alter table public.storage_asset_bindings add constraint storage_asset_bindings_check
  check (num_nonnulls(student_photo_id, teacher_photo_id, portfolio_id, enrollment_id) = 1);
alter table public.storage_assets drop constraint storage_assets_premium_session_id_fkey;
alter table public.storage_assets drop column premium_session_id;
alter table public.storage_assets drop constraint storage_assets_purpose_check;
alter table public.storage_assets add constraint storage_assets_purpose_check
  check (purpose in ('student_photo','teacher_photo','portfolio','enrollment_document','legacy_unclassified'));

-- ---------------------------------------------------------------------------
-- 7. Tables (each with its policies, triggers, indexes and grants; no CASCADE).
-- ---------------------------------------------------------------------------
drop table public.premium_attendance;
drop table public.premium_homework_submissions;
drop table public.premium_sessions;
drop table public.premium_group_memberships;
drop table public.premium_groups;
drop table public.payroll;
drop table public.leave_requests;
drop table public.learning_assessments;

-- ---------------------------------------------------------------------------
-- 8. Functions, by exact signature (trigger functions after their tables).
-- ---------------------------------------------------------------------------
drop function public.can_access_premium_group(uuid);
drop function public.create_receptionist_premium_group(uuid, text, uuid, smallint, time without time zone, text, text);
drop function public.save_receptionist_premium_membership(uuid, timestamp with time zone, uuid, uuid, date);
drop function public.save_receptionist_premium_session(uuid, timestamp with time zone, jsonb);
drop function public.save_receptionist_premium_attendance(uuid, uuid, text, timestamp with time zone);
drop function public.reserve_premium_homework_asset(uuid, uuid);
drop function public.guard_premium_attendance();
drop function public.guard_premium_homework_write();
drop function public.guard_premium_membership();
drop function public.guard_premium_session_teacher_update();
drop function public.validate_premium_session_entitlement();
drop function public.notify_premium_homework_teacher();
drop function public.sync_premium_membership_entitlement();
drop function storage_security.bind_premium_homework();
drop function public.report_payroll_by_teacher(integer);

-- ---------------------------------------------------------------------------
-- 9. Students: the two checks, then the three columns.
-- ---------------------------------------------------------------------------
alter table public.students drop constraint students_plan_type_check;
alter table public.students drop constraint students_premium_dates_check;
alter table public.students drop column plan_type;
alter table public.students drop column premium_start_date;
alter table public.students drop column premium_end_date;

-- ---------------------------------------------------------------------------
-- 10. Finance (D1 = A). Catalogue changes only: no row is written, no row trigger fires.
--     No VACUUM FULL, CLUSTER or other rewrite of charges or receipts follows.
-- ---------------------------------------------------------------------------
drop view public.charge_balances;
alter table public.charges drop constraint charges_yearly_formula_check;
alter table public.charges drop constraint charges_plan_type_check;
alter table public.receipts drop constraint receipts_plan_type_check;
alter table public.charges drop column plan_type;
alter table public.receipts drop column plan_type;
-- 122 definition minus the formule column; same options, owner and grants.
create view public.charge_balances with (security_invoker = true) as
 SELECT c.id,
    c.created_at,
    c.updated_at,
    c.student_id,
    c.enrollment_id,
    c.session_type,
    c.service_description,
    c.level,
    c.gross_amount,
    c.discount_amount,
    c.due_date,
    c.created_by,
    c.legacy,
    c.legacy_receipt_id,
    c.voided_at,
    c.voided_by,
    c.void_reason,
    (c.gross_amount - c.discount_amount)::numeric(12,2) AS net_amount,
    COALESCE(sum(r.montant_paye) FILTER (WHERE r.voided_at IS NULL AND r.deleted_at IS NULL), 0::numeric)::numeric(12,2) AS paid_amount,
    GREATEST(0::numeric, c.gross_amount - c.discount_amount - COALESCE(sum(r.montant_paye) FILTER (WHERE r.voided_at IS NULL AND r.deleted_at IS NULL), 0::numeric))::numeric(12,2) AS balance,
        CASE
            WHEN c.voided_at IS NOT NULL THEN 'Annulée'::text
            WHEN (c.gross_amount - c.discount_amount - COALESCE(sum(r.montant_paye) FILTER (WHERE r.voided_at IS NULL AND r.deleted_at IS NULL), 0::numeric)) <= 0::numeric THEN 'Soldé'::text
            WHEN c.due_date < public.business_date() THEN 'En retard'::text
            WHEN COALESCE(sum(r.montant_paye) FILTER (WHERE r.voided_at IS NULL AND r.deleted_at IS NULL), 0::numeric) > 0::numeric THEN 'Acompte versé'::text
            ELSE 'En attente'::text
        END AS settlement_status,
    c.school_year
   FROM charges c
     LEFT JOIN receipts r ON r.charge_id = c.id
  GROUP BY c.id;
-- Exactly the privileges read at step 2: every non-owner grant the default privileges
-- gave the new view is revoked, then the recorded ones are granted again.
do $$
declare g record; start jsonb := (select state->'view' from ufr144_finance where phase = 'start');
begin
  for g in select distinct case a.grantee when 0 then 'public' else quote_ident(a.grantee::regrole::text) end grantee from pg_class c, aclexplode(c.relacl) a
      where c.oid = 'public.charge_balances'::regclass and a.grantee <> c.relowner loop
    execute format('revoke all on public.charge_balances from %s', g.grantee);
  end loop;
  for g in select case split_part(e, ':', 1) when 'PUBLIC' then 'public' else quote_ident(split_part(e, ':', 1)) end grantee,
        split_part(e, ':', 2) privilege, split_part(e, ':', 3)::boolean grantable
      from jsonb_array_elements_text(start->2) e where split_part(e, ':', 1) <> start->>0 loop
    execute format('grant %s on public.charge_balances to %s%s', g.privilege, g.grantee,
      case when g.grantable then ' with grant option' else '' end);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 11. Ending digests: equal to the starting ones, or the migration rolls back.
-- ---------------------------------------------------------------------------
do $$
declare a jsonb := (select state from ufr144_finance where phase = 'start'); b jsonb := pg_temp.ufr144_finance_state(); k text;
begin
  for k in select jsonb_object_keys(a) loop
    if a->k is distinct from b->k then
      raise exception 'Migration 144: finance % changed (% → %)', k, a->k, b->k using errcode = 'XX000';
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(b)) <> (select count(*) from jsonb_object_keys(a)) then
    raise exception 'Migration 144: finance digest shape changed' using errcode = 'XX000';
  end if;
end $$;
drop function pg_temp.ufr144_finance_state();

-- ---------------------------------------------------------------------------
-- 12. Catalogue scan (plan « Catalogue scan »): nothing in any schema but the system ones
--     still names a removed object. One named exception: the two request-fingerprint lines
--     of create_charge_payment_financial, which read the word from the request payload.
-- ---------------------------------------------------------------------------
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
  if hits is not null then
    raise exception 'Migration 144: the catalogue still names a removed object: %', hits using errcode = 'XX000';
  end if;
  -- The named exception: exactly these two lines of the payment command.
  select array_agg(btrim(l) order by o) into lines
  from pg_proc p, regexp_split_to_table(p.prosrc, E'\n') with ordinality as x(l, o)
  where p.oid = 'public.create_charge_payment_financial(jsonb)'::regprocedure and l ~* tokens;
  if lines is distinct from array[
      'v_fingerprint_plan text := nullif(btrim(p_payload->>''plan_type''),'''');',
      '''plan_type'',case when v_charge_id is null and v_session = ''Yearly'' then v_fingerprint_plan end,'] then
    raise exception 'Migration 144: create_charge_payment_financial names a removed object outside the two replay lines: %', lines using errcode = 'XX000';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 13. PostgREST reads the new schema.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;
