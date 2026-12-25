-- Anonymous role privileges (migration 143; owner approval 2026-11-28). Permanent ratchets:
--  A. anon cannot execute get_my_role() or the other identity helpers. The policies
--     written « to public » apply to anon too and rely on that refusal.
--  B. No table, view, sequence or column in schema public grants anything to anon or PUBLIC.
--  C. The only functions in public that anon can execute are the three clocks and
--     trigger functions (which cannot be called directly).
--  D. A new table or sequence created by postgres in public grants nothing to anon.
--  E. get_referral_breakdown: signed-in callers only; the director still reads it.
-- Local-only synthetic fixtures, fully rolled back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(value boolean,label text) returns void language plpgsql as $$ begin
 if value is not true then raise exception 'FAIL: %',label; end if;
end $$;
create function pg_temp.denied(statement text,pattern text default 'permission denied',code text default '42501') returns void language plpgsql as $$ begin
 begin execute statement; exception when others then
  if sqlstate=code and sqlerrm ~ pattern then return; end if;
  raise exception 'Expected % matching «%», got % (%): %',code,pattern,sqlstate,sqlerrm,statement;
 end;
 raise exception 'Unexpected success: %',statement;
end $$;
create function pg_temp.actor(i integer) returns void language plpgsql as $$ begin
 perform set_config('request.jwt.claim.sub','a7143000-0000-0000-0000-'||lpad(i::text,12,'0'),true);
end $$;

-- ===== A. The identity helpers: no execute for anon, directly or through PUBLIC.
do $$
declare fn text; bad text;
begin
 foreach fn in array array['public.get_my_role()','public.get_my_student_id()','public.get_my_teacher_id()','public.get_my_email()',
   'public.get_visible_student_ids()'] loop
  perform pg_temp.ok(to_regprocedure(fn) is not null,'exists: '||fn);
  perform pg_temp.ok(not has_function_privilege('anon',fn,'execute'),
   'anon must not execute '||fn||' (the « to public » policies rely on this refusal)');
  perform pg_temp.ok(not has_function_privilege('public',fn,'execute'),'no PUBLIC execute on '||fn);
  perform pg_temp.ok(has_function_privilege('authenticated',fn,'execute'),'signed-in callers keep '||fn);
 end loop;
 -- Every permissive policy that applies to a caller with no login either refuses
 -- everything or goes through get_my_role(), which anon cannot execute.
 select string_agg(c.relname||'.'||p.polname,', ' order by c.relname,p.polname) into bad
 from pg_policy p join pg_class c on c.oid=p.polrelid
 where c.relnamespace='public'::regnamespace and p.polpermissive
  and (p.polroles @> array[0::oid] or p.polroles @> array['anon'::regrole::oid])
  and not (coalesce(pg_get_expr(p.polqual,p.polrelid),'')||' '||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') ~ 'get_my_role\(\)'
        or (coalesce(pg_get_expr(p.polqual,p.polrelid),'false')='false' and coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'false')='false'));
 perform pg_temp.ok(bad is null,'policy open to callers with no login and not gated by get_my_role(): '||coalesce(bad,''));
end $$;
\echo PASS identity helpers: anon cannot execute get_my_role() or its siblings; every policy open to public is gated

-- ===== B. Relations, sequences and columns: nothing for anon or PUBLIC.
do $$
declare bad text;
begin
 select string_agg(c.relname||':'||a.privilege_type,', ' order by c.relname,a.privilege_type) into bad
 from pg_class c cross join lateral aclexplode(c.relacl) a
 where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','f','S') and a.grantee in (0,'anon'::regrole);
 perform pg_temp.ok(bad is null,'anon or PUBLIC privilege on a public relation: '||coalesce(bad,''));
 select string_agg(c.relname||'.'||t.attname,', ' order by c.relname,t.attname) into bad
 from pg_class c join pg_attribute t on t.attrelid=c.oid cross join lateral aclexplode(t.attacl) a
 where c.relnamespace='public'::regnamespace and a.grantee in (0,'anon'::regrole);
 perform pg_temp.ok(bad is null,'anon or PUBLIC column privilege: '||coalesce(bad,''));
 perform pg_temp.ok(has_table_privilege('authenticated','public.students','select, insert, update')
  and has_table_privilege('service_role','public.students','select, insert, update, delete')
  and has_table_privilege('authenticated','public.receipts','select')
  and has_sequence_privilege('authenticated','public.receipt_number_seq','usage'),'authenticated and service_role unchanged');
end $$;
\echo PASS relations: no table, view, sequence or column privilege for anon or PUBLIC

-- ===== C. Functions anon can execute: the three clocks, and trigger functions only.
do $$
declare bad text;
begin
 select string_agg(p.oid::regprocedure::text,', ' order by p.oid::regprocedure::text) into bad
 from pg_proc p where p.pronamespace='public'::regnamespace and has_function_privilege('anon',p.oid,'execute')
  and p.prorettype<>'trigger'::regtype
  and p.oid::regprocedure::text not in ('business_date(timestamp with time zone)','centre_utc_offset()','centre_school_year(date)');
 perform pg_temp.ok(bad is null,'function executable by anon outside the reviewed list: '||coalesce(bad,''));
 perform pg_temp.ok(has_function_privilege('anon','public.business_date(timestamp with time zone)','execute')
  and has_function_privilege('anon','public.centre_utc_offset()','execute')
  and has_function_privilege('anon','public.centre_school_year(date)','execute'),'the three clocks stay callable (125)');
end $$;
\echo PASS functions: anon executes the three clocks only

-- ===== D. Default privileges: a new table or sequence grants nothing to anon.
create table public.anon_privileges_probe(id bigint primary key);
create sequence public.anon_privileges_probe_seq;
select pg_temp.ok(not has_table_privilege('anon','public.anon_privileges_probe','select, insert, update, delete, truncate, references, trigger, maintain'),
 'a new public table grants nothing to anon');
select pg_temp.ok(not has_sequence_privilege('anon','public.anon_privileges_probe_seq','usage, select, update'),
 'a new public sequence grants nothing to anon');
select pg_temp.ok(has_table_privilege('authenticated','public.anon_privileges_probe','select')
 and has_table_privilege('service_role','public.anon_privileges_probe','select'),'the other default privileges are unchanged');
drop table public.anon_privileges_probe;
drop sequence public.anon_privileges_probe_seq;
\echo PASS default privileges: new tables and sequences grant nothing to anon

-- ===== E. Behaviour.
insert into auth.users(id,email,aud,role,created_at,updated_at)
select ('a7143000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'anon-privileges-'||i||'@example.invalid','authenticated','authenticated',now(),now() from generate_series(1,2)i;
update public.profiles set role=(array['director','receptionist'])[right(id::text,1)::integer],full_name='Synthetic staff '||right(id::text,1)
 where id::text like 'a7143000-%';

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
-- Refused on the table itself, before any policy, trigger or helper runs.
select pg_temp.denied($q$select 1 from public.students limit 1$q$,'permission denied for table students');
select pg_temp.denied($q$select 1 from public.profiles limit 1$q$,'permission denied for table profiles');
select pg_temp.denied($q$select 1 from public.receipts limit 1$q$,'permission denied for table receipts');
select pg_temp.denied($q$select 1 from public.charges limit 1$q$,'permission denied for table charges');
select pg_temp.denied($q$select 1 from public.pending_roles limit 1$q$,'permission denied for table pending_roles');
select pg_temp.denied($q$select 1 from public.charge_balances limit 1$q$,'permission denied for view charge_balances');
-- 144 dropped premium_attendance (the write probe of 143); another table that granted anon INSERT at 142.
select pg_temp.denied($q$insert into public.announcements default values$q$,'permission denied for table announcements');
select pg_temp.denied($q$update public.app_config set key=key$q$,'permission denied for table app_config');
select pg_temp.denied($q$select nextval('public.receipt_number_seq')$q$,'permission denied for sequence receipt_number_seq');
select pg_temp.denied($q$select public.get_referral_breakdown()$q$,'permission denied for function get_referral_breakdown');
select pg_temp.denied($q$select public.get_my_role()$q$,'permission denied for function get_my_role');
select pg_temp.ok(public.business_date(now()) is not null and public.centre_school_year(current_date) is not null,'anon still reads the clocks');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
do $$ begin
 perform pg_temp.actor(1);
 perform pg_temp.ok(json_typeof(public.get_referral_breakdown())='array','the director still reads the referral breakdown (finance page)');
 perform pg_temp.ok((select count(*) from public.profiles where id::text like 'a7143000-%')=2,'the director still reads profiles through RLS');
 perform pg_temp.actor(2);
end $$;
select pg_temp.denied($q$select public.get_referral_breakdown()$q$,'Forbidden');
reset role;
\echo PASS behaviour: anon refused on the tables, the sequence and both functions; director and receptionist unchanged

-- ===== F. Editable lists (149): anon executes nothing of 149 and holds nothing on its tables.
do $$
declare bad text;
begin
 perform pg_temp.ok(not has_schema_privilege('anon','lists_security','usage') and not has_schema_privilege('public','lists_security','usage'),
  'no usage on lists_security for anon or PUBLIC');
 select string_agg(p.oid::regprocedure::text,', ') into bad from pg_proc p
 where p.pronamespace='lists_security'::regnamespace and has_function_privilege('anon',p.oid,'execute');
 perform pg_temp.ok(bad is null,'lists_security function executable by anon: '||coalesce(bad,''));
 select string_agg(f,', ') into bad from unnest(array['public.get_centre_lists()','public.get_centre_list_usage()',
  'public.centre_default_programme()','public.catalogue_add_programme(jsonb)','public.catalogue_delete_programme(text,bigint)',
  'public.catalogue_add_level(text,bigint,text)','public.catalogue_save_level(text,text,bigint,jsonb)',
  'public.catalogue_remove_level(text,text,bigint)','public.catalogue_add_age_band(jsonb)','public.catalogue_save_age_band(text,bigint,jsonb)',
  'public.catalogue_delete_age_band(text,bigint)','public.catalogue_add_term(jsonb)','public.catalogue_save_term(text,bigint,jsonb)',
  'public.catalogue_delete_term(text,bigint)']) f where has_function_privilege('anon',f::regprocedure,'execute');
 perform pg_temp.ok(bad is null,'149 function executable by anon: '||coalesce(bad,''));
 select string_agg(t,', ') into bad from unnest(array['public.levels','public.age_bands','public.terms']) t
 where has_table_privilege('anon',t,'select, insert, update, delete, truncate, references, trigger, maintain')
    or has_table_privilege('public',t,'select, insert, update, delete, truncate, references, trigger, maintain');
 perform pg_temp.ok(bad is null,'149 table privilege for anon or PUBLIC: '||coalesce(bad,''));
end $$;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select pg_temp.denied($q$select public.get_centre_lists()$q$,'permission denied for function get_centre_lists');
select pg_temp.denied($q$select 1 from public.levels limit 1$q$,'permission denied for table levels');
select pg_temp.denied($q$select 1 from public.terms limit 1$q$,'permission denied for table terms');
reset role;
\echo PASS editable lists (149): anon executes nothing of 149 and holds no privilege on levels, age_bands and terms

-- ===== G. The mark (150): no API role holds anything on centre_security.deployment or its two functions.
do $$
declare bad text;
begin
 select string_agg(r||' '||o,', ') into bad from unnest(array['public','anon','authenticated','service_role']) r,
  lateral (values
   ('schema', has_schema_privilege(r,'centre_security','usage')),
   ('table', has_table_privilege(r,'centre_security.deployment','select, insert, update, delete, truncate, references, trigger, maintain')),
   ('column', has_any_column_privilege(r,'centre_security.deployment','select, insert, update, references')),
   ('guard', has_function_privilege(r,'centre_security.guard_deployment()','execute')),
   ('step_ok', has_function_privilege(r,'centre_security.step_ok(jsonb)','execute'))) v(o, granted)
 where granted;
 perform pg_temp.ok(bad is null,'150 privilege for an API role or PUBLIC: '||coalesce(bad,''));
end $$;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select pg_temp.denied($q$select 1 from centre_security.deployment limit 1$q$,'permission denied for schema centre_security');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
select pg_temp.denied($q$select 1 from centre_security.deployment limit 1$q$,'permission denied for schema centre_security');
reset role;
\echo PASS the mark (150): no privilege for anon, authenticated, service_role or PUBLIC on the table, its columns, its functions or the schema

rollback;
