-- Restore for migration 150 (the mark in each database, plan NCS-r3). Run only with its own owner
-- approval. It removes the mark as a whole: the table centre_security.deployment (and with it its
-- two guard triggers), centre_security.guard_deployment() and centre_security.step_ok(jsonb). The
-- schema centre_security stays: it belongs to migration 147.
--
-- It keeps the rule receipts_number_required on public.receipts: Production had it before 150
-- (Batch E data step D1), and keeping it elsewhere loses nothing. After the restore the catalogue
-- is the 149 catalogue plus that one constraint.
--
-- It refuses, changing nothing, when the mark is in set-up (a centre being set up is deleted and
-- created again, never restored this way), when only part of the mark exists, or when the
-- table carries a trigger 150 did not create; an object that depends on the table makes the drop
-- fail, and the whole restore with it (no cascade). It prints the mark row first
-- (centre key and state only; the key is a neutral code, no name): a key given by the enrolment
-- is lost with the table and must be given again after 150 is re-applied. Run on a database
-- where the mark is already gone, it changes nothing.
--
-- It does NOT remove ledger row 150; a forward migration must bring repository and database back
-- to the same shape before any other release. No psql-only command.
begin;

set local lock_timeout = '5s';

do $$
declare v_parts integer;
begin
  v_parts := (to_regclass('centre_security.deployment') is not null)::integer
    + (to_regprocedure('centre_security.guard_deployment()') is not null)::integer
    + (to_regprocedure('centre_security.step_ok(jsonb)') is not null)::integer;
  if v_parts not in (0, 3) then
    raise exception 'Restore 150: only part of the mark exists (% of 3 objects)', v_parts using errcode = '55000';
  end if;
  if v_parts = 0 then
    raise notice 'Restore 150: the mark is already gone; nothing to do';
    return;
  end if;
  if exists (select 1 from centre_security.deployment where state = 'setup') then
    raise exception 'Restore 150: the mark is in set-up; a centre being set up is deleted and created again, not restored'
      using errcode = '55000';
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal
             and tgname not in ('deployment_guard', 'deployment_no_truncate')) then
    raise exception 'Restore 150: the mark table carries a trigger 150 did not create' using errcode = '55000';
  end if;
end $$;

-- The row as it was (export it before running if the key matters).
do $$
declare r record;
begin
  if to_regclass('centre_security.deployment') is not null then
    execute 'select centre_key, state, jsonb_array_length(steps) as steps from centre_security.deployment' into r;
    raise notice 'Restore 150: mark before restore: key %, state %, % step(s)', coalesce(r.centre_key, '(none)'), r.state, r.steps;
  end if;
end $$;

drop table if exists centre_security.deployment;
drop function if exists centre_security.guard_deployment();
drop function if exists centre_security.step_ok(jsonb);

do $$
begin
  if to_regclass('centre_security.deployment') is not null or to_regprocedure('centre_security.guard_deployment()') is not null
     or to_regprocedure('centre_security.step_ok(jsonb)') is not null then
    raise exception 'Restore 150 after-check failed: an object of the mark remains' using errcode = '55000';
  end if;
  if to_regnamespace('centre_security') is null then
    raise exception 'Restore 150 after-check failed: schema centre_security (147) is gone' using errcode = '55000';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required'
                 and convalidated and pg_get_constraintdef(oid) = 'CHECK ((receipt_number IS NOT NULL))') then
    raise exception 'Restore 150 after-check failed: receipts_number_required is not kept' using errcode = '55000';
  end if;
end $$;

commit;
