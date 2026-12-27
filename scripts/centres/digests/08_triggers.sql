-- Catalogue digest « triggers » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each trigger on an application table, and each trigger whose function is the application's on a platform
-- table (on_auth_user_created, receptionist_no_truncate): definition and enabled state. Each rule on an
-- application table or view (not a view's own select rule): definition and enabled state. Each event
-- trigger whose function is the application's: event, tags, function and enabled state.
-- Read-only; prints one JSON line: the entry count, the MD5 of the sorted entries, the sorted identities
-- (object names only, never a row), the sorted entries themselves (identity, MD5 of the definition and the
-- enabled state: what the MD5 is taken over, so that the known difference of lib/known-differences.mjs can
-- be recognised entry by entry; added 2026-12-27, count, MD5 and identities unchanged) and the search path
-- it ran under. The first statement makes the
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
  select format('%I.%I.%I', n.nspname, c.relname, t.tgname) as k, concat_ws('|', md5(pg_get_triggerdef(t.oid)), t.tgenabled::text) as v
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
  where not t.tgisinternal and (n.oid in (select oid from app) or p.pronamespace in (select oid from app))
  union all
  select format('rule %I.%I.%I', n.nspname, c.relname, r.rulename) as k, concat_ws('|', md5(pg_get_ruledef(r.oid)), r.ev_enabled::text) as v
  from pg_rewrite r join pg_class c on c.oid = r.ev_class join pg_namespace n on n.oid = c.relnamespace
  where r.rulename <> '_RETURN' and n.oid in (select oid from app)
  union all
  select format('event trigger %I', e.evtname) as k, concat_ws('|', e.evtevent, coalesce(array_to_string(e.evttags, ','), ''), e.evtfoid::regproc::text, e.evtenabled::text) as v
  from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid
  where p.pronamespace in (select oid from app)
)
select json_build_object('digest', 'triggers', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json),
  'entries', coalesce(json_agg(k || '=' || v order by k collate "C"), '[]'::json))::text from items;
