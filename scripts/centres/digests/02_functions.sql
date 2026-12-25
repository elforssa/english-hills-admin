-- Catalogue digest « functions » (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »).
-- Each function, procedure and aggregate: the full arguments (names, modes, defaults), result, body (the
-- source, the SQL-standard body, or the object file and symbol), owner, privileges, security mode,
-- settings, volatility, parallel safety, leak-proofness, strictness, cost, rows, support function,
-- language, kind, and an aggregate's functions, state type and initial value. Members of an extension
-- are left out.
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
  select format('%I.%I(%s)', a.nspname, p.proname, oidvectortypes(p.proargtypes)) as k,
    concat_ws('|', pg_get_function_arguments(p.oid), coalesce(pg_get_function_result(p.oid), ''), md5(coalesce(p.prosrc, '')),
      case when p.prosqlbody is not null then md5(pg_get_function_sqlbody(p.oid)) else '' end, coalesce(p.probin, ''),
      pg_get_userbyid(p.proowner), coalesce(p.proacl::text, ''), p.prosecdef::text, coalesce(array_to_string(array(select x from unnest(p.proconfig) x order by x collate "C"), ','), ''), p.provolatile::text,
      p.proparallel::text, p.proleakproof::text, p.proisstrict::text, p.procost::text, p.prorows::text, p.prosupport::text, l.lanname, p.prokind::text,
      coalesce((select concat_ws(';', g.aggkind::text, g.aggtransfn::text, g.aggfinalfn::text, g.aggcombinefn::text, g.aggserialfn::text, g.aggdeserialfn::text,
        g.aggmtransfn::text, g.aggminvtransfn::text, g.aggmfinalfn::text, g.aggsortop::text, format_type(g.aggtranstype, null), coalesce(g.agginitval, ''),
        coalesce(g.aggminitval, ''), g.aggfinalmodify::text, g.aggnumdirectargs::text) from pg_aggregate g where g.aggfnoid = p.oid), '')) as v
  from pg_proc p join app a on a.oid = p.pronamespace join pg_language l on l.oid = p.prolang
  where not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
)
select json_build_object('digest', 'functions', 'path', current_setting('search_path'), 'count', count(*),
  'md5', md5(coalesce(string_agg(k || '=' || v, E'\n' order by k collate "C"), '')),
  'keys', coalesce(json_agg(k order by k collate "C"), '[]'::json))::text from items;
