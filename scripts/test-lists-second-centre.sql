-- Editable lists (migration 149, plan EDL-r2), invariant 9 in the database: a synthetic second centre.
-- The director builds other lists through the commands (other programmes and no Yearly, other levels,
-- bands and terms) and takes English Hills' items out (deleted where unused, otherwise retired). Then,
-- with only that centre's values: what get_centre_lists() offers holds no English Hills value outside
-- the four system lines; the default programme, a payment that records the enrollment and its
-- receipt, course dates, a course of one, the year close, the learner rule and the « enfant » rule
-- of family invitations all work on the new values. Run by scripts/test-lists-second-centre.mjs.
-- Synthetic, fully rolled back.
\set ON_ERROR_STOP on
begin;
alter table public.receipts disable trigger on_receipt_created;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('14920000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', pg_temp.id(i)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(i), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.owner() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.refused(q text, st text, h text, label text) returns void language plpgsql as $$
declare s text; hh text; m text; begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics s = returned_sqlstate, hh = pg_exception_hint, m = message_text;
    if (st is not null and s is distinct from st) or (h is not null and hh is distinct from h) then
      raise exception 'FAIL: % raised % / % / %', label, s, hh, m;
    end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', label;
end $$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$ select version from public.programmes where code = p $$;
create function pg_temp.bver(b text) returns bigint language sql security definer as $$ select version from public.age_bands where code = b $$;
create function pg_temp.tver(t text) returns bigint language sql security definer as $$ select version from public.terms where name = t $$;
create function pg_temp.year() returns text language sql stable security definer as $$
  select academic_security.school_year_on(academic_security.today()) $$;
create temp table fx(k text primary key, v jsonb);
grant all on fx to public;
create function pg_temp.put(k text, v jsonb) returns void language sql as $$
  insert into fx values (k, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.get(k text) returns jsonb language sql as $$ select v from fx where fx.k = $1 $$;
grant execute on all functions in schema pg_temp to public;

-- English Hills' items (the starting rows), for the checks below.
create temp table eh(kind text, v text);
insert into eh select 'programme', code from public.programmes where system_line is null;
insert into eh select 'level', name from public.levels where not history;
insert into eh select 'band', code from public.age_bands;
insert into eh select 'term', name from public.terms;
grant select on eh to public;
select pg_temp.ok((select count(*) from eh where kind = 'programme') = 7 and (select count(*) from eh where kind = 'level') = 36
  and (select count(*) from eh where kind = 'band') = 4 and (select count(*) from eh where kind = 'term') = 4, 'the starting rows');

insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'lists-centre-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now() from generate_series(1, 3) i;
update public.profiles p set role = r.role from (values (1, 'director'), (3, 'receptionist')) r(i, role) where p.id = pg_temp.id(r.i);

-- ── 1. The director builds the second centre's lists ─────────────────────────
select pg_temp.act(1);
select public.catalogue_add_programme('{"label":"Club Enfants","audience":"enfants"}');
select public.catalogue_add_programme('{"label":"Intensif","audience":"adultes","dates_required":true}');
select public.catalogue_add_programme('{"label":"Coaching","audience":"tous","dates_required":true,"individual":true}');
select public.catalogue_add_level('Club Enfants', pg_temp.ver('Club Enfants'), 'Étoile 1');
select public.catalogue_add_level('Club Enfants', pg_temp.ver('Club Enfants'), 'Étoile 2');
select public.catalogue_add_level('Intensif', pg_temp.ver('Intensif'), 'Palier 1');
select public.catalogue_add_level('Intensif', pg_temp.ver('Intensif'), 'Palier 2');
select public.catalogue_add_level('Coaching', pg_temp.ver('Coaching'), 'Sur mesure');
select public.catalogue_save_programme('Club Enfants', pg_temp.ver('Club Enfants'), '{"is_default":true}');
select public.catalogue_add_age_band('{"label":"Petits (4-10)","min_age":4,"max_age":10,"is_child":true}');
select public.catalogue_add_age_band('{"label":"Grands (11-99)","min_age":11,"max_age":99}');
select public.catalogue_add_term('{"name":"Trimestre 1"}');
select public.catalogue_add_term('{"name":"Trimestre 2"}');
select public.catalogue_save_term('Trimestre 1', pg_temp.tver('Trimestre 1'), '{"is_current":true}');
-- English Hills' items: deleted where unused, otherwise retired (the commands decide « in use »).
create temp table taken_out(kind text, v text, how text);
grant all on taken_out to public;
do $$ declare r record; begin
  for r in select v from eh where kind = 'programme' loop
    begin
      perform public.catalogue_delete_programme(r.v, pg_temp.ver(r.v));
      insert into taken_out values ('programme', r.v, 'deleted');
    exception when sqlstate '23503' then
      perform public.catalogue_save_programme(r.v, pg_temp.ver(r.v), '{"active":false}');
      insert into taken_out values ('programme', r.v, 'retired');
    end;
  end loop;
  for r in select v from eh where kind = 'band' loop
    begin
      perform public.catalogue_delete_age_band(r.v, pg_temp.bver(r.v));
      insert into taken_out values ('band', r.v, 'deleted');
    exception when sqlstate '23503' then
      perform public.catalogue_save_age_band(r.v, pg_temp.bver(r.v), '{"active":false}');
      insert into taken_out values ('band', r.v, 'retired');
    end;
  end loop;
  for r in select v from eh where kind = 'term' loop
    begin
      perform public.catalogue_delete_term(r.v, pg_temp.tver(r.v));
      insert into taken_out values ('term', r.v, 'deleted');
    exception when sqlstate '23503' then
      perform public.catalogue_save_term(r.v, pg_temp.tver(r.v), '{"active":false}');
      insert into taken_out values ('term', r.v, 'retired');
    end;
  end loop;
end $$;
select pg_temp.owner();
set constraints all immediate;
set constraints all deferred;
select pg_temp.ok((select count(*) from taken_out) = 15, 'every English Hills programme, band and term taken out');
select pg_temp.ok(not exists (select 1 from public.programmes where code = 'Yearly' and active), 'no Yearly offered');
\echo PASS the second centre lists built by the director commands; English Hills items deleted where unused, otherwise retired

-- ── 2. What is offered: only that centre's values and the four system lines ──
select pg_temp.act(3);
select pg_temp.put('lists', public.get_centre_lists());
select pg_temp.owner();
create temp table offered as
  select 'programme' kind, p->>'code' v, p->>'system_line' sys from jsonb_array_elements(pg_temp.get('lists')->'programmes') p where (p->>'active')::boolean
  union all select 'level', l->>'level', p->>'system_line' from jsonb_array_elements(pg_temp.get('lists')->'programmes') p, jsonb_array_elements(p->'levels') l
    where (p->>'active')::boolean and (l->>'active')::boolean
  union all select 'band', b->>'code', null from jsonb_array_elements(pg_temp.get('lists')->'age_bands') b where (b->>'active')::boolean
  union all select 'term', t->>'name', null from jsonb_array_elements(pg_temp.get('lists')->'terms') t where (t->>'active')::boolean;
select pg_temp.ok((select string_agg(v, ',' order by v) from offered where kind = 'programme' and sys is null) = 'Club Enfants,Coaching,Intensif',
  'offered programmes outside the system lines: the second centre''s three');
select pg_temp.ok((select string_agg(v || ':' || sys, ',' order by v collate "C") from offered where kind = 'programme' and sys is not null)
  = 'Online:online,Online One-to-One:online,Other:free', 'and the system lines that are offered (Legacy never)');
select pg_temp.ok(not exists (select 1 from offered o join eh on eh.v = o.v where o.sys is null), 'no English Hills value outside the four system lines');
select pg_temp.ok((select string_agg(v, ',' order by v) from offered where kind = 'level' and sys is null) = 'Étoile 1,Étoile 2,Palier 1,Palier 2,Sur mesure', 'the levels');
select pg_temp.ok((select string_agg(v, ',' order by v) from offered where kind = 'band') = 'Grands (11-99),Petits (4-10)', 'the bands');
select pg_temp.ok((select string_agg(v, ',' order by v) from offered where kind = 'term') = 'Trimestre 1,Trimestre 2', 'the terms');
select pg_temp.ok((select string_agg(t->>'name', ',') from jsonb_array_elements(pg_temp.get('lists')->'terms') t where (t->>'is_current')::boolean) = 'Trimestre 1',
  'the term « en cours »');
select pg_temp.ok((select string_agg(p->>'code', ',') from jsonb_array_elements(pg_temp.get('lists')->'programmes') p where (p->>'is_default')::boolean) = 'Club Enfants',
  'the default programme');
\echo PASS offered: only the second centre programmes, levels, bands and terms, with the four system lines

-- ── 3. The rules on the new values ───────────────────────────────────────────
-- The default programme is the column default.
insert into public.students(id, full_name, date_naissance, status) values (pg_temp.id(201), 'Centre learner', '2018-03-01', 'Prospect');
select pg_temp.ok((select session_type = 'Club Enfants' from public.students where id = pg_temp.id(201)), 'a new learner file takes the default programme');
-- The learner rule (band against the programme's levels) and the bands' ages.
select pg_temp.ok(academic_security.category_ages('Petits (4-10)') = int4range(4, 10, '[]'), 'category_ages reads the new band');
select pg_temp.act(3);
select pg_temp.refused(format($q$select public.save_receptionist_student(%L, null, %L)$q$, pg_temp.id(203), jsonb_build_object('full_name', 'Centre adult',
  'session_type', 'Intensif', 'niveau_cefr', 'Palier 1', 'age_category', 'Petits (4-10)')), '22023', 'student.category_level',
  'the learner rule: a child band with an adult programme''s level');
select pg_temp.put('s202', to_jsonb(public.save_receptionist_student(pg_temp.id(202), null, jsonb_build_object('full_name', 'Centre child',
  'session_type', 'Club Enfants', 'niveau_cefr', 'Étoile 1', 'age_category', 'Petits (4-10)', 'email', 'centre-child@example.test', 'parent_email', 'centre-parent@example.test'))));
select pg_temp.refused(format($q$select public.save_receptionist_student(%L, null, %L)$q$, pg_temp.id(204), jsonb_build_object('full_name', 'Centre other',
  'session_type', 'Club Enfants', 'niveau_cefr', 'Palier 1')), '22023', null, 'a level of another programme');
select pg_temp.owner();
create temp table s202 as select id from public.students where full_name = 'Centre child';
grant select on s202 to public;
-- The « enfant » rule of family invitations: the new child band (4 to 10) has no learner account.
select pg_temp.refused(format($q$select portal_security.check_family_selection('centre-child@example.test', 'student', array[%L]::uuid[])$q$, (select id from s202)),
  '42501', 'portal.young_learner_self', 'the « enfant » rule refuses a learner account for the new child band');
do $$ declare m text; begin
  perform portal_security.check_family_selection('centre-child@example.test', 'student', array[(select id from s202)]);
exception when others then
  get stacked diagnostics m = message_text;
  perform pg_temp.ok(m like '%(4–10 ans)%', 'its message names the new band''s ages: ' || m);
end $$;
select pg_temp.ok(portal_security.check_family_selection('centre-parent@example.test', 'parent', array[(select id from s202)]) = array[(select id from s202)],
  'a parent invitation is accepted');
-- A payment records the enrollment, and its receipt carries the new programme and level.
select pg_temp.act(3);
select pg_temp.put('pay', public.create_charge_payment(jsonb_build_object('student_id', (select id from s202), 'session_type', 'Club Enfants',
  'school_year', pg_temp.year(), 'level', 'Étoile 1', 'gross_amount', 3000, 'payment_amount', 500, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())));
select pg_temp.refused(format('select public.create_charge_payment(%L)', jsonb_build_object('student_id', (select id from s202), 'session_type', 'Yearly',
  'school_year', pg_temp.year(), 'level', 'Child 1', 'gross_amount', 3000, 'payment_amount', 500, 'payment_method', 'Espèces',
  'payment_date', public.business_date(), 'idempotency_key', gen_random_uuid())),
  (select case how when 'deleted' then '23503' else '23514' end from taken_out where v = 'Yearly'), null, 'a payment in English Hills'' programme (deleted: its link; retired: lists.retired)');
select pg_temp.owner();
select pg_temp.ok((select count(*) = 1 and bool_and(e.status = 'Confirmed' and e.session_type = 'Club Enfants' and e.level = 'Étoile 1' and e.school_year = pg_temp.year())
  from public.enrollments e where e.student_id = (select id from s202)), 'the payment recorded the enrollment in the new programme and level');
select pg_temp.ok((select r.session_type = 'Club Enfants' and r.niveau = 'Étoile 1' and r.receipt_number is not null
  from public.receipts r where r.id = (pg_temp.get('pay')->>'receipt_id')::uuid), 'its receipt carries the new programme and level');
-- Course dates and a course of one.
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau, annee, capacite_max) values ('Intensif sans dates', 'Intensif', 'Palier 1', '2026-2027', 10)$q$,
  '23514', 'course.dates_required', 'a programme with course dates needs them');
insert into public.groups(id, name, session_type, niveau, annee, capacite_max, date_debut, date_fin) values
  (pg_temp.id(101), 'Intensif daté', 'Intensif', 'Palier 1', '2026-2027', 10, current_date - 30, current_date - 1);
insert into public.groups(id, name, session_type, niveau, annee, capacite_max) values (pg_temp.id(102), 'Club', 'Club Enfants', 'Étoile 1', '2026-2027', 12);
select pg_temp.ok((select terme is null from public.groups where id = pg_temp.id(102)), 'a group without dates in a programme without them');
select pg_temp.refused($q$insert into public.groups(name, session_type, niveau, annee, capacite_max, date_debut, date_fin) values ('Coaching à deux', 'Coaching', 'Sur mesure', '2026-2027', 2, current_date, current_date + 30)$q$,
  '23514', 'course.one_to_one_capacity', 'an individual programme''s course has a capacity of 1');
insert into public.groups(name, session_type, niveau, annee, capacite_max, date_debut, date_fin, terme) values ('Coaching', 'Coaching', 'Sur mesure', '2026-2027', 1, current_date, current_date + 30, 'Trimestre 1');
select pg_temp.refused(format($q$update public.groups set terme = 'Sept–Déc' where id = %L$q$, pg_temp.id(102)),
  (select case how when 'deleted' then '23503' else '23514' end from taken_out where v = 'Sept–Déc'), null, 'an English Hills term on a group');
-- The year close reads the programmes' rules: waiting with dates, ended without.
insert into public.enrollments(id, student_id, status, session_type, school_year, level)
  values (pg_temp.id(401), pg_temp.id(201), 'Confirmed', 'Intensif', pg_temp.year(), 'Palier 2');
select pg_temp.ok((select outcome from academic_security.year_close_rows(pg_temp.year()) where enrollment_id = pg_temp.id(401)) = 'kept_waiting',
  'year close: an enrollment of a programme with course dates and no course yet waits');
select pg_temp.ok((select outcome from academic_security.year_close_rows(pg_temp.year()) e join public.enrollments x on x.id = e.enrollment_id
  where x.student_id = (select id from s202)) = 'end', 'year close: an enrollment of a programme without course dates ends');
\echo PASS rules on the new values: default, learner rule, « enfant » rule, payment with enrollment and receipt, course dates, course of one, year close

\echo PASS test-lists-second-centre.sql
rollback;
