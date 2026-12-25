-- Centre identity, migration 147 (plan BRC-r3, test strategy « SQL suite for 147 »): synthetic
-- local fixtures, fully rolled back. On a database at 147 or later:
--   psql -X -q -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f scripts/test-centre-identity.sql
-- 1. Privileges: both tables have row security on, no policy and no grant to any API role;
--    the read functions are service_role only; the commands are authenticated only; the
--    centre_security schema and helpers are executable by no API role; anon holds nothing.
-- 2. set_centre_identity: the director saves; admin, reception, teacher, parent, learner and a
--    pending account are refused (42501); unknown key, non-text value, invalid values, the
--    https rule, control characters, a stale version (PT409) and no change are refused; one
--    journal row per change, naming the fields with old and new values.
-- 3. set_centre_logo / clear_centre_logo: director only; size, signature, type and dimension
--    checks; has_alpha and sha256 computed by the database; stale version; journal rows
--    without the bytes; the column checks refuse a direct write that bypasses the command.
-- 4. Helpers short_name() and staff_email_domain(); get_centre_identity never returns
--    staff_email_domain nor the logo bytes.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.act(p_id uuid) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
-- Runs a statement as the current role; → 'OK' or 'SQLSTATE|hint'.
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare c text; h text; begin
  execute p_sql;
  return 'OK';
exception when others then
  get stacked diagnostics c = returned_sqlstate, h = pg_exception_hint;
  return c || '|' || coalesce(h, '');
end $$;
grant execute on function pg_temp.try(text) to authenticated, anon, service_role;

-- ── 1. Privileges ─────────────────────────────────────────────────────────────
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.centre_identity'::regclass), 'centre_identity: row security on');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.centre_logo'::regclass), 'centre_logo: row security on');
select pg_temp.ok(not exists (select 1 from pg_policies where tablename in ('centre_identity', 'centre_logo')), 'no policy on the two tables');
select pg_temp.ok(not exists (select 1 from information_schema.role_table_grants where table_name in ('centre_identity', 'centre_logo')
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')), 'no table privilege for any API role');
select pg_temp.ok(not has_schema_privilege(r, 'centre_security', 'USAGE'), 'centre_security: no USAGE for ' || r)
  from unnest(array['anon', 'authenticated', 'service_role']) r;
select pg_temp.ok(has_function_privilege(r, f, 'EXECUTE') = (r = 'service_role'), f || ' for ' || r)
  from unnest(array['public.get_centre_identity()', 'public.get_centre_logo()']) f, unnest(array['anon', 'authenticated', 'service_role']) r;
select pg_temp.ok(has_function_privilege(r, f, 'EXECUTE') = (r = 'authenticated'), f || ' for ' || r)
  from unnest(array['public.set_centre_identity(jsonb,timestamptz)', 'public.set_centre_logo(bytea,text,integer,integer,timestamptz)',
    'public.clear_centre_logo(timestamptz)']) f, unnest(array['anon', 'authenticated', 'service_role']) r;
select pg_temp.ok(not has_function_privilege(r, p.oid, 'EXECUTE'), p.oid::regprocedure || ' for ' || r)
  from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r where p.pronamespace = 'centre_security'::regnamespace;
-- 147 adds eleven functions to centre_security; 150 adds guard_deployment() and step_ok(jsonb) (the centre mark).
select pg_temp.ok((select array_agg(proname::text order by proname) from pg_proc where pronamespace = 'centre_security'::regnamespace)
  = array['domain_ok', 'email_ok', 'guard_deployment', 'link_ok', 'logo_has_alpha', 'logo_signature_ok', 'name_ok', 'phone_ok',
    'png_dimension', 'short_name', 'staff_email_domain', 'step_ok', 'text_ok'], 'thirteen centre_security functions: the eleven of 147 and the two of 150');
select pg_temp.ok(bool_and(p.prosecdef and p.proconfig @> array['search_path=pg_catalog, pg_temp']), 'the five functions: definer, fixed search_path')
  from pg_proc p where p.oid in ('public.get_centre_identity()'::regprocedure, 'public.get_centre_logo()'::regprocedure,
    'public.set_centre_identity(jsonb,timestamptz)'::regprocedure, 'public.set_centre_logo(bytea,text,integer,integer,timestamptz)'::regprocedure,
    'public.clear_centre_logo(timestamptz)'::regprocedure);
-- anon: nothing on any new object (the 143 ratchet).
select pg_temp.ok(not exists (select 1 from pg_proc p where (p.proname like '%centre_identity%' or p.proname like '%centre_logo%'
  or p.pronamespace = 'centre_security'::regnamespace) and has_function_privilege('anon', p.oid, 'EXECUTE')), 'anon executes no new function');
-- get_centre_identity: no staff_email_domain, no bytes.
select pg_temp.ok(not exists (select 1 from unnest(p.proargnames) a where a in ('staff_email_domain', 'bytes', 'updated_by')),
  'get_centre_identity returns neither staff_email_domain, bytes nor updated_by')
  from pg_proc p where p.oid = 'public.get_centre_identity()'::regprocedure;

-- ── Fixtures ──────────────────────────────────────────────────────────────────
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select ('c1470000-0000-4000-8000-00000000000' || n)::uuid, 'brc147-' || r || '@example.test', 'authenticated', 'authenticated', now(), now(), now()
from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student'), (7, 'pending')) v(n, r);
update public.profiles p set role = v.r from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'),
  (6, 'student'), (7, 'pending')) v(n, r) where p.id = ('c1470000-0000-4000-8000-00000000000' || v.n)::uuid;
create temp table v(k text primary key, t timestamptz);
insert into v select 'id', updated_at from public.centre_identity;
grant all on v to authenticated;

-- ── 2. set_centre_identity ────────────────────────────────────────────────────
do $$ declare r record; got text; begin
  for r in select n, role from (values (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student'), (7, 'pending')) x(n, role) loop
    perform pg_temp.act(('c1470000-0000-4000-8000-00000000000' || r.n)::uuid);
    got := pg_temp.try(format('select public.set_centre_identity(%L::jsonb, %L::timestamptz)', '{"tagline":"x"}', (select t from v where k = 'id')));
    execute 'reset role';
    perform pg_temp.ok(got like '42501|%', r.role || ' refused set_centre_identity: ' || got);
  end loop;
end $$;
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
do $$ declare t timestamptz := (select t from v where k = 'id'); c record; begin
  for c in select * from (values
    ('{"staff_email_domain":"example.org"}', 'centre.unknown_key'),
    ('{"colour":"red"}', 'centre.unknown_key'),
    ('{"name":5}', 'centre.value_invalid'),
    ('{"name":null}', 'centre.value_invalid'),
    ('{"name":"   "}', 'centre.value_invalid'),
    ('{"short_name":""}', 'centre.value_invalid'),
    ('{"email":"not-an-address"}', 'centre.value_invalid'),
    ('{"email":""}', 'centre.value_invalid'),
    ('{"website":"http://example.org"}', 'centre.value_invalid'),
    ('{"facebook":"javascript:alert(1)"}', 'centre.value_invalid'),
    ('{"instagram":"https://"}', 'centre.value_invalid'),
    ('{"phone1":"+212 5XX-XXXXXX"}', 'centre.value_invalid'),
    ('{"phone2":"+212 6 66 66 66 66"}', 'centre.value_invalid'),
    ('{"tagline":"a\u0007b"}', 'centre.value_invalid'),
    ('{"name":"line\nbreak"}', 'centre.value_invalid'),
    ('{"address":"tab\u0001here"}', 'centre.value_invalid'),
    ('{"tagline":"' || repeat('x', 161) || '"}', 'centre.value_invalid'),
    ('[]', 'centre.value_invalid')) x(body, hint) loop
    perform pg_temp.ok(pg_temp.try(format('select public.set_centre_identity(%L::jsonb, %L::timestamptz)', c.body, t)) = '22023|' || c.hint,
      'refused ' || left(c.body, 60));
  end loop;
  perform pg_temp.ok(pg_temp.try(format('select public.set_centre_identity(%L::jsonb, %L::timestamptz)', '{"tagline":"Learn Today, Lead Tomorrow"}', t))
    = '22023|centre.no_change', 'no change refused');
  perform pg_temp.ok(pg_temp.try(format('select public.set_centre_identity(%L::jsonb, %L::timestamptz)', '{"tagline":"x"}', t - interval '1 second'))
    = 'PT409|centre.stale', 'stale version refused (PT409)');
end $$;
-- The director saves: values trimmed, address line breaks kept, one journal row.
select public.set_centre_identity(jsonb_build_object('name', '  Centre Synthétique  ', 'tagline', 'Une phrase', 'address', E'Rue A\r\nBloc B',
  'website', 'https://centre.example.test', 'phone2', '0612345678', 'facebook', ''), (select t from v where k = 'id'));
reset role;
select pg_temp.ok(name = 'Centre Synthétique' and tagline = 'Une phrase' and address = E'Rue A\nBloc B' and phone2 = '0612345678'
  and updated_by = 'c1470000-0000-4000-8000-000000000001' and staff_email_domain = 'english-hills.com', 'director save stored')
  from public.centre_identity;
select pg_temp.ok(count(*) = 1, 'one journal row for the save') from public.activity_log where target_table = 'centre_identity';
select pg_temp.ok(changed_columns = array['name', 'tagline', 'phone2', 'address', 'website']
  and before = jsonb_build_object('name', 'English Hills Language Center', 'tagline', 'Learn Today, Lead Tomorrow', 'phone2', '',
    'address', E'Almaz 2, Hills Business Center\nBâtiment B, Bureau 6', 'website', 'https://english-hills.com')
  and after ->> 'name' = 'Centre Synthétique' and after ->> 'kind' = 'centre_identity' and action = 'UPDATE'
  and actor_id = 'c1470000-0000-4000-8000-000000000001', 'journal names the changed fields with old and new values: ' || changed_columns::text)
  from public.activity_log where target_table = 'centre_identity';
-- The column checks are the same predicates: a direct write that bypasses the command is refused.
select pg_temp.ok(pg_temp.try($q$update public.centre_identity set website = 'http://x.example'$q$) = '23514|', 'column check: http link');
select pg_temp.ok(pg_temp.try($q$update public.centre_identity set email = 'nope'$q$) = '23514|', 'column check: e-mail');
select pg_temp.ok(pg_temp.try($q$update public.centre_identity set staff_email_domain = 'Not A Domain'$q$) = '23514|', 'column check: domain');
select pg_temp.ok(pg_temp.try($q$insert into public.centre_identity(singleton, name, short_name, email) values (false, 'x', 'x', 'a@b.cd')$q$) = '23514|',
  'a second row is impossible');

-- ── 3. Logo ───────────────────────────────────────────────────────────────────
-- Synthetic pictures: a 64 × 64 PNG with colour type 6 (alpha), one with colour type 2, a JPEG with a SOF0 64 × 64.
create temp table pic(k text primary key, b bytea);
insert into pic values
  ('png_alpha', '\x89504e470d0a1a0a0000000d49484452000000400000004008060000000000000000'::bytea),
  ('png_rgb',   '\x89504e470d0a1a0a0000000d49484452000000400000004008020000000000000000'::bytea),
  ('jpeg',      '\xffd8ffc0001108004000400301220002110103110100ffd9'::bytea),
  ('svg',       convert_to('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'UTF8')),
  ('text',      convert_to('plain text renamed logo.png', 'UTF8')),
  ('big',       '\x89504e470d0a1a0a0000000d49484452000000400000004008060000000000000000'::bytea || decode(repeat('00', 512000), 'hex'));
grant select on pic to authenticated;
insert into v select 'logo', updated_at from public.centre_logo;
do $$ declare r record; got text; begin
  for r in select n, role from (values (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student'), (7, 'pending')) x(n, role) loop
    perform pg_temp.act(('c1470000-0000-4000-8000-00000000000' || r.n)::uuid);
    got := pg_temp.try(format('select public.set_centre_logo((select b from pic where k = %L), %L, 64, 64, %L::timestamptz)', 'png_alpha', 'image/png', (select t from v where k = 'logo')));
    perform pg_temp.ok(got like '42501|%', r.role || ' refused set_centre_logo: ' || got);
    got := pg_temp.try(format('select public.clear_centre_logo(%L::timestamptz)', (select t from v where k = 'logo')));
    execute 'reset role';
    perform pg_temp.ok(got like '42501|%', r.role || ' refused clear_centre_logo: ' || got);
  end loop;
end $$;
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
do $$ declare t timestamptz := (select t from v where k = 'logo'); c record; begin
  for c in select * from (values
    ('svg', 'image/png', 64, 64, 'centre.logo_type'), ('svg', 'image/svg+xml', 64, 64, 'centre.logo_type'),
    ('text', 'image/png', 64, 64, 'centre.logo_type'), ('jpeg', 'image/png', 64, 64, 'centre.logo_type'),
    ('png_alpha', 'image/jpeg', 64, 64, 'centre.logo_type'), ('big', 'image/png', 64, 64, 'centre.logo_size'),
    ('png_alpha', 'image/png', 65, 64, 'centre.logo_dimensions'), ('jpeg', 'image/jpeg', 63, 64, 'centre.logo_dimensions'),
    ('jpeg', 'image/jpeg', 64, 2001, 'centre.logo_dimensions')) x(k, mime, w, h, hint) loop
    perform pg_temp.ok(pg_temp.try(format('select public.set_centre_logo((select b from pic where k = %L), %L, %s, %s, %L::timestamptz)',
      c.k, c.mime, c.w, c.h, t)) = '22023|' || c.hint, format('logo refused: %s as %s %s×%s', c.k, c.mime, c.w, c.h));
  end loop;
  perform pg_temp.ok(pg_temp.try(format('select public.set_centre_logo((select b from pic where k = %L), %L, 64, 64, %L::timestamptz)',
    'png_rgb', 'image/png', t - interval '1 second')) = 'PT409|centre.stale', 'stale logo version refused');
end $$;
select public.set_centre_logo((select b from pic where k = 'png_rgb'), 'image/png', 64, 64, (select t from v where k = 'logo'));
reset role;
select pg_temp.ok(not has_alpha and sha256 = encode(sha256((select b from pic where k = 'png_rgb')), 'hex') and width = 64, 'PNG without alpha: has_alpha false, digest computed')
  from public.centre_logo;
select pg_temp.ok(before ->> 'sha256' = '8cc7c060ec187a5f4b401280db12a59ec544d1e95ed82fe05f9275422e6c1619' and not (after ? 'bytes') and not (before ? 'bytes')
  and after ->> 'kind' = 'centre_logo', 'logo journal row without bytes')
  from public.activity_log where target_table = 'centre_logo';
update v set t = (select updated_at from public.centre_logo) where k = 'logo';
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
select public.set_centre_logo((select b from pic where k = 'jpeg'), 'image/jpeg', 64, 64, (select t from v where k = 'logo'));
reset role;
select pg_temp.ok(mime = 'image/jpeg' and not has_alpha, 'JPEG stored, never has_alpha') from public.centre_logo;
update v set t = (select updated_at from public.centre_logo) where k = 'logo';
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
select public.set_centre_logo((select b from pic where k = 'png_alpha'), 'image/png', 64, 64, (select t from v where k = 'logo'));
reset role;
select pg_temp.ok(has_alpha, 'PNG colour type 6: has_alpha true') from public.centre_logo;
update v set t = (select updated_at from public.centre_logo) where k = 'logo';
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.try(format('select public.clear_centre_logo(%L::timestamptz)', (select t from v where k = 'logo') - interval '1 second')) = 'PT409|centre.stale',
  'stale clear refused');
select public.clear_centre_logo((select t from v where k = 'logo'));
select pg_temp.ok(pg_temp.try('select public.clear_centre_logo(null)') = '22023|centre.no_change', 'clear with no logo refused');
-- No logo yet: the expected version is null.
select public.set_centre_logo((select b from pic where k = 'png_alpha'), 'image/png', 64, 64, null);
reset role;
select pg_temp.ok(count(*) = 5 and count(*) filter (where action = 'DELETE') = 1 and count(*) filter (where action = 'INSERT') = 1,
  'one journal row per logo command: ' || count(*)) from public.activity_log where target_table = 'centre_logo';
select pg_temp.ok(pg_temp.try($q$update public.centre_logo set mime = 'image/jpeg'$q$) = '23514|', 'column check: signature against mime');
select pg_temp.ok(pg_temp.try($q$update public.centre_logo set width = 65$q$) = '23514|', 'column check: PNG width against its header');
select pg_temp.ok(pg_temp.try($q$update public.centre_logo set sha256 = 'x'$q$) like '428C9|%', 'sha256 is computed, never supplied');

-- ── 4. Helpers and reads ──────────────────────────────────────────────────────
select pg_temp.ok(centre_security.short_name() = 'English Hills' and centre_security.staff_email_domain() = 'english-hills.com', 'helpers read the record');
set local role service_role;
select pg_temp.ok(name = 'Centre Synthétique' and logo_has_alpha and logo_mime = 'image/png', 'service_role reads get_centre_identity')
  from public.get_centre_identity();
select pg_temp.ok(mime = 'image/png' and octet_length(bytes) > 0, 'service_role reads get_centre_logo') from public.get_centre_logo();
reset role;
select pg_temp.act('c1470000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.try('select * from public.get_centre_identity()') like '42501|%', 'a director cannot read get_centre_identity directly');
select pg_temp.ok(pg_temp.try('select * from public.centre_identity') like '42501|%', 'a director cannot read the table');
reset role;
set local role anon;
select pg_temp.ok(pg_temp.try('select * from public.get_centre_identity()') like '42501|%', 'anon cannot read get_centre_identity');
select pg_temp.ok(pg_temp.try('select * from public.get_centre_logo()') like '42501|%', 'anon cannot read get_centre_logo');
reset role;

\echo PASS centre identity 147 (privileges, identity command, logo commands, journal, helpers)
rollback;
