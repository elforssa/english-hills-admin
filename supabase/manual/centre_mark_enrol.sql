-- MANUAL, SEPARATELY APPROVED PRODUCTION STEP: the enrolment of English Hills' database in the mark
-- of migration 150 (plan NCS-r3, « The mark in each database », review note 4; gate G1). Not run by
-- any release step or CI. Used once, after migration 150 is applied and its post-checks pass.
--
-- One file holding the reviewed pair: the dry form and the real form, chosen by the parameter
-- centre_mark.dry_run below ('on' = dry, the default; 'off' = real). The dry form does everything,
-- checks the result, then raises DRYRUN_OK, which cancels the transaction. The real form runs only
-- after the dry form has passed on the same target in the same window.
--
-- It changes one thing: the mark's key, from none to the key given below. The key is English
-- Hills' neutral register key, `home` (plan, « The register »); no name, address or reference is in
-- this file, and the file refuses any other key (other centres receive theirs when they are opened,
-- never by enrolment).
--
-- Its transaction starts with its own handshake and changes nothing unless all of it holds: the
-- ledger is at 150 with row 150 present; the mark is one row, 'live', with no key, no fingerprint,
-- no step; the guard's two triggers are ENABLE ALWAYS; receipts_number_required is present and
-- validated. The database's own guard then accepts only « enrol » for this update.
--
-- Plain SQL, one call through the guarded transport (it runs as postgres):
--   supabase db query --linked --project-ref <ref> -f supabase/manual/centre_mark_enrol.sql
-- first as it is (dry: expects the DRYRUN_OK error), then with centre_mark.dry_run set to 'off' on
-- the owner's go. A second real run is refused by the handshake (the mark already has a key).
-- No reverse: a key never changes; the restore of 150 removes the mark as a whole.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- PARAMETERS (transaction-local).
select set_config('centre_mark.key', 'home', true);
select set_config('centre_mark.dry_run', 'on', true);

do $$
declare
  v_key text := current_setting('centre_mark.key');
  v_dry text := current_setting('centre_mark.dry_run');
  m record;
begin
  -- Handshake.
  if v_dry not in ('on', 'off') then
    raise exception 'Enrolment: centre_mark.dry_run must be on or off' using errcode = '22023';
  end if;
  if v_key is distinct from 'home' then
    raise exception 'Enrolment: this file enrols English Hills only, with the key home' using errcode = '22023';
  end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '150'
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '150') then
    raise exception 'Enrolment: the ledger is not at 150' using errcode = '55000';
  end if;
  if to_regclass('centre_security.deployment') is null then
    raise exception 'Enrolment: the mark does not exist' using errcode = '55000';
  end if;
  if (select count(*) from centre_security.deployment) <> 1 then
    raise exception 'Enrolment: the mark is not exactly one row' using errcode = '55000';
  end if;
  select * into m from centre_security.deployment;
  if m.state <> 'live' or m.centre_key is not null or m.sheet_sha256 is not null or m.steps <> '[]'::jsonb
     or m.opened_at is not null or m.sealed_at is not null then
    raise exception 'Enrolment: the mark is not the starting mark (live, no key); state %, key %', m.state, coalesce(m.centre_key, '(none)')
      using errcode = '55000';
  end if;
  if (select count(*) from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal and tgenabled = 'A') <> 2 then
    raise exception 'Enrolment: the guard is not in place (two ENABLE ALWAYS triggers)' using errcode = '55000';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required'
                 and convalidated and pg_get_constraintdef(oid) = 'CHECK ((receipt_number IS NOT NULL))') then
    raise exception 'Enrolment: receipts_number_required is not in place' using errcode = '55000';
  end if;

  -- The one change.
  update centre_security.deployment set centre_key = v_key;

  -- Post-conditions.
  select * into m from centre_security.deployment;
  if (select count(*) from centre_security.deployment) <> 1 or m.state <> 'live' or m.centre_key is distinct from v_key
     or m.sheet_sha256 is not null or m.steps <> '[]'::jsonb or m.opened_at is not null or m.sealed_at is not null then
    raise exception 'Enrolment after-check failed' using errcode = '55000';
  end if;

  if v_dry = 'on' then
    raise exception 'DRYRUN_OK centre mark enrolment key=% state=%', m.centre_key, m.state;
  end if;
end $$;
commit;
-- The transport returns only this statement's rows.
select centre_key, state, jsonb_array_length(steps) as steps, opened_at, sealed_at from centre_security.deployment;
