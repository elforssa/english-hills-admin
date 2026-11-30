set transaction read only;
select json_build_object('read_only', current_setting('transaction_read_only'), 'at', now(),
 'relations', (select json_object_agg(c.relnamespace::regnamespace::text||'.'||c.relname, json_build_object('kind', c.relkind::text, 'owner', c.relowner::regrole::text, 'acl', c.relacl::text,
    'grants', coalesce((select json_agg(x order by x) from (select (case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end)||':'||a.privilege_type||':'||a.is_grantable||':'||a.grantor::regrole::text x from aclexplode(c.relacl) a) s),'[]'::json)))
   from pg_class c where c.relkind in ('r','p','v','m','f','S') and c.relnamespace::regnamespace::text not in ('pg_catalog','information_schema','pg_toast')),
 'columns', (select coalesce(json_object_agg(t.attrelid::regclass::text||'.'||t.attname, t.attacl::text),'{}'::json) from pg_attribute t join pg_class c on c.oid=t.attrelid where t.attacl is not null and c.relnamespace::regnamespace::text not in ('pg_catalog','information_schema','pg_toast')),
 'functions', (select json_object_agg(p.oid::regprocedure::text, json_build_object('acl', p.proacl::text,
    'grants', coalesce((select json_agg(x order by x) from (select (case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end)||':'||a.privilege_type||':'||a.is_grantable||':'||a.grantor::regrole::text x from aclexplode(p.proacl) a) s),'[]'::json)))
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','academic_security','crm_security','finance_security','operational_security','role_security','maintenance','online_security','portal_security','storage_security')),
 'defaults', (select json_object_agg(d.defaclrole::regrole::text||'.'||coalesce(nullif(d.defaclnamespace,0)::regnamespace::text,'*')||'.'||d.defaclobjtype::text, json_build_object('acl', d.defaclacl::text,
    'grants', (select json_agg(x order by x) from (select (case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end)||':'||a.privilege_type||':'||a.is_grantable||':'||a.grantor::regrole::text x from aclexplode(d.defaclacl) a) s))) from pg_default_acl d),
 'schemas', (select json_object_agg(nspname, nspacl::text) from pg_namespace where nspname not like 'pg\_%' and nspname<>'information_schema')
) snapshot;
