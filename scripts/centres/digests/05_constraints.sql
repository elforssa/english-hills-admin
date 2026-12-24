-- Catalogue digest « constraints » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each constraint of a table or a domain: kind, definition, validated, deferrable.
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
  select case when con.conrelid <> 0 then format('%I.%I.%I', a.nspname, c.relname, con.conname)
              else format('%I.%I.%I', a.nspname, t.typname, con.conname) end as k,
    concat_ws('|', con.contype::text, pg_get_constraintdef(con.oid), con.convalidated::text, con.condeferrable::text, con.condeferred::text) as v
  from pg_constraint con join app a on a.oid = con.connamespace
  left join pg_class c on c.oid = con.conrelid
  left join pg_type t on t.oid = con.contypid
  where (con.conrelid <> 0 or con.contypid <> 0)
    and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = con.conrelid and d.deptype = 'e')
)
select json_build_object('digest', 'constraints', 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
