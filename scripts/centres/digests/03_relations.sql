-- Catalogue digest « relations » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each table, partitioned table, view, materialized view, sequence and foreign table: kind, owner,
-- privileges, row security (on, forced), persistence, storage and view options (security_invoker,
-- security_barrier, check_option, fill factor …), replica identity, parents, partition key and bound,
-- the publications that hold it (with column list and row filter), the definition of a view, a
-- sequence's parameters and owning column (not its current value), and a foreign table's server and
-- options. Indexes are in 06. Members of an extension are left out.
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
  select format('%I.%I', a.nspname, c.relname) as k,
    concat_ws('|', c.relkind::text, pg_get_userbyid(c.relowner), coalesce(c.relacl::text, ''), c.relrowsecurity::text,
      c.relforcerowsecurity::text, c.relpersistence::text, coalesce(array_to_string(array(select x from unnest(c.reloptions) x order by x collate "C"), ','), ''), c.relreplident::text,
      coalesce((select string_agg(i.inhparent::regclass::text, ',' order by i.inhseqno) from pg_inherits i where i.inhrelid = c.oid), ''),
      case when c.relkind = 'p' then pg_get_partkeydef(c.oid) else '' end,
      case when c.relispartition then coalesce(pg_get_expr(c.relpartbound, c.oid), '') else '' end,
      coalesce((select string_agg(concat_ws(':', p.pubname, coalesce(pr.prattrs::text, ''), coalesce(pg_get_expr(pr.prqual, pr.prrelid), '')), ',' order by p.pubname collate "C")
        from pg_publication_rel pr join pg_publication p on p.oid = pr.prpubid where pr.prrelid = c.oid), ''),
      case when c.relkind in ('v', 'm') then md5(pg_get_viewdef(c.oid)) else '' end,
      case when c.relkind = 'S' then (select concat_ws(';', format_type(s.seqtypid, null), s.seqstart, s.seqincrement, s.seqmax, s.seqmin, s.seqcache, s.seqcycle)
        from pg_sequence s where s.seqrelid = c.oid) || coalesce((select ';owned by ' || dep.refobjid::regclass::text || '.' || quote_ident(att.attname) || ';' || dep.deptype::text
        from pg_depend dep join pg_attribute att on att.attrelid = dep.refobjid and att.attnum = dep.refobjsubid
        where dep.classid = 'pg_class'::regclass and dep.objid = c.oid and dep.refclassid = 'pg_class'::regclass and dep.deptype in ('a', 'i')), '') else '' end,
      case when c.relkind = 'f' then (select concat_ws(';', fs.srvname, coalesce(array_to_string(array(select x from unnest(ft.ftoptions) x order by x collate "C"), ','), '')) from pg_foreign_table ft join pg_foreign_server fs on fs.oid = ft.ftserver where ft.ftrelid = c.oid) else '' end) as v
  from pg_class c join app a on a.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
    and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
)
select json_build_object('digest', 'relations', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
