-- Catalogue digest « triggers » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each trigger on an application table, and each trigger whose function is the application's on a platform table (on_auth_user_created, receptionist_no_truncate): definition and enabled state.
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
  select format('%I.%I.%I', n.nspname, c.relname, t.tgname) as k, concat_ws('|', md5(pg_get_triggerdef(t.oid)), t.tgenabled::text) as v
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
  where not t.tgisinternal and (n.oid in (select oid from app) or p.pronamespace in (select oid from app))
)
select json_build_object('digest', 'triggers', 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
