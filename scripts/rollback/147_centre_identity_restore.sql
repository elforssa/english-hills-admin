-- Restore for migration 147 (centre identity, plan BRC-r3). Run only with its own owner
-- approval. It can run before or after the application revert: the new build falls back to
-- neutral text without the tables, and the previous build never reads them. Export the
-- identity row first: edits made since the release are lost with the tables.
--
-- What it does: checks that the four portal functions carry exactly the 147 bodies, puts
-- back their 123 bodies verbatim (CREATE OR REPLACE keeps signature, owner, security mode,
-- search_path and grants) and checks the 123 digests; then drops the five new functions,
-- the tables public.centre_logo and public.centre_identity, and the schema centre_security
-- with its helpers. Activity-log entries written by the commands stay. app_config was never
-- changed by 147 and is not touched here.
-- It does NOT remove ledger row 147; a forward migration must bring repository and database
-- back to the same shape before any other release.
-- It refuses, changing nothing, unless 147 is applied. No psql-only command.
begin;

set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.centre_identity') is null then
    raise exception 'Restore 147: migration 147 is not applied (public.centre_identity is absent)' using errcode = '55000';
  end if;
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_message_recipients()'))
       is distinct from '6dfe1ea43b0d9ac4e62c253865fff087'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_send_message(text,text,text,uuid,uuid)'))
       is distinct from '0cd354d07c9f285d0e4a9ee557a1cb53'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_my_messages(text,timestamp with time zone)'))
       is distinct from '89d8c509ea9780ced500f3420f7f1a55'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('portal_security.check_family_address(text,text)'))
       is distinct from 'aa42edd71bb6f8b48dc9552ada098d99' then
    raise exception 'Restore 147: a portal function body is not the expected 147 body' using errcode = '55000';
  end if;
end $$;

-- The four bodies of migration 123, verbatim.
create or replace function portal_security.check_family_address(p_email text, p_role text) returns uuid[]
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_matches uuid[];
begin
  if p_role is null or p_role not in ('parent', 'student') then
    perform portal_security.fail('invalid_role', '22023', 'Rôle d’invitation famille invalide.');
  end if;
  if p_email is null or length(p_email) > 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    perform portal_security.fail('invalid_email', '22023', 'Adresse e-mail invalide.');
  end if;
  if split_part(p_email, '@', 2) = 'english-hills.com' then
    perform portal_security.fail('centre_address', '42501', 'Une adresse du centre ne peut pas ouvrir un compte famille.');
  end if;
  if exists (select 1 from public.profiles p where portal_security.norm_email(p.email) = p_email
      and p.role in ('director', 'admin', 'receptionist', 'teacher')) then
    perform portal_security.fail('staff_address', '42501', 'Cette adresse appartient à un compte du personnel.');
  end if;
  if exists (select 1 from public.teachers t where portal_security.norm_email(t.email) = p_email) then
    perform portal_security.fail('teacher_address', '42501', 'Cette adresse est celle d’une fiche enseignant.');
  end if;
  v_matches := portal_security.family_matches(p_email, p_role);
  if cardinality(v_matches) = 0 then
    perform portal_security.fail('no_match', '22023', 'Aucun apprenant actif ne porte cette adresse.');
  end if;
  if (p_role = 'parent' and cardinality(v_matches) > 4) or (p_role = 'student' and cardinality(v_matches) > 1) then
    perform portal_security.fail('shared_address', '42501',
      'Adresse partagée par plusieurs familles — corrigez les fiches avant d’inviter.');
  end if;
  if p_role = 'student' and exists (select 1 from public.students s where s.deleted_at is null
      and portal_security.norm_email(s.parent_email) = p_email and s.id <> v_matches[1]) then
    perform portal_security.fail('address_is_parent', '42501',
      'Cette adresse est l’adresse parent d’un autre apprenant — corrigez les fiches avant d’inviter.');
  end if;
  return v_matches;
end $$;

create or replace function public.portal_message_recipients()
returns table(recipient_key text, label text, student_ids uuid[])
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
#variable_conflict use_column
declare v_role text := public.get_my_role(); v_teacher uuid := public.get_my_teacher_id();
begin
  if v_role is null or v_role not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  return query
  select * from (
    select 'office'::text, 'Accueil English Hills'::text, null::uuid[]
    where portal_security.office_profile() is not null
    union all
    select 'teacher:' || t.id, t.full_name || ' — enseignant', array_agg(distinct v.sid order by v.sid)
    from public.get_visible_student_ids() v(sid)
    join public.groups g on academic_security.is_group_member(v.sid, g.id)
    join public.teachers t on t.id = g.teacher_id and t.deleted_at is null
    where v_role in ('parent', 'student')
      and exists (select 1 from public.profiles p where p.linked_teacher_id = t.id and p.role = 'teacher')
    group by t.id, t.full_name
    union all
    select k.recipient_key, k.label, array[k.sid] from (
      select distinct on (s.id, fl.relation)
        case fl.relation when 'parent' then 'parent:' else 'learner:' end || s.id as recipient_key,
        case fl.relation when 'parent' then 'Parent de ' || s.full_name else s.full_name end as label,
        s.id as sid, s.full_name, fl.relation
      from public.groups g
      join public.enrollments e on e.group_id = g.id and e.status in ('Validated', 'Trial')
      join public.students s on s.id = e.student_id
      join public.family_links fl on fl.student_id = s.id and fl.status = 'active'
      join public.profiles p on p.id = fl.profile_id
        and p.role = case fl.relation when 'parent' then 'parent' else 'student' end
      where v_role = 'teacher' and g.teacher_id = v_teacher and portal_security.teacher_sees(s.id, g.id)
      order by s.id, fl.relation) k
  ) x
  limit 200;
end $$;

create or replace function public.portal_send_message(p_recipient_key text, p_subject text, p_body text,
  p_reply_to_id uuid default null, p_student_id uuid default null) returns uuid[]
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_role text := public.get_my_role(); v_me public.profiles%rowtype; v_teacher uuid := public.get_my_teacher_id();
  v_kind text; v_target uuid; v_student uuid; v_candidates uuid[]; v_from_name text; v_to_name text;
  v_recipients uuid[]; v_ids uuid[] := '{}'::uuid[]; v_original public.messages%rowtype; v_id uuid; rid uuid;
  v_subject text := btrim(coalesce(p_subject, '')); v_body text := btrim(coalesce(p_body, ''));
begin
  if v_role is null or v_role not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  select * into v_me from public.profiles where id = auth.uid();
  if char_length(v_subject) not between 1 and 200 or char_length(v_body) not between 1 and 4000 then
    perform portal_security.fail('invalid_message', '22023', 'Objet (200) et message (4000) sont requis.');
  end if;
  if not public.consume_rate_limit('email_send:minute') or not public.consume_rate_limit('email_send:hour') then
    perform portal_security.fail('rate_limited', '42501', 'Trop de messages. Patientez avant de réessayer.');
  end if;

  if p_reply_to_id is not null then
    select * into v_original from public.messages m where m.id = p_reply_to_id and m.recipient_profile_id = auth.uid()
      and portal_security.caller_sees_row(m.student_id);
    if v_original.id is null or v_original.sender_profile_id is null then
      perform portal_security.fail('no_linked_account', '42501', 'Ce message ne peut pas recevoir de réponse.');
    end if;
    v_recipients := array[v_original.sender_profile_id];
    v_student := v_original.student_id;
    v_to_name := v_original.from_name;
  else
    v_kind := split_part(coalesce(p_recipient_key, ''), ':', 1);
    if v_kind <> 'office' then
      begin v_target := nullif(split_part(p_recipient_key, ':', 2), '')::uuid;
      exception when invalid_text_representation then v_target := null; end;
      if v_target is null then
        perform portal_security.fail('invalid_recipient', '22023', 'Destinataire inconnu.');
      end if;
    end if;
    if v_kind = 'office' then
      v_recipients := array_remove(array[portal_security.office_profile()], null);
      if cardinality(v_recipients) = 0 then
        perform portal_security.fail('office_not_configured', '42501', 'L’accueil n’est pas encore joignable par messagerie.');
      end if;
      v_to_name := 'Accueil English Hills';
      if v_role = 'teacher' then
        if p_student_id is not null and not portal_security.teacher_sees(p_student_id, null) then
          perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas dans vos groupes.');
        end if;
        v_student := p_student_id;
      else
        select array_agg(x) into v_candidates from public.get_visible_student_ids() x;
      end if;
    elsif v_kind = 'teacher' and v_role in ('parent', 'student') then
      select array_agg(distinct v.sid) into v_candidates from public.get_visible_student_ids() v(sid)
      where portal_security.teacher_member(v_target, v.sid);
      if coalesce(cardinality(v_candidates), 0) = 0 then
        perform portal_security.fail('invalid_recipient', '42501', 'Cet enseignant n’enseigne pas à vos apprenants.');
      end if;
      select array_agg(p.id) into v_recipients from public.profiles p where p.linked_teacher_id = v_target and p.role = 'teacher';
      v_to_name := (select t.full_name from public.teachers t where t.id = v_target);
    elsif v_kind in ('parent', 'learner') and v_role = 'teacher' then
      if not portal_security.teacher_sees(v_target, null) then
        perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas dans vos groupes.');
      end if;
      v_student := v_target;
      select array_agg(fl.profile_id order by fl.profile_id) into v_recipients from public.family_links fl
      join public.profiles p on p.id = fl.profile_id
      where fl.student_id = v_target and fl.status = 'active'
        and fl.relation = case v_kind when 'parent' then 'parent' else 'self' end
        and p.role = case v_kind when 'parent' then 'parent' else 'student' end;
      v_to_name := (select case v_kind when 'parent' then 'Parent de ' || s.full_name else s.full_name end
        from public.students s where s.id = v_target);
    else
      perform portal_security.fail('invalid_recipient', '22023', 'Destinataire inconnu.');
    end if;
    -- A family sender names the learner the message is about.
    if v_role in ('parent', 'student') then
      if p_student_id is not null then
        if not p_student_id = any(coalesce(v_candidates, '{}'::uuid[])) then
          perform portal_security.fail('not_linked', '42501', 'Cet apprenant n’est pas lié à votre compte.');
        end if;
        v_student := p_student_id;
      elsif coalesce(cardinality(v_candidates), 0) = 1 then
        v_student := v_candidates[1];
      else
        perform portal_security.fail('student_required', '22023', 'Choisissez l’apprenant concerné.');
      end if;
    end if;
  end if;
  if coalesce(cardinality(v_recipients), 0) = 0 then
    perform portal_security.fail('no_linked_account', '42501', 'Ce destinataire n’a pas de compte : message impossible.');
  end if;

  v_from_name := case v_role
    when 'teacher' then (select t.full_name from public.teachers t where t.id = v_teacher)
    when 'parent' then 'Parent de ' || (select portal_security.first_name(s.full_name) from public.students s where s.id = v_student)
    else (select s.full_name from public.students s where s.id = v_student) end;
  foreach rid in array v_recipients loop
    insert into public.messages(from_user_email, from_name, to_user_email, to_name, subject, body, type, student_id, read, reply_to_id)
    values (v_me.email, coalesce(v_from_name, 'English Hills'), (select p.email from public.profiles p where p.id = rid),
      v_to_name, v_subject, v_body, 'message', v_student, false, p_reply_to_id)
    returning id into v_id;
    if (select m.recipient_profile_id from public.messages m where m.id = v_id) is distinct from rid then
      perform portal_security.fail('no_linked_account', '42501', 'Ce destinataire n’a pas de compte lié : message impossible.');
    end if;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;

create or replace function public.portal_my_messages(p_box text, p_before timestamptz default null)
returns table(id uuid, created_at timestamptz, subject text, body text, read boolean, counterpart text,
  reply_to_id uuid, student_id uuid, can_reply boolean)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
#variable_conflict use_column
begin
  if public.get_my_role() is null or public.get_my_role() not in ('teacher', 'parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Messagerie réservée aux espaces enseignant et famille.');
  end if;
  if p_box is null or p_box not in ('inbox', 'sent') then
    perform portal_security.fail('invalid_box', '22023', 'Boîte inconnue.');
  end if;
  return query
  select m.id, m.created_at, m.subject, m.body, m.read,
    case when p_box = 'inbox' then coalesce(m.from_name, 'English Hills') else coalesce(m.to_name, 'Destinataire') end,
    m.reply_to_id, m.student_id, p_box = 'inbox' and m.sender_profile_id is not null
  from public.messages m
  where (case when p_box = 'inbox' then m.recipient_profile_id else m.sender_profile_id end) = auth.uid()
    and portal_security.caller_sees_row(m.student_id)
    and (p_before is null or m.created_at < p_before)
  order by m.created_at desc, m.id desc
  limit 100;
end $$;

do $$ begin
  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_message_recipients()'))
       is distinct from '2d56453d87e955313079a680269f186b'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_send_message(text,text,text,uuid,uuid)'))
       is distinct from '442e6236a539161f6f3457b472ad4eb0'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.portal_my_messages(text,timestamp with time zone)'))
       is distinct from '5c9ebaccefea31ef84c99b5e2b0da750'
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('portal_security.check_family_address(text,text)'))
       is distinct from '64a7f4a504a1a6ec25aa1cc3d47bc69a' then
    raise exception 'Restore 147: a restored body does not have its 123 digest' using errcode = '55000';
  end if;
end $$;

drop function public.clear_centre_logo(timestamptz);
drop function public.set_centre_logo(bytea, text, integer, integer, timestamptz);
drop function public.set_centre_identity(jsonb, timestamptz);
drop function public.get_centre_logo();
drop function public.get_centre_identity();
drop table public.centre_logo;
drop table public.centre_identity;
drop function centre_security.short_name();
drop function centre_security.staff_email_domain();
drop function centre_security.logo_has_alpha(bytea);
drop function centre_security.png_dimension(bytea, integer);
drop function centre_security.logo_signature_ok(bytea, text);
drop function centre_security.domain_ok(text);
drop function centre_security.phone_ok(text);
drop function centre_security.link_ok(text);
drop function centre_security.email_ok(text);
drop function centre_security.name_ok(text, integer);
drop function centre_security.text_ok(text, integer, boolean);
drop schema centre_security;

notify pgrst, 'reload schema';

commit;
