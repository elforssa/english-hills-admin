-- Restore for migration 152 (the group category from the centre's own age bands, plan GCI-r1). Run
-- only with its own owner approval, and only AFTER the application is reverted: the new build offers
-- the centre's age bands, which the old rule refuses. Through the same handshake, dry run and real run
-- as an apply.
--
-- What it does: drops the triggers groups_category_guard and age_bands_groups_guard and their functions
-- lists_security.group_category() and lists_security.band_in_groups(), then re-creates the six-word
-- rule groups_categorie_check of migration 001 under its own name. It changes no other object and no
-- row.
--
-- The one limit: the old rule accepts only the six words (or no value). It STOPS BEFORE ANY CHANGE when
-- a group carries any other value, which is the case as soon as one group was saved with an age band;
-- it says how many groups. Then the choice (leave 152 in place, or give those groups one of the six
-- words first) is the owner's. No data is lost in either direction.
--
-- It refuses, changing nothing, when 152 is only partly applied; run on a database where 152 is already
-- undone, it changes nothing. It does NOT remove ledger row 152; a forward migration must bring
-- repository and database back to the same shape before any other release. No psql-only command.
begin;

set local lock_timeout = '5s';

lock table public.groups in access exclusive mode;
lock table public.age_bands in access exclusive mode;

do $$
declare
  v_parts integer;
  v_other bigint;
begin
  v_parts := (to_regprocedure('lists_security.group_category()') is not null)::integer
    + (to_regprocedure('lists_security.band_in_groups()') is not null)::integer
    + (exists (select 1 from pg_trigger where tgrelid = 'public.groups'::regclass and tgname = 'groups_category_guard'))::integer
    + (exists (select 1 from pg_trigger where tgrelid = 'public.age_bands'::regclass and tgname = 'age_bands_groups_guard'))::integer
    + (not exists (select 1 from pg_constraint where conrelid = 'public.groups'::regclass and conname = 'groups_categorie_check'))::integer;
  if v_parts not in (0, 5) then
    raise exception 'Restore 152: only part of migration 152 is in place (% of 5 parts)', v_parts using errcode = '55000';
  end if;
  if v_parts = 0 then
    raise notice 'Restore 152: migration 152 is already undone; nothing to do';
    return;
  end if;
  select count(*) into v_other from public.groups g where g.categorie is not null
    and g.categorie not in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens');
  if v_other > 0 then
    raise exception 'Restore 152: % group(s) carry a category outside the six words (an age band); the rule groups_categorie_check cannot return as it was. Leave 152 in place, or give those groups one of the six words first (owner decision)', v_other
      using errcode = '55000';
  end if;
end $$;

-- Each statement runs only when 152 is in place (the block above returned early otherwise).
do $$
begin
  if to_regprocedure('lists_security.group_category()') is null then return; end if;
  drop trigger groups_category_guard on public.groups;
  drop trigger age_bands_groups_guard on public.age_bands;
  drop function lists_security.group_category();
  drop function lists_security.band_in_groups();
  alter table public.groups add constraint groups_categorie_check check (categorie in
    ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens'));
end $$;

do $$
begin
  if to_regprocedure('lists_security.group_category()') is not null or to_regprocedure('lists_security.band_in_groups()') is not null
     or exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname in ('groups_category_guard', 'age_bands_groups_guard'))
     or (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.groups'::regclass and c.conname = 'groups_categorie_check')
        is distinct from 'CHECK ((categorie = ANY (ARRAY[''Enfants''::text, ''Ados''::text, ''Adultes''::text, ''Business''::text, ''Particulier''::text, ''Préparation aux examens''::text])))' then
    raise exception 'Restore 152 after-check failed: the 151 shape is not back' using errcode = '55000';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
