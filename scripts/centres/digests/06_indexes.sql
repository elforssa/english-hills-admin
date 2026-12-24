-- Catalogue digest « indexes » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each index: its full definition.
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
  select format('%I.%I', a.nspname, i.relname) as k, pg_get_indexdef(i.oid) as v
  from pg_index x join pg_class i on i.oid = x.indexrelid join pg_class c on c.oid = x.indrelid join app a on a.oid = c.relnamespace
  where not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
)
select json_build_object('digest', 'indexes', 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
