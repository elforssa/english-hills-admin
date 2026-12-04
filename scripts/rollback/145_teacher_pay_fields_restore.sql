-- Restore for migration 145 (teacher pay fields, plan TPF-r1, owner approval of 2026-11-30).
-- Run only with its own owner approval. Never run as part of a release.
--
-- What it does: re-creates the columns taux_horaire numeric(12,2), salaire_mensuel
-- numeric(12,2) and iban text on public.teachers, nullable, with no default, EMPTY on every
-- record (the 001 types), and reloads the API schema. It lets the previous application
-- build save a teacher again. It brings no value back: after 145 the values exist only in
-- the pre-145 backup dump (D1 = A, no export), and they return only by hand, with their own
-- approval. It changes no other column, row, function, policy, grant or trigger.
-- It refuses, changing nothing, unless 145 is applied (the three columns absent).
--
-- What follows a restore on Production (requirement T-N3 of the plan):
--  * It does NOT remove ledger row 145. The ledger keeps saying 145 is applied while the
--    three (empty) columns exist again.
--  * From that moment Production no longer equals a clean build at the head of main: the
--    permanent suite's « exactly twelve columns » check (scripts/test-teacher-pay-fields-removal.sql)
--    and the catalogue-digest precondition of the next guarded release would refuse.
--  * Therefore no other migration is released until a forward migration (the next free
--    number) brings the repository and Production back to the same shape, either dropping
--    the three columns again or re-adding them in the migration history.
--  * CURRENT_STATE.md and the plan record the restore with its date and reason.
--
-- Rehearsed by scripts/test-teacher-pay-fields-145-upgrade.mjs. No psql-only command.
begin;

-- Lock first, with the migration's timeout: a busy table stops the restore after 5 s
-- (nothing changed) instead of queueing the desk behind it.
set local lock_timeout = '5s';
lock table public.teachers in access exclusive mode;

do $$ begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.teachers'::regclass and a.attnum > 0 and not a.attisdropped
      and a.attname in ('taux_horaire', 'salaire_mensuel', 'iban')) then
    raise exception 'Restore 145: migration 145 is not applied (a teacher pay column exists)' using errcode = '55000';
  end if;
end $$;

alter table public.teachers
  add column taux_horaire numeric(12,2),
  add column salaire_mensuel numeric(12,2),
  add column iban text;

notify pgrst, 'reload schema';

commit;
