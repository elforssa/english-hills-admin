-- Restore for migration 149 (editable lists, plan EDL-r2, ADR-024). Run only with its own owner
-- approval, and only while the lists still hold their starting items: once a centre has added,
-- removed or renamed an item, recovery goes forward only, by correcting the lists (plan
-- « Recovery »). Two parts:
--
--  Part A (always): puts back the 148 bodies of the sixteen re-created functions, verbatim
--  (CREATE OR REPLACE keeps signature, owner and grants; each body states its own language,
--  volatility, security mode and search path), and checks each 148 digest. With the starting
--  items the typed bodies give the same answers, so part A may run alone.
--
--  Part B (only when the session sets english_hills.restore_149_part = 'AB', for example with
--  PGOPTIONS='-c english_hills.restore_149_part=AB'): after part A, prints the lists (export
--  them first anyway: names and labels edited since the release are lost with the tables), then
--  removes the « offered » triggers and the guards, the links and the plain checks 149 added, the
--  Legacy row, the new columns, functions, tables and the schema lists_security; puts back the
--  two column defaults (« Yearly ») and re-creates the seventeen typed checks,
--  programme_levels_valid and the teachers' check exactly as at 148. Run part B only after the
--  application revert and the e-mail function's redeployment from the commit before the merge
--  that started reading get_centre_lists().
--
-- Both parts first check that the lists hold exactly the starting items (codes, names, rules,
-- ages; labels and « proposé aux prospects » may differ) and that every stored value is one the
-- 148 checks accept; otherwise they stop and change nothing. Activity-log entries stay; no
-- business row is written. It does NOT remove ledger row 149; a forward migration must bring
-- repository and database back to the same shape before any other release. No psql-only command.
begin;

set local lock_timeout = '5s';

-- Nobody edits the lists while they are checked and removed.
lock table public.programmes, public.programme_levels in share row exclusive mode;

do $$
declare f record; s record; n bigint;
begin
  if coalesce(current_setting('english_hills.restore_149_part', true), '') not in ('', 'A', 'AB') then
    raise exception 'Restore 149: english_hills.restore_149_part must be A or AB' using errcode = '22023';
  end if;
  for f in select * from (values
      ('operational_security.valid_session_level(text,text)', '13c91684f296f108714cbb409d560884', 'e949fbea55bf6bd364be0ce68eb9e14e'),
      ('crm_security.valid_enrollment_level(text,text)', 'c7b8467070fd57368e617c0b36b495ec', '4488467e89f8cc480f48bb65f4f7adcd'),
      ('public.crm_start_enrollment(uuid,jsonb)', '7a31cad06bfee8158cf3d46dee077fa1', '1c663a5ae8f58870513bc32f907ba934'),
      ('public.crm_reserve_without_payment(uuid,jsonb)', '44b404d38f7f9ecf34fe180ac42808f4', 'a5b42454e5912652d5b955a80ca64591'),
      ('public.save_receptionist_enrollment(uuid,uuid,uuid,text,text,date,text,text,text)', '862e14bdff95f5dea541fddabe6ebd19', '9b1b685a29f82493a3772e7b285cb6c6'),
      ('public.crm_get_marketing_cohort(date,date,date,uuid,text,text,text,text,text,integer,integer,text)', '380edce02a161e829a5692274b541ef5', '17aaf4640ec6dcaa84d8cadf163ae6e6'),
      ('academic_security.course_dates_required(text)', '278d751e04e1476473ad1483c1d8317d', '95770bab5840b853934477c7063a627d'),
      ('academic_security.year_close_rows(text)', '0e14e2e0b8a2625109c0556594a5f08b', 'c13de13680552cd6963b5ac06a850472'),
      ('academic_security.guard_course_group()', 'f45b5b3d206216c300f179213c0b8789', '4f041da95894310686bab9aa7f2ec5c1'),
      ('academic_security.main_group_for(uuid,uuid,text)', '85b61f60fba465404eeb4ed5e90b67df', '576c34bffe711973ad7dfaa222673ef6'),
      ('public.save_receptionist_student(uuid,timestamp with time zone,jsonb)', '747d6a3392f0ad5d94e0c4c530d44797', '71d8dbac70ea5f5b305414f5a295d01e'),
      ('public.save_receptionist_group(uuid,timestamp with time zone,jsonb)', '57cc7e52d3f51b746f23eb86344cce78', 'e6c9c77ddc6563ac799eb6ecbc299702'),
      ('academic_security.category_ages(text)', 'cc0871f717fd937a40893f3a6a318738', '5c280911f9b36fdbaf237900d21b268c'),
      ('academic_security.student_rules()', 'e92be163874fbf8e45beb3bfcd421f1d', 'bcf80e691ef9e4ddfe8b1c8e0511aa51'),
      ('portal_security.check_family_selection(text,text,uuid[])', '7c468501120daa4a95a7b24287d86b97', 'cbc9512d18dcc49c9330cfd8a70a2383'),
      ('public.catalogue_save_programme(text,bigint,jsonb)', 'bf633b3599463607621821ce97009fa0', '4794bd126ed9fb6e60eb9d3f3c3ca66d')) v(fn, d149, d148) loop
    if (select md5(prosrc) from pg_proc where oid = to_regprocedure(f.fn)) is distinct from f.d149
       and (select md5(prosrc) from pg_proc where oid = to_regprocedure(f.fn)) is distinct from f.d148 then
      raise exception 'Restore 149: % is neither the 149 nor the 148 body', f.fn using errcode = '55000';
    end if;
  end loop;
  if to_regclass('public.levels') is null or to_regclass('public.age_bands') is null or to_regclass('public.terms') is null then
    raise exception 'Restore 149: the lists are absent (149 is not applied)' using errcode = '55000';
  end if;
  -- The starting items.
  if (select string_agg(concat_ws('|', code, dates_required, individual, is_default, system_line), ';' order by code collate "C")
      from public.programmes) is distinct from
     'Adults|t|f|f;Communication Adult|f|f|f;Communication Junior|f|f|f;Legacy|f|f|f|history;Mise à niveau|t|f|f;One-to-One|t|t|f;'
     || 'Online|f|f|f|online;Online One-to-One|f|f|f|online;Other|f|f|f|free;Summer Camp|t|f|f;Yearly|f|f|t' then
    raise exception 'Restore 149: the programmes are not the starting items' using errcode = '55000';
  end if;
  if (select count(*) from public.programme_levels) <> 78 or exists (select 1 from public.programme_levels where not active)
     or exists (select 1 from public.programme_levels pl where not (pl.programme_code in ('Yearly','Adults','Summer Camp',
       'Communication Junior','Communication Adult','One-to-One','Mise à niveau','Other','Online','Online One-to-One') and case
       when pl.programme_code = 'Yearly' then pl.level = 'Pre-Child' or pl.level ~ '^(Child|Junior) [1-6]$'
       when pl.programme_code = 'Adults' then pl.level ~ '^(Beginning|Intermediate) [1-6]$' or pl.level ~ '^Advanced [1-5]$'
       else pl.level in ('A1','A2','B1','B2','C1','C2') end)) then
    raise exception 'Restore 149: the programme levels are not the starting items' using errcode = '55000';
  end if;
  if (select count(*) from public.levels) <> 37 or (select string_agg(name, ',') from public.levels where history) is distinct from 'CECRL'
     or exists (select 1 from public.levels l where not l.history and not exists (select 1 from public.programme_levels pl where pl.level = l.name)) then
    raise exception 'Restore 149: the level names are not the starting items' using errcode = '55000';
  end if;
  if (select string_agg(concat_ws('|', code, min_age, max_age, is_child, active), ';' order by code collate "C") from public.age_bands) is distinct from
     'Adults (18+)|18|120|f|t;Corporate|18|120|f|t;Teens (13-17)|13|17|f|t;Young Learners (6-12)|6|12|t|t' then
    raise exception 'Restore 149: the age bands are not the starting items' using errcode = '55000';
  end if;
  if (select string_agg(concat_ws('|', name, active), ';' order by name collate "C") from public.terms) is distinct from
     'Avr–Juin|t;Jan–Mar|t;Sept–Déc|t;Été|t' then
    raise exception 'Restore 149: the terms are not the starting items' using errcode = '55000';
  end if;
  -- Every stored value is one the 148 typed checks accept.
  for s in select * from (values
    ('students','session_type',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('groups','session_type',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('enrollments','session_type',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('charges','session_type',array['Adults','Communication Adult','Communication Junior','Legacy','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('receipts','session_type',array['Adults','Communication Adult','Communication Junior','Legacy','Mise à niveau','One-to-One','Online','Online One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('crm_form_mappings','default_session_type',array['Adults','Communication Adult','Communication Junior','Mise à niveau','One-to-One','Other','Summer Camp','Yearly']::text[]),
    ('groups','niveau',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('students','niveau_cefr',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('assessments','niveau_actuel',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('assessments','niveau_cible',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('receipts','niveau',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','CECRL','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('placement_tests','niveau_recommande',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('portfolios','niveau',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('certificates','niveau_complete',array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[]),
    ('students','age_category',array['Adults (18+)','Corporate','Teens (13-17)','Young Learners (6-12)']::text[]),
    ('groups','terme',array['Avr–Juin','Jan–Mar','Sept–Déc','Été']::text[]),
    ('portfolios','terme',array['Avr–Juin','Jan–Mar','Sept–Déc','Été']::text[])) v(t, c, accepted) loop
    execute format('select count(*) from public.%I where %I is not null and not (%I = any($1))', s.t, s.c, s.c) into n using s.accepted;
    if n > 0 then
      raise exception 'Restore 149: % rows of %.% carry a value outside the 148 list', n, s.t, s.c using errcode = '55000';
    end if;
  end loop;
  if exists (select 1 from public.teachers where niveaux_autorises is not null and not (niveaux_autorises <@ array['A1','A2','Advanced 1','Advanced 2','Advanced 3','Advanced 4','Advanced 5','B1','B2','Beginning 1','Beginning 2','Beginning 3','Beginning 4','Beginning 5','Beginning 6','C1','C2','Child 1','Child 2','Child 3','Child 4','Child 5','Child 6','Intermediate 1','Intermediate 2','Intermediate 3','Intermediate 4','Intermediate 5','Intermediate 6','Junior 1','Junior 2','Junior 3','Junior 4','Junior 5','Junior 6','Pre-Child']::text[])) then
    raise exception 'Restore 149: a teacher''s levels fall outside the 148 list' using errcode = '55000';
  end if;
  if exists (select 1 from public.crm_leads where session_type = 'Legacy') then
    raise exception 'Restore 149: a prospect carries Legacy' using errcode = '55000';
  end if;
end $$;

-- ── Part A: the sixteen 148 bodies, verbatim ────────────────────────────────
CREATE OR REPLACE FUNCTION operational_security.valid_session_level(p_session text, p_level text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select p_session in ('Yearly','Adults','Summer Camp','Communication Junior','Communication Adult',
    'One-to-One','Mise à niveau','Other','Online','Online One-to-One') and (p_level is null or case
    when p_session='Yearly' then p_level='Pre-Child' or p_level ~ '^(Child|Junior) [1-6]$'
    when p_session='Adults' then p_level ~ '^(Beginning|Intermediate) [1-6]$' or p_level ~ '^Advanced [1-5]$'
    else p_level in ('A1','A2','B1','B2','C1','C2') end)
$function$;

CREATE OR REPLACE FUNCTION crm_security.valid_enrollment_level(session text, level text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
 select level is null or case session when 'Yearly' then level='Pre-Child' or level~'^(Child|Junior) [1-6]$'
 when 'Adults' then level~'^(Beginning|Intermediate) [1-6]$' or level~'^Advanced [1-5]$'
 else level=any(array['A1','A2','B1','B2','C1','C2']) end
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
 if session is null or session<>all(array['Yearly','Adults','Summer Camp','Communication Junior','Communication Adult','One-to-One','Mise à niveau','Other','Online','Online One-to-One']) then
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
  if session is null or session <> all(array['Yearly','Adults','Summer Camp','Communication Junior','Communication Adult','One-to-One','Mise à niveau','Online','Online One-to-One']) then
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
  if effective_session not in ('Yearly','Adults','Summer Camp','Communication Junior',
      'Communication Adult','One-to-One','Mise à niveau','Other','Online','Online One-to-One') or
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
 or (p_session_type is not null and p_session_type not in ('Yearly','Adults','Summer Camp','Communication Junior','Communication Adult','One-to-One','Mise à niveau','Other','none')) then raise exception 'Invalid cohort request' using errcode='22023';end if;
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
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select coalesce(p_session in ('Mise à niveau', 'Adults', 'Summer Camp', 'One-to-One'), false)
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
      when e.status = 'Confirmed' and e.session_type in ('Mise à niveau', 'Adults', 'Summer Camp', 'One-to-One', 'Online', 'Online One-to-One')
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
  if new.session_type = 'One-to-One' and (tg_op = 'INSERT' or new.session_type is distinct from old.session_type
      or new.capacite_max is distinct from old.capacite_max) and new.capacite_max is distinct from 1 then
    raise exception 'Un cours individuel (One-to-One) a une capacité de 1.' using errcode = '23514', hint = 'course.one_to_one_capacity';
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
      order by (g.session_type is not distinct from p_session) desc, (g.session_type = 'Yearly') desc,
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
    if operational_security.valid_session_level(coalesce(p_changes->>'session_type','Yearly'),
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
      coalesce(p_changes->>'session_type','Yearly'),p_changes->>'niveau_cefr',p_changes->>'referral_source',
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
        s.session_type is distinct from coalesce(p_changes->>'session_type','Yearly') or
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
        case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),'Yearly') else s.session_type end,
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
      session_type=case when p_changes ? 'session_type' then coalesce(nullif(p_changes->>'session_type',''),'Yearly') else s.session_type end,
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
    if coalesce(p_changes->>'session_type','Yearly') in ('Online','Online One-to-One') then
      raise exception 'Un groupe en ligne est créé par la direction.' using errcode='42501', hint='group.online_management_only'; end if;
    if operational_security.valid_session_level(coalesce(p_changes->>'session_type','Yearly'),
      p_changes->>'niveau') is not true then
      raise exception 'Invalid group session/level' using errcode='22023'; end if;
    insert into public.groups(id,name,langue,session_type,niveau,teacher_id,salle,jours,horaire,
      capacite_max,terme,annee,categorie,date_debut,date_fin,class_days)
    values(p_group,p_changes->>'name',coalesce(p_changes->>'langue','Anglais'),
      coalesce(p_changes->>'session_type','Yearly'),p_changes->>'niveau',v_teacher,
      p_changes->>'salle',p_changes->>'jours',p_changes->>'horaire',
      coalesce((p_changes->>'capacite_max')::integer,12),p_changes->>'terme',
      p_changes->>'annee',p_changes->>'categorie',
      nullif(p_changes->>'date_debut','')::date,nullif(p_changes->>'date_fin','')::date,v_days) on conflict on constraint groups_pkey do nothing
    returning groups.id,groups.updated_at into id,updated_at;
    if id is null then
      select * into g from public.groups where groups.id=p_group for update;
      if g.name is distinct from p_changes->>'name' or
        g.langue is distinct from coalesce(p_changes->>'langue','Anglais') or
        g.session_type is distinct from coalesce(p_changes->>'session_type','Yearly') or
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
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select case category
    when 'Young Learners (6-12)' then int4range(6, 12, '[]')
    when 'Teens (13-17)' then int4range(13, 17, '[]')
    when 'Adults (18+)' then int4range(18, 120, '[]')
    when 'Corporate' then int4range(18, 120, '[]') end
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
    cat := case new.age_category
      when 'Young Learners (6-12)' then int4range(6, 12, '[]') when 'Teens (13-17)' then int4range(13, 17, '[]')
      when 'Adults (18+)' then int4range(18, 120, '[]') when 'Corporate' then int4range(18, 120, '[]') end;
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
  if p_role = 'student' and exists (select 1 from public.students s where s.id = any(v_selected)
      and s.age_category = 'Young Learners (6-12)') then
    perform portal_security.fail('young_learner_self', '42501',
      'Un enfant (6–12 ans) n’a pas de compte apprenant : invitez le parent.');
  end if;
  return v_selected;
end $function$;

CREATE OR REPLACE FUNCTION public.catalogue_save_programme(p_code text, p_expected_version bigint, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare p public.programmes%rowtype;
begin
  if public.get_my_role() is distinct from 'director' then raise exception 'Forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes - array['crm_selectable'] <> '{}'::jsonb
     or jsonb_typeof(p_changes->'crm_selectable') is distinct from 'boolean' then
    raise exception 'Changement non pris en charge.' using errcode = '22023', hint = 'catalogue.unsupported_change'; end if;
  select * into p from public.programmes where code = p_code for update;
  if not found then raise exception 'Programme inconnu.' using errcode = '22023', hint = 'catalogue.programme_unknown'; end if;
  if p.version is distinct from p_expected_version then
    raise exception 'Le programme a changé ; rechargez.' using errcode = 'PT409', hint = 'catalogue.programme_stale'; end if;
  if p.crm_selectable = (p_changes->>'crm_selectable')::boolean then
    raise exception 'Aucun changement.' using errcode = '22023', hint = 'catalogue.no_change'; end if;
  update public.programmes set crm_selectable = (p_changes->>'crm_selectable')::boolean, version = version + 1,
    updated_at = now(), updated_by = auth.uid() where code = p_code returning * into p;
  return jsonb_build_object('code', p.code, 'crm_selectable', p.crm_selectable, 'version', p.version);
end $function$;


do $$
declare f record;
begin
  for f in select * from (values
      ('operational_security.valid_session_level(text,text)', '13c91684f296f108714cbb409d560884', 'e949fbea55bf6bd364be0ce68eb9e14e'),
      ('crm_security.valid_enrollment_level(text,text)', 'c7b8467070fd57368e617c0b36b495ec', '4488467e89f8cc480f48bb65f4f7adcd'),
      ('public.crm_start_enrollment(uuid,jsonb)', '7a31cad06bfee8158cf3d46dee077fa1', '1c663a5ae8f58870513bc32f907ba934'),
      ('public.crm_reserve_without_payment(uuid,jsonb)', '44b404d38f7f9ecf34fe180ac42808f4', 'a5b42454e5912652d5b955a80ca64591'),
      ('public.save_receptionist_enrollment(uuid,uuid,uuid,text,text,date,text,text,text)', '862e14bdff95f5dea541fddabe6ebd19', '9b1b685a29f82493a3772e7b285cb6c6'),
      ('public.crm_get_marketing_cohort(date,date,date,uuid,text,text,text,text,text,integer,integer,text)', '380edce02a161e829a5692274b541ef5', '17aaf4640ec6dcaa84d8cadf163ae6e6'),
      ('academic_security.course_dates_required(text)', '278d751e04e1476473ad1483c1d8317d', '95770bab5840b853934477c7063a627d'),
      ('academic_security.year_close_rows(text)', '0e14e2e0b8a2625109c0556594a5f08b', 'c13de13680552cd6963b5ac06a850472'),
      ('academic_security.guard_course_group()', 'f45b5b3d206216c300f179213c0b8789', '4f041da95894310686bab9aa7f2ec5c1'),
      ('academic_security.main_group_for(uuid,uuid,text)', '85b61f60fba465404eeb4ed5e90b67df', '576c34bffe711973ad7dfaa222673ef6'),
      ('public.save_receptionist_student(uuid,timestamp with time zone,jsonb)', '747d6a3392f0ad5d94e0c4c530d44797', '71d8dbac70ea5f5b305414f5a295d01e'),
      ('public.save_receptionist_group(uuid,timestamp with time zone,jsonb)', '57cc7e52d3f51b746f23eb86344cce78', 'e6c9c77ddc6563ac799eb6ecbc299702'),
      ('academic_security.category_ages(text)', 'cc0871f717fd937a40893f3a6a318738', '5c280911f9b36fdbaf237900d21b268c'),
      ('academic_security.student_rules()', 'e92be163874fbf8e45beb3bfcd421f1d', 'bcf80e691ef9e4ddfe8b1c8e0511aa51'),
      ('portal_security.check_family_selection(text,text,uuid[])', '7c468501120daa4a95a7b24287d86b97', 'cbc9512d18dcc49c9330cfd8a70a2383'),
      ('public.catalogue_save_programme(text,bigint,jsonb)', 'bf633b3599463607621821ce97009fa0', '4794bd126ed9fb6e60eb9d3f3c3ca66d')) v(fn, d149, d148) loop
    if (select md5(prosrc) from pg_proc where oid = to_regprocedure(f.fn)) is distinct from f.d148 then
      raise exception 'Restore 149: % is not the 148 body after part A', f.fn using errcode = '55000';
    end if;
  end loop;
  raise notice 'Restore 149 part A: the sixteen functions carry their 148 bodies';
end $$;

-- ── Part B: remove 149's objects and put back the typed checks (opt-in) ─────
do $$
begin
  if coalesce(current_setting('english_hills.restore_149_part', true), '') <> 'AB' then
    raise notice 'Restore 149 part B not run (english_hills.restore_149_part is not AB)';
    return;
  end if;
  raise notice 'Restore 149 part B: lists %', jsonb_build_object(
    'programmes', (select jsonb_agg(to_jsonb(p) order by p.sort_order) from public.programmes p),
    'programme_levels', (select jsonb_agg(to_jsonb(l) order by l.programme_code, l.sort_order) from public.programme_levels l),
    'levels', (select jsonb_agg(to_jsonb(l) order by l.name) from public.levels l),
    'age_bands', (select jsonb_agg(to_jsonb(b) order by b.sort_order) from public.age_bands b),
    'terms', (select jsonb_agg(to_jsonb(t) order by t.sort_order) from public.terms t));
  drop trigger zz_lists_offered on public.students;
  drop trigger zz_lists_offered on public.groups;
  drop trigger zz_lists_offered on public.enrollments;
  drop trigger zz_lists_offered on public.charges;
  drop trigger teachers_levels_guard on public.teachers;
  drop trigger programmes_guard on public.programmes;
  drop trigger programmes_one_default_check on public.programmes;
  drop trigger programme_levels_guard on public.programme_levels;
  alter table public.students alter column session_type set default 'Yearly'::text;
  alter table public.groups alter column session_type set default 'Yearly'::text;
  alter table public.groups drop constraint groups_session_type_fkey;
  alter table public.groups drop constraint groups_niveau_fkey;
  alter table public.groups drop constraint groups_terme_fkey;
  alter table public.students drop constraint students_session_type_fkey;
  alter table public.students drop constraint students_niveau_cefr_fkey;
  alter table public.students drop constraint students_age_category_fkey;
  alter table public.enrollments drop constraint enrollments_session_type_fkey;
  alter table public.enrollments drop constraint enrollments_level_fkey;
  alter table public.charges drop constraint charges_session_type_fkey;
  alter table public.charges drop constraint charges_level_fkey;
  alter table public.receipts drop constraint receipts_session_type_fkey;
  alter table public.receipts drop constraint receipts_niveau_fkey;
  alter table public.crm_form_mappings drop constraint crm_form_mappings_default_session_type_fkey;
  alter table public.assessments drop constraint assessments_niveau_actuel_fkey;
  alter table public.assessments drop constraint assessments_niveau_cible_fkey;
  alter table public.placement_tests drop constraint placement_tests_niveau_recommande_fkey;
  alter table public.portfolios drop constraint portfolios_niveau_fkey;
  alter table public.portfolios drop constraint portfolios_terme_fkey;
  alter table public.certificates drop constraint certificates_niveau_complete_fkey;
  alter table public.groups drop constraint groups_session_type_not_history;
  alter table public.groups drop constraint groups_niveau_not_history;
  alter table public.students drop constraint students_session_type_not_history;
  alter table public.students drop constraint students_niveau_cefr_not_history;
  alter table public.enrollments drop constraint enrollments_session_type_not_history;
  alter table public.enrollments drop constraint enrollments_level_not_history;
  alter table public.crm_form_mappings drop constraint crm_form_mappings_default_session_type_allowed;
  alter table public.crm_leads drop constraint crm_leads_session_type_not_history;
  alter table public.assessments drop constraint assessments_niveau_actuel_not_history;
  alter table public.assessments drop constraint assessments_niveau_cible_not_history;
  alter table public.placement_tests drop constraint placement_tests_niveau_recommande_not_history;
  alter table public.portfolios drop constraint portfolios_niveau_not_history;
  alter table public.certificates drop constraint certificates_niveau_complete_not_history;
  alter table public.programme_levels drop constraint programme_levels_level_fkey;
  delete from public.programmes where code = 'Legacy';
  drop index public.programmes_one_default;
  alter table public.programmes drop constraint programmes_code_form, drop constraint programmes_label_printable,
    drop constraint programmes_default_offered, drop constraint programmes_history_closed,
    drop column dates_required, drop column individual, drop column is_default, drop column system_line;
  alter table public.programme_levels drop column active, drop column version;
  drop function public.get_centre_lists(), public.get_centre_list_usage(), public.centre_default_programme(),
    public.catalogue_add_programme(jsonb), public.catalogue_delete_programme(text,bigint),
    public.catalogue_add_level(text,bigint,text), public.catalogue_save_level(text,text,bigint,jsonb),
    public.catalogue_remove_level(text,text,bigint), public.catalogue_add_age_band(jsonb),
    public.catalogue_save_age_band(text,bigint,jsonb), public.catalogue_delete_age_band(text,bigint),
    public.catalogue_add_term(jsonb), public.catalogue_save_term(text,bigint,jsonb), public.catalogue_delete_term(text,bigint);
  drop table public.levels, public.age_bands, public.terms;
  drop schema lists_security cascade;
  alter table public.programme_levels add constraint programme_levels_valid check (operational_security.valid_session_level(programme_code, level));
  alter table public.assessments add constraint assessments_niveau_actuel_check CHECK (((niveau_actuel IS NULL) OR (niveau_actuel = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text]))));
  alter table public.assessments add constraint assessments_niveau_cible_check CHECK (((niveau_cible IS NULL) OR (niveau_cible = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text]))));
  alter table public.certificates add constraint certificates_niveau_complete_check CHECK ((niveau_complete = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text])));
  alter table public.charges add constraint charges_session_type_check CHECK ((session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text, 'Legacy'::text, 'Online'::text, 'Online One-to-One'::text])));
  alter table public.crm_form_mappings add constraint crm_form_mappings_default_session_type_check CHECK ((default_session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text])));
  alter table public.enrollments add constraint enrollments_session_type_check CHECK (((session_type IS NULL) OR (session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text, 'Online'::text, 'Online One-to-One'::text]))));
  alter table public.groups add constraint groups_niveau_check CHECK ((niveau = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text])));
  alter table public.groups add constraint groups_session_type_check CHECK ((session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text, 'Online'::text, 'Online One-to-One'::text])));
  alter table public.groups add constraint groups_terme_check CHECK ((terme = ANY (ARRAY['Sept–Déc'::text, 'Jan–Mar'::text, 'Avr–Juin'::text, 'Été'::text])));
  alter table public.placement_tests add constraint placement_tests_niveau_recommande_check CHECK (((niveau_recommande IS NULL) OR (niveau_recommande = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text]))));
  alter table public.portfolios add constraint portfolios_niveau_check CHECK (((niveau IS NULL) OR (niveau = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text]))));
  alter table public.portfolios add constraint portfolios_terme_check CHECK ((terme = ANY (ARRAY['Sept–Déc'::text, 'Jan–Mar'::text, 'Avr–Juin'::text, 'Été'::text])));
  alter table public.receipts add constraint receipts_niveau_check CHECK ((niveau = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text, 'CECRL'::text])));
  alter table public.receipts add constraint receipts_session_type_check CHECK (((session_type IS NULL) OR (session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text, 'Legacy'::text, 'Online'::text, 'Online One-to-One'::text]))));
  alter table public.students add constraint students_age_category_check CHECK ((age_category = ANY (ARRAY['Young Learners (6-12)'::text, 'Teens (13-17)'::text, 'Adults (18+)'::text, 'Corporate'::text])));
  alter table public.students add constraint students_niveau_cefr_check CHECK (((niveau_cefr IS NULL) OR (niveau_cefr = ANY (ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text]))));
  alter table public.students add constraint students_session_type_check CHECK ((session_type = ANY (ARRAY['Yearly'::text, 'Adults'::text, 'Summer Camp'::text, 'Communication Junior'::text, 'Communication Adult'::text, 'One-to-One'::text, 'Mise à niveau'::text, 'Other'::text, 'Online'::text, 'Online One-to-One'::text])));
  alter table public.teachers add constraint teachers_niveaux_autorises_check CHECK (((niveaux_autorises IS NULL) OR (niveaux_autorises <@ ARRAY['Pre-Child'::text, 'Child 1'::text, 'Child 2'::text, 'Child 3'::text, 'Child 4'::text, 'Child 5'::text, 'Child 6'::text, 'Junior 1'::text, 'Junior 2'::text, 'Junior 3'::text, 'Junior 4'::text, 'Junior 5'::text, 'Junior 6'::text, 'Beginning 1'::text, 'Beginning 2'::text, 'Beginning 3'::text, 'Beginning 4'::text, 'Beginning 5'::text, 'Beginning 6'::text, 'Intermediate 1'::text, 'Intermediate 2'::text, 'Intermediate 3'::text, 'Intermediate 4'::text, 'Intermediate 5'::text, 'Intermediate 6'::text, 'Advanced 1'::text, 'Advanced 2'::text, 'Advanced 3'::text, 'Advanced 4'::text, 'Advanced 5'::text, 'A1'::text, 'A2'::text, 'B1'::text, 'B2'::text, 'C1'::text, 'C2'::text])));
  raise notice 'Restore 149 part B: the lists are removed and the 148 checks are back';
end $$;

notify pgrst, 'reload schema';
commit;
