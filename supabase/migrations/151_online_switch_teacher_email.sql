-- « Cours en ligne » per centre and teachers without an e-mail (plan CRF-r2,
-- docs/architecture/plans/client-readiness-fixes.md; approved by the owner on 2026-12-28 with
-- D1–D5 = A; ADR-020 amended). Migration 151, after 150.
--
-- Three small changes, no function, no rule (policy), no trigger, no permission and no existing row
-- changed:
--  1. the check center_modules_module_key_check is re-created under the same name with nine names:
--     the eight of migration 146 and « online »;
--  2. one row is inserted, the ninth switch « online »: available and enabled both true when the
--     centre's two online programmes are offered (programmes.active true), both false when they are
--     retired (active false; the « new center » script retires them, R12). « Offered » is
--     programmes.active, never crm_selectable;
--  3. the unique rule teachers_email_key (the raw address, every row, migration 020) is replaced by
--     the unique index teachers_email_reserved on lower(btrim(email)) for every row whose address is
--     not empty, archived rows included. « No address » (an empty text, or spaces only) is no longer
--     counted; a real address stays reserved among all teachers (D2 = A), now compared without
--     regard to capitals or outer spaces. teachers_active_email_normalized (123), the not-null on the
--     column and the check teachers_email_normalized are not touched.
--
-- It stops before any change (SQLSTATE 55000) unless: center_modules holds exactly the eight names
-- and its check has the 146 definition; exactly two programmes carry the system line « online » and
-- they are both offered or both retired; teachers_email_key is the unique rule on teachers(email),
-- teachers_active_email_normalized exists with its 123 definition and nothing is named
-- teachers_email_reserved; no real address is carried by more than one teacher record.
--
-- Locks: the two tables, exclusively, for the length of the transaction (a fraction of a second);
-- lock_timeout 5 s, so a busy table makes it give up and change nothing.
--
-- One transaction: the file holds its own begin and commit (as 144 to 150 do); a release wrapper
-- that adds its own transaction strips these two lines and keeps everything between.
-- No psql-only command. Restore: scripts/rollback/151_online_switch_teacher_email_restore.sql
-- (application first, then the database; it stops when two teachers hold the same raw address).

begin;

set local lock_timeout = '5s';

lock table public.center_modules in access exclusive mode;
lock table public.teachers in access exclusive mode;

do $$
declare
  v_total integer;
  v_offered integer;
begin
  -- 1. The eight switches of 146, and their check.
  if (select array_agg(module_key order by module_key) from public.center_modules)
     is distinct from array['assessments', 'certificates', 'crm', 'dismissal', 'family_portal', 'messages', 'portfolios', 'teacher_portal']::text[] then
    raise exception 'Migration 151: center_modules does not hold exactly the eight switches of 146' using errcode = '55000';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
      where c.conrelid = 'public.center_modules'::regclass and c.conname = 'center_modules_module_key_check' and c.contype = 'c')
     is distinct from 'CHECK ((module_key = ANY (ARRAY[''crm''::text, ''dismissal''::text, ''teacher_portal''::text, ''family_portal''::text, ''messages''::text, ''assessments''::text, ''certificates''::text, ''portfolios''::text])))' then
    raise exception 'Migration 151: center_modules_module_key_check does not have its 146 definition' using errcode = '55000';
  end if;
  -- 2. The two online programmes, both offered or both retired (programmes.active).
  select count(*), count(*) filter (where p.active) into v_total, v_offered
    from public.programmes p where p.system_line = 'online';
  if v_total <> 2 then
    raise exception 'Migration 151: % programme(s) carry the system line online, expected 2', v_total using errcode = '55000';
  end if;
  if v_offered = 1 then
    raise exception 'Migration 151: one online programme is offered and the other retired; the switch cannot be derived' using errcode = '55000';
  end if;
  -- 3. The teachers' address rules as 020 and 123 left them.
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
      where c.conrelid = 'public.teachers'::regclass and c.conname = 'teachers_email_key' and c.contype = 'u')
     is distinct from 'UNIQUE (email)' then
    raise exception 'Migration 151: teachers_email_key is not the unique rule on teachers(email)' using errcode = '55000';
  end if;
  if (select pg_get_indexdef(i.indexrelid) from pg_index i
      where i.indrelid = 'public.teachers'::regclass and i.indexrelid = to_regclass('public.teachers_active_email_normalized'))
     is distinct from 'CREATE UNIQUE INDEX teachers_active_email_normalized ON public.teachers USING btree (lower(btrim(email))) WHERE ((deleted_at IS NULL) AND (NULLIF(btrim(email), ''''::text) IS NOT NULL))' then
    raise exception 'Migration 151: teachers_active_email_normalized is missing or not its 123 definition' using errcode = '55000';
  end if;
  if exists (select 1 from pg_class c where c.relname = 'teachers_email_reserved')
     or exists (select 1 from pg_constraint c where c.conname = 'teachers_email_reserved') then
    raise exception 'Migration 151: an object named teachers_email_reserved already exists' using errcode = '55000';
  end if;
  -- 4. No real address on two teacher records, archived ones included.
  if exists (select 1 from public.teachers t where btrim(t.email) <> ''
             group by lower(btrim(t.email)) having count(*) > 1) then
    raise exception 'Migration 151: % real address(es) are carried by more than one teacher record (archived included)',
      (select count(*) from (select 1 from public.teachers t where btrim(t.email) <> '' group by lower(btrim(t.email)) having count(*) > 1) d)
      using errcode = '55000';
  end if;
end $$;

-- 1. Nine allowed switch names.
alter table public.center_modules drop constraint center_modules_module_key_check;
alter table public.center_modules add constraint center_modules_module_key_check check (module_key in
  ('crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios', 'online'));

-- 2. The ninth switch, from the centre's own online programmes.
insert into public.center_modules (module_key, available, enabled, updated_by)
select 'online', v.offered, v.offered, null
from (select bool_and(p.active) as offered from public.programmes p where p.system_line = 'online') v;

-- 3. A real address is unique among all teachers, archived included; « no address » is not counted.
alter table public.teachers drop constraint teachers_email_key;
create unique index teachers_email_reserved on public.teachers (lower(btrim(email))) where btrim(email) <> '';
comment on index public.teachers_email_reserved is
  'A real teacher address (lower case, without outer spaces) is carried by at most one teacher record, archived included; an empty address is not counted (plan CRF-r2, migration 151).';

notify pgrst, 'reload schema';

commit;
