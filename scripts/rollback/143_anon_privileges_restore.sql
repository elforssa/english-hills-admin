-- Restore for migration 143 (anonymous role privileges, owner approval of 2026-11-28).
-- Not applicable once migration 144 is applied (plan UFR-r1 Release B): 144 drops tables, columns and functions this file would restore or name; recovery after 144 is a forward fix or the pre-144 dump.
-- Run only with its own owner approval. It puts back exactly what 143 removed, which is
-- a weaker state on purpose:
--  * anon: SELECT, INSERT, UPDATE, REFERENCES, TRIGGER and MAINTAIN on the 23 tables and
--    on the view charge_balances; the same without SELECT on the view
--    legacy_receipt_reconciliation; SELECT, REFERENCES, TRIGGER and MAINTAIN on the 6
--    read-only tables; SELECT, UPDATE and USAGE on the sequence receipt_number_seq;
--  * EXECUTE on public.get_referral_breakdown() for public and anon;
--  * the default privileges of postgres in schema public for anon (ALL on tables and
--    sequences, as Supabase ships them).
-- It refuses, changing nothing, if 143 is not applied (anon holds a privilege on
-- public.students or can execute get_referral_breakdown). Restore order: this file before
-- scripts/rollback/142_rwr_follow_ups_restore.sql, which refuses while 143 is applied.
-- The ledger row is removed by the operator wrapper, not here.
begin;

do $$ begin
  if has_table_privilege('anon', 'public.students', 'select, insert, update, references, trigger')
     or has_function_privilege('anon', 'public.get_referral_breakdown()', 'execute') then
    raise exception 'Restore 143: migration 143 is not applied' using errcode = '55000';
  end if;
end $$;

do $$
declare
  read_write constant text[] := array['activity_log','announcements','anon_rate_limits','app_config','assessments','attendance',
    'authorized_adults','certificates','dismissal_logs','enrollments','groups','learning_assessments','leave_requests','messages',
    'notifications','portfolios','premium_attendance','premium_group_memberships','premium_groups','premium_homework_submissions',
    'premium_sessions','students','teachers','charge_balances'];
  read_only constant text[] := array['charges','financial_events','payroll','pending_roles','profiles','receipts'];
  t text;
begin
  foreach t in array read_write || read_only || array['legacy_receipt_reconciliation'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'Restore 143: public.% is missing', t using errcode = '55000';
    end if;
  end loop;
  foreach t in array read_write loop
    execute format('grant select, insert, update, references, trigger, maintain on public.%I to anon', t);
  end loop;
  foreach t in array read_only loop
    execute format('grant select, references, trigger, maintain on public.%I to anon', t);
  end loop;
  grant insert, update, references, trigger, maintain on public.legacy_receipt_reconciliation to anon;
  grant select, update, usage on sequence public.receipt_number_seq to anon;
end $$;

grant execute on function public.get_referral_breakdown() to public, anon;

alter default privileges for role postgres in schema public grant all privileges on tables to anon;
alter default privileges for role postgres in schema public grant all privileges on sequences to anon;

commit;
