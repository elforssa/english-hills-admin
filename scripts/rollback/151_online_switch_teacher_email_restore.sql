-- Restore for migration 151 (« Cours en ligne » per centre and teachers without an e-mail, plan
-- CRF-r2). Run only with its own owner approval, and only AFTER the application is reverted: the new
-- build treats a missing « online » row as off and would close « Cours en ligne » everywhere.
-- Through the same handshake, dry run and real run as an apply.
--
-- What it does: deletes the « online » row of center_modules, puts back the eight-name check
-- center_modules_module_key_check of 146, drops the index teachers_email_reserved and re-creates the
-- unique rule teachers_email_key on teachers(email) (020). It changes no other object and no other row.
--
-- The one limit: the old rule counts « no address » (an empty text) as an address. It STOPS BEFORE ANY
-- CHANGE when two teacher records hold the same raw value, which is the case as soon as a second
-- teacher without an address exists; it says how many such records there are. Then the choice (leave
-- 151 in place, or give those records a value) is the owner's. No data is lost in either direction.
--
-- It refuses, changing nothing, when 151 is not applied or only partly applied; run on a database
-- where 151 is already undone, it changes nothing. It does NOT remove ledger row 151; a forward
-- migration must bring repository and database back to the same shape before any other release.
-- No psql-only command.
begin;

set local lock_timeout = '5s';

lock table public.center_modules in access exclusive mode;
lock table public.teachers in access exclusive mode;

do $$
declare
  v_parts integer;
  v_raw integer;
begin
  v_parts := (exists (select 1 from public.center_modules where module_key = 'online'))::integer
    + (to_regclass('public.teachers_email_reserved') is not null)::integer
    + (not exists (select 1 from pg_constraint where conrelid = 'public.teachers'::regclass and conname = 'teachers_email_key'))::integer
    + ((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.center_modules'::regclass
        and c.conname = 'center_modules_module_key_check') like '%''online''::text%')::integer;
  if v_parts not in (0, 4) then
    raise exception 'Restore 151: only part of migration 151 is in place (% of 4 parts)', v_parts using errcode = '55000';
  end if;
  if v_parts = 0 then
    raise notice 'Restore 151: migration 151 is already undone; nothing to do';
    return;
  end if;
  if (select array_agg(module_key order by module_key) from public.center_modules)
     is distinct from array['assessments', 'certificates', 'crm', 'dismissal', 'family_portal', 'messages', 'online', 'portfolios', 'teacher_portal']::text[] then
    raise exception 'Restore 151: center_modules does not hold exactly the nine switches of 151' using errcode = '55000';
  end if;
  select coalesce(sum(n), 0) into v_raw from (select count(*) as n from public.teachers group by email having count(*) > 1) d;
  if v_raw > 0 then
    raise exception 'Restore 151: % teacher record(s) share a raw address with another one (an empty address counts); the old rule teachers_email_key cannot return as it was. Leave 151 in place, or give those records a value (owner decision)', v_raw
      using errcode = '55000';
  end if;
end $$;

-- Each statement runs only when 151 is in place (the block above returned early otherwise).
do $$
begin
  if not exists (select 1 from public.center_modules where module_key = 'online') then return; end if;
  delete from public.center_modules where module_key = 'online';
  alter table public.center_modules drop constraint center_modules_module_key_check;
  alter table public.center_modules add constraint center_modules_module_key_check check (module_key in
    ('crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios'));
  drop index public.teachers_email_reserved;
  alter table public.teachers add constraint teachers_email_key unique (email);
end $$;

do $$
begin
  if exists (select 1 from public.center_modules where module_key = 'online') or to_regclass('public.teachers_email_reserved') is not null
     or (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.teachers'::regclass and c.conname = 'teachers_email_key') is distinct from 'UNIQUE (email)'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.center_modules'::regclass and c.conname = 'center_modules_module_key_check')
        is distinct from 'CHECK ((module_key = ANY (ARRAY[''crm''::text, ''dismissal''::text, ''teacher_portal''::text, ''family_portal''::text, ''messages''::text, ''assessments''::text, ''certificates''::text, ''portfolios''::text])))' then
    raise exception 'Restore 151 after-check failed: the 150 shape is not back' using errcode = '55000';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
