-- Restore for migration 148 (receipt template settings, plan RTP-r1). Run only with its own
-- owner approval. Two parts:
--
--  Part A (always): puts back the migration 122 body of public.set_receipt_number(), verbatim
--  (CREATE OR REPLACE keeps signature, owner, security mode, search_path and grants), and
--  checks the 122 digest. Numbers are identical either way while the prefix is « EH »; part A
--  can run at any time, nothing else depends on that body. It refuses, changing nothing, unless
--  the current body is the 148 one or already the 122 one.
--
--  Part B (only when the session sets english_hills.restore_148_part = 'AB', for example with
--  PGOPTIONS='-c english_hills.restore_148_part=AB'): after part A, prints the settings row
--  (export it first anyway: edits made since the release are lost with the table), then drops
--  the three guard triggers, finance_security.guard_receipt_prefix(), the two functions
--  get_receipt_settings() / set_receipt_settings(), the table public.receipt_settings and
--  finance_security.receipt_line_ok(). Run part B only after the application revert and the
--  e-mail function's redeployment from the commit before the merge: the new build and the new
--  function read the settings.
--
-- Activity-log entries written by the command stay. Receipts and the counter are not touched.
-- It does NOT remove ledger row 148; a forward migration must bring repository and database
-- back to the same shape before any other release. No psql-only command.
begin;

set local lock_timeout = '5s';

-- No receipt is issued while the numbering function is replaced.
select 1 from public.receipt_number_counters where series = 'EH' for update;

do $$ begin
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.set_receipt_number()'))
       not in ('4b294f53ec0dfbab2139ad417a3a98fb', '05713de75008fb6a7506b02d68c9884d') then
    raise exception 'Restore 148: set_receipt_number() is neither the 148 nor the 122 body' using errcode = '55000';
  end if;
  if coalesce(current_setting('english_hills.restore_148_part', true), '') not in ('', 'A', 'AB') then
    raise exception 'Restore 148: english_hills.restore_148_part must be A or AB' using errcode = '22023';
  end if;
end $$;

-- ── Part A: the migration 122 body, verbatim ────────────────────────────────
create or replace function public.set_receipt_number()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $function$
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
$function$;
revoke all on function public.set_receipt_number() from public, anon, authenticated, service_role;

do $$ begin
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.set_receipt_number()'))
       is distinct from '05713de75008fb6a7506b02d68c9884d' then
    raise exception 'Restore 148: set_receipt_number() is not the 122 body after part A' using errcode = '55000';
  end if;
  raise notice 'Restore 148 part A: set_receipt_number() is the 122 body';
end $$;

-- ── Part B: drop 148's objects (opt-in) ─────────────────────────────────────
do $$ begin
  if coalesce(current_setting('english_hills.restore_148_part', true), '') <> 'AB' then
    raise notice 'Restore 148 part B not run (english_hills.restore_148_part is not AB)';
    return;
  end if;
  if to_regclass('public.receipt_settings') is null then
    raise exception 'Restore 148 part B: public.receipt_settings is absent' using errcode = '55000';
  end if;
  raise notice 'Restore 148 part B: settings row %', (select to_jsonb(s) from public.receipt_settings s);
  drop trigger receipt_settings_no_truncate on public.receipt_settings;
  drop trigger receipt_settings_prefix_guard on public.receipt_settings;
  drop trigger receipt_settings_counter_lock on public.receipt_settings;
  drop function finance_security.guard_receipt_prefix();
  drop function public.set_receipt_settings(jsonb, timestamptz);
  drop function public.get_receipt_settings();
  drop table public.receipt_settings;
  drop function finance_security.receipt_line_ok(text);
  raise notice 'Restore 148 part B: 148 objects dropped';
end $$;

notify pgrst, 'reload schema';

commit;
