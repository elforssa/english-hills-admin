set transaction read only;
select current_setting('transaction_read_only') ro, now() at_, jsonb_object_agg(t, n order by t) counts, sum(n) total, count(*) tables from (
 select format('%I.%I', n.nspname, c.relname) t,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint n
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname in ('auth','maintenance','public','role_security','storage') and c.relkind in ('r','p') and not c.relispartition) x;
