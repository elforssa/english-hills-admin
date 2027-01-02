set transaction read only;
-- Release 153 pre-check (plan GCI-r1, « Pre-checks on real data », V1–V9), run by `centres update check`
-- (U1) on every live centre still at 152. Counts and yes/no values only: no name, address or record
-- content is selected. It prints one JSON line {"ok": …, "counts": {…}}; « ok » is false when a stop line
-- (V1, V2, V3) differs from its expected value. V4–V9 are information (V7 expects 0: such an account would
-- be kept by a cancellation, not removed). V10 (the lifetime of an e-mailed link and of a session) is read
-- by the operator on the platform, not by SQL.
-- V3 is asked of the role that runs the release (postgres) and of the Auth schema as it is: the privilege
-- to delete from auth.users with row security off or bypassed, and the number of Auth tables whose link to
-- an account would refuse its deletion (no action or restrict), which must be 0.
with
v1 as (select coalesce(max(version), '') as ceiling, count(*) filter (where version = '153') as rows_153
  from supabase_migrations.schema_migrations),
v2 as (select coalesce((select md5(p.prosrc) = '9dfa395a14db0c0ffc9d19e79a94d47c' and p.prosecdef
      and p.proconfig = array['search_path=pg_catalog, pg_temp']
    from pg_proc p where p.oid = to_regprocedure('portal_security.queue_role_invitation(text,text)')), false) as queue_is_135,
  (to_regprocedure('public.cancel_invitation(uuid)') is null and to_regprocedure('public.cancel_family_invitation(uuid)') is null
    and to_regprocedure('public.remove_pending_account(uuid)') is null
    and to_regprocedure('portal_security.remove_roleless_account(uuid)') is null) as names_absent),
v3 as (select coalesce(has_table_privilege('postgres', 'auth.users', 'delete'), false)
    and not exists (select 1 from pg_class c, pg_roles r where c.oid = 'auth.users'::regclass and r.rolname = 'postgres'
                    and c.relrowsecurity and not r.rolbypassrls and not r.rolsuper) as postgres_may_delete,
  (select count(*) from pg_constraint k join pg_class t on t.oid = k.conrelid join pg_namespace n on n.oid = t.relnamespace
    where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and n.nspname = 'auth' and k.confdeltype in ('a', 'r')) as auth_refusing_links),
-- Single-column links to an account (auth.users) or a profile that would refuse its deletion.
refusing as (select k.conrelid::regclass::text as tbl, a.attname as col
  from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  where k.contype = 'f' and cardinality(k.conkey) = 1 and k.confdeltype in ('a', 'r')
    and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)),
roleless as (select u.id, exists (select 1 from public.profiles p where p.id = u.id) as has_profile
  from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id and p.role <> 'pending')),
named as (select r.id, r.has_profile from roleless r where exists (select 1 from refusing f
  where (xpath('/row/v/text()', query_to_xml(format('select exists (select 1 from %s x where x.%I = %L) as v', f.tbl, f.col, r.id), false, true, '')))[1]::text = 'true')),
v4 as (select count(*) as lines,
  count(*) filter (where r.role = 'director') as director, count(*) filter (where r.role = 'admin') as admin,
  count(*) filter (where r.role = 'receptionist') as receptionist, count(*) filter (where r.role = 'teacher') as teacher,
  count(*) filter (where r.role = 'parent') as parent, count(*) filter (where r.role = 'student') as student,
  count(*) filter (where r.expires_at is null or r.expires_at > now()) as valid,
  count(*) filter (where r.expires_at <= now()) as expired,
  count(*) filter (where r.invited_by is null) as no_inviter, count(*) filter (where r.expires_at is null) as no_expiry
  from public.pending_roles r),
v5 as (select count(*) as pending,
  count(*) filter (where exists (select 1 from public.pending_roles r join auth.users u on u.id = p.id
    where r.target_user_id = p.id or lower(btrim(r.email)) = lower(btrim(u.email)))) as with_line,
  count(*) filter (where not exists (select 1 from public.pending_roles r join auth.users u on u.id = p.id
    where r.target_user_id = p.id or lower(btrim(r.email)) = lower(btrim(u.email)))) as without_line,
  count(*) filter (where nullif(btrim(p.full_name), '') is not null) as named
  from public.profiles p where p.role = 'pending'),
v6 as (select (select count(*) from roleless where not has_profile) as no_profile,
  (select count(*) from named where not has_profile) as no_profile_referenced),
v7 as (select count(*) as roleless_referenced from named),
v8 as (select count(*) as address_differs from public.profiles p join auth.users u on u.id = p.id
  where lower(btrim(p.email)) is distinct from lower(btrim(u.email))),
v9 as (select count(*) as waiting_links,
  count(*) filter (where r.expires_at <= now()) as on_expired
  from public.family_links fl join public.pending_roles r on r.id = fl.pending_role_id where fl.status = 'pending')
select json_build_object(
  'ok', v1.ceiling = '152' and v1.rows_153 = 0
    and v2.queue_is_135 and v2.names_absent
    and v3.postgres_may_delete and v3.auth_refusing_links = 0,
  'counts', json_build_object(
    'v1_ceiling', v1.ceiling, 'v1_rows_153', v1.rows_153,
    'v2_queue_is_135', v2.queue_is_135, 'v2_names_absent', v2.names_absent,
    'v3_postgres_may_delete', v3.postgres_may_delete, 'v3_auth_refusing_links', v3.auth_refusing_links,
    'v4_lines', v4.lines, 'v4_director', v4.director, 'v4_admin', v4.admin, 'v4_receptionist', v4.receptionist,
    'v4_teacher', v4.teacher, 'v4_parent', v4.parent, 'v4_student', v4.student, 'v4_valid', v4.valid,
    'v4_expired', v4.expired, 'v4_no_inviter', v4.no_inviter, 'v4_no_expiry', v4.no_expiry,
    'v5_pending', v5.pending, 'v5_with_line', v5.with_line, 'v5_without_line', v5.without_line, 'v5_named', v5.named,
    'v6_no_profile', v6.no_profile, 'v6_no_profile_referenced', v6.no_profile_referenced,
    'v7_roleless_referenced', v7.roleless_referenced,
    'v8_address_differs', v8.address_differs,
    'v9_waiting_links', v9.waiting_links, 'v9_on_expired', v9.on_expired))::text
from v1, v2, v3, v4, v5, v6, v7, v8, v9;
