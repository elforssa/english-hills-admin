-- Catalogue digest « columns » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each column of a table, view or foreign table: type, not-null, default (or generation expression),
-- privileges, identity, generation, collation, column options.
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
  select format('%I.%I.%I', a.nspname, c.relname, att.attname) as k,
    concat_ws('|', format_type(att.atttypid, att.atttypmod), att.attnotnull::text, coalesce(pg_get_expr(def.adbin, def.adrelid), ''),
      coalesce(att.attacl::text, ''), att.attidentity::text, att.attgenerated::text, coalesce(col.collname, ''), coalesce(array_to_string(array(select x from unnest(att.attoptions) x order by x collate "C"), ','), ''), coalesce(array_to_string(array(select x from unnest(att.attfdwoptions) x order by x collate "C"), ','), '')) as v
  from pg_attribute att join pg_class c on c.oid = att.attrelid join app a on a.oid = c.relnamespace
  left join pg_attrdef def on def.adrelid = att.attrelid and def.adnum = att.attnum
  left join pg_collation col on col.oid = att.attcollation and att.attcollation <> 0 and col.collname <> 'default'
  where c.relkind in ('r', 'p', 'v', 'm', 'f') and att.attnum > 0 and not att.attisdropped
    and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
)
select json_build_object('digest', 'columns', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
