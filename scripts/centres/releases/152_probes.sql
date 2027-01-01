-- Release 152 post-check probes (plan GCI-r1), given to make-wrapper.mjs with --probes. They run inside
-- the wrapper, after the migration and before its commit, the same text for every centre; any failure
-- raises R2_POST_* and nothing is kept. The ledger 001–152 and the digests of every other object are
-- proved by the wrapper itself (R2_POST_LEDGER, R2_POST_DIGEST). Counts and yes/no values only.
do $centres_probe$
begin
  -- The six-word rule is gone.
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.groups'::regclass and c.conname = 'groups_categorie_check') then
    raise exception 'R2_POST_CATEGORY: groups_categorie_check is still there' using errcode = 'P0001';
  end if;
  -- The two functions: owner-run, pinned search path, executable by no client role.
  if (select count(*) from pg_proc p
      where p.oid in (coalesce(to_regprocedure('lists_security.group_category()')::oid, 0::oid), coalesce(to_regprocedure('lists_security.band_in_groups()')::oid, 0::oid))
        and p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp']) <> 2 then
    raise exception 'R2_POST_CATEGORY: the two functions of 152 are missing or not owner-run with a pinned search path' using errcode = 'P0001';
  end if;
  if has_function_privilege('anon', 'lists_security.group_category()', 'execute')
     or has_function_privilege('authenticated', 'lists_security.group_category()', 'execute')
     or has_function_privilege('service_role', 'lists_security.group_category()', 'execute')
     or has_function_privilege('anon', 'lists_security.band_in_groups()', 'execute')
     or has_function_privilege('authenticated', 'lists_security.band_in_groups()', 'execute')
     or has_function_privilege('service_role', 'lists_security.band_in_groups()', 'execute') then
    raise exception 'R2_POST_CATEGORY: a client role may execute a function of 152' using errcode = 'P0001';
  end if;
  -- The two triggers, as written.
  if (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.groups'::regclass and t.tgname = 'groups_category_guard')
     is distinct from 'CREATE TRIGGER groups_category_guard BEFORE INSERT OR UPDATE OF categorie ON public.groups FOR EACH ROW EXECUTE FUNCTION lists_security.group_category()'
     or (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.age_bands'::regclass and t.tgname = 'age_bands_groups_guard')
     is distinct from 'CREATE TRIGGER age_bands_groups_guard BEFORE DELETE ON public.age_bands FOR EACH ROW EXECUTE FUNCTION lists_security.band_in_groups()' then
    raise exception 'R2_POST_CATEGORY: a trigger of 152 is missing or not as written' using errcode = 'P0001';
  end if;
  -- No row was written: every group still carries one of the six words or no value (invariant 1), and
  -- no group or band row was changed by this transaction.
  if exists (select 1 from public.groups g where g.categorie is not null
             and g.categorie not in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens')) then
    raise exception 'R2_POST_ROWS: a group carries a category outside the six words' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.groups g where g.updated_at >= now())
     or exists (select 1 from public.age_bands b where b.updated_at >= now()) then
    raise exception 'R2_POST_ROWS: a group or an age band was changed' using errcode = 'P0001';
  end if;
  -- The anonymous role holds nothing on the two tables.
  if has_table_privilege('anon', 'public.groups', 'select, insert, update, delete, truncate, references, trigger')
     or has_table_privilege('anon', 'public.age_bands', 'select, insert, update, delete, truncate, references, trigger') then
    raise exception 'R2_POST_ANON: the anonymous role holds a privilege on groups or age_bands' using errcode = 'P0001';
  end if;
end $centres_probe$;
