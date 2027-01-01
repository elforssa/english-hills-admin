-- The group category from the centre's own age bands (plan GCI-r1,
-- docs/architecture/plans/group-category-invitation-cancel.md; approved by the owner on 2027-01-01 with
-- D1–D11 = A). Migration 152, after 151. PR 1 of the plan; cancelling an invitation is 153, apart.
--
-- What it changes, in order (no row, no existing function, no rule (policy) and no privilege changes):
--  1. the check groups_categorie_check (migration 001: one of the six words Enfants, Ados, Adultes,
--     Business, Particulier, Préparation aux examens, or no value) is dropped;
--  2. the function lists_security.group_category() and the trigger groups_category_guard on
--     public.groups (before an insert, or an update of categorie): when the value is new or has changed
--     it must be no value (null, as under the 001 rule; an empty text stays refused, as today), one of
--     the six historic words, or the code of a row of public.age_bands. A retired band is refused for a
--     new choice with the existing sentence (lists_security.refuse('age_band', …), hint lists.retired);
--     any other value: « Catégorie de groupe inconnue. » (SQLSTATE 23514, hint lists.group_category).
--     A value the row already carries is never re-checked (an old group saved unchanged passes; a group
--     keeps a band that was retired since). The band's row is locked (key share) before it is read, so
--     a band deleted at the same moment is decided one way or the other (as guard_teacher_levels does);
--  3. the function lists_security.band_in_groups() and the trigger age_bands_groups_guard on
--     public.age_bands (before a delete): refused while a group carries the band's code, with the
--     existing sentence of lists_security.in_use (23503, hint catalogue.in_use, detail {"groups": n})
--     (decision D4). lists_security.band_usage is NOT widened: it also locks a band's ages, which have
--     nothing to do with a group's label.
--
-- It stops before any change (SQLSTATE 55000) unless: the ledger's ceiling is 151 with no row 152;
-- groups_categorie_check exists with its 001 definition; none of the four new names exists; no group
-- holds a value outside the six words (impossible under the rule, checked all the same).
--
-- Locks: public.groups and public.age_bands, exclusively, for the length of the transaction (a fraction
-- of a second); lock_timeout 5 s, so a busy table makes it give up and change nothing.
--
-- One transaction: the file holds its own begin and commit (as 144 to 151 do); a release wrapper that
-- adds its own transaction strips these two lines and keeps everything between. No psql-only command.
-- Restore: scripts/rollback/152_group_category_age_bands_restore.sql (application first, then the
-- database; it stops as soon as a group carries a value outside the six words).

begin;

set local lock_timeout = '5s';

lock table public.groups in access exclusive mode;
lock table public.age_bands in access exclusive mode;

do $$
begin
  -- 1. The ledger's ceiling.
  if to_regclass('supabase_migrations.schema_migrations') is null
     or (select max(version) from supabase_migrations.schema_migrations) is distinct from '151'
     or exists (select 1 from supabase_migrations.schema_migrations where version = '152') then
    raise exception 'Migration 152: the ledger''s ceiling is not 151' using errcode = '55000';
  end if;
  -- 2. The six-word rule of 001.
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
      where c.conrelid = 'public.groups'::regclass and c.conname = 'groups_categorie_check' and c.contype = 'c')
     is distinct from 'CHECK ((categorie = ANY (ARRAY[''Enfants''::text, ''Ados''::text, ''Adultes''::text, ''Business''::text, ''Particulier''::text, ''Préparation aux examens''::text])))' then
    raise exception 'Migration 152: groups_categorie_check is missing or not its 001 definition' using errcode = '55000';
  end if;
  -- 3. The new names are absent.
  if to_regprocedure('lists_security.group_category()') is not null
     or to_regprocedure('lists_security.band_in_groups()') is not null
     or exists (select 1 from pg_trigger t where not t.tgisinternal
                and t.tgname in ('groups_category_guard', 'age_bands_groups_guard')) then
    raise exception 'Migration 152: an object with one of the new names already exists' using errcode = '55000';
  end if;
  -- 4. No group outside the six words.
  if exists (select 1 from public.groups g where g.categorie is not null
             and g.categorie not in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens')) then
    raise exception 'Migration 152: % group(s) carry a category outside the six words',
      (select count(*) from public.groups g where g.categorie is not null
        and g.categorie not in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens'))
      using errcode = '55000';
  end if;
end $$;

-- 1. The six-word rule goes.
alter table public.groups drop constraint groups_categorie_check;

-- 2. A group's category: no value, one of the six historic words, or one of the centre's age bands.
create function lists_security.group_category() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_active boolean;
begin
  if new.categorie is null then return new; end if;
  if tg_op = 'UPDATE' and new.categorie is not distinct from old.categorie then return new; end if;
  if new.categorie in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens') then return new; end if;
  select b.active into v_active from public.age_bands b where b.code = new.categorie for key share;
  if not found then
    raise exception 'Catégorie de groupe inconnue.' using errcode = '23514', hint = 'lists.group_category';
  end if;
  if not v_active then
    perform lists_security.refuse('age_band', new.categorie);
  end if;
  return new;
end $$;
comment on function lists_security.group_category() is
  'A group''s category, when new or changed: no value, one of the six historic words, or the code of an offered age band (plan GCI-r1, migration 152).';
create trigger groups_category_guard before insert or update of categorie on public.groups
  for each row execute function lists_security.group_category();

-- 3. A band a group carries is retired, never deleted (D4).
create function lists_security.band_in_groups() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_groups bigint;
begin
  select count(*) into v_groups from public.groups g where g.categorie = old.code;
  if v_groups > 0 then
    perform lists_security.in_use('Cette tranche d’âge', jsonb_build_object('groups', v_groups));
  end if;
  return old;
end $$;
comment on function lists_security.band_in_groups() is
  'An age band that a group carries as its category is not deleted; it is retired instead (plan GCI-r1 D4, migration 152).';
create trigger age_bands_groups_guard before delete on public.age_bands
  for each row execute function lists_security.band_in_groups();

revoke all on function lists_security.group_category(), lists_security.band_in_groups() from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
