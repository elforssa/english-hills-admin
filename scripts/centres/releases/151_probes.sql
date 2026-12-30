-- Release 151 post-check probes (plan CRF-r2, step C4), given to make-wrapper.mjs with --probes. They run
-- inside the wrapper, after the migration and before its commit, the same text for every centre; any
-- failure raises R2_POST_* and nothing is kept. The ledger 001–151 and the digests of every other object
-- are proved by the wrapper itself (R2_POST_LEDGER, R2_POST_DIGEST). Counts and yes/no values only.
do $centres_probe$
declare
  v_offered integer;
begin
  -- Nine rows; the check lists nine names.
  if (select count(*) from public.center_modules) <> 9 then
    raise exception 'R2_POST_ONLINE: center_modules does not hold nine rows' using errcode = 'P0001';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.center_modules'::regclass
      and c.conname = 'center_modules_module_key_check')
     <> 'CHECK ((module_key = ANY (ARRAY[''crm''::text, ''dismissal''::text, ''teacher_portal''::text, ''family_portal''::text, ''messages''::text, ''assessments''::text, ''certificates''::text, ''portfolios''::text, ''online''::text])))' then
    raise exception 'R2_POST_ONLINE: center_modules_module_key_check is not the nine-name check of 151' using errcode = 'P0001';
  end if;
  -- The « online » row is on exactly when the centre's two online programmes are offered (programmes.active).
  select count(*) filter (where p.active) into v_offered from public.programmes p where p.system_line = 'online';
  if not exists (select 1 from public.center_modules m where m.module_key = 'online'
      and m.available = (v_offered = 2) and m.enabled = (v_offered = 2) and m.updated_by is null) then
    raise exception 'R2_POST_ONLINE: the « online » row does not follow the online programmes' using errcode = 'P0001';
  end if;
  -- The eight other rows were not written by this transaction.
  if exists (select 1 from public.center_modules m where m.module_key <> 'online' and m.updated_at >= now()) then
    raise exception 'R2_POST_ONLINE: one of the eight other switches was changed' using errcode = 'P0001';
  end if;
  -- The address rules: the old one gone, the new one present and valid, the 123 one unchanged.
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.teachers'::regclass and c.conname = 'teachers_email_key')
     or to_regclass('public.teachers_email_key') is not null then
    raise exception 'R2_POST_TEACHERS: teachers_email_key is still there' using errcode = 'P0001';
  end if;
  if coalesce((select pg_get_indexdef(i.indexrelid) = 'CREATE UNIQUE INDEX teachers_email_reserved ON public.teachers USING btree (lower(btrim(email))) WHERE (btrim(email) <> ''''::text)'
      and i.indisvalid and i.indisunique from pg_index i where i.indexrelid = to_regclass('public.teachers_email_reserved')), false) is not true then
    raise exception 'R2_POST_TEACHERS: teachers_email_reserved is missing, not valid or not its 151 definition' using errcode = 'P0001';
  end if;
  if coalesce((select pg_get_indexdef(to_regclass('public.teachers_active_email_normalized'))
      = 'CREATE UNIQUE INDEX teachers_active_email_normalized ON public.teachers USING btree (lower(btrim(email))) WHERE ((deleted_at IS NULL) AND (NULLIF(btrim(email), ''''::text) IS NOT NULL))'), false) is not true then
    raise exception 'R2_POST_TEACHERS: teachers_active_email_normalized is not its 123 definition' using errcode = 'P0001';
  end if;
  -- The anonymous role holds nothing on the two tables.
  if has_table_privilege('anon', 'public.center_modules', 'select, insert, update, delete, truncate, references, trigger')
     or has_table_privilege('anon', 'public.teachers', 'select, insert, update, delete, truncate, references, trigger') then
    raise exception 'R2_POST_ANON: the anonymous role holds a privilege on center_modules or teachers' using errcode = 'P0001';
  end if;
end $centres_probe$;
