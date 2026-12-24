-- Catalogue digest « functions » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each function and procedure: body, result, owner, privileges, security mode, settings, volatility, language, strictness, kind. Members of an extension are left out.
-- Read-only, one query; prints one JSON line: the entry count, the MD5 of the sorted entries and the
-- sorted identities (object names only, never a row). The release wrapper embeds the query (without
-- this header and the closing semicolon) to compare a database with a clean build inside its transaction.
-- Application schemas only: every schema except pg_* and the platform's own (same list in all nine files).
set transaction read only;
with app as (
  select n.oid, n.nspname from pg_namespace n
  where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'auth', 'storage', 'extensions', 'graphql', 'graphql_public',
    'realtime', '_realtime', 'supabase_functions', 'supabase_migrations', 'vault', 'pgsodium', 'pgsodium_masks', 'net', 'cron',
    'pgbouncer', '_analytics', '_supavisor', 'pgtle', 'topology', 'tiger', 'tiger_data')
),
items as (
  select format('%I.%I(%s)', a.nspname, p.proname, oidvectortypes(p.proargtypes)) as k,
    concat_ws('|', md5(coalesce(p.prosrc, '')), coalesce(pg_get_function_result(p.oid), ''), pg_get_userbyid(p.proowner),
      coalesce(p.proacl::text, ''), p.prosecdef::text, coalesce(p.proconfig::text, ''), p.provolatile::text, l.lanname,
      p.proisstrict::text, p.prokind::text) as v
  from pg_proc p join app a on a.oid = p.pronamespace join pg_language l on l.oid = p.prolang
  where not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
)
select json_build_object('digest', 'functions', 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
