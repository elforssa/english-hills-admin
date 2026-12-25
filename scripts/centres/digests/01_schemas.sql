-- Catalogue digest « schemas » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each application schema: owner, privileges, and the publications that take the whole schema. Each type
-- it holds (not the row type of a table or view, not an array type): kind, owner, privileges, and the enum
-- labels in order, the domain's base type, not-null, default and collation, the composite's attributes, or
-- the range's subtype, collation, operator class and functions. Domain constraints are in 05. Members of
-- an extension are left out.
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
  select format('%I', a.nspname) as k,
    concat_ws('|', pg_get_userbyid(n.nspowner), coalesce(n.nspacl::text, ''),
      coalesce((select string_agg(p.pubname, ',' order by p.pubname collate "C") from pg_publication_namespace pn join pg_publication p on p.oid = pn.pnpubid where pn.pnnspid = n.oid), '')) as v
  from app a join pg_namespace n on n.oid = a.oid
  union all
  select format('type %I.%I', a.nspname, t.typname) as k,
    concat_ws('|', t.typtype::text, pg_get_userbyid(t.typowner), coalesce(t.typacl::text, ''),
      case t.typtype
        when 'e' then (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)
        when 'd' then concat_ws(';', format_type(t.typbasetype, t.typtypmod), t.typnotnull::text, coalesce(pg_get_expr(t.typdefaultbin, 0), ''),
          coalesce((select c.collname from pg_collation c where c.oid = t.typcollation and c.collname <> 'default'), ''))
        when 'c' then (select string_agg(format('%I %s', att.attname, format_type(att.atttypid, att.atttypmod)), ',' order by att.attnum)
          from pg_attribute att where att.attrelid = t.typrelid and att.attnum > 0 and not att.attisdropped)
        when 'r' then (select concat_ws(';', format_type(r.rngsubtype, null), coalesce(r.rngcollation::regcollation::text, ''), r.rngsubopc::regclass::text,
          r.rngcanonical::text, r.rngsubdiff::text) from pg_range r where r.rngtypid = t.oid)
        else '' end) as v
  from pg_type t join app a on a.oid = t.typnamespace
  where t.typtype in ('e', 'd', 'c', 'r', 'b')
    and (t.typtype <> 'c' or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
    and not exists (select 1 from pg_type e where e.typarray = t.oid)
    and not exists (select 1 from pg_depend d where d.classid = 'pg_type'::regclass and d.objid = t.oid and d.deptype = 'e')
)
select json_build_object('digest', 'schemas', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
