-- Editable lists: programmes (with their levels), age bands and terms per centre (plan EDL-r2,
-- docs/architecture/plans/editable-lists.md, ADR-024; approved by the owner on 2026-12-20 with
-- D1–D14 = A). Migration 149, after 148. First pull request of the plan: no screen changes.
--
-- It creates:
--  * tables public.levels (the level names: the 36 of programme_levels and the history level
--    « CECRL »), public.age_bands (the four age categories) and public.terms (the four terms).
--    Row-level security on; every privilege revoked from public, anon, authenticated and
--    service_role; read through public.get_centre_lists(). One exception, the read the learner
--    trigger needs: authenticated may SELECT public.age_bands, as it reads programmes and
--    programme_levels today (academic_security.student_rules() runs with the writer's rights).
--  * four properties of public.programmes (dates_required, individual, is_default, system_line)
--    and its inactive « Legacy » row (the history line); « offered or retired » and a version on
--    public.programme_levels, whose typed check programme_levels_valid is dropped (finding 8) and
--    whose level becomes a link to public.levels.
--  * links instead of the 19 typed checks: programme on groups, students, enrollments, charges,
--    receipts and crm_form_mappings; level on groups, students, assessments (two), receipts,
--    placement_tests, portfolios and certificates; age band on students; term on groups and
--    portfolios; a teacher's list of levels by a guard trigger. Two new links where no check
--    exists: enrollments.level and charges.level.
--  * plain checks that name only system values: « not Legacy » on students, groups, enrollments
--    and crm_leads; « not Legacy, not an online code » on crm_form_mappings; « not CECRL » on the
--    eight level columns of learners, groups, enrollments, notes, placement tests, portfolios
--    and certificates.
--  * triggers: « a newly chosen value must be offered » on students, groups, enrollments and
--    charges (with the three « follows a row that already exists » cases of the plan); the guard
--    of a teacher's list of levels; the guards of the lists themselves (a stored code never
--    changes, a used level or term name is never renamed, a system line is never deleted, the
--    history level never changes, one default programme and one term « en cours »).
--  * column defaults: students.session_type and groups.session_type read the default programme
--    (public.centre_default_programme()) instead of the word 'Yearly'.
--  * public.get_centre_lists() (every active signed-in account and the service role) and
--    public.get_centre_list_usage() (director); the director's commands, each checking the
--    role, the item's version (PT409) and writing one activity_log row; internal helpers in the
--    new schema lists_security, without any API privilege.
--
-- It re-creates sixteen existing functions from their latest cumulative definitions (digests
-- checked below), each changed only where it names a list value (the implementation record of
-- the plan lists the lines): operational_security.valid_session_level,
-- crm_security.valid_enrollment_level, crm_start_enrollment, crm_reserve_without_payment,
-- save_receptionist_enrollment, crm_get_marketing_cohort, academic_security.course_dates_required,
-- academic_security.year_close_rows, academic_security.guard_course_group,
-- academic_security.main_group_for, save_receptionist_student, save_receptionist_group,
-- academic_security.category_ages, academic_security.student_rules,
-- portal_security.check_family_selection, and catalogue_save_programme (extended). The four
-- helpers that now read a table (valid_session_level, valid_enrollment_level,
-- course_dates_required, category_ages) become STABLE instead of IMMUTABLE. CREATE OR REPLACE
-- keeps every owner and privilege.
--
-- It writes no row of learners, groups, enrollments, charges, receipts, placement tests, notes,
-- portfolios, certificates, teachers or prospects, and deletes nothing. It touches no payment
-- function, academic_security.place, nothing of the online module, and on the receipts table only
-- the replacement of its two typed checks by links: no receipt row, numbering, counter, trigger,
-- function, other column, constraint, policy or privilege.
--
-- One transaction: the file holds its own begin and commit (as 146 to 148 do); a release wrapper
-- that adds its own transaction strips these two lines and keeps everything between.
-- No psql-only command. Restore: scripts/rollback/149_editable_lists_restore.sql.

begin;

do $$
declare f record;
begin
  if to_regnamespace('lists_security') is not null
     or to_regclass('public.levels') is not null or to_regclass('public.age_bands') is not null
     or to_regclass('public.terms') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
       ('get_centre_lists','get_centre_list_usage','centre_default_programme','catalogue_add_programme',
        'catalogue_delete_programme','catalogue_add_level','catalogue_save_level','catalogue_remove_level',
        'catalogue_add_age_band','catalogue_save_age_band','catalogue_delete_age_band','catalogue_add_term',
        'catalogue_save_term','catalogue_delete_term'))
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'programmes'
       and column_name in ('dates_required','individual','is_default','system_line'))
     or exists (select 1 from pg_constraint where conname in ('groups_session_type_fkey','students_session_type_fkey',
       'enrollments_session_type_fkey','charges_session_type_fkey','receipts_session_type_fkey','enrollments_level_fkey',
       'charges_level_fkey','programme_levels_level_fkey')) then
    raise exception 'Migration 149: an object of the same name already exists' using errcode = '55000';
  end if;
  -- The sixteen bodies 149 re-creates must be the ones migrations 084 to 148 left (census at 148).
  for f in select * from (values
      ('operational_security.valid_session_level(text,text)', 'e949fbea55bf6bd364be0ce68eb9e14e'),
      ('crm_security.valid_enrollment_level(text,text)', '4488467e89f8cc480f48bb65f4f7adcd'),
      ('public.crm_start_enrollment(uuid,jsonb)', '1c663a5ae8f58870513bc32f907ba934'),
      ('public.crm_reserve_without_payment(uuid,jsonb)', 'a5b42454e5912652d5b955a80ca64591'),
      ('public.save_receptionist_enrollment(uuid,uuid,uuid,text,text,date,text,text,text)', '9b1b685a29f82493a3772e7b285cb6c6'),
      ('public.crm_get_marketing_cohort(date,date,date,uuid,text,text,text,text,text,integer,integer,text)', '17aaf4640ec6dcaa84d8cadf163ae6e6'),
      ('academic_security.course_dates_required(text)', '95770bab5840b853934477c7063a627d'),
      ('academic_security.year_close_rows(text)', 'c13de13680552cd6963b5ac06a850472'),
      ('academic_security.guard_course_group()', '4f041da95894310686bab9aa7f2ec5c1'),
      ('academic_security.main_group_for(uuid,uuid,text)', '576c34bffe711973ad7dfaa222673ef6'),
      ('public.save_receptionist_student(uuid,timestamp with time zone,jsonb)', '71d8dbac70ea5f5b305414f5a295d01e'),
      ('public.save_receptionist_group(uuid,timestamp with time zone,jsonb)', 'e6c9c77ddc6563ac799eb6ecbc299702'),
      ('academic_security.category_ages(text)', '5c280911f9b36fdbaf237900d21b268c'),
      ('academic_security.student_rules()', 'bcf80e691ef9e4ddfe8b1c8e0511aa51'),
      ('portal_security.check_family_selection(text,text,uuid[])', 'cbc9512d18dcc49c9330cfd8a70a2383'),
      ('public.catalogue_save_programme(text,bigint,jsonb)', '4794bd126ed9fb6e60eb9d3f3c3ca66d')) v(fn, digest) loop
    if to_regprocedure(f.fn) is null
       or (select md5(prosrc) from pg_proc where oid = to_regprocedure(f.fn)) is distinct from f.digest then
      raise exception 'Migration 149: % is not the body 148 left live; rebuild 149 on the live definition', f.fn
        using errcode = '55000';
    end if;
  end loop;
  if to_regprocedure('public.get_my_role()') is null or to_regprocedure('finance_security.receipt_line_ok(text)') is null
     or to_regprocedure('academic_security.school_year_on(date)') is null or to_regprocedure('academic_security.today()') is null then
    raise exception 'Migration 149: a function it relies on is missing' using errcode = '55000';
  end if;
  -- The catalogue must be the seed of 140 (crm_selectable may differ): 10 programmes, 78 levels.
  if (select string_agg(code || '|' || label_fr || '|' || audience || '|' || enrollable || '|' || active || '|' || sort_order, ',' order by code)
        from public.programmes) is distinct from
     'Adults|Adultes|adultes|true|true|20,Communication Adult|Communication adultes|adultes|true|true|50,'
     || 'Communication Junior|Communication junior|ados|true|true|40,Mise à niveau|Mise à niveau|tous|true|true|70,'
     || 'One-to-One|Cours individuel|tous|true|true|60,Online|Cours en ligne|tous|true|true|80,'
     || 'Online One-to-One|Cours individuel en ligne|tous|true|true|90,Other|Autre programme|tous|false|true|100,'
     || 'Summer Camp|Stage d’été|enfants|true|true|30,Yearly|Programme annuel|enfants|true|true|10'
     or (select count(*) from public.programme_levels) <> 78
     or (select count(*) from public.programme_levels pl where not (
           (pl.programme_code = 'Yearly' and (pl.level = 'Pre-Child' or pl.level ~ '^(Child|Junior) [1-6]$'))
        or (pl.programme_code = 'Adults' and (pl.level ~ '^(Beginning|Intermediate) [1-6]$' or pl.level ~ '^Advanced [1-5]$'))
        or (pl.programme_code not in ('Yearly','Adults') and pl.level in ('A1','A2','B1','B2','C1','C2')))) <> 0 then
    raise exception 'Migration 149: the catalogue is not the seed of migration 140' using errcode = '55000';
  end if;
end $$;

-- ── 1. The internal schema ──────────────────────────────────────────────────
create schema lists_security;
revoke all on schema lists_security from public, anon, authenticated, service_role;

-- ── 2. The lists ────────────────────────────────────────────────────────────
-- Programmes: four properties (plan « Programmes »). A code is fixed for life; its form is the
-- one a new programme's code gets (2 to 40 characters, trimmed, no « · », the service-line
-- separator); names print on receipts, so they are what the receipt's font prints.
alter table public.programmes
  add column dates_required boolean not null default false,
  add column individual boolean not null default false,
  add column is_default boolean not null default false,
  add column system_line text constraint programmes_system_line_check check (system_line in ('free','history','online')),
  add constraint programmes_code_form check (char_length(code) between 2 and 40 and code = btrim(code) and strpos(code, '·') = 0
    and finance_security.receipt_line_ok(code)),
  add constraint programmes_label_printable check (finance_security.receipt_line_ok(label_fr)),
  add constraint programmes_default_offered check (not is_default or (active and enrollable and system_line is null)),
  add constraint programmes_history_closed check (system_line is distinct from 'history' or not (active or crm_selectable or enrollable));

update public.programmes set dates_required = true where code in ('Mise à niveau', 'Adults', 'Summer Camp', 'One-to-One');
update public.programmes set individual = true where code = 'One-to-One';
update public.programmes set is_default = true where code = 'Yearly';
update public.programmes set system_line = 'free' where code = 'Other';
update public.programmes set system_line = 'online' where code in ('Online', 'Online One-to-One');
insert into public.programmes(code, label_fr, audience, crm_selectable, enrollable, active, sort_order, system_line)
values ('Legacy', 'Ancien solde', 'tous', false, false, false, 110, 'history');
create unique index programmes_one_default on public.programmes ((true)) where is_default;

-- Level names. The 36 names of programme_levels and the history level CECRL (only receipts and
-- charges may carry it; it belongs to no programme and is never offered).
create table public.levels (
  name text primary key constraint levels_name_form check (char_length(name) between 1 and 40 and name = btrim(name)
    and finance_security.receipt_line_ok(name)),
  history boolean not null default false,
  created_at timestamptz not null default now()
);
insert into public.levels(name) select distinct level from public.programme_levels;
insert into public.levels(name, history) values ('CECRL', true);

alter table public.programme_levels drop constraint programme_levels_valid;
alter table public.programme_levels
  add column active boolean not null default true,
  add column version bigint not null default 1 constraint programme_levels_version_check check (version > 0),
  add constraint programme_levels_level_fkey foreign key (level) references public.levels(name) on update cascade on delete restrict;

create table public.age_bands (
  code text primary key constraint age_bands_code_form check (char_length(code) between 2 and 40 and code = btrim(code)
    and strpos(code, '·') = 0 and finance_security.receipt_line_ok(code)),
  label_fr text not null constraint age_bands_label_form check (char_length(btrim(label_fr)) between 1 and 80
    and finance_security.receipt_line_ok(label_fr)),
  min_age integer not null check (min_age between 0 and 120),
  max_age integer not null check (max_age between 0 and 120),
  is_child boolean not null default false,
  active boolean not null default true,
  sort_order integer not null,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete restrict,
  constraint age_bands_age_range check (min_age <= max_age)
);
insert into public.age_bands(code, label_fr, min_age, max_age, is_child, sort_order) values
  ('Young Learners (6-12)', 'Enfants (6-12 ans)', 6, 12, true, 10),
  ('Teens (13-17)', 'Adolescents (13-17 ans)', 13, 17, false, 20),
  ('Adults (18+)', 'Adultes (18 ans et plus)', 18, 120, false, 30),
  ('Corporate', 'Entreprise', 18, 120, false, 40);

create table public.terms (
  name text primary key constraint terms_name_form check (char_length(name) between 1 and 40 and name = btrim(name)
    and finance_security.receipt_line_ok(name)),
  active boolean not null default true,
  is_current boolean not null default false,
  sort_order integer not null,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete restrict,
  constraint terms_current_offered check (not is_current or active)
);
insert into public.terms(name, is_current, sort_order) values
  ('Sept–Déc', true, 10), ('Jan–Mar', false, 20), ('Avr–Juin', false, 30), ('Été', false, 40);
create unique index terms_one_current on public.terms ((true)) where is_current;

alter table public.levels enable row level security;
alter table public.age_bands enable row level security;
alter table public.terms enable row level security;
revoke all on table public.levels, public.age_bands, public.terms from public, anon, authenticated, service_role;
-- The learner trigger (security invoker, plan « Age bands ») reads a band's ages as the writer.
grant select on table public.age_bands to authenticated;
create policy age_bands_read on public.age_bands for select to authenticated using (true);

-- ── 3. Links instead of the typed checks; plain checks naming only system values ──
alter table public.groups
  drop constraint groups_session_type_check, drop constraint groups_niveau_check, drop constraint groups_terme_check,
  add constraint groups_session_type_fkey foreign key (session_type) references public.programmes(code) on delete restrict,
  add constraint groups_session_type_not_history check (session_type <> 'Legacy'),
  add constraint groups_niveau_fkey foreign key (niveau) references public.levels(name) on delete restrict,
  add constraint groups_niveau_not_history check (niveau <> 'CECRL'),
  add constraint groups_terme_fkey foreign key (terme) references public.terms(name) on delete restrict;
alter table public.students
  drop constraint students_session_type_check, drop constraint students_niveau_cefr_check, drop constraint students_age_category_check,
  add constraint students_session_type_fkey foreign key (session_type) references public.programmes(code) on delete restrict,
  add constraint students_session_type_not_history check (session_type <> 'Legacy'),
  add constraint students_niveau_cefr_fkey foreign key (niveau_cefr) references public.levels(name) on delete restrict,
  add constraint students_niveau_cefr_not_history check (niveau_cefr <> 'CECRL'),
  add constraint students_age_category_fkey foreign key (age_category) references public.age_bands(code) on delete restrict;
alter table public.enrollments
  drop constraint enrollments_session_type_check,
  add constraint enrollments_session_type_fkey foreign key (session_type) references public.programmes(code) on delete restrict,
  add constraint enrollments_session_type_not_history check (session_type <> 'Legacy'),
  add constraint enrollments_level_fkey foreign key (level) references public.levels(name) on delete restrict,
  add constraint enrollments_level_not_history check (level <> 'CECRL');
alter table public.charges
  drop constraint charges_session_type_check,
  add constraint charges_session_type_fkey foreign key (session_type) references public.programmes(code) on delete restrict,
  add constraint charges_level_fkey foreign key (level) references public.levels(name) on delete restrict;
-- The receipts table: exactly its two typed checks replaced by two links, nothing else.
alter table public.receipts
  drop constraint receipts_session_type_check, drop constraint receipts_niveau_check,
  add constraint receipts_session_type_fkey foreign key (session_type) references public.programmes(code) on delete restrict,
  add constraint receipts_niveau_fkey foreign key (niveau) references public.levels(name) on delete restrict;
alter table public.crm_form_mappings
  drop constraint crm_form_mappings_default_session_type_check,
  add constraint crm_form_mappings_default_session_type_fkey foreign key (default_session_type) references public.programmes(code) on delete restrict,
  add constraint crm_form_mappings_default_session_type_allowed check (default_session_type not in ('Legacy', 'Online', 'Online One-to-One'));
alter table public.crm_leads
  add constraint crm_leads_session_type_not_history check (session_type <> 'Legacy');
alter table public.assessments
  drop constraint assessments_niveau_actuel_check, drop constraint assessments_niveau_cible_check,
  add constraint assessments_niveau_actuel_fkey foreign key (niveau_actuel) references public.levels(name) on delete restrict,
  add constraint assessments_niveau_actuel_not_history check (niveau_actuel <> 'CECRL'),
  add constraint assessments_niveau_cible_fkey foreign key (niveau_cible) references public.levels(name) on delete restrict,
  add constraint assessments_niveau_cible_not_history check (niveau_cible <> 'CECRL');
alter table public.placement_tests
  drop constraint placement_tests_niveau_recommande_check,
  add constraint placement_tests_niveau_recommande_fkey foreign key (niveau_recommande) references public.levels(name) on delete restrict,
  add constraint placement_tests_niveau_recommande_not_history check (niveau_recommande <> 'CECRL');
alter table public.portfolios
  drop constraint portfolios_niveau_check, drop constraint portfolios_terme_check,
  add constraint portfolios_niveau_fkey foreign key (niveau) references public.levels(name) on delete restrict,
  add constraint portfolios_niveau_not_history check (niveau <> 'CECRL'),
  add constraint portfolios_terme_fkey foreign key (terme) references public.terms(name) on delete restrict;
alter table public.certificates
  drop constraint certificates_niveau_complete_check,
  add constraint certificates_niveau_complete_fkey foreign key (niveau_complete) references public.levels(name) on delete restrict,
  add constraint certificates_niveau_complete_not_history check (niveau_complete <> 'CECRL');
alter table public.teachers drop constraint teachers_niveaux_autorises_check;

-- ── 4. Internal helpers (no API privilege) ──────────────────────────────────
create function lists_security.fold(p_value text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select translate(lower(btrim(p_value)), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy')
$$;

-- A name the director types: trimmed, 1 to p_max characters, printable by the receipt's font
-- (no control character).
create function lists_security.name_ok(p_value text, p_max integer) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p_value is not null and char_length(btrim(p_value)) between 1 and p_max and finance_security.receipt_line_ok(btrim(p_value))
$$;

create function lists_security.programme_retired(p_code text) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from public.programmes p where p.code = p_code and not p.active)
$$;

-- A level is retired for a programme when it is the history level, or when the programme's row
-- for it is retired. A pair the programme does not have is not the trigger's business: the
-- enrollment functions decide it (plan « A newly chosen value must be offered »).
create function lists_security.level_retired(p_programme text, p_level text) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from public.levels l where l.name = p_level and l.history)
    or exists (select 1 from public.programme_levels pl where pl.programme_code = p_programme and pl.level = p_level and not pl.active)
$$;

create function lists_security.require_director() returns void
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
end $$;

create function lists_security.log(p_action text, p_table text, p_changed text[], p_before jsonb, p_after jsonb) returns void
language sql set search_path = pg_catalog, pg_temp as $$
  insert into public.activity_log(actor_id, actor_email, action, target_table, target_id, changed_columns, before, after)
  values (auth.uid(), (select p.email from public.profiles p where p.id = auth.uid()), p_action, p_table, null, p_changed,
    p_before, coalesce(p_after, '{}'::jsonb) || jsonb_build_object('kind', 'centre_lists'))
$$;

-- What uses an item, by kind (counts only, no names). Empty object: never used.
create function lists_security.programme_usage(p_code text) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n) filter (where n > 0), '{}'::jsonb) from (values
    ('students', (select count(*) from public.students where session_type = p_code)),
    ('groups', (select count(*) from public.groups where session_type = p_code)),
    ('enrollments', (select count(*) from public.enrollments where session_type = p_code)),
    ('prospects', (select count(*) from public.crm_leads where session_type = p_code)),
    ('charges', (select count(*) from public.charges where session_type = p_code)),
    ('receipts', (select count(*) from public.receipts where session_type = p_code)),
    ('form_mappings', (select count(*) from public.crm_form_mappings where default_session_type = p_code)),
    ('prices', (select count(*) from public.programme_prices where programme_code = p_code))) u(k, n)
$$;

create function lists_security.level_usage(p_level text) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n) filter (where n > 0), '{}'::jsonb) from (values
    ('students', (select count(*) from public.students where niveau_cefr = p_level)),
    ('groups', (select count(*) from public.groups where niveau = p_level)),
    ('enrollments', (select count(*) from public.enrollments where level = p_level)),
    ('charges', (select count(*) from public.charges where level = p_level)),
    ('receipts', (select count(*) from public.receipts where niveau = p_level)),
    ('assessments', (select count(*) from public.assessments where niveau_actuel = p_level or niveau_cible = p_level)),
    ('placement_tests', (select count(*) from public.placement_tests where niveau_recommande = p_level)),
    ('portfolios', (select count(*) from public.portfolios where niveau = p_level)),
    ('certificates', (select count(*) from public.certificates where niveau_complete = p_level)),
    ('teachers', (select count(*) from public.teachers where p_level = any(niveaux_autorises)))) u(k, n)
$$;

-- A programme-and-level pair (no link covers it, security point 9): learners, groups,
-- enrollments and charges of that programme carrying that level.
create function lists_security.pair_usage(p_programme text, p_level text) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n) filter (where n > 0), '{}'::jsonb) from (values
    ('students', (select count(*) from public.students where session_type = p_programme and niveau_cefr = p_level)),
    ('groups', (select count(*) from public.groups where session_type = p_programme and niveau = p_level)),
    ('enrollments', (select count(*) from public.enrollments where session_type = p_programme and level = p_level)),
    ('charges', (select count(*) from public.charges where session_type = p_programme and level = p_level))) u(k, n)
$$;

create function lists_security.band_usage(p_code text) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n) filter (where n > 0), '{}'::jsonb) from (values
    ('students', (select count(*) from public.students where age_category = p_code))) u(k, n)
$$;

-- Groups and portfolios store a term through a link; notes, certificates and payments keep the
-- term as free text (plan « Terms »), counted here for the director's information only.
create function lists_security.term_usage(p_name text) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n) filter (where n > 0), '{}'::jsonb) from (values
    ('groups', (select count(*) from public.groups where terme = p_name)),
    ('portfolios', (select count(*) from public.portfolios where terme = p_name))) u(k, n)
$$;

create function lists_security.in_use(p_kind text, p_usage jsonb) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_usage <> '{}'::jsonb then
    raise exception '% est utilisé ; retirez-le au lieu de le supprimer.', p_kind
      using errcode = '23503', hint = 'catalogue.in_use', detail = p_usage::text;
  end if;
end $$;

-- ── 5. The default programme (column defaults, functions) ───────────────────
-- In public because a column default runs with the writer's rights: authenticated and the
-- service role execute it; it returns one code.
create function public.centre_default_programme() returns text
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select p.code from public.programmes p where p.is_default
$$;
alter table public.students alter column session_type set default public.centre_default_programme();
alter table public.groups alter column session_type set default public.centre_default_programme();

-- ── 6. Guards of the lists ──────────────────────────────────────────────────
-- A stored code never changes; a system line is never deleted; the history line changes only in
-- what the release itself sets (nothing after); a programme's level never takes the history level.
create function lists_security.guard_programme() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.system_line is not null or old.is_default then
      raise exception 'Une ligne du système ou le programme par défaut ne se supprime pas.' using errcode = '23514', hint = 'catalogue.system_line';
    end if;
    return old;
  end if;
  if new.code is distinct from old.code then
    raise exception 'Le code d’un programme ne change jamais.' using errcode = '23514', hint = 'catalogue.code_fixed';
  end if;
  if new.system_line is distinct from old.system_line then
    raise exception 'Une ligne du système ne change pas de rôle.' using errcode = '23514', hint = 'catalogue.system_line';
  end if;
  return new;
end $$;
create trigger programmes_guard before update or delete on public.programmes
  for each row execute function lists_security.guard_programme();

create function lists_security.guard_age_band() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if new.code is distinct from old.code then
    raise exception 'Le code d’une tranche d’âge ne change jamais.' using errcode = '23514', hint = 'catalogue.code_fixed';
  end if;
  return new;
end $$;
create trigger age_bands_guard before update on public.age_bands
  for each row execute function lists_security.guard_age_band();

-- A level name: the history level never changes; a name in a teacher's list is never renamed or
-- deleted (the other columns refuse it through their links). The teacher's side locks the same
-- row (lists_security.guard_teacher_levels), so the two never cross.
create function lists_security.guard_level() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if old.history then
    raise exception 'Le niveau historique ne change pas.' using errcode = '23514', hint = 'catalogue.system_line';
  end if;
  if tg_op = 'UPDATE' and new.history then
    raise exception 'Un niveau ne devient pas historique.' using errcode = '23514', hint = 'catalogue.system_line';
  end if;
  if (tg_op = 'DELETE' or new.name is distinct from old.name)
     and exists (select 1 from public.teachers t where old.name = any(t.niveaux_autorises)) then
    raise exception 'Ce niveau figure dans la liste d’un enseignant.' using errcode = '23503', hint = 'catalogue.in_use';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger levels_guard before update or delete on public.levels
  for each row execute function lists_security.guard_level();

create function lists_security.guard_programme_level() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if exists (select 1 from public.levels l where l.name = new.level and l.history) then
    raise exception 'Le niveau historique n’appartient à aucun programme.' using errcode = '23514', hint = 'catalogue.system_line';
  end if;
  return new;
end $$;
create trigger programme_levels_guard before insert or update of level on public.programme_levels
  for each row execute function lists_security.guard_programme_level();

-- Exactly one default programme and one term « en cours », checked at commit (a change of
-- default clears one row and sets another).
create function lists_security.check_one_marked() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name = 'programmes' and (select count(*) from public.programmes where is_default) <> 1 then
    raise exception 'Il faut exactement un programme par défaut.' using errcode = '23514', hint = 'catalogue.default_required';
  end if;
  if tg_table_name = 'terms' and (select count(*) from public.terms where is_current) <> 1 then
    raise exception 'Il faut exactement un terme en cours.' using errcode = '23514', hint = 'catalogue.current_term_required';
  end if;
  return null;
end $$;
create constraint trigger programmes_one_default_check after insert or update or delete on public.programmes
  deferrable initially deferred for each row execute function lists_security.check_one_marked();
create constraint trigger terms_one_current_check after insert or update or delete on public.terms
  deferrable initially deferred for each row execute function lists_security.check_one_marked();

-- A teacher's list of levels: each one a level of the list other than the history level, as
-- teachers_niveaux_autorises_check required of the 36 names. The rows are locked first (key
-- share), so a level deleted or renamed at the same time is decided one way or the other.
create function lists_security.guard_teacher_levels() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if new.niveaux_autorises is not null and (tg_op = 'INSERT' or new.niveaux_autorises is distinct from old.niveaux_autorises) then
    perform 1 from public.levels l where l.name = any(new.niveaux_autorises) order by l.name for key share;
    if exists (select 1 from unnest(new.niveaux_autorises) x
               where x is null or not exists (select 1 from public.levels l where l.name = x and not l.history)) then
      raise exception 'Niveau inconnu dans la liste de l’enseignant.' using errcode = '23514', hint = 'lists.level_unknown';
    end if;
  end if;
  return new;
end $$;
create trigger teachers_levels_guard before insert or update of niveaux_autorises on public.teachers
  for each row execute function lists_security.guard_teacher_levels();

-- ── 7. A newly chosen value must be offered ─────────────────────────────────
-- On a new row, or when a list value of the row changes: the new value must not be retired (a
-- level: not retired in that programme). A value the row already carries is never re-checked.
-- AFTER triggers, so they see the row as the other triggers left it. The exceptions read only
-- rows of the same learner (a charge, an enrollment) or the enrollment's own group, and never let
-- the history line or the history level through (the plain checks refuse those first anyway).
create function lists_security.refuse(p_what text, p_value text) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception '%', case p_what
      when 'programme' then format('Le programme « %s » est retiré : il n’est plus proposé pour un nouveau choix.',
        coalesce((select p.label_fr from public.programmes p where p.code = p_value), p_value))
      when 'level' then format('Le niveau « %s » est retiré pour ce programme.', p_value)
      when 'age_band' then format('La tranche d’âge « %s » est retirée.',
        coalesce((select b.label_fr from public.age_bands b where b.code = p_value), p_value))
      else format('Le terme « %s » est retiré.', p_value) end
    using errcode = '23514', hint = 'lists.retired', detail = p_what;
end $$;

create function lists_security.offered_student() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_programme_new boolean := tg_op = 'INSERT' or new.session_type is distinct from old.session_type;
begin
  -- A learner's file may follow one of the learner's own enrollments or charges.
  if v_programme_new and lists_security.programme_retired(new.session_type) and not (new.session_type <> 'Legacy' and (
       exists (select 1 from public.enrollments e where e.student_id = new.id and e.session_type = new.session_type)
       or exists (select 1 from public.charges c where c.student_id = new.id and c.session_type = new.session_type and c.voided_at is null))) then
    perform lists_security.refuse('programme', new.session_type);
  end if;
  if new.niveau_cefr is not null and (v_programme_new or new.niveau_cefr is distinct from old.niveau_cefr)
     and lists_security.level_retired(new.session_type, new.niveau_cefr) and not (new.niveau_cefr <> 'CECRL' and (
       exists (select 1 from public.enrollments e where e.student_id = new.id and e.session_type = new.session_type and e.level = new.niveau_cefr)
       or exists (select 1 from public.charges c where c.student_id = new.id and c.session_type = new.session_type
                  and c.level = new.niveau_cefr and c.voided_at is null))) then
    perform lists_security.refuse('level', new.niveau_cefr);
  end if;
  if new.age_category is not null and (tg_op = 'INSERT' or new.age_category is distinct from old.age_category)
     and exists (select 1 from public.age_bands b where b.code = new.age_category and not b.active) then
    perform lists_security.refuse('age_band', new.age_category);
  end if;
  return null;
end $$;
create trigger zz_lists_offered after insert or update on public.students
  for each row execute function lists_security.offered_student();

create function lists_security.offered_group() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_programme_new boolean := tg_op = 'INSERT' or new.session_type is distinct from old.session_type;
begin
  if v_programme_new and lists_security.programme_retired(new.session_type) then
    perform lists_security.refuse('programme', new.session_type);
  end if;
  if new.niveau is not null and (v_programme_new or new.niveau is distinct from old.niveau)
     and lists_security.level_retired(new.session_type, new.niveau) then
    perform lists_security.refuse('level', new.niveau);
  end if;
  if new.terme is not null and (tg_op = 'INSERT' or new.terme is distinct from old.terme)
     and exists (select 1 from public.terms t where t.name = new.terme and not t.active) then
    perform lists_security.refuse('term', new.terme);
  end if;
  return null;
end $$;
create trigger zz_lists_offered after insert or update on public.groups
  for each row execute function lists_security.offered_group();

-- Enrollments (plan table « Three cases where a row follows a row that already exists »):
--  * an enrollment that already exists may take a retired programme or level that a charge of the
--    same learner carries (a payment on an existing balance completes it), or that the group it is
--    placed in carries (a placement gives it its group's level);
--  * a new enrollment may carry a retired programme or level only when a charge of the same learner
--    already carries it for the same school year (a payment on an existing balance records it).
--    Review note 1: a charge with no school year (created before migration 057) counts for the
--    current school year, the year create_charge_payment gives the enrollment it records
--    (coalesce(charge.school_year, school_year_on(today))).
-- A direct placement of a learner with no enrollment and no such charge in a retired programme's
-- group is therefore refused (D5 = A, not A′).
create function lists_security.offered_enrollment() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_programme_new boolean := tg_op = 'INSERT' or new.session_type is distinct from old.session_type;
  v_current text := academic_security.school_year_on(academic_security.today());
begin
  if new.session_type is not null and v_programme_new and lists_security.programme_retired(new.session_type)
     and not (new.session_type <> 'Legacy' and (
       exists (select 1 from public.charges c where c.student_id = new.student_id and c.session_type = new.session_type
               and c.voided_at is null and (tg_op = 'UPDATE' or coalesce(c.school_year, v_current) = new.school_year))
       or (tg_op = 'UPDATE' and exists (select 1 from public.groups g where g.id = new.group_id and g.session_type = new.session_type)))) then
    perform lists_security.refuse('programme', new.session_type);
  end if;
  if new.level is not null and (v_programme_new or new.level is distinct from old.level)
     and lists_security.level_retired(new.session_type, new.level)
     and not (new.level <> 'CECRL' and (
       exists (select 1 from public.charges c where c.student_id = new.student_id and c.session_type = new.session_type
               and c.level = new.level and c.voided_at is null
               and (tg_op = 'UPDATE' or coalesce(c.school_year, v_current) = new.school_year))
       or (tg_op = 'UPDATE' and exists (select 1 from public.groups g where g.id = new.group_id
               and g.session_type = new.session_type and g.niveau = new.level)))) then
    perform lists_security.refuse('level', new.level);
  end if;
  return null;
end $$;
create trigger zz_lists_offered after insert or update on public.enrollments
  for each row execute function lists_security.offered_enrollment();

-- Charges: no exception. A new charge never names a retired programme, the history line, the
-- history level or a level retired in its programme (findings 11 and 12). A charge that already
-- carries one stays payable: a payment writes a receipt, not a charge. An imported old balance
-- (legacy = true, written once by migration 055's import with its old receipt's programme and
-- level) is history itself: no function writes one, and no API role but the server key may write
-- a charge at all, so the rule leaves those rows alone.
create function lists_security.offered_charge() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_programme_new boolean := tg_op = 'INSERT' or new.session_type is distinct from old.session_type;
begin
  if new.legacy then return null; end if;
  if v_programme_new and lists_security.programme_retired(new.session_type) then
    perform lists_security.refuse('programme', new.session_type);
  end if;
  if new.level is not null and (v_programme_new or new.level is distinct from old.level)
     and lists_security.level_retired(new.session_type, new.level) then
    perform lists_security.refuse('level', new.level);
  end if;
  return null;
end $$;
create trigger zz_lists_offered after insert or update on public.charges
  for each row execute function lists_security.offered_charge();

-- ── 8. The sixteen re-created functions ─────────────────────────────────────
CREATE OR REPLACE FUNCTION operational_security.valid_session_level(p_session text, p_level text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select p_session <> 'Legacy' and p_session in (select p.code from public.programmes p) and (p_level is null
    or p_level in (select pl.level from public.programme_levels pl where pl.programme_code = p_session))
$function$;

CREATE OR REPLACE FUNCTION crm_security.valid_enrollment_level(session text, level text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
 select level is null or level in (select pl.level from public.programme_levels pl
 where pl.programme_code = valid_enrollment_level.session)
$function$;

CREATE OR REPLACE FUNCTION public.crm_start_enrollment(p_request_key uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare actor uuid:=auth.uid(); digest text; prior public.crm_command_requests%rowtype; l public.crm_leads%rowtype; c public.crm_contacts%rowtype;
 s public.students%rowtype; e public.enrollments%rowtype; g public.groups%rowtype; a uuid; t public.crm_tasks%rowtype; keep_task uuid;
 learner text; birth date; session text; year text; level text; initial_status text; due timestamptz; result jsonb;
 followup_at timestamptz; followup_task uuid; followup jsonb; begin
 perform crm_security.require_reader(false);
 if p_request_key is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000
 or p_data-array['lead_id','expected_version','student_choice','student_id','learner_name','birth_date','candidate_review','confirm_new','enrollment_id','expected_enrollment_updated_at','session_type','school_year','level','group_id','initial_status','followup_at','notes']<>'{}'::jsonb then
  raise exception 'Valid bounded enrollment request required' using errcode='22023',hint='crm_enrollment.request_invalid'; end if;
 -- EAP (D3): the enrollment is created Confirmed and placed after the payment.
 if p_data->>'group_id' is not null then
  raise exception 'Valid bounded enrollment request required' using errcode='22023',hint='crm_enrollment.request_invalid'; end if;
 -- E9: hint only the helper's own lock collision, at its original position.
 -- Every other error, including a malformed student_id cast, propagates as before.
 begin
  perform crm_security.lock_enrollment_intent(nullif(p_data->>'student_id','')::uuid);
 exception when sqlstate 'PT409' then
  if sqlerrm='Inscription ou paiement en cours. Actualisez les inscriptions puis réessayez.' then
   raise exception 'Inscription ou paiement en cours. Actualisez les inscriptions puis réessayez.' using errcode='PT409',hint='crm_enrollment.enrollment_in_progress'; end if;
  raise;
 end;
 digest:=encode(sha256(convert_to(p_data::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('crm:request:'||actor||':start_enrollment:'||p_request_key,0));
 select * into prior from public.crm_command_requests where actor_scope=actor::text and command_name='start_enrollment' and request_key=p_request_key;
 if found then
  if prior.payload_hash<>digest then raise exception 'Request key payload conflict' using errcode='22023',hint='crm_enrollment.request_conflict'; end if;return prior.result;
 end if;
 select * into l from public.crm_leads where id=(p_data->>'lead_id')::uuid for update;
 -- E1: one reason per condition of the former combined lead check.
 if not found or l.merged_into_lead_id is not null then raise exception 'Qualified unlinked lead required' using errcode='22023',hint='crm_enrollment.lead_unavailable'; end if;
 if l.enrollment_id is not null then raise exception 'Qualified unlinked lead required' using errcode='22023',hint='crm_enrollment.lead_already_enrolled'; end if;
 if l.status<>'QUALIFIED' then raise exception 'Qualified unlinked lead required' using errcode='22023',hint='crm_enrollment.lead_not_qualified'; end if;
 if l.version is distinct from (p_data->>'expected_version')::bigint then raise exception 'Stale lead version; refresh and retry' using errcode='PT409',hint='crm_enrollment.lead_changed'; end if;
 select * into strict c from public.crm_contacts where id=l.contact_id;
 learner:=btrim(p_data->>'learner_name');
 -- E3: same cast at the same position; only its cast errors gain a reason.
 begin
  birth:=nullif(p_data->>'birth_date','')::date;
 exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  raise exception 'Invalid enrollment fields or incompatible group' using errcode='22023',hint='crm_enrollment.birth_date_invalid';
 end;
 session:=p_data->>'session_type';year:=p_data->>'school_year';level:=nullif(p_data->>'level','');initial_status:=coalesce(p_data->>'initial_status','Submitted');
 -- E2: the former combined program/year/notes check, split in its original order.
 if session is null or session='Legacy' or not exists(select 1 from public.programmes p where p.code=session and p.active) then
  raise exception 'Invalid enrollment program or school year' using errcode='22023',hint='crm_enrollment.program_invalid'; end if;
 if year is null or year!~'^[0-9]{4}/[0-9]{4}$' or right(year,4)::integer<>left(year,4)::integer+1 then
  raise exception 'Invalid enrollment program or school year' using errcode='22023',hint='crm_enrollment.school_year_invalid'; end if;
 if length(p_data->>'notes')>2000 then raise exception 'Invalid enrollment program or school year' using errcode='22023',hint='crm_enrollment.notes_too_long'; end if;
 if initial_status is distinct from 'Confirmed' then raise exception 'Only pre-confirmation enrollment initiation is permitted' using errcode='42501',hint='crm_enrollment.initial_status_not_permitted'; end if;
 if p_data->>'student_choice'='new' then
  -- E3: the same rejected set as 084, one reason per condition. A birth date is
  -- bounded by the Casablanca civil date (enrollment initiation only).
  if l.student_id is not null then raise exception 'Invalid new learner' using errcode='22023',hint='crm_enrollment.learner_already_linked'; end if;
  if p_data->>'student_id' is not null or p_data->>'enrollment_id' is not null then raise exception 'Invalid new learner' using errcode='22023',hint='crm_enrollment.request_invalid'; end if;
  if learner is null or length(learner) not between 2 and 120 then raise exception 'Invalid new learner' using errcode='22023',hint='crm_enrollment.learner_name_invalid'; end if;
  if not isfinite(birth) then raise exception 'Invalid new learner' using errcode='22023',hint='crm_enrollment.birth_date_invalid'; end if;
  if birth>public.business_date() then raise exception 'Invalid new learner' using errcode='22023',hint='crm_enrollment.birth_date_future'; end if;
  -- Serializes new-student decisions for equal names, including separate leads.
  perform pg_advisory_xact_lock(hashtextextended('crm:new-student:'||lower(learner),0));
  if p_data->>'candidate_review' is distinct from crm_security.candidate_token(l.id,learner,birth) then raise exception 'Student candidates changed; review again' using errcode='PT409',hint='crm_enrollment.candidates_changed'; end if;
  if exists(select 1 from crm_security.student_candidates(l.id,learner,birth)) and coalesce((p_data->>'confirm_new')::boolean,false) is not true then raise exception 'Explicit new learner decision required' using errcode='22023',hint='crm_enrollment.new_learner_confirmation_required'; end if;
  insert into public.students(full_name,date_naissance,telephone,email,parent_email,status,session_type,niveau_cefr,notes)
  values(learner,birth,crm_security.normalize_phone(coalesce(c.phone_e164,c.phone_raw)),case when c.contact_kind='adult_learner' then c.email_normalized end,
   case when c.contact_kind<>'adult_learner' then c.email_normalized end,'Prospect',session,level,
   case when c.contact_kind<>'adult_learner' then 'Contact : '||coalesce(c.display_name,'Non renseigné') end) returning * into s;
 elsif p_data->>'student_choice'='existing' then
  select * into s from public.students where id=(p_data->>'student_id')::uuid and deleted_at is null for update;
  -- E4: the former combined check, split by linkage.
  if not found then
   if l.student_id is not null and l.student_id=(p_data->>'student_id')::uuid then raise exception 'Student unavailable or inconsistent' using errcode='22023',hint='crm_enrollment.linked_learner_unavailable'; end if;
   if l.student_id is not null then raise exception 'Student unavailable or inconsistent' using errcode='22023',hint='crm_enrollment.learner_link_mismatch'; end if;
   raise exception 'Student unavailable or inconsistent' using errcode='22023',hint='crm_enrollment.learner_unavailable';
  end if;
  if l.student_id is not null and l.student_id<>s.id then raise exception 'Student unavailable or inconsistent' using errcode='22023',hint='crm_enrollment.learner_link_mismatch'; end if;
 else raise exception 'Explicit student choice required' using errcode='22023',hint='crm_enrollment.learner_choice_required'; end if;
 if p_data->>'enrollment_id' is not null then
  select * into e from public.enrollments where id=(p_data->>'enrollment_id')::uuid for update;
  -- E5: the former combined check, split into incompatibility and linkage.
  if not found or e.student_id is distinct from s.id or e.status is null or e.status in ('Rejected','Ended')
  or coalesce(e.session_type,s.session_type) is distinct from session or crm_security.enrollment_year(e) is distinct from year then
   raise exception 'Enrollment unavailable or incompatible' using errcode='22023',hint='crm_enrollment.enrollment_incompatible'; end if;
  if exists(select 1 from public.crm_leads where enrollment_id=e.id) then raise exception 'Enrollment unavailable or incompatible' using errcode='22023',hint='crm_enrollment.enrollment_already_linked'; end if;
  if e.group_id is not null then
   select * into g from public.groups where id=e.group_id for share;
   if not found or g.session_type is distinct from session or (e.level is not null and g.niveau is distinct from e.level) then
    raise exception 'Enrollment group must match session and level' using errcode='22023',hint='crm_enrollment.enrollment_group_incompatible'; end if;
  end if;
  if e.updated_at is distinct from (p_data->>'expected_enrollment_updated_at')::timestamptz then raise exception 'Stale enrollment; refresh and retry' using errcode='PT409',hint='crm_enrollment.enrollment_changed'; end if;
 else
  if exists(select 1 from public.enrollments x where x.student_id=s.id and x.status is null and coalesce(x.session_type,s.session_type)=session and crm_security.enrollment_year(x)=year) then
   raise exception 'Existing enrollment status requires review' using errcode='22023',hint='crm_enrollment.existing_enrollment_needs_review'; end if;
  -- E6: same condition and message; the hint says whether any match is still selectable.
  if exists(select 1 from public.enrollments x where x.student_id=s.id and x.status not in ('Rejected','Ended') and coalesce(x.session_type,s.session_type)=session and crm_security.enrollment_year(x)=year) then
   raise exception 'Existing enrollment requires explicit selection' using errcode='22023',hint=case when exists(select 1 from public.enrollments x where x.student_id=s.id and x.status not in ('Rejected','Ended')
    and coalesce(x.session_type,s.session_type)=session and crm_security.enrollment_year(x)=year and not exists(select 1 from public.crm_leads where enrollment_id=x.id))
    then 'crm_enrollment.existing_enrollment_requires_selection' else 'crm_enrollment.existing_enrollment_linked_elsewhere' end; end if;
  if p_data->>'group_id' is not null then
   select * into g from public.groups where id=(p_data->>'group_id')::uuid for share;
   if not found or g.session_type is distinct from session or (level is not null and g.niveau is distinct from level) then raise exception 'Enrollment group must match session and level' using errcode='22023',hint='crm_enrollment.group_incompatible'; end if;
   level:=g.niveau;
   -- Batch H (H5): the enrollment year must be the group's (22023: the handler
   -- below turns 23514 into a generic refusal).
   perform academic_security.check_group_year(g.annee, year, '22023');
  end if;
  if not crm_security.valid_enrollment_level(session,level) and not coalesce(g.id is not null or s.session_type=session and s.niveau_cefr=level and p_data->>'student_choice'='existing',false) then raise exception 'Invalid level for selected program' using errcode='22023',hint='crm_enrollment.level_invalid'; end if;
  -- EGC (I3): a concurrent duplicate on the one-live-enrollment index is a
  -- record conflict (PT409, egc.duplicate_enrollment), not a raw 23505.
  begin
   insert into public.enrollments(student_id,session_type,school_year,level,group_id,status,date_inscription,notes)
   values(s.id,session,year,level,g.id,initial_status,public.business_date(),p_data->>'notes') returning * into e;
  exception when unique_violation then
   perform academic_security.duplicate();
  end;
 end if;
 update public.crm_leads set student_id=s.id,enrollment_id=e.id,version=version+1,updated_at=now() where id=l.id;
 insert into public.crm_activities(lead_id,enrollment_id,occurred_at,actor_id,actor_kind,event_type,source_key,body)
 values(l.id,e.id,now(),actor,'user','enrollment_started','enrollment-started:'||l.id||':'||e.id,'Inscription rattachée à l’apprenant.') returning id into a;
 perform crm_security.evaluate_conversion(l.id,statement_timestamp());
 if (select status from public.crm_leads where id=l.id)<>'CONVERTED' then
  -- Keep the earliest appropriate follow-up, cancel only redundant enrollment tasks.
  select * into t from public.crm_tasks where lead_id=l.id and task_type='enrollment_followup' and status='open' order by due_at,id limit 1 for update;
  if t.id is null then
   -- E7: pre-checks logically identical to next_window and new_task, in their
   -- order; new_task still validates. An empty string stays a parse error.
   begin
    followup_at:=(p_data->>'followup_at')::timestamptz;
   exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Invalid enrollment fields or incompatible group' using errcode='22023',hint='crm_enrollment.followup_invalid';
   end;
   if not isfinite(followup_at) then raise exception 'Finite due time required' using errcode='22023',hint='crm_enrollment.followup_invalid'; end if;
   begin
    due:=crm_security.next_window(crm_security.current_policy_id(),coalesce(followup_at,now()+interval '1 day'));
   exception when invalid_parameter_value then
    if sqlerrm='Policy has no available calling window' then
     raise exception 'Policy has no available calling window' using errcode='22023',hint='crm_enrollment.followup_policy_unavailable'; end if;
    raise;
   end;
   if due<now() then raise exception 'Valid future task required' using errcode='22023',hint='crm_enrollment.followup_in_past'; end if;
   if l.owner_id is not null and not exists(select 1 from public.profiles where id=l.owner_id and role in ('director','admin','receptionist')) then
    raise exception 'Assignee must be operational staff' using errcode='22023',hint='crm_enrollment.owner_not_operational'; end if;
   -- « Finaliser l'inscription » replaces the current action (§4.2).
   followup_task:=crm_security.set_next_action(l,jsonb_build_object('task_type','enrollment_followup','due_at',due,'instructions','Finaliser l’inscription avec le contact.',
    '_key','enrollment-followup:'||l.id||':'||e.id,'_kind','enrollment','_replaced_reason','Remplacée par « Finaliser l’inscription »'),'enrollment','enrollment-followup:'||l.id||':'||e.id);
   followup:=jsonb_build_object('id',followup_task,'created',true);
  else
   keep_task:=t.id;
   -- An open « Finaliser l'inscription » is kept; every other open action goes.
   perform crm_security.set_next_action(l,jsonb_build_object('_keep_task_id',keep_task,'_reason','Suivi de cette inscription déjà prévu'),'enrollment','enrollment-duplicate:'||e.id);
   followup_task:=keep_task;followup:=jsonb_build_object('id',keep_task,'created',false);
  end if;
  -- E8: the created or retained task, read by id; never the loop variable.
  followup:=followup||crm_security.scheduled_civil((select due_at from public.crm_tasks where id=followup_task));
 end if;
 result:=crm_security.result(l.id,'enrollment-started:'||l.id||':'||e.id)||jsonb_build_object('enrollment',crm_security.enrollment_summary(e),'enrollment_followup',followup);
 insert into public.crm_command_requests(actor_scope,command_name,request_key,payload_hash,result) values(actor::text,'start_enrollment',p_request_key,digest,result);
 return result;
exception
 when deadlock_detected or unique_violation then raise exception 'Concurrent enrollment change; refresh and retry' using errcode='PT409',hint='crm_enrollment.concurrent_change';
 when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or check_violation or not_null_violation then raise exception 'Invalid enrollment fields or incompatible group' using errcode='22023',hint='crm_enrollment.record_rejected';
 when foreign_key_violation then if sqlerrm ~ '"(students|enrollments)_(session_type|niveau_cefr|age_category|level)_fkey"' then raise exception 'Invalid enrollment fields or incompatible group' using errcode='22023',hint='crm_enrollment.record_rejected'; end if; raise;
end $function$;

CREATE OR REPLACE FUNCTION public.crm_reserve_without_payment(p_request_key uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  actor uuid := auth.uid(); digest text; prior public.crm_command_requests%rowtype;
  l public.crm_leads%rowtype; c public.crm_contacts%rowtype; s public.students%rowtype; ch public.charge_balances%rowtype;
  learner text; birth date; session text; year text; level text;
  gross numeric(12,2); discount numeric(12,2); due_date date; due timestamptz;
  bytes bytea; pay_key uuid; pay jsonb; task uuid; ckey text; result jsonb;
begin
  perform crm_security.require_reader(false);
  perform operational_security.require_capability('manage_finance_operations');
  if p_request_key is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text) > 16000
     or p_data - array['lead_id','expected_version','student_choice','student_id','learner_name','birth_date',
       'candidate_review','confirm_new','session_type','school_year','level','gross_amount','discount_amount',
       'discount_reason_code','discount_reason','due_date'] <> '{}'::jsonb then
    raise exception 'Valid bounded reservation request required' using errcode = '22023', hint = 'crm_enrollment.request_invalid';
  end if;
  -- The same learner lock as enrolment start and « Inscrire et encaisser »: a
  -- reservation and an enrolment of one learner never interleave (no second charge).
  begin
    perform crm_security.lock_enrollment_intent(nullif(p_data->>'student_id','')::uuid);
  exception when sqlstate 'PT409' then
    raise exception 'Inscription ou paiement en cours. Actualisez les inscriptions puis réessayez.' using errcode = 'PT409', hint = 'crm_enrollment.enrollment_in_progress';
  end;
  digest := encode(sha256(convert_to(p_data::text, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended('crm:request:'||actor||':reserve_without_payment:'||p_request_key, 0));
  select * into prior from public.crm_command_requests where actor_scope = actor::text
    and command_name = 'reserve_without_payment' and request_key = p_request_key;
  if found then
    if prior.payload_hash <> digest then
      raise exception 'Request key payload conflict' using errcode = '22023', hint = 'crm_enrollment.request_conflict';
    end if;
    return prior.result || jsonb_build_object('replayed', true);
  end if;
  select * into l from public.crm_leads where id = (p_data->>'lead_id')::uuid for update;
  if not found or l.merged_into_lead_id is not null then
    raise exception 'Qualified unlinked lead required' using errcode = '22023', hint = 'crm_enrollment.lead_unavailable'; end if;
  if l.enrollment_id is not null then
    raise exception 'Qualified unlinked lead required' using errcode = '22023', hint = 'crm_enrollment.lead_already_enrolled'; end if;
  if l.status <> 'QUALIFIED' then
    raise exception 'Qualified unlinked lead required' using errcode = '22023', hint = 'crm_enrollment.lead_not_qualified'; end if;
  if l.version is distinct from (p_data->>'expected_version')::bigint then
    raise exception 'Stale lead version; refresh and retry' using errcode = 'PT409', hint = 'crm_enrollment.lead_changed'; end if;
  select * into strict c from public.crm_contacts where id = l.contact_id;
  session := p_data->>'session_type'; year := p_data->>'school_year'; level := nullif(p_data->>'level','');
  if session is null or session in ('Legacy','Other') or not exists (select 1 from public.programmes p where p.code = session and p.active) then
    raise exception 'Choisissez le programme de la réservation.' using errcode = '22023', hint = 'crm_enrollment.program_invalid'; end if;
  if year is null or year !~ '^[0-9]{4}/[0-9]{4}$' or right(year,4)::integer <> left(year,4)::integer + 1 then
    raise exception 'Invalid enrollment program or school year' using errcode = '22023', hint = 'crm_enrollment.school_year_invalid'; end if;
  if not crm_security.valid_enrollment_level(session, level) then
    raise exception 'Invalid level for selected program' using errcode = '22023', hint = 'crm_enrollment.level_invalid'; end if;
  begin
    gross := round(nullif(p_data->>'gross_amount','')::numeric, 2);
    discount := round(coalesce(nullif(p_data->>'discount_amount','')::numeric, 0), 2);
    due_date := nullif(p_data->>'due_date','')::date;
    birth := nullif(p_data->>'birth_date','')::date;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Invalid reservation fields' using errcode = '22023', hint = 'crm_enrollment.record_rejected';
  end;
  -- Something is left to collect: a price above the discount. A 100 % discount
  -- confirms the enrollment instead (« Inscrire et encaisser »).
  if gross is null or gross <= 0 or discount < 0 or discount > gross then
    raise exception 'Indiquez le prix convenu (supérieur à la remise) pour réserver sans paiement.' using errcode = '22023', hint = 'eap.reservation_price_required'; end if;
  if discount = gross then
    raise exception 'Une remise de 100 %% confirme l’inscription : utilisez « Inscrire et encaisser ».' using errcode = '22023', hint = 'eap.reservation_free'; end if;
  if due_date is null or not isfinite(due_date) then
    raise exception 'Indiquez la date d’échéance de l’acompte.' using errcode = '22023', hint = 'eap.reservation_due_required'; end if;
  if due_date < public.business_date() or due_date > public.business_date() + 366 then
    raise exception 'L’échéance doit être entre aujourd’hui et dans un an.' using errcode = '22023', hint = 'eap.reservation_due_invalid'; end if;
  -- The learner, exactly as enrolment start resolves it (crm_start_enrollment, 136).
  learner := btrim(p_data->>'learner_name');
  if p_data->>'student_choice' = 'new' then
    if l.student_id is not null then raise exception 'Invalid new learner' using errcode = '22023', hint = 'crm_enrollment.learner_already_linked'; end if;
    if p_data->>'student_id' is not null then raise exception 'Invalid new learner' using errcode = '22023', hint = 'crm_enrollment.request_invalid'; end if;
    if learner is null or length(learner) not between 2 and 120 then raise exception 'Invalid new learner' using errcode = '22023', hint = 'crm_enrollment.learner_name_invalid'; end if;
    if not isfinite(birth) then raise exception 'Invalid new learner' using errcode = '22023', hint = 'crm_enrollment.birth_date_invalid'; end if;
    if birth > public.business_date() then raise exception 'Invalid new learner' using errcode = '22023', hint = 'crm_enrollment.birth_date_future'; end if;
    perform pg_advisory_xact_lock(hashtextextended('crm:new-student:'||lower(learner), 0));
    if p_data->>'candidate_review' is distinct from crm_security.candidate_token(l.id, learner, birth) then
      raise exception 'Student candidates changed; review again' using errcode = 'PT409', hint = 'crm_enrollment.candidates_changed'; end if;
    if exists (select 1 from crm_security.student_candidates(l.id, learner, birth)) and coalesce((p_data->>'confirm_new')::boolean, false) is not true then
      raise exception 'Explicit new learner decision required' using errcode = '22023', hint = 'crm_enrollment.new_learner_confirmation_required'; end if;
    insert into public.students(full_name, date_naissance, telephone, email, parent_email, status, session_type, niveau_cefr, notes)
    values (learner, birth, crm_security.normalize_phone(coalesce(c.phone_e164, c.phone_raw)), case when c.contact_kind = 'adult_learner' then c.email_normalized end,
      case when c.contact_kind <> 'adult_learner' then c.email_normalized end, 'Prospect', session, level,
      case when c.contact_kind <> 'adult_learner' then 'Contact : '||coalesce(c.display_name, 'Non renseigné') end) returning * into s;
  elsif p_data->>'student_choice' = 'existing' then
    select * into s from public.students where id = (p_data->>'student_id')::uuid and deleted_at is null for update;
    if not found then
      if l.student_id is not null and l.student_id = (p_data->>'student_id')::uuid then
        raise exception 'Student unavailable or inconsistent' using errcode = '22023', hint = 'crm_enrollment.linked_learner_unavailable'; end if;
      if l.student_id is not null then raise exception 'Student unavailable or inconsistent' using errcode = '22023', hint = 'crm_enrollment.learner_link_mismatch'; end if;
      raise exception 'Student unavailable or inconsistent' using errcode = '22023', hint = 'crm_enrollment.learner_unavailable';
    end if;
    if l.student_id is not null and l.student_id <> s.id then
      raise exception 'Student unavailable or inconsistent' using errcode = '22023', hint = 'crm_enrollment.learner_link_mismatch'; end if;
    -- 139 (B1, OD-8): a merged file takes no reservation; the kept file does.
    if s.merged_into_student_id is not null then
      raise exception 'Ce dossier a été fusionné dans un autre : encaissez sur le dossier conservé.'
        using errcode = '22023', hint = 'eap.student_merged'; end if;
  else
    raise exception 'Explicit student choice required' using errcode = '22023', hint = 'crm_enrollment.learner_choice_required';
  end if;
  -- One commitment per learner, programme and year; never next to a live enrollment.
  -- 139 (B1): over the learner's merge set (a file merged into it keeps its own charges).
  if exists (select 1 from public.charges x where x.student_id = any(public.student_merge_set(s.id)) and x.enrollment_id is null and x.voided_at is null
      and not x.legacy and x.session_type = session and x.school_year = year) then
    raise exception 'Un engagement sans inscription existe déjà pour ce programme et cette année : encaissez sur cet engagement.'
      using errcode = '22023', hint = 'eap.unlinked_commitment_exists'; end if;
  if exists (select 1 from public.enrollments x where x.student_id = s.id and x.status not in ('Rejected','Ended')
      and coalesce(x.session_type, s.session_type) = session and crm_security.enrollment_year(x) = year) then
    raise exception 'Cet apprenant a déjà une inscription pour ce programme et cette année : encaissez sur son inscription.'
      using errcode = '22023', hint = 'eap.reservation_already_enrolled'; end if;
  -- The charge, through the financial command (capability, discount reasons,
  -- financial_requests idempotency and the charge_created event), with no
  -- payment: no receipt, no enrollment, no conversion.
  bytes := substring(sha256(convert_to('eap:reservation:'||actor::text||':'||p_request_key::text, 'UTF8')) from 1 for 16);
  bytes := set_byte(bytes, 6, (get_byte(bytes, 6) & 15) | 80);
  bytes := set_byte(bytes, 8, (get_byte(bytes, 8) & 63) | 128);
  pay_key := encode(bytes, 'hex')::uuid;
  pay := public.create_charge_payment_financial(jsonb_build_object('student_id', s.id, 'session_type', session,
    'school_year', year, 'level', level, 'gross_amount', gross, 'discount_amount', discount,
    'discount_reason_code', p_data->>'discount_reason_code', 'discount_reason', p_data->>'discount_reason',
    'due_date', due_date, 'payment_amount', 0, 'idempotency_key', pay_key));
  if (pay->>'receipt_id') is not null or (pay->>'charge_id') is null then
    raise exception 'Reservation must create a charge without payment' using errcode = 'XX000'; end if;
  insert into public.crm_charge_reservations(lead_id, charge_id, student_id, created_by, request_key)
  values (l.id, (pay->>'charge_id')::uuid, s.id, actor, p_request_key);
  -- The prospect is linked to its learner, as enrolment start does; nothing else
  -- changes on the prospect (no enrollment, no conversion, status unchanged).
  update public.crm_leads set student_id = s.id, version = version + 1, updated_at = now() where id = l.id returning * into l;
  -- One history entry for the user action (§4.7); the task events carry its key.
  ckey := 'reservation:'||l.id||':'||p_request_key;
  perform set_config('eh.crm_command_key', ckey, true);
  insert into public.crm_activities(lead_id, occurred_at, actor_id, actor_kind, event_type, source_key, body, command_key, is_primary, details)
  values (l.id, now(), actor, 'user', 'charge_reserved', ckey, 'Réservé sans paiement : '||
      to_char(gross - discount, 'FM999G999G990D00')||' MAD à encaisser avant le '||to_char(due_date, 'DD/MM/YYYY')||'.',
    ckey, true, jsonb_build_object('command', 'reserve_without_payment',
      'summary', 'Réservé sans paiement → Encaisser l’acompte '||to_char(due_date, 'DD/MM')));
  -- « Encaisser l'acompte », our step, due on the due date (a reminder: the first
  -- calling window from that date, never earlier than now). The only writer of
  -- next actions does the replacement (an enrolment action, so a kept test moves
  -- with it, §4.8); migration 137's index and deferred triggers check the result.
  due := greatest(now(), due_date::timestamp at time zone public.centre_utc_offset());
  task := crm_security.set_next_action(l, jsonb_build_object('task_type', 'enrollment_followup', 'schedule_kind', 'reminder',
    'due_at', due, 'instructions', 'Encaisser l’acompte',
    '_key', ckey||':next-action', '_kind', 'enrollment', '_replaced_reason', 'Remplacée par « Encaisser l’acompte »'),
    'enrollment', ckey);
  perform set_config('eh.crm_command_key', '', true);
  select * into ch from public.charge_balances where id = (pay->>'charge_id')::uuid;
  result := crm_security.result(l.id, ckey) || jsonb_build_object(
    'charge', jsonb_build_object('id', ch.id, 'student_id', ch.student_id, 'session_type', ch.session_type,
      'school_year', ch.school_year, 'level', ch.level, 'net_amount', ch.net_amount, 'balance', ch.balance,
      'due_date', ch.due_date, 'enrollment_id', ch.enrollment_id),
    'student', jsonb_build_object('id', s.id, 'name', s.full_name),
    'next_action_id', task, 'replayed', false);
  insert into public.crm_command_requests(actor_scope, command_name, request_key, payload_hash, result)
  values (actor::text, 'reserve_without_payment', p_request_key, digest, result);
  return result;
exception
  when deadlock_detected or unique_violation then
    raise exception 'Concurrent enrollment change; refresh and retry' using errcode = 'PT409', hint = 'crm_enrollment.concurrent_change';
  when check_violation or not_null_violation then
    raise exception 'Invalid reservation fields' using errcode = '22023', hint = 'crm_enrollment.record_rejected';
  when foreign_key_violation then
    if sqlerrm ~ '"(students|enrollments)_(session_type|niveau_cefr|age_category|level)_fkey"' then
      raise exception 'Invalid reservation fields' using errcode = '22023', hint = 'crm_enrollment.record_rejected'; end if;
    raise;
end $function$;

CREATE OR REPLACE FUNCTION public.save_receptionist_enrollment(p_student uuid, p_enrollment uuid DEFAULT NULL::uuid, p_group uuid DEFAULT NULL::uuid, p_status text DEFAULT 'Submitted'::text, p_level text DEFAULT NULL::text, p_date date DEFAULT business_date(), p_notes text DEFAULT NULL::text, p_session text DEFAULT NULL::text, p_school_year text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare s public.students%rowtype; e public.enrollments%rowtype; g public.groups%rowtype;
  result uuid; effective_session text; effective_level text; effective_year text; v_constraint text;
begin
  perform operational_security.require_receptionist();
  select * into s from public.students where id=p_student and deleted_at is null for update;
  if not found then raise exception 'Student unavailable' using errcode='23514'; end if;
  if p_enrollment is not null then
    select * into e from public.enrollments where id=p_enrollment for update;
    if not found or e.student_id is distinct from p_student then
      raise exception 'Enrollment unavailable' using errcode='23514'; end if;
  end if;
  if e.id is not null and (
    (e.session_type is not null and p_session is not null and p_session<>e.session_type) or
    (e.school_year is not null and p_school_year is not null and p_school_year<>e.school_year)) then
    raise exception 'Existing enrollment session/year is immutable' using errcode='42501'; end if;
  effective_session:=coalesce(e.session_type,p_session,s.session_type);
  effective_year:=coalesce(e.school_year,p_school_year);
  effective_level:=coalesce(p_level,e.level,case
    when operational_security.valid_session_level(effective_session,s.niveau_cefr)
    then s.niveau_cefr end);
  if effective_session = 'Legacy' or not exists (select 1 from public.programmes p
      where p.code = effective_session and (p.active or p.code = e.session_type)) or
    (effective_year is not null and effective_year !~ '^[0-9]{4}/[0-9]{4}$') then
    raise exception 'Invalid enrollment session/year' using errcode='22023'; end if;
  if operational_security.valid_session_level(effective_session,effective_level) is not true then
    raise exception 'Invalid enrollment session/level' using errcode='23514'; end if;
  if p_group is not null then
    select * into g from public.groups where id=p_group for share;
    if not found or g.session_type is distinct from effective_session then
      raise exception 'Enrollment group must match its session and level' using errcode='23514'; end if;
    effective_level:=coalesce(effective_level,g.niveau);
    if g.niveau is distinct from effective_level then
      raise exception 'Enrollment group must match its session and level' using errcode='23514'; end if;
    -- Batch H (H5): the year comes from the group when none is given, and must match it.
    effective_year:=coalesce(effective_year,academic_security.school_year_of(g.annee));
    perform academic_security.check_group_year(g.annee, effective_year);
  end if;
  if effective_year is not null and exists(select 1 from public.enrollments x where x.student_id=p_student
    and x.session_type=effective_session and x.school_year=effective_year and x.status not in ('Rejected','Ended')
    and x.id is distinct from e.id) then
    perform academic_security.duplicate(); end if;
  begin
  if e.status in ('Confirmed','Validated') then
    if p_group is null or p_status not in ('Confirmed','Validated') then
      raise exception 'Only group assignment is permitted' using errcode='42501'; end if;
    update public.enrollments set group_id=p_group,level=effective_level,
      session_type=effective_session,status='Validated'
    where id=e.id returning id into result;
  else
    -- EAP (D4): no pre-enrollment any more; an enrollment is born at the payment.
    raise exception 'La pré-inscription et l’essai n’existent plus : l’inscription se confirme à l’encaissement.'
      using errcode='42501', hint='eap.status_retired';
  end if;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'enrollments_one_active_programme_year' then perform academic_security.duplicate(); end if;
    raise;
  end;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.crm_get_marketing_cohort(p_from date, p_to date, p_cutoff_date date DEFAULT NULL::date, p_connection uuid DEFAULT NULL::uuid, p_level text DEFAULT 'campaign'::text, p_campaign text DEFAULT NULL::text, p_adset text DEFAULT NULL::text, p_ad text DEFAULT NULL::text, p_channel text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_session_type text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ declare cfg jsonb;tz text:='Africa/Casablanca';currency text;cutoff timestamptz;complete boolean:=false;last_sync timestamptz;warning boolean;suppressed text;result jsonb;begin
 perform crm_security.require_reader(true);
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to<p_from or p_to-p_from>365 or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0
 or p_level is null or p_level not in ('campaign','adset','ad','source','program') or (p_channel is not null and p_channel not in ('meta_instant_form','website','manual'))
 or (p_session_type is not null and p_session_type<>'none' and (p_session_type in ('Legacy','Online','Online One-to-One') or not exists(select 1 from public.programmes p where p.code=p_session_type))) then raise exception 'Invalid cohort request' using errcode='22023';end if;
 suppressed:=case when p_session_type is not null then 'program_filter' when p_level='program' then 'program_level' end;
 if p_connection is not null then
  select insights_settings into cfg from public.crm_integration_connections where id=p_connection and provider='meta' and insights_settings ? 'account_id';
  if not found then raise exception 'Unknown reporting account' using errcode='22023';end if;
  tz:=cfg->>'timezone';currency:=cfg->>'currency';
 end if;
 cutoff:=case when p_cutoff_date is null then clock_timestamp() else least(clock_timestamp(),((p_cutoff_date+1)::timestamp at time zone tz)-interval '1 microsecond') end;
 if not isfinite(cutoff) or cutoff<(p_from::timestamp at time zone tz) then raise exception 'Cutoff precedes cohort' using errcode='22023';end if;
 if p_connection is not null then
  select not exists(select 1 from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day')day where not exists(select 1 from public.crm_meta_sync_runs r where r.connection_id=p_connection and r.status='completed' and r.query_version='ad-daily-v1' and day::date between r.date_from and r.date_to)) into complete;
  select max(completed_at) into last_sync from public.crm_meta_sync_runs where connection_id=p_connection and status='completed' and daterange(date_from,date_to,'[]') && daterange(p_from,p_to,'[]');
 end if;
 select exists(select 1 from public.crm_meta_sync_runs r where r.connection_id=p_connection and r.status<>'completed' and daterange(r.date_from,r.date_to,'[]') && daterange(p_from,p_to,'[]') and (r.status in ('pending','running') or exists(select 1 from generate_series(greatest(r.date_from,p_from)::timestamp,least(r.date_to,p_to)::timestamp,interval '1 day')day where not exists(select 1 from public.crm_meta_sync_runs newer where newer.connection_id=r.connection_id and newer.status='completed' and newer.completed_at>r.created_at and day::date between newer.date_from and newer.date_to)))) into warning;
 with cohort as (
  select l.id,l.first_submission_id,l.conversion_activity_id,l.conversion_review_required,l.session_type,s.channel,s.source_label,a.campaign_id,a.adset_id,a.ad_id,
   a.campaign_name_snapshot,a.adset_name_snapshot,a.ad_name_snapshot,m.connection_id,
   case when s.channel='meta_instant_form' and a.provider='meta' and m.connection_id=p_connection then
     case p_level when 'campaign' then a.campaign_id when 'adset' then a.adset_id when 'ad' then a.ad_id when 'source' then case when a.campaign_id is not null then 'meta' end when 'program' then case when a.campaign_id is not null then 'meta' end end end as advertising_key,
   coalesce(s.channel='meta_instant_form' and crm_security.attribution_enrichment_eligible(a,s.channel,m.connection_id),false) as pending
  from public.crm_leads l join public.crm_submissions s on s.id=l.first_submission_id
  left join public.crm_submission_attribution a on a.submission_id=s.id left join public.crm_form_mappings m on m.id=s.form_mapping_id
  where l.merged_into_lead_id is null
   -- 140 (D6, owner decision 2026-11-26): test prospects D6 marked are left out of reports.
   and not exists(select 1 from public.report_exclusions x where x.entity='crm_leads' and x.entity_id=l.id)
   and s.occurred_at>=p_from::timestamp at time zone tz and s.occurred_at<(p_to+1)::timestamp at time zone tz and s.occurred_at<=cutoff
   and (p_channel is null or s.channel=p_channel)
   and (p_session_type is null or (p_session_type='none' and l.session_type is null) or l.session_type=p_session_type)
   and (s.channel<>'meta_instant_form' or p_connection is null or m.connection_id=p_connection or m.connection_id is null)
   and (p_campaign is null or (s.channel='meta_instant_form' and a.provider='meta' and m.connection_id=p_connection and a.campaign_id=p_campaign))
   and (p_adset is null or (s.channel='meta_instant_form' and a.provider='meta' and m.connection_id=p_connection and a.adset_id=p_adset))
   and (p_ad is null or (s.channel='meta_instant_form' and a.provider='meta' and m.connection_id=p_connection and a.ad_id=p_ad))
 ), flagged as (
  select c.*,
   case when advertising_key is not null then 'meta:'||advertising_key when pending then 'pending:'||channel else 'unknown:'||channel end as attribution_bucket,
   case p_level when 'campaign' then campaign_name_snapshot when 'adset' then adset_name_snapshot when 'ad' then ad_name_snapshot end as historical_name,
   exists(select 1 from public.crm_activities a where a.lead_id=c.id and a.event_type in ('contact_attempted','conversation_recorded','whatsapp_sent','whatsapp_conversation') and a.occurred_at<=cutoff)::int as contacted,
   exists(select 1 from public.crm_activities a where a.lead_id=c.id and a.event_type in ('conversation_recorded','whatsapp_conversation') and a.occurred_at<=cutoff)::int as reached,
   exists(select 1 from public.crm_activities a where a.lead_id=c.id and a.event_type='lead_engaged' and a.occurred_at<=cutoff)::int as engaged,
   exists(select 1 from public.crm_activities a where a.lead_id=c.id and a.event_type='lead_qualified' and a.occurred_at<=cutoff)::int as qualified,
   exists(select 1 from public.crm_activities a where a.id=c.conversion_activity_id and a.lead_id=c.id and a.event_type='lead_converted' and a.occurred_at<=cutoff)::int as converted,
   (select count(distinct a.placement_test_id) from public.crm_activities a where a.lead_id=c.id and a.event_type='placement_test_booked' and a.occurred_at<=cutoff) as tests_booked,
   (select count(distinct a.placement_test_id) from public.crm_activities a where a.lead_id=c.id and a.event_type='placement_test_attended' and a.occurred_at<=cutoff) as tests_attended,
   (select count(distinct a.placement_test_id) from public.crm_activities a where a.lead_id=c.id and a.event_type='placement_result_entered' and a.occurred_at<=cutoff) as results,
   (select coalesce(sum(r.amount_delta),0) from public.crm_revenue_entries r where r.lead_id=c.id and r.attribution_submission_id=c.first_submission_id and r.effective_at<=cutoff) as revenue
  from cohort c
 ), per_lead as (
  select f.*,(f.converted=1 and f.revenue>0)::int as converted_paid,(f.tests_booked>0)::int as booked_leads,(f.tests_attended>0)::int as attended_leads,
   case when p_level='program' then 'program:'||coalesce(f.session_type,'none') else f.attribution_bucket end as bucket,
   case when p_level='program' then f.session_type else f.advertising_key end as row_key
  from flagged f
 ), crm as (
  select bucket,max(row_key) as object_key,max(channel) as channel,count(*) as leads,sum(contacted) as contacted,sum(reached) as reached,sum(engaged) as engaged,sum(qualified) as qualified,sum(converted) as converted,sum(converted_paid) as converted_paid,
   sum(tests_booked) as tests_booked,sum(booked_leads) as booked_leads,sum(attended_leads) as attended_leads,sum(tests_attended) as tests_attended,sum(results) as results,sum(revenue) as revenue,
   count(*) filter(where conversion_review_required) as review_required,array_agg(distinct historical_name) filter(where historical_name is not null) as historical_names
  from per_lead group by bucket
 ), spend as (
  select 'meta:'||case p_level when 'campaign' then d.campaign_id when 'adset' then d.adset_id when 'ad' then d.ad_id when 'source' then 'meta' end as bucket,
   max(case p_level when 'campaign' then d.campaign_id when 'adset' then d.adset_id when 'ad' then d.ad_id when 'source' then 'meta' end) as object_key,
   sum(d.spend) as spend,sum(d.impressions) as impressions,sum(d.clicks) as clicks,sum(d.link_clicks) as link_clicks
  from public.crm_meta_daily_insights d join public.crm_meta_sync_runs r on r.id=d.sync_run_id and r.status='completed'
  where suppressed is null and d.connection_id=p_connection and d.insight_date between p_from and p_to and d.query_version='ad-daily-v1' and d.level='ad' and d.breakdown_key=''
   and (p_campaign is null or d.campaign_id=p_campaign) and (p_adset is null or d.adset_id=p_adset) and (p_ad is null or d.ad_id=p_ad)
   and (p_channel is null or p_channel='meta_instant_form') group by 1
 ), combined as (
  select coalesce(c.bucket,s.bucket) as bucket,coalesce(c.object_key,s.object_key) as object_key,
   case when coalesce(c.bucket,s.bucket) like 'program:%' then 'program' when coalesce(c.bucket,s.bucket) like 'meta:%' then 'trusted_meta' else 'unattributed' end as attribution_kind,
   case when coalesce(c.bucket,s.bucket) like 'program:%' then null else coalesce(c.channel,'meta_instant_form') end as channel,coalesce(c.leads,0) as leads,coalesce(c.contacted,0) as contacted,coalesce(c.reached,0) as reached,
   coalesce(c.engaged,0) as engaged,coalesce(c.qualified,0) as qualified,coalesce(c.converted,0) as converted,coalesce(c.converted_paid,0) as converted_paid,
   coalesce(c.tests_booked,0) as tests_booked,coalesce(c.tests_attended,0) as tests_attended,coalesce(c.booked_leads,0) as booked_leads,coalesce(c.attended_leads,0) as attended_leads,
   coalesce(c.results,0) as results,coalesce(c.revenue,0) as revenue,coalesce(c.review_required,0) as review_required,c.historical_names,
   case when coalesce(c.bucket,s.bucket) like 'meta:%' and complete and suppressed is null then coalesce(s.spend,0) end as spend,s.impressions,s.clicks,s.link_clicks
  from crm c full join spend s using(bucket)
 ), named as (
  select x.*,case when x.attribution_kind='program' then coalesce(x.object_key,'Sans programme') else coalesce(o.current_name,case when p_level='source' and x.attribution_kind='trusted_meta' then 'Meta Instant Form' end,case when x.attribution_kind='trusted_meta' then x.historical_names[1] end,case when x.attribution_kind='trusted_meta' then case p_level when 'campaign' then 'Campagne ' when 'adset' then 'Ensemble ' else 'Annonce ' end||x.object_key end,case x.channel when 'website' then 'Site web · attribution observée' when 'manual' then 'Saisie manuelle / téléphone / recommandation' else case when x.bucket like 'pending:%' then 'Meta · attribution en attente' else 'Meta · attribution inconnue' end end) end as name,
   case when x.attribution_kind='trusted_meta' then o.objective end as objective,
   case when x.attribution_kind='trusted_meta' then x.spend/nullif(x.leads,0) end as cpl,
   case when x.attribution_kind='trusted_meta' then x.spend/nullif(x.qualified,0) end as cpql,
   case when x.attribution_kind='trusted_meta' then x.spend/nullif(x.converted,0) end as cac,
   case when x.attribution_kind='trusted_meta' and currency='MAD' then x.revenue/nullif(x.spend,0) end as roas
  from combined x left join public.crm_meta_objects o on x.attribution_kind='trusted_meta' and o.connection_id=p_connection and o.object_type=p_level and o.external_id=x.object_key
 ), totals as (
  select count(*) as leads,coalesce(sum(contacted),0) as contacted,coalesce(sum(reached),0) as reached,coalesce(sum(engaged),0) as engaged,coalesce(sum(qualified),0) as qualified,coalesce(sum(converted),0) as converted,coalesce(sum(converted_paid),0) as converted_paid,
   coalesce(sum(tests_booked),0) as tests_booked,coalesce(sum(tests_attended),0) as tests_attended,coalesce(sum(booked_leads),0) as booked_leads,coalesce(sum(attended_leads),0) as attended_leads,
   coalesce(sum(results),0) as results,coalesce(sum(revenue),0) as revenue,
   count(*) filter(where attribution_bucket not like 'meta:%') as unattributed_leads,
   count(*) filter(where attribution_bucket like 'pending:%') as pending_leads,
   count(*) filter(where attribution_bucket like 'meta:%') as attributed_leads,coalesce(sum(contacted) filter(where attribution_bucket like 'meta:%'),0) as attributed_contacted,
   coalesce(sum(qualified) filter(where attribution_bucket like 'meta:%'),0) as attributed_qualified,
   coalesce(sum(converted) filter(where attribution_bucket like 'meta:%'),0) as attributed_converted,coalesce(sum(revenue) filter(where attribution_bucket like 'meta:%'),0) as attributed_revenue,
   case when complete and suppressed is null and (p_channel is null or p_channel='meta_instant_form') then (select coalesce(sum(n.spend),0) from named n) end as spend
  from per_lead
 ) select jsonb_build_object('mode','acquisition_cohort','acquisition_from',p_from,'acquisition_to',p_to,'outcome_cutoff',cutoff,'timezone',tz,'spend_currency',currency,'revenue_currency','MAD','currency_mismatch',currency is not null and currency<>'MAD',
  'spend_complete',complete,'spend_suppressed_reason',suppressed,'session_type',p_session_type,'last_synced_at',last_sync,'sync_warning',warning,'live_sync_enabled',coalesce(cfg->>'mode'='live' and coalesce((cfg->>'enabled')::boolean,false),false),'reach',null,
  'summary',(select to_jsonb(t)||jsonb_build_object('cpl',spend/nullif(attributed_leads,0),'cpql',spend/nullif(attributed_qualified,0),'cac',spend/nullif(attributed_converted,0),'roas',case when currency='MAD' then attributed_revenue/nullif(spend,0) end) from totals t),
  'total',(select count(*) from named),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by page.spend desc nulls last,page.name,page.bucket) from (select bucket,object_key,attribution_kind,channel,name,objective,historical_names,spend,leads,contacted,reached,engaged,qualified,tests_booked,tests_attended,booked_leads,attended_leads,results,converted,converted_paid,review_required,revenue,cpl,cpql,cac,roas,impressions,clicks,link_clicks from named order by spend desc nulls last,name,bucket limit p_limit offset p_offset)page),'[]')) into result;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION academic_security.course_dates_required(p_session text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select coalesce((select p.dates_required from public.programmes p where p.code = p_session), false)
$function$;

CREATE OR REPLACE FUNCTION academic_security.year_close_rows(p_school_year text)
 RETURNS TABLE(enrollment_id uuid, student_id uuid, session_type text, group_id uuid, outcome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  with courses as (
    select g.id, g.session_type, g.niveau, academic_security.school_year_of(g.annee) as yr,
      case when online_security.is_online_type(g.session_type)
        then coalesce(c.capacity, case when g.session_type = 'Online One-to-One' then 1 end) else g.capacite_max end as capacity,
      case when online_security.is_online_type(g.session_type)
        then coalesce(c.status = 'closed' or c.term_end <= public.business_date(), false)
        else coalesce(g.closed_at is not null or g.date_fin <= public.business_date(), false) end as ended,
      case when online_security.is_online_type(g.session_type)
        then coalesce(c.status <> 'closed' and c.term_end > public.business_date(), false)
        else coalesce(g.closed_at is null and g.date_fin > public.business_date(), false) end as ends_later
    from public.groups g left join public.online_courses c on c.group_id = g.id
  )
  select e.id, e.student_id, e.session_type, e.group_id,
    case
      when e.group_id is not null then
        case when coalesce((select k.ends_later from courses k where k.id = e.group_id), false) then 'kept_later' else 'end' end
      when e.status = 'Confirmed' and (academic_security.course_dates_required(e.session_type) or e.session_type in ('Online', 'Online One-to-One'))
        and (not exists (select 1 from courses k where k.session_type = e.session_type and k.yr = e.school_year
              and (e.level is null or e.level = k.niveau) and academic_security.course_of_one_allows(k.id, k.capacity, e.student_id))
          or exists (select 1 from courses k where k.session_type = e.session_type and k.yr = e.school_year
              and (e.level is null or e.level = k.niveau) and academic_security.course_of_one_allows(k.id, k.capacity, e.student_id)
              and not k.ended)) then 'kept_waiting'
      else 'end'
    end
  from public.enrollments e
  where e.school_year = p_school_year and e.status in ('Submitted','Under Review','Confirmed','Validated','Trial')
$function$;

CREATE OR REPLACE FUNCTION academic_security.guard_course_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare v_command boolean := current_setting('eh.course_command', true) = 'on';
begin
  -- The closed mark changes only inside « Clôturer le cours », « Rouvrir le cours » and
  -- « Clôturer l'année », for every role and every direct write.
  if (tg_op = 'INSERT' and (new.closed_at is not null or new.closed_by is not null) and not v_command)
     or (tg_op = 'UPDATE' and (new.closed_at is distinct from old.closed_at or new.closed_by is distinct from old.closed_by)
       and not v_command) then
    raise exception 'Utilisez « Clôturer le cours » ou « Rouvrir le cours ».' using errcode = '42501', hint = 'course.mark_protected';
  end if;
  -- A closed course keeps its dates, year, programme, level and capacity until it is reopened.
  if tg_op = 'UPDATE' and old.closed_at is not null and new.closed_at is not null
     and (new.date_debut is distinct from old.date_debut or new.date_fin is distinct from old.date_fin
       or new.annee is distinct from old.annee or new.session_type is distinct from old.session_type
       or new.niveau is distinct from old.niveau or new.capacite_max is distinct from old.capacite_max) then
    raise exception 'Ce cours est clôturé. Rouvrez le cours pour le modifier.' using errcode = '23514', hint = 'course.closed';
  end if;
  -- Online courses keep their term on the online course page (Q9).
  if online_security.is_online_type(new.session_type) and (new.date_debut is not null or new.date_fin is not null) then
    raise exception 'Les dates d’un cours en ligne se modifient sur sa page Cours en ligne.'
      using errcode = '23514', hint = 'course.online_dates';
  end if;
  -- Q1 = A: a short-programme group gets both dates on creation, on a change into one of
  -- these programmes and on any date change, so they are never cleared.
  if academic_security.course_dates_required(new.session_type) and (tg_op = 'INSERT'
      or new.session_type is distinct from old.session_type or new.date_debut is distinct from old.date_debut
      or new.date_fin is distinct from old.date_fin)
     and (new.date_debut is null or new.date_fin is null) then
    raise exception 'Renseignez les dates du cours : date de début et date de fin.'
      using errcode = '23514', hint = 'course.dates_required';
  end if;
  -- Q4 = A: a One-to-One course has capacity 1.
  if coalesce((select p.individual from public.programmes p where p.code = new.session_type), false) and (tg_op = 'INSERT' or new.session_type is distinct from old.session_type
      or new.capacite_max is distinct from old.capacite_max) and new.capacite_max is distinct from 1 then
    raise exception 'Un cours individuel (%) a une capacité de 1.', new.session_type using errcode = '23514', hint = 'course.one_to_one_capacity';
  end if;
  -- Q6: moving an end date (for example to stop a course early) is traceable.
  if tg_op = 'UPDATE' and (new.date_debut is distinct from old.date_debut or new.date_fin is distinct from old.date_fin) then
    perform academic_security.log('group_dates_changed', null, null, new.id, jsonb_build_object(
      'before', jsonb_build_object('date_debut', old.date_debut, 'date_fin', old.date_fin),
      'after', jsonb_build_object('date_debut', new.date_debut, 'date_fin', new.date_fin)));
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION academic_security.main_group_for(p_student uuid, p_current uuid, p_session text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select coalesce(
    (select e.group_id from public.enrollments e where e.student_id = p_student and e.group_id = p_current
       and e.status in ('Validated','Trial') limit 1),
    (select e.group_id from public.enrollments e join public.groups g on g.id = e.group_id
      where e.student_id = p_student and e.status in ('Validated','Trial')
      order by (g.session_type is not distinct from p_session) desc, (g.session_type = public.centre_default_programme()) desc,
        (e.status = 'Validated') desc, e.created_at, e.id
      limit 1))
$function$;

CREATE OR REPLACE FUNCTION public.save_receptionist_student(p_student uuid, p_expected_updated_at timestamp with time zone, p_changes jsonb)
 RETURNS TABLE(id uuid, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ declare s public.students%rowtype; begin
  perform operational_security.require_receptionist();
  -- 141 (§6.4): the category is checked against the programme and level, as for any staff write.
  perform set_config('eh.student_rules', 'on', true);
  if p_student is null then raise exception 'Stable student id required' using errcode='22023'; end if;
  if p_expected_updated_at is null then
    perform operational_security.assert_keys(p_changes,array['full_name','date_naissance','telephone','email',
      'parent_email','age_category','notes','session_type','niveau_cefr','referral_source','photo_url','origin_code']);
    if nullif(btrim(p_changes->>'full_name'),'') is null then raise exception 'Name required' using errcode='22023'; end if;
    if operational_security.valid_session_level(coalesce(p_changes->>'session_type',public.centre_default_programme()),
      p_changes->>'niveau_cefr') is not true then
      raise exception 'Invalid session/level' using errcode='22023'; end if;
    if p_changes ? 'photo_url' and p_changes->>'photo_url' is not null and
      storage_security.is_asset_reference(p_changes->>'photo_url') is not true then
      raise exception 'Registry photo required' using errcode='42501'; end if;
    -- 140 (§5.4): « Comment avez-vous connu le centre ? » is the origin list.
    if nullif(p_changes->>'origin_code','') is not null and not crm_security.origin_selectable(p_changes->>'origin_code') then
      raise exception 'Origine inconnue.' using errcode='22023', hint='catalogue.origin_unknown'; end if;
    insert into public.students(id,full_name,date_naissance,telephone,email,parent_email,age_category,
      notes,session_type,niveau_cefr,referral_source,photo_url,status,origin_code)
    values(p_student,p_changes->>'full_name',(p_changes->>'date_naissance')::date,p_changes->>'telephone',
      p_changes->>'email',p_changes->>'parent_email',p_changes->>'age_category',p_changes->>'notes',
      coalesce(p_changes->>'session_type',public.centre_default_programme()),p_changes->>'niveau_cefr',p_changes->>'referral_source',
      p_changes->>'photo_url','Prospect',nullif(p_changes->>'origin_code','')) on conflict on constraint students_pkey do nothing
    returning students.id,students.updated_at into id,updated_at;
    if id is null then
      select * into s from public.students where students.id=p_student for update;
      if s.deleted_at is not null or s.status is distinct from 'Prospect' or
        s.full_name is distinct from p_changes->>'full_name' or
        s.date_naissance is distinct from (p_changes->>'date_naissance')::date or
        s.telephone is distinct from public.require_phone(p_changes->>'telephone') or
        s.email is distinct from p_changes->>'email' or s.parent_email is distinct from p_changes->>'parent_email' or
        s.age_category is distinct from p_changes->>'age_category' or s.notes is distinct from p_changes->>'notes' or
        s.session_type is distinct from coalesce(p_changes->>'session_type',public.centre_default_programme()) or
        s.niveau_cefr is distinct from p_changes->>'niveau_cefr' or
        s.referral_source is distinct from p_changes->>'referral_source' or
        s.origin_code is distinct from nullif(p_changes->>'origin_code','') or
        s.photo_url is distinct from p_changes->>'photo_url' then
        raise exception 'Student create identity conflict' using errcode='23505'; end if;
      id:=s.id; updated_at:=s.updated_at;
    end if;
  else
    -- RPW-r2 items 2 and 3: programme, level and source (the admin rule: guard_student_membership
    -- refuses a programme or level change while the learner is in a group) and the two e-mails
    -- (refused while an active or pending family link uses the old address; every change logged).
    perform operational_security.assert_keys(p_changes,array['full_name','date_naissance','telephone',
      'age_category','notes','photo_url','session_type','niveau_cefr','referral_source','email','parent_email','origin_code']);
    if p_changes='{}'::jsonb then raise exception 'No changes' using errcode='22023'; end if;
    select * into s from public.students where students.id=p_student and deleted_at is null for update;
    if not found or s.updated_at is distinct from p_expected_updated_at then
      raise exception 'Student unavailable or stale' using errcode='PT409'; end if;
    if (p_changes ? 'session_type' or p_changes ? 'niveau_cefr') and operational_security.valid_session_level(
        case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),public.centre_default_programme()) else s.session_type end,
        case when p_changes ? 'niveau_cefr' then nullif(p_changes->>'niveau_cefr','') else s.niveau_cefr end) is not true then
      raise exception 'Programme ou niveau invalide.' using errcode='22023', hint='rpw.level_invalid'; end if;
    if p_changes ? 'email' and nullif(btrim(p_changes->>'email'),'') is distinct from s.email
       and operational_security.family_link_holds(s.id, 'self', s.email) then
      raise exception 'Un compte famille utilise cet e-mail : la direction le modifie.' using errcode='42501', hint='rpw.family_email_locked'; end if;
    if p_changes ? 'parent_email' and nullif(btrim(p_changes->>'parent_email'),'') is distinct from s.parent_email
       and operational_security.family_link_holds(s.id, 'parent', s.parent_email) then
      raise exception 'Un compte famille utilise cet e-mail : la direction le modifie.' using errcode='42501', hint='rpw.family_email_locked'; end if;
    if p_changes ? 'photo_url' and p_changes->>'photo_url' is not null and
      storage_security.is_asset_reference(p_changes->>'photo_url') is not true then
      raise exception 'Registry photo required' using errcode='42501'; end if;
    if nullif(p_changes->>'origin_code','') is distinct from s.origin_code and nullif(p_changes->>'origin_code','') is not null
       and not crm_security.origin_selectable(p_changes->>'origin_code') then
      raise exception 'Origine inconnue.' using errcode='22023', hint='catalogue.origin_unknown'; end if;
    update public.students set
      full_name=case when p_changes ? 'full_name' then p_changes->>'full_name' else s.full_name end,
      date_naissance=case when p_changes ? 'date_naissance' then (p_changes->>'date_naissance')::date else s.date_naissance end,
      telephone=case when p_changes ? 'telephone' then p_changes->>'telephone' else s.telephone end,
      age_category=case when p_changes ? 'age_category' then p_changes->>'age_category' else s.age_category end,
      notes=case when p_changes ? 'notes' then p_changes->>'notes' else s.notes end,
      photo_url=case when p_changes ? 'photo_url' then p_changes->>'photo_url' else s.photo_url end,
      session_type=case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),public.centre_default_programme()) else s.session_type end,
      niveau_cefr=case when p_changes ? 'niveau_cefr' then nullif(p_changes->>'niveau_cefr','') else s.niveau_cefr end,
      referral_source=case when p_changes ? 'referral_source' then nullif(p_changes->>'referral_source','') else s.referral_source end,
      origin_code=case when p_changes ? 'origin_code' then nullif(p_changes->>'origin_code','') else s.origin_code end,
      email=case when p_changes ? 'email' then nullif(btrim(p_changes->>'email'),'') else s.email end,
      parent_email=case when p_changes ? 'parent_email' then nullif(btrim(p_changes->>'parent_email'),'') else s.parent_email end
    where students.id=p_student returning students.id,students.updated_at into id,updated_at;
  end if;
  -- 141: the check is for this command only.
  perform set_config('eh.student_rules', '', true);
  return next;
end $function$;

CREATE OR REPLACE FUNCTION public.save_receptionist_group(p_group uuid, p_expected_updated_at timestamp with time zone, p_changes jsonb)
 RETURNS TABLE(id uuid, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ declare g public.groups%rowtype;
  v_teacher uuid; v_session text; v_level text; v_days smallint[]; begin
  perform operational_security.require_receptionist();
  if p_group is null then raise exception 'Stable group id required' using errcode='22023'; end if;
  perform operational_security.assert_keys(p_changes,array['name','langue','session_type','niveau','teacher_id',
    'salle','jours','horaire','capacite_max','terme','annee','categorie','date_debut','date_fin','class_days']);
  v_teacher:=nullif(p_changes->>'teacher_id','')::uuid;
  v_days:=academic_security.class_days_from(p_changes->'class_days');
  if p_changes ? 'teacher_id' and v_teacher is not null and not exists(
    select 1 from public.teachers t where t.id=v_teacher and t.deleted_at is null) then
    raise exception 'Teacher unavailable' using errcode='23514'; end if;
  if p_expected_updated_at is null then
    if nullif(btrim(p_changes->>'name'),'') is null or p_changes->>'niveau' is null then
      raise exception 'Group name and level required' using errcode='22023'; end if;
    -- 141 (OD-9 A, NF-16): an online group is created by the direction with its course.
    if coalesce(p_changes->>'session_type',public.centre_default_programme()) in ('Online','Online One-to-One') then
      raise exception 'Un groupe en ligne est créé par la direction.' using errcode='42501', hint='group.online_management_only'; end if;
    if operational_security.valid_session_level(coalesce(p_changes->>'session_type',public.centre_default_programme()),
      p_changes->>'niveau') is not true then
      raise exception 'Invalid group session/level' using errcode='22023'; end if;
    insert into public.groups(id,name,langue,session_type,niveau,teacher_id,salle,jours,horaire,
      capacite_max,terme,annee,categorie,date_debut,date_fin,class_days)
    values(p_group,p_changes->>'name',coalesce(p_changes->>'langue','Anglais'),
      coalesce(p_changes->>'session_type',public.centre_default_programme()),p_changes->>'niveau',v_teacher,
      p_changes->>'salle',p_changes->>'jours',p_changes->>'horaire',
      coalesce((p_changes->>'capacite_max')::integer,12),p_changes->>'terme',
      p_changes->>'annee',p_changes->>'categorie',
      nullif(p_changes->>'date_debut','')::date,nullif(p_changes->>'date_fin','')::date,v_days) on conflict on constraint groups_pkey do nothing
    returning groups.id,groups.updated_at into id,updated_at;
    if id is null then
      select * into g from public.groups where groups.id=p_group for update;
      if g.name is distinct from p_changes->>'name' or
        g.langue is distinct from coalesce(p_changes->>'langue','Anglais') or
        g.session_type is distinct from coalesce(p_changes->>'session_type',public.centre_default_programme()) or
        g.niveau is distinct from p_changes->>'niveau' or g.teacher_id is distinct from v_teacher or
        g.salle is distinct from p_changes->>'salle' or g.jours is distinct from p_changes->>'jours' or
        g.horaire is distinct from p_changes->>'horaire' or
        g.capacite_max is distinct from coalesce((p_changes->>'capacite_max')::integer,12) or
        g.terme is distinct from p_changes->>'terme' or g.annee is distinct from coalesce(nullif(btrim(p_changes->>'annee'),''),g.annee) or
        g.categorie is distinct from p_changes->>'categorie' or
        g.date_debut is distinct from nullif(p_changes->>'date_debut','')::date or
        g.date_fin is distinct from nullif(p_changes->>'date_fin','')::date or
        g.class_days is distinct from v_days then
        raise exception 'Group create identity conflict' using errcode='23505'; end if;
      id:=g.id; updated_at:=g.updated_at;
    end if;
  else
    if p_changes='{}'::jsonb then raise exception 'No changes' using errcode='22023'; end if;
    select * into g from public.groups where groups.id=p_group for update;
    if not found or g.updated_at is distinct from p_expected_updated_at then
      raise exception 'Group unavailable or stale' using errcode='PT409'; end if;
    v_session:=case when p_changes ? 'session_type' then p_changes->>'session_type' else g.session_type end;
    v_level:=case when p_changes ? 'niveau' then p_changes->>'niveau' else g.niveau end;
    -- 141 (OD-9 A, NF-16): a group never becomes online through the reception command.
    if v_session in ('Online','Online One-to-One') and v_session is distinct from g.session_type then
      raise exception 'Un groupe en ligne est créé par la direction.' using errcode='42501', hint='group.online_management_only'; end if;
    if (v_session is distinct from g.session_type or v_level is distinct from g.niveau) and
      operational_security.valid_session_level(v_session,v_level) is not true then
      raise exception 'Invalid group session/level' using errcode='22023'; end if;
    if (v_session is distinct from g.session_type or v_level is distinct from g.niveau) and (
      exists(select 1 from public.enrollments e where e.group_id=p_group)
      or exists(select 1 from public.students s where s.groupe_id=p_group and s.deleted_at is null)) then
      raise exception 'Reassign learners before changing group session or level' using errcode='23514'; end if;
    update public.groups set
      name=case when p_changes ? 'name' then p_changes->>'name' else g.name end,
      langue=case when p_changes ? 'langue' then p_changes->>'langue' else g.langue end,
      session_type=v_session,niveau=v_level,
      teacher_id=case when p_changes ? 'teacher_id' then v_teacher else g.teacher_id end,
      salle=case when p_changes ? 'salle' then p_changes->>'salle' else g.salle end,
      jours=case when p_changes ? 'jours' then p_changes->>'jours' else g.jours end,
      horaire=case when p_changes ? 'horaire' then p_changes->>'horaire' else g.horaire end,
      capacite_max=case when p_changes ? 'capacite_max' then (p_changes->>'capacite_max')::integer else g.capacite_max end,
      terme=case when p_changes ? 'terme' then p_changes->>'terme' else g.terme end,
      annee=case when p_changes ? 'annee' then p_changes->>'annee' else g.annee end,
      categorie=case when p_changes ? 'categorie' then p_changes->>'categorie' else g.categorie end,
      date_debut=case when p_changes ? 'date_debut' then nullif(p_changes->>'date_debut','')::date else g.date_debut end,
      date_fin=case when p_changes ? 'date_fin' then nullif(p_changes->>'date_fin','')::date else g.date_fin end,
      class_days=case when p_changes ? 'class_days' then v_days else g.class_days end
    where groups.id=p_group returning groups.id,groups.updated_at into id,updated_at;
  end if;
  return next;
end $function$;

CREATE OR REPLACE FUNCTION academic_security.category_ages(category text)
 RETURNS int4range
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select int4range(b.min_age, b.max_age, '[]') from public.age_bands b where b.code = category
$function$;

CREATE OR REPLACE FUNCTION academic_security.student_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare today date := (now() at time zone public.centre_utc_offset())::date; fits int4range; cat int4range;
begin
  if new.date_naissance is not null and (tg_op = 'INSERT' or new.date_naissance is distinct from old.date_naissance) then
    if new.date_naissance > today then
      raise exception 'La date de naissance ne peut pas être dans le futur.' using errcode = '22023', hint = 'student.birth_date_future';
    end if;
    if new.date_naissance > (today - interval '1 year')::date then
      raise exception 'La date de naissance doit remonter à au moins un an.' using errcode = '22023', hint = 'student.birth_date_too_recent';
    end if;
  end if;
  if (current_user = 'authenticated' or current_setting('eh.student_rules', true) = 'on')
     and new.age_category is not null and new.session_type is not null
     and (tg_op = 'INSERT' or (new.age_category, new.session_type, new.niveau_cefr)
          is distinct from (old.age_category, old.session_type, old.niveau_cefr)) then
    select int4range(b.min_age, b.max_age, '[]') into cat from public.age_bands b where b.code = new.age_category;
    select int4range(min(coalesce(pl.min_age, 0)), max(coalesce(pl.max_age, 120)), '[]') into fits
    from public.programme_levels pl
    where pl.programme_code = new.session_type and (new.niveau_cefr is null or pl.level = new.niveau_cefr);
    if cat is not null and fits is not null and not (cat && fits) then
      raise exception 'La catégorie d’âge ne correspond pas au programme ou au niveau.' using errcode = '22023', hint = 'student.category_level';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION portal_security.check_family_selection(p_email text, p_role text, p_student_ids uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare v_matches uuid[] := portal_security.check_family_address(p_email, p_role); v_selected uuid[];
begin
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_selected from unnest(p_student_ids) x where x is not null;
  if cardinality(v_selected) = 0 then
    perform portal_security.fail('no_learner', '22023', 'Choisissez au moins un apprenant.');
  end if;
  if not v_selected <@ v_matches then
    perform portal_security.fail('not_matched', '22023', 'Un apprenant choisi ne porte pas cette adresse.');
  end if;
  if p_role = 'student' and exists (select 1 from public.students s join public.age_bands b on b.code = s.age_category
      where s.id = any(v_selected) and b.is_child) then
    perform portal_security.fail('young_learner_self', '42501', (select format('Un enfant (%s–%s ans) n’a pas de compte apprenant : invitez le parent.',
      b.min_age, b.max_age) from public.students s join public.age_bands b on b.code = s.age_category
      where s.id = any(v_selected) and b.is_child order by b.sort_order, b.code limit 1));
  end if;
  return v_selected;
end $function$;

-- catalogue_save_programme (140), extended (plan « Changing the lists »). « Proposé aux prospects »
-- is still changed alone, exactly as before (same keys, refusals and answer); the other
-- properties are a second kind of change: name, order, offered or retired, default, and the public
-- and the two rules while the programme is unused (D6). The history line refuses everything; the
-- online lines accept only « proposé aux prospects »; the free line « Autre » accepts its name,
-- order, offered or retired. One activity_log row per change.
CREATE OR REPLACE FUNCTION public.catalogue_save_programme(p_code text, p_expected_version bigint, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare p public.programmes%rowtype; nxt public.programmes%rowtype; v_label text; k text;
  v_changed text[] := '{}'::text[]; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb; v_previous_default text;
  c_types constant jsonb := '{"label":"string","sort_order":"number","active":"boolean","is_default":"boolean",
    "audience":"string","dates_required":"boolean","individual":"boolean","crm_selectable":"boolean"}';
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb
     or (p_changes ? 'crm_selectable' and p_changes - 'crm_selectable' <> '{}'::jsonb)
     or exists (select 1 from jsonb_each(p_changes) x where jsonb_typeof(x.value) is distinct from c_types->>x.key) then
    raise exception 'Changement non pris en charge.' using errcode = '22023', hint = 'catalogue.unsupported_change'; end if;
  select * into p from public.programmes where code = p_code for update;
  if not found then raise exception 'Programme inconnu.' using errcode = '22023', hint = 'catalogue.programme_unknown'; end if;
  if p.version is distinct from p_expected_version then
    raise exception 'Le programme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.programme_stale'; end if;
  if p.system_line = 'history' or (p.system_line = 'online' and not p_changes ? 'crm_selectable')
     or (p.system_line = 'free' and p_changes ?| array['is_default','audience','dates_required','individual']) then
    raise exception 'Cette ligne du système ne se modifie pas ainsi.' using errcode = '22023', hint = 'catalogue.system_line'; end if;
  if p_changes ? 'crm_selectable' then
    if p.crm_selectable = (p_changes->>'crm_selectable')::boolean then
      raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
    update public.programmes set crm_selectable = (p_changes->>'crm_selectable')::boolean, version = version + 1,
      updated_at = now(), updated_by = auth.uid() where code = p_code returning * into p;
    perform lists_security.log('UPDATE', 'programmes', array['crm_selectable'],
      jsonb_build_object('code', p.code, 'crm_selectable', not p.crm_selectable), jsonb_build_object('code', p.code, 'crm_selectable', p.crm_selectable));
    return jsonb_build_object('code', p.code, 'crm_selectable', p.crm_selectable, 'version', p.version);
  end if;
  nxt := p;
  if p_changes ? 'label' then
    v_label := btrim(p_changes->>'label');
    if not lists_security.name_ok(v_label, 80) then
      raise exception 'Nom invalide : 1 à 80 caractères, imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
    if exists (select 1 from public.programmes o where o.code <> p.code
               and (lists_security.fold(o.code) = lists_security.fold(v_label) or lists_security.fold(o.label_fr) = lists_security.fold(v_label))) then
      raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
    nxt.label_fr := v_label;
  end if;
  if p_changes ? 'sort_order' then
    if (p_changes->>'sort_order') !~ '^[0-9]{1,6}$' then
      raise exception 'Ordre invalide.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
    nxt.sort_order := (p_changes->>'sort_order')::integer;
  end if;
  if p_changes ? 'active' then nxt.active := (p_changes->>'active')::boolean; end if;
  if p_changes ? 'is_default' then
    if not (p_changes->>'is_default')::boolean then
      raise exception 'Choisissez un autre programme par défaut.' using errcode = '22023', hint = 'catalogue.default_required'; end if;
    nxt.is_default := true;
  end if;
  if p_changes ? 'audience' then
    if p_changes->>'audience' not in ('enfants','ados','adultes','tous') then
      raise exception 'Public invalide.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
    nxt.audience := p_changes->>'audience';
  end if;
  if p_changes ? 'dates_required' then nxt.dates_required := (p_changes->>'dates_required')::boolean; end if;
  if p_changes ? 'individual' then nxt.individual := (p_changes->>'individual')::boolean; end if;
  if p.is_default and not nxt.active then
    raise exception 'Le programme par défaut ne se retire pas : choisissez d’abord un autre programme par défaut.'
      using errcode = '22023', hint = 'catalogue.default_retire'; end if;
  if nxt.is_default and not p.is_default and not (nxt.active and nxt.enrollable and nxt.system_line is null) then
    raise exception 'Le programme par défaut doit être proposé et ouvert aux inscriptions.' using errcode = '22023', hint = 'catalogue.default_invalid'; end if;
  if (nxt.audience, nxt.dates_required, nxt.individual) is distinct from (p.audience, p.dates_required, p.individual)
     and lists_security.programme_usage(p.code) <> '{}'::jsonb then
    raise exception 'Ce programme est utilisé : son public et ses règles ne changent plus. Créez un autre programme.'
      using errcode = '22023', hint = 'catalogue.rules_locked'; end if;
  foreach k in array array['label_fr','sort_order','active','is_default','audience','dates_required','individual'] loop
    if to_jsonb(p)->k is distinct from to_jsonb(nxt)->k then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(p)->k);
      v_new := v_new || jsonb_build_object(k, to_jsonb(nxt)->k);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
  if nxt.is_default and not p.is_default then
    update public.programmes set is_default = false, version = version + 1, updated_at = now(), updated_by = auth.uid()
      where is_default and code <> p.code returning code into v_previous_default;
  end if;
  update public.programmes set label_fr = nxt.label_fr, sort_order = nxt.sort_order, active = nxt.active, is_default = nxt.is_default,
      audience = nxt.audience, dates_required = nxt.dates_required, individual = nxt.individual,
      version = version + 1, updated_at = now(), updated_by = auth.uid()
    where code = p_code returning * into nxt;
  perform lists_security.log('UPDATE', 'programmes', v_changed, v_old || jsonb_build_object('code', p.code),
    v_new || jsonb_build_object('code', p.code) || case when v_previous_default is not null
      then jsonb_build_object('previous_default', v_previous_default) else '{}'::jsonb end);
  return jsonb_build_object('code', nxt.code, 'label', nxt.label_fr, 'sort_order', nxt.sort_order, 'active', nxt.active,
    'is_default', nxt.is_default, 'audience', nxt.audience, 'dates_required', nxt.dates_required, 'individual', nxt.individual,
    'crm_selectable', nxt.crm_selectable, 'version', nxt.version);
end $function$;

-- ── 9. Reading the lists ─────────────────────────────────────────────────────
-- Every signed-in person with a real profile (pending and no profile refused) and the service role
-- (the receipt e-mail function). No price: get_catalogue() stays the staff's read for prices.
create function public.get_centre_lists()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
declare v_role text := public.get_my_role();
begin
  if coalesce(auth.role(), '') <> 'service_role' and (v_role is null or v_role = 'pending') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'programmes', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'label', p.label_fr, 'audience', p.audience,
        'crm_selectable', p.crm_selectable, 'enrollable', p.enrollable, 'active', p.active, 'sort_order', p.sort_order,
        'dates_required', p.dates_required, 'individual', p.individual, 'is_default', p.is_default, 'system_line', p.system_line,
        'version', p.version,
        'levels', (select coalesce(jsonb_agg(jsonb_build_object('level', l.level, 'active', l.active, 'min_age', l.min_age,
            'max_age', l.max_age, 'sort_order', l.sort_order, 'version', l.version) order by l.sort_order, l.level), '[]'::jsonb)
          from public.programme_levels l where l.programme_code = p.code))
      order by p.sort_order, p.code), '[]'::jsonb) from public.programmes p),
    'history_levels', (select coalesce(jsonb_agg(l.name order by l.name), '[]'::jsonb) from public.levels l where l.history),
    'age_bands', (select coalesce(jsonb_agg(jsonb_build_object('code', b.code, 'label', b.label_fr, 'min_age', b.min_age,
        'max_age', b.max_age, 'is_child', b.is_child, 'active', b.active, 'sort_order', b.sort_order, 'version', b.version)
      order by b.sort_order, b.code), '[]'::jsonb) from public.age_bands b),
    'terms', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'active', t.active, 'is_current', t.is_current,
        'sort_order', t.sort_order, 'version', t.version) order by t.sort_order, t.name), '[]'::jsonb) from public.terms t));
end $$;

-- What uses each item (director, for the cards): counts by kind, no names. Items never used are absent.
create function public.get_centre_list_usage()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
begin
  perform lists_security.require_director();
  return jsonb_build_object(
    'programmes', (select coalesce(jsonb_object_agg(k, u), '{}'::jsonb) from (select k, jsonb_object_agg(kind, n) u from (
        select session_type k, 'students' kind, count(*) n from public.students group by 1
        union all select session_type, 'groups', count(*) from public.groups group by 1
        union all select session_type, 'enrollments', count(*) from public.enrollments where session_type is not null group by 1
        union all select session_type, 'prospects', count(*) from public.crm_leads where session_type is not null group by 1
        union all select session_type, 'charges', count(*) from public.charges group by 1
        union all select session_type, 'receipts', count(*) from public.receipts where session_type is not null group by 1
        union all select default_session_type, 'form_mappings', count(*) from public.crm_form_mappings where default_session_type is not null group by 1
        union all select programme_code, 'prices', count(*) from public.programme_prices group by 1) a group by k) b),
    'levels', (select coalesce(jsonb_object_agg(k, u), '{}'::jsonb) from (select k, jsonb_object_agg(kind, n) u from (
        select niveau_cefr k, 'students' kind, count(*) n from public.students where niveau_cefr is not null group by 1
        union all select niveau, 'groups', count(*) from public.groups where niveau is not null group by 1
        union all select level, 'enrollments', count(*) from public.enrollments where level is not null group by 1
        union all select level, 'charges', count(*) from public.charges where level is not null group by 1
        union all select niveau, 'receipts', count(*) from public.receipts where niveau is not null group by 1
        union all select x, 'assessments', count(*) from public.assessments a cross join lateral (select distinct x from unnest(array[a.niveau_actuel, a.niveau_cible]) x) y where x is not null group by 1
        union all select niveau_recommande, 'placement_tests', count(*) from public.placement_tests where niveau_recommande is not null group by 1
        union all select niveau, 'portfolios', count(*) from public.portfolios where niveau is not null group by 1
        union all select niveau_complete, 'certificates', count(*) from public.certificates where niveau_complete is not null group by 1
        union all select x, 'teachers', count(*) from public.teachers t cross join lateral (select distinct x from unnest(t.niveaux_autorises) x) y where x is not null group by 1) a group by k) b),
    'programme_levels', (select coalesce(jsonb_object_agg(k, u), '{}'::jsonb) from (select k, jsonb_object_agg(kind, n) u from (
        select session_type || ' · ' || niveau_cefr k, 'students' kind, count(*) n from public.students where niveau_cefr is not null group by 1
        union all select session_type || ' · ' || niveau, 'groups', count(*) from public.groups where niveau is not null group by 1
        union all select session_type || ' · ' || level, 'enrollments', count(*) from public.enrollments where level is not null and session_type is not null group by 1
        union all select session_type || ' · ' || level, 'charges', count(*) from public.charges where level is not null group by 1) a group by k) b),
    'age_bands', (select coalesce(jsonb_object_agg(age_category, jsonb_build_object('students', n)), '{}'::jsonb)
      from (select age_category, count(*) n from public.students where age_category is not null group by 1) a),
    'terms', (select coalesce(jsonb_object_agg(k, u), '{}'::jsonb) from (select k, jsonb_object_agg(kind, n) u from (
        select terme k, 'groups' kind, count(*) n from public.groups where terme is not null group by 1
        union all select terme, 'portfolios', count(*) from public.portfolios where terme is not null group by 1) a group by k) b));
end $$;

-- ── 10. The director's commands ─────────────────────────────────────────────
-- Common shape: director only; known keys of the right JSON type only (22023
-- catalogue.unsupported_change); the item's version (PT409); one activity_log row.
create function lists_security.check_keys(p_data jsonb, p_types jsonb) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if jsonb_typeof(p_data) is distinct from 'object' or p_data = '{}'::jsonb
     or exists (select 1 from jsonb_each(p_data) x where jsonb_typeof(x.value) is distinct from p_types->>x.key) then
    raise exception 'Changement non pris en charge.' using errcode = '22023', hint = 'catalogue.unsupported_change';
  end if;
end $$;

create function lists_security.sort_value(p_value jsonb) returns integer
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_value #>> '{}' !~ '^[0-9]{1,6}$' then
    raise exception 'Ordre invalide.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  return (p_value #>> '{}')::integer;
end $$;

create function lists_security.age_value(p_value jsonb) returns integer
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_value #>> '{}' !~ '^[0-9]{1,3}$' or (p_value #>> '{}')::integer > 120 then
    raise exception 'Âge invalide : de 0 à 120 ans.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  return (p_value #>> '{}')::integer;
end $$;

-- A new code is the item's first name: 2 to 40 characters, no « · », different (ignoring case and
-- accents) from every code and name of its list.
create function lists_security.new_code_ok(p_value text) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if not lists_security.name_ok(p_value, 40) or char_length(btrim(p_value)) < 2 or strpos(p_value, '·') > 0 then
    raise exception 'Nom invalide : 2 à 40 caractères imprimables sur le reçu, sans « · ».' using errcode = '22023', hint = 'catalogue.name_invalid';
  end if;
end $$;

-- A level name removed from its last programme leaves the list when no row stores it; when a
-- note, a placement test or a teacher's list still names it, it stays (its links refuse).
create function lists_security.drop_level_name(p_level text) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if exists (select 1 from public.programme_levels where level = p_level)
     or exists (select 1 from public.levels where name = p_level and history) then return; end if;
  begin
    delete from public.levels where name = p_level;
  exception when foreign_key_violation then null;
  end;
end $$;

create function public.catalogue_add_programme(p_data jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare v_label text; r public.programmes%rowtype;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_data, '{"label":"string","audience":"string","dates_required":"boolean",
    "individual":"boolean","crm_selectable":"boolean","enrollable":"boolean"}');
  v_label := btrim(p_data->>'label');
  perform lists_security.new_code_ok(v_label);
  if coalesce(p_data->>'audience', '') not in ('enfants','ados','adultes','tous') then
    raise exception 'Public invalide.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lists:programmes', 0));
  if exists (select 1 from public.programmes o where lists_security.fold(o.code) = lists_security.fold(v_label)
             or lists_security.fold(o.label_fr) = lists_security.fold(v_label)) then
    raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
  insert into public.programmes(code, label_fr, audience, crm_selectable, enrollable, active, sort_order, dates_required, individual, updated_by)
  values (v_label, v_label, p_data->>'audience', coalesce((p_data->>'crm_selectable')::boolean, true),
    coalesce((p_data->>'enrollable')::boolean, true), true,
    coalesce((select max(sort_order) from public.programmes), 0) + 10,
    coalesce((p_data->>'dates_required')::boolean, false), coalesce((p_data->>'individual')::boolean, false), auth.uid())
  returning * into r;
  perform lists_security.log('INSERT', 'programmes', null, null, to_jsonb(r) - 'updated_by' - 'updated_at');
  return jsonb_build_object('code', r.code, 'label', r.label_fr, 'version', r.version);
end $$;

create function public.catalogue_delete_programme(p_code text, p_expected_version bigint)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare p public.programmes%rowtype; v_level text;
begin
  perform lists_security.require_director();
  select * into p from public.programmes where code = p_code for update;
  if not found then raise exception 'Programme inconnu.' using errcode = '22023', hint = 'catalogue.programme_unknown'; end if;
  if p.version is distinct from p_expected_version then
    raise exception 'Le programme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.programme_stale'; end if;
  if p.system_line is not null or p.is_default then
    raise exception 'Une ligne du système ou le programme par défaut ne se supprime pas.' using errcode = '22023', hint = 'catalogue.system_line'; end if;
  perform lists_security.in_use('Ce programme', lists_security.programme_usage(p.code));
  for v_level in delete from public.programme_levels where programme_code = p.code returning level loop
    perform lists_security.drop_level_name(v_level);
  end loop;
  delete from public.programmes where code = p.code;
  perform lists_security.log('DELETE', 'programmes', null, to_jsonb(p) - 'updated_by' - 'updated_at', null);
  return jsonb_build_object('code', p.code, 'deleted', true);
end $$;

create function public.catalogue_add_level(p_programme text, p_expected_version bigint, p_level text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare p public.programmes%rowtype; v text := btrim(p_level); r public.programme_levels%rowtype;
begin
  perform lists_security.require_director();
  select * into p from public.programmes where code = p_programme for update;
  if not found then raise exception 'Programme inconnu.' using errcode = '22023', hint = 'catalogue.programme_unknown'; end if;
  if p.version is distinct from p_expected_version then
    raise exception 'Le programme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.programme_stale'; end if;
  if p.system_line in ('history', 'online') then
    raise exception 'Cette ligne du système ne se modifie pas ainsi.' using errcode = '22023', hint = 'catalogue.system_line'; end if;
  if not lists_security.name_ok(v, 40) then
    raise exception 'Nom invalide : 1 à 40 caractères imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
  if exists (select 1 from public.levels l where (l.name = v and l.history)
             or (lists_security.fold(l.name) = lists_security.fold(v) and l.name <> v)) then
    raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
  if exists (select 1 from public.programme_levels where programme_code = p.code and level = v) then
    raise exception 'Ce niveau existe déjà dans ce programme.' using errcode = '22023', hint = 'catalogue.level_exists'; end if;
  insert into public.levels(name) values (v) on conflict (name) do nothing;
  -- Ages follow the programme's public (141): adults from 18, children and teens up to 17.
  insert into public.programme_levels(programme_code, level, min_age, max_age, sort_order)
  values (p.code, v, case when p.audience = 'adultes' then 18 end, case when p.audience in ('enfants','ados') then 17 end,
    coalesce((select max(sort_order) from public.programme_levels where programme_code = p.code), 0) + 10)
  returning * into r;
  update public.programmes set version = version + 1, updated_at = now(), updated_by = auth.uid() where code = p.code returning * into p;
  perform lists_security.log('INSERT', 'programme_levels', null, null, to_jsonb(r));
  return jsonb_build_object('programme', p.code, 'level', r.level, 'version', p.version, 'level_version', r.version);
end $$;

create function public.catalogue_save_level(p_programme text, p_level text, p_expected_version bigint, p_changes jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.programme_levels%rowtype; nxt public.programme_levels%rowtype; v_system text; v_name text; k text;
  v_changed text[] := '{}'::text[]; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_changes, '{"name":"string","sort_order":"number","active":"boolean"}');
  select pl.* into r from public.programme_levels pl where pl.programme_code = p_programme and pl.level = p_level for update;
  if not found then raise exception 'Niveau inconnu.' using errcode = '22023', hint = 'catalogue.level_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'Le niveau a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.level_stale'; end if;
  select system_line into v_system from public.programmes where code = p_programme;
  if v_system in ('history', 'online') then
    raise exception 'Cette ligne du système ne se modifie pas ainsi.' using errcode = '22023', hint = 'catalogue.system_line'; end if;
  nxt := r;
  if p_changes ? 'sort_order' then nxt.sort_order := lists_security.sort_value(p_changes->'sort_order'); end if;
  if p_changes ? 'active' then nxt.active := (p_changes->>'active')::boolean; end if;
  if p_changes ? 'name' then
    v_name := btrim(p_changes->>'name');
    if not lists_security.name_ok(v_name, 40) then
      raise exception 'Nom invalide : 1 à 40 caractères imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
    if v_name <> r.level then
      -- D3 = A: a level's name is fixed once used (by any row, or by another programme).
      if lists_security.level_usage(r.level) <> '{}'::jsonb
         or exists (select 1 from public.programme_levels o where o.level = r.level and o.programme_code <> r.programme_code) then
        raise exception 'Ce niveau est utilisé : retirez-le et ajoutez-en un nouveau.' using errcode = '22023', hint = 'catalogue.name_locked'; end if;
      if exists (select 1 from public.levels l where lists_security.fold(l.name) = lists_security.fold(v_name) and l.name <> r.level) then
        raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
      nxt.level := v_name;
    end if;
  end if;
  foreach k in array array['level','sort_order','active'] loop
    if to_jsonb(r)->k is distinct from to_jsonb(nxt)->k then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(r)->k);
      v_new := v_new || jsonb_build_object(k, to_jsonb(nxt)->k);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
  if nxt.level <> r.level then
    update public.levels set name = nxt.level where name = r.level;  -- cascades to the programme's row
  end if;
  update public.programme_levels set sort_order = nxt.sort_order, active = nxt.active, version = version + 1
    where programme_code = r.programme_code and level = nxt.level returning * into nxt;
  perform lists_security.log('UPDATE', 'programme_levels', v_changed,
    v_old || jsonb_build_object('programme_code', r.programme_code, 'level', r.level),
    v_new || jsonb_build_object('programme_code', r.programme_code, 'level', nxt.level));
  return jsonb_build_object('programme', nxt.programme_code, 'level', nxt.level, 'sort_order', nxt.sort_order,
    'active', nxt.active, 'version', nxt.version);
end $$;

-- Removing a level from a programme is decided by this command's own count, under the lock of
-- the pair's row (security point 9); the name itself stays protected by its links.
create function public.catalogue_remove_level(p_programme text, p_level text, p_expected_version bigint)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.programme_levels%rowtype; v_system text;
begin
  perform lists_security.require_director();
  select pl.* into r from public.programme_levels pl where pl.programme_code = p_programme and pl.level = p_level for update;
  if not found then raise exception 'Niveau inconnu.' using errcode = '22023', hint = 'catalogue.level_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'Le niveau a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.level_stale'; end if;
  select system_line into v_system from public.programmes where code = p_programme;
  if v_system in ('history', 'online') then
    raise exception 'Cette ligne du système ne se modifie pas ainsi.' using errcode = '22023', hint = 'catalogue.system_line'; end if;
  perform lists_security.in_use('Ce niveau', lists_security.pair_usage(r.programme_code, r.level));
  delete from public.programme_levels where programme_code = r.programme_code and level = r.level;
  perform lists_security.drop_level_name(r.level);
  update public.programmes set version = version + 1, updated_at = now(), updated_by = auth.uid() where code = r.programme_code;
  perform lists_security.log('DELETE', 'programme_levels', null, to_jsonb(r), null);
  return jsonb_build_object('programme', r.programme_code, 'level', r.level, 'deleted', true);
end $$;

create function public.catalogue_add_age_band(p_data jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare v_label text; v_min integer; v_max integer; r public.age_bands%rowtype;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_data, '{"label":"string","min_age":"number","max_age":"number","is_child":"boolean"}');
  v_label := btrim(p_data->>'label');
  perform lists_security.new_code_ok(v_label);
  if not (p_data ? 'min_age' and p_data ? 'max_age') then
    raise exception 'Âges requis.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  v_min := lists_security.age_value(p_data->'min_age'); v_max := lists_security.age_value(p_data->'max_age');
  if v_min > v_max then raise exception 'Âge minimum supérieur au maximum.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lists:age_bands', 0));
  if exists (select 1 from public.age_bands o where lists_security.fold(o.code) = lists_security.fold(v_label)
             or lists_security.fold(o.label_fr) = lists_security.fold(v_label)) then
    raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
  insert into public.age_bands(code, label_fr, min_age, max_age, is_child, sort_order, updated_by)
  values (v_label, v_label, v_min, v_max, coalesce((p_data->>'is_child')::boolean, false),
    coalesce((select max(sort_order) from public.age_bands), 0) + 10, auth.uid())
  returning * into r;
  perform lists_security.log('INSERT', 'age_bands', null, null, to_jsonb(r) - 'updated_by' - 'updated_at');
  return jsonb_build_object('code', r.code, 'label', r.label_fr, 'version', r.version);
end $$;

create function public.catalogue_save_age_band(p_code text, p_expected_version bigint, p_changes jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.age_bands%rowtype; nxt public.age_bands%rowtype; v_label text; k text;
  v_changed text[] := '{}'::text[]; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_changes, '{"label":"string","sort_order":"number","active":"boolean",
    "min_age":"number","max_age":"number","is_child":"boolean"}');
  select * into r from public.age_bands where code = p_code for update;
  if not found then raise exception 'Tranche d’âge inconnue.' using errcode = '22023', hint = 'catalogue.age_band_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'La tranche d’âge a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.age_band_stale'; end if;
  nxt := r;
  if p_changes ? 'label' then
    v_label := btrim(p_changes->>'label');
    if not lists_security.name_ok(v_label, 80) then
      raise exception 'Nom invalide : 1 à 80 caractères, imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
    if exists (select 1 from public.age_bands o where o.code <> r.code
               and (lists_security.fold(o.code) = lists_security.fold(v_label) or lists_security.fold(o.label_fr) = lists_security.fold(v_label))) then
      raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
    nxt.label_fr := v_label;
  end if;
  if p_changes ? 'sort_order' then nxt.sort_order := lists_security.sort_value(p_changes->'sort_order'); end if;
  if p_changes ? 'active' then nxt.active := (p_changes->>'active')::boolean; end if;
  if p_changes ? 'min_age' then nxt.min_age := lists_security.age_value(p_changes->'min_age'); end if;
  if p_changes ? 'max_age' then nxt.max_age := lists_security.age_value(p_changes->'max_age'); end if;
  if p_changes ? 'is_child' then nxt.is_child := (p_changes->>'is_child')::boolean; end if;
  if nxt.min_age > nxt.max_age then raise exception 'Âge minimum supérieur au maximum.' using errcode = '22023', hint = 'catalogue.value_invalid'; end if;
  if (nxt.min_age, nxt.max_age, nxt.is_child) is distinct from (r.min_age, r.max_age, r.is_child)
     and lists_security.band_usage(r.code) <> '{}'::jsonb then
    raise exception 'Cette tranche d’âge est utilisée : ses âges ne changent plus. Créez-en une autre.'
      using errcode = '22023', hint = 'catalogue.rules_locked'; end if;
  foreach k in array array['label_fr','sort_order','active','min_age','max_age','is_child'] loop
    if to_jsonb(r)->k is distinct from to_jsonb(nxt)->k then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(r)->k);
      v_new := v_new || jsonb_build_object(k, to_jsonb(nxt)->k);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
  update public.age_bands set label_fr = nxt.label_fr, sort_order = nxt.sort_order, active = nxt.active, min_age = nxt.min_age,
      max_age = nxt.max_age, is_child = nxt.is_child, version = version + 1, updated_at = now(), updated_by = auth.uid()
    where code = r.code returning * into nxt;
  perform lists_security.log('UPDATE', 'age_bands', v_changed, v_old || jsonb_build_object('code', r.code), v_new || jsonb_build_object('code', r.code));
  return jsonb_build_object('code', nxt.code, 'label', nxt.label_fr, 'active', nxt.active, 'version', nxt.version);
end $$;

create function public.catalogue_delete_age_band(p_code text, p_expected_version bigint)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.age_bands%rowtype;
begin
  perform lists_security.require_director();
  select * into r from public.age_bands where code = p_code for update;
  if not found then raise exception 'Tranche d’âge inconnue.' using errcode = '22023', hint = 'catalogue.age_band_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'La tranche d’âge a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.age_band_stale'; end if;
  perform lists_security.in_use('Cette tranche d’âge', lists_security.band_usage(r.code));
  delete from public.age_bands where code = r.code;
  perform lists_security.log('DELETE', 'age_bands', null, to_jsonb(r) - 'updated_by' - 'updated_at', null);
  return jsonb_build_object('code', r.code, 'deleted', true);
end $$;

create function public.catalogue_add_term(p_data jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare v text; r public.terms%rowtype;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_data, '{"name":"string"}');
  v := btrim(p_data->>'name');
  if not lists_security.name_ok(v, 40) then
    raise exception 'Nom invalide : 1 à 40 caractères imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lists:terms', 0));
  if exists (select 1 from public.terms o where lists_security.fold(o.name) = lists_security.fold(v)) then
    raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
  insert into public.terms(name, sort_order, updated_by)
  values (v, coalesce((select max(sort_order) from public.terms), 0) + 10, auth.uid()) returning * into r;
  perform lists_security.log('INSERT', 'terms', null, null, to_jsonb(r) - 'updated_by' - 'updated_at');
  return jsonb_build_object('name', r.name, 'version', r.version);
end $$;

create function public.catalogue_save_term(p_name text, p_expected_version bigint, p_changes jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.terms%rowtype; nxt public.terms%rowtype; v text; k text; v_previous text;
  v_changed text[] := '{}'::text[]; v_old jsonb := '{}'::jsonb; v_new jsonb := '{}'::jsonb;
begin
  perform lists_security.require_director();
  perform lists_security.check_keys(p_changes, '{"name":"string","sort_order":"number","active":"boolean","is_current":"boolean"}');
  select * into r from public.terms where name = p_name for update;
  if not found then raise exception 'Terme inconnu.' using errcode = '22023', hint = 'catalogue.term_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'Le terme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.term_stale'; end if;
  nxt := r;
  if p_changes ? 'name' then
    v := btrim(p_changes->>'name');
    if not lists_security.name_ok(v, 40) then
      raise exception 'Nom invalide : 1 à 40 caractères imprimables sur le reçu.' using errcode = '22023', hint = 'catalogue.name_invalid'; end if;
    if v <> r.name then
      if lists_security.term_usage(r.name) <> '{}'::jsonb then
        raise exception 'Ce terme est utilisé : retirez-le et ajoutez-en un nouveau.' using errcode = '22023', hint = 'catalogue.name_locked'; end if;
      if exists (select 1 from public.terms o where lists_security.fold(o.name) = lists_security.fold(v) and o.name <> r.name) then
        raise exception 'Ce nom est déjà pris.' using errcode = '22023', hint = 'catalogue.name_taken'; end if;
      nxt.name := v;
    end if;
  end if;
  if p_changes ? 'sort_order' then nxt.sort_order := lists_security.sort_value(p_changes->'sort_order'); end if;
  if p_changes ? 'active' then nxt.active := (p_changes->>'active')::boolean; end if;
  if p_changes ? 'is_current' then
    if not (p_changes->>'is_current')::boolean then
      raise exception 'Choisissez un autre terme en cours.' using errcode = '22023', hint = 'catalogue.current_term_required'; end if;
    nxt.is_current := true;
  end if;
  if r.is_current and not nxt.active then
    raise exception 'Le terme en cours ne se retire pas : choisissez d’abord un autre terme en cours.'
      using errcode = '22023', hint = 'catalogue.current_term_retire'; end if;
  if nxt.is_current and not nxt.active then
    raise exception 'Le terme en cours doit être proposé.' using errcode = '22023', hint = 'catalogue.current_term_retire'; end if;
  foreach k in array array['name','sort_order','active','is_current'] loop
    if to_jsonb(r)->k is distinct from to_jsonb(nxt)->k then
      v_changed := v_changed || k;
      v_old := v_old || jsonb_build_object(k, to_jsonb(r)->k);
      v_new := v_new || jsonb_build_object(k, to_jsonb(nxt)->k);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
  if nxt.is_current and not r.is_current then
    update public.terms set is_current = false, version = version + 1, updated_at = now(), updated_by = auth.uid()
      where is_current and name <> r.name returning name into v_previous;
  end if;
  update public.terms set name = nxt.name, sort_order = nxt.sort_order, active = nxt.active, is_current = nxt.is_current,
      version = version + 1, updated_at = now(), updated_by = auth.uid()
    where name = r.name returning * into nxt;
  perform lists_security.log('UPDATE', 'terms', v_changed, v_old || jsonb_build_object('name', r.name),
    v_new || jsonb_build_object('name', nxt.name) || case when v_previous is not null
      then jsonb_build_object('previous_current', v_previous) else '{}'::jsonb end);
  return jsonb_build_object('name', nxt.name, 'active', nxt.active, 'is_current', nxt.is_current, 'version', nxt.version);
end $$;

create function public.catalogue_delete_term(p_name text, p_expected_version bigint)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare r public.terms%rowtype;
begin
  perform lists_security.require_director();
  select * into r from public.terms where name = p_name for update;
  if not found then raise exception 'Terme inconnu.' using errcode = '22023', hint = 'catalogue.term_unknown'; end if;
  if r.version is distinct from p_expected_version then
    raise exception 'Le terme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.term_stale'; end if;
  if r.is_current then
    raise exception 'Le terme en cours ne se supprime pas.' using errcode = '22023', hint = 'catalogue.current_term_retire'; end if;
  perform lists_security.in_use('Ce terme', lists_security.term_usage(r.name));
  delete from public.terms where name = r.name;
  perform lists_security.log('DELETE', 'terms', null, to_jsonb(r) - 'updated_by' - 'updated_at', null);
  return jsonb_build_object('name', r.name, 'deleted', true);
end $$;

-- ── 11. Privileges ───────────────────────────────────────────────────────────
-- Internal helpers: no API role. Reads and commands: authenticated (each checks the role itself);
-- get_centre_lists also the service role (the receipt e-mail function); the default programme
-- also the service role (a column default runs with the writer's rights). anon executes none.
revoke all on all functions in schema lists_security from public, anon, authenticated, service_role;
revoke all on function public.get_centre_lists(), public.get_centre_list_usage(), public.centre_default_programme(),
  public.catalogue_add_programme(jsonb), public.catalogue_delete_programme(text,bigint),
  public.catalogue_add_level(text,bigint,text), public.catalogue_save_level(text,text,bigint,jsonb),
  public.catalogue_remove_level(text,text,bigint), public.catalogue_add_age_band(jsonb),
  public.catalogue_save_age_band(text,bigint,jsonb), public.catalogue_delete_age_band(text,bigint),
  public.catalogue_add_term(jsonb), public.catalogue_save_term(text,bigint,jsonb), public.catalogue_delete_term(text,bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.get_centre_lists(), public.centre_default_programme() to authenticated, service_role;
grant execute on function public.get_centre_list_usage(),
  public.catalogue_add_programme(jsonb), public.catalogue_delete_programme(text,bigint),
  public.catalogue_add_level(text,bigint,text), public.catalogue_save_level(text,text,bigint,jsonb),
  public.catalogue_remove_level(text,text,bigint), public.catalogue_add_age_band(jsonb),
  public.catalogue_save_age_band(text,bigint,jsonb), public.catalogue_delete_age_band(text,bigint),
  public.catalogue_add_term(jsonb), public.catalogue_save_term(text,bigint,jsonb), public.catalogue_delete_term(text,bigint)
  to authenticated;

notify pgrst, 'reload schema';

commit;
