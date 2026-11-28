-- Anonymous role privileges (owner approval of 2026-11-28; Tier 3: roles and grants).
-- Migration 143, after the follow-ups' 142. No function body, policy, trigger or row changes.
-- Plan and record: docs/architecture/plans/anon-privileges.md (finding from the SaaS
-- readiness audit of 2026-11-28, its note on anon and its section 4.5).
--
-- Why: 41 policies on these tables are written « to public », so they apply to a caller
-- with no login as well. Until now the only thing that kept such a caller out was that
-- anon cannot execute public.get_my_role() (revoked in 123). The table privileges below
-- came from Supabase's default privileges, not from a decision; no public page, webhook,
-- form or job reads or writes a table as anon (they sign in first or use the service role).
--
-- What it does:
--  1. anon loses every privilege on every table, view and sequence in schema public:
--     * 23 tables that granted SELECT, INSERT and UPDATE (activity_log, announcements,
--       anon_rate_limits, app_config, assessments, attendance, authorized_adults,
--       certificates, dismissal_logs, enrollments, groups, learning_assessments,
--       leave_requests, messages, notifications, portfolios, premium_attendance,
--       premium_group_memberships, premium_groups, premium_homework_submissions,
--       premium_sessions, students, teachers);
--     * 6 tables that granted SELECT (charges, financial_events, payroll, pending_roles,
--       profiles, receipts);
--     * the views charge_balances and legacy_receipt_reconciliation;
--     * the sequence receipt_number_seq;
--     * with them the REFERENCES, TRIGGER and MAINTAIN privileges the defaults had added.
--     The other 62 public tables already granted nothing to anon.
--  2. public.get_referral_breakdown(): EXECUTE revoked from public and anon (038 granted
--     it to authenticated and never removed the built-in PUBLIC grant). Its one caller is
--     the signed-in finance page. authenticated and service_role keep it.
--  3. Default privileges of role postgres in schema public: a new table or sequence no
--     longer grants anything to anon. A later migration that wants an anonymous read
--     grants it explicitly. Function defaults are not changed (a new function still
--     needs its own « revoke ... from public, anon », as every migration already does).
--
-- Unchanged: authenticated and service_role (neither inherits from anon), every policy,
-- RLS, every function body, and the three clock functions business_date,
-- centre_utc_offset and centre_school_year, which stay callable by anon on purpose (125).
-- Restore: scripts/rollback/143_anon_privileges_restore.sql.

-- ---------------------------------------------------------------------------
-- 0. Preconditions: migration 142 is applied, and the objects named here exist.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.students') is null or to_regprocedure('public.get_referral_breakdown()') is null
     or to_regprocedure('public.get_my_role()') is null then
    raise exception 'Migration 143: public.students, get_referral_breakdown() or get_my_role() is missing' using errcode = '55000';
  end if;
  if has_table_privilege('anon', 'public.students', 'delete') then
    raise exception 'Migration 143: needs migration 142 (anon DELETE and TRUNCATE revoked)' using errcode = '55000';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Tables, views and sequences: nothing for anon.
-- ---------------------------------------------------------------------------
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;

-- ---------------------------------------------------------------------------
-- 2. get_referral_breakdown: signed-in callers only.
-- ---------------------------------------------------------------------------
revoke execute on function public.get_referral_breakdown() from public, anon;

-- ---------------------------------------------------------------------------
-- 3. Default privileges: new tables and sequences grant nothing to anon.
-- ---------------------------------------------------------------------------
alter default privileges for role postgres in schema public revoke all privileges on tables from anon;
alter default privileges for role postgres in schema public revoke all privileges on sequences from anon;

-- ---------------------------------------------------------------------------
-- 4. Postconditions. A grant made by another role would survive a revoke silently;
--    this stops the migration instead.
-- ---------------------------------------------------------------------------
do $$
declare bad text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into bad
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and (exists (select 1 from aclexplode(c.relacl) a where a.grantee in (0, 'anon'::regrole))
      or exists (select 1 from pg_attribute t cross join lateral aclexplode(t.attacl) a
                 where t.attrelid = c.oid and a.grantee in (0, 'anon'::regrole)));
  if bad is not null then
    raise exception 'Migration 143: anon or PUBLIC still holds a privilege on %', bad using errcode = 'XX000';
  end if;
  if has_function_privilege('anon', 'public.get_referral_breakdown()', 'execute')
     or not has_function_privilege('authenticated', 'public.get_referral_breakdown()', 'execute')
     or not has_function_privilege('service_role', 'public.get_referral_breakdown()', 'execute') then
    raise exception 'Migration 143: get_referral_breakdown() grants are not (authenticated, service_role) only' using errcode = 'XX000';
  end if;
  if has_function_privilege('anon', 'public.get_my_role()', 'execute') then
    raise exception 'Migration 143: anon can execute get_my_role(); the « to public » policies rely on that refusal' using errcode = 'XX000';
  end if;
  if exists (select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
             where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
               and d.defaclobjtype in ('r', 'S') and a.grantee = 'anon'::regrole) then
    raise exception 'Migration 143: the default privileges of postgres in public still grant to anon' using errcode = 'XX000';
  end if;
end $$;
