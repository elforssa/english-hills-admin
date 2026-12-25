-- Catalogue digest « default_acl » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each default privilege (ALTER DEFAULT PRIVILEGES), global or for an application schema: role, schema,
-- object kind, privileges.
-- Read-only; prints one JSON line: the entry count, the MD5 of the sorted entries, the sorted identities
-- (object names only, never a row) and the search path it ran under. The first statement makes the
-- transaction read-only; the second fixes the search path for this transaction, so that the names the
-- catalogue functions print do not depend on the session's path (a read under another path is refused by
-- status.mjs). The release wrapper embeds the query (without these two statements, this header and the
-- closing semicolon) and sets the same path around it.
-- Application schemas only: every schema except pg_* and the platform's own (same list in all nine files).
set transaction read only;
set local search_path = pg_catalog, pg_temp;
with app as (
  select n.oid, n.nspname from pg_namespace n
  where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'auth', 'storage', 'extensions', 'graphql', 'graphql_public',
    'realtime', '_realtime', 'supabase_functions', 'supabase_migrations', 'vault', 'pgsodium', 'pgsodium_masks', 'net', 'cron',
    'pgbouncer', '_analytics', '_supavisor', 'pgtle', 'topology', 'tiger', 'tiger_data')
),
items as (
  select concat_ws('|', pg_get_userbyid(d.defaclrole), coalesce(n.nspname, '-'), d.defaclobjtype::text) as k, d.defaclacl::text as v
  from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
  where d.defaclnamespace = 0 or d.defaclnamespace in (select oid from app)
)
select json_build_object('digest', 'default_acl', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
