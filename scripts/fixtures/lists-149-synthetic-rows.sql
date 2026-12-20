-- Synthetic rows for the 148 → 149 upgrade rehearsal (scripts/test-lists-149-upgrade.mjs): one row for every
-- value each 148 check accepts, with triggers and links held off (checks on); the last line prints the
-- number of accepted values per column. No personal data. Run on a local stack at 148 only.
begin;
set local session_replication_role = replica;
create temp table cand_prog as select code v from public.programmes union select 'Legacy';
create temp table cand_lvl as select distinct level v from public.programme_levels union select 'CECRL';
create temp table cand_band(v) as values ('Young Learners (6-12)'), ('Teens (13-17)'), ('Adults (18+)'), ('Corporate');
create temp table cand_term(v) as values ('Sept–Déc'), ('Jan–Mar'), ('Avr–Juin'), ('Été');
create temp table synth_count(col text primary key, n int not null default 0);
create function pg_temp.try(col text, stmt text) returns void language plpgsql as $$
begin
  insert into synth_count(col) values (col) on conflict do nothing;
  begin
    execute stmt;
    update synth_count set n = n + 1 where synth_count.col = try.col;
  exception when check_violation then null;
  end;
end $$;
do $$
declare v text; i int := 0;
begin
  for v in select x.v from cand_prog x order by 1 loop
    i := i + 1;
    perform pg_temp.try('students.session_type', format('insert into public.students(full_name, session_type) values (%L, %L)', 'Synthétique P ' || v, v));
    perform pg_temp.try('groups.session_type', format('insert into public.groups(name, niveau, session_type) values (%L, %L, %L)', 'Groupe P ' || v, 'A1', v));
    perform pg_temp.try('enrollments.session_type', format('insert into public.enrollments(session_type, level) values (%L, null)', v));
    perform pg_temp.try('charges.session_type', format($q$insert into public.charges(student_id, session_type, service_description, gross_amount, legacy) values (gen_random_uuid(), %L, 'Synthetic charge', 100, true)$q$, v));
    perform pg_temp.try('receipts.session_type', format($q$insert into public.receipts(date, nom_prenom, montant_total, montant_paye, mode_paiement, session_type) values (current_date, 'Synthétique', 10, 10, 'Espèces', %L)$q$, v));
    perform pg_temp.try('crm_form_mappings.default_session_type', format($q$insert into public.crm_form_mappings(connection_id, form_key, version, field_map, effective_from, created_by, channel, default_session_type)
      values (gen_random_uuid(), 'upgrade-form', %s, '{}', now(), gen_random_uuid(), 'website', %L)$q$, i, v));
  end loop;
  for v in select x.v from cand_lvl x order by 1 loop
    perform pg_temp.try('students.niveau_cefr', format('insert into public.students(full_name, niveau_cefr) values (%L, %L)', 'Synthétique L ' || v, v));
    perform pg_temp.try('groups.niveau', format('insert into public.groups(name, niveau) values (%L, %L)', 'Groupe L ' || v, v));
    if v <> 'CECRL' then
      perform pg_temp.try('enrollments.level', format($q$insert into public.enrollments(session_type, level) values ('Yearly', %L)$q$, v));
    end if;
    perform pg_temp.try('charges.level', format($q$insert into public.charges(student_id, session_type, service_description, gross_amount, legacy, level) values (gen_random_uuid(), %L, 'Synthetic charge', 100, true, %L)$q$,
      case when v = 'CECRL' then 'Legacy' else 'Yearly' end, v));
    perform pg_temp.try('receipts.niveau', format($q$insert into public.receipts(date, nom_prenom, montant_total, montant_paye, mode_paiement, niveau) values (current_date, 'Synthétique', 10, 10, 'Espèces', %L)$q$, v));
    perform pg_temp.try('assessments.niveau_actuel', format('insert into public.assessments(niveau_actuel) values (%L)', v));
    perform pg_temp.try('assessments.niveau_cible', format('insert into public.assessments(niveau_cible) values (%L)', v));
    perform pg_temp.try('placement_tests.niveau_recommande', format($q$insert into public.placement_tests(student_name, date_test, niveau_recommande) values ('Synthétique', current_date, %L)$q$, v));
    perform pg_temp.try('portfolios.niveau', format($q$insert into public.portfolios(project_type, title, niveau) values ('Other', 'Synthetic', %L)$q$, v));
    perform pg_temp.try('certificates.niveau_complete', format($q$insert into public.certificates(student_name, niveau_complete, date_emission) values ('Synthétique', %L, current_date)$q$, v));
  end loop;
  for v in select x.v from cand_band x loop
    perform pg_temp.try('students.age_category', format('insert into public.students(full_name, age_category) values (%L, %L)', 'Synthétique B ' || v, v));
  end loop;
  for v in select x.v from cand_term x loop
    perform pg_temp.try('groups.terme', format('insert into public.groups(name, niveau, terme) values (%L, %L, %L)', 'Groupe T ' || v, 'A1', v));
    perform pg_temp.try('portfolios.terme', format($q$insert into public.portfolios(project_type, title, terme) values ('Other', 'Synthetic', %L)$q$, v));
  end loop;
  perform pg_temp.try('teachers.niveaux_autorises', format($q$insert into public.teachers(full_name, email, niveaux_autorises) values ('Synthetic teacher', 'lists-upgrade-teacher@example.invalid', %L)$q$,
    (select array_agg(x.v order by x.v) from cand_lvl x where x.v <> 'CECRL')));
end $$;
insert into public.crm_leads(contact_id, first_submission_id, latest_submission_id, followup_policy_id, session_type, strict_match_key, learner_name_normalized)
values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'Yearly', 'lists-upgrade', 'synthétique');
select coalesce(jsonb_object_agg(col, n), '{}') from synth_count;
commit;
