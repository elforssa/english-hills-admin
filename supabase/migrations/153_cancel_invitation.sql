-- Cancelling an invitation (plan GCI-r1, docs/architecture/plans/group-category-invitation-cancel.md;
-- approved by the owner on 2027-01-01 with D1–D11 = A). Migration 153, after 152. PR 2 of the plan.
--
-- Functions only: no table, no column, no rule (policy) and no row is changed by the migration itself.
--  1. portal_security.remove_roleless_account(p_user uuid) — private, executable by no client role. The
--     ONLY place that deletes a sign-in account (auth.users). Read under lock at that moment, the account
--     must not be the caller and its profile must be absent or hold the role 'pending'; otherwise it is
--     left alone. The deletion runs in its own protected block: a row that refuses it (23503 / 23001: an
--     author of finance, CRM, storage or list rows, which a role-less account cannot be) keeps the account
--     and the function answers false. It answers true only when the account was deleted (its profile,
--     sessions, identities and one-time links go with it: every Auth table cascades; the profile's deletion
--     writes the existing journal line in the caller's name).
--  2. public.cancel_invitation(p_invitation_id uuid) — director: any invitation; admin: parent, learner,
--     teacher (who may send may cancel, D6). Cancels that line of public.pending_roles.
--  3. public.cancel_family_invitation(p_link_id uuid) — director, admin, accueil (capability invite_family,
--     portal_security.require_family_inviter): from a waiting family link, cancels the invitation it belongs
--     to, only when that invitation is for a parent or a learner. Accueil receives { cancelled } only.
--  4. public.remove_pending_account(p_user_id uuid) — director, admin (D7): removes an account with the
--     role 'pending' that has no invitation line; refused on an account with a role, on oneself, and while
--     a line exists (« Annuler l’invitation »).
--  5. portal_security.queue_role_invitation(text, text) — re-created from its latest cumulative definition
--     (migration 135, verified byte for byte below) with ONE added step (D8): after the address lock and the
--     role lock, a sign-in account at that address with no profile (the orphan of pull request #140) is
--     removed by the private helper; if it cannot be, the invitation is refused with « Un ancien compte
--     existe encore pour cette adresse. Contactez le support. » (PT409, hint portal.orphan_account). Every
--     other line is the 135 text.
--
-- One cancellation, in order: the caller's role; the line's address (none: PT409 portal.invitation_gone);
-- the address lock, then the role lock (role_security.director_guard), the order every invitation command
-- takes them, so no new lock order and no new deadlock; the line read again for update (gone: the same
-- refusal); the caller checked against the line's role as it is now (42501 portal.forbidden); the sign-in
-- account of that address found and its profile locked; the line deleted (its waiting family links and its
-- teacher record reference go with it); a role-less account removed through the helper (D5 = A), an account
-- with a role never touched; one journal line (D9: who, when, which role, who had invited, when it was sent
-- and when it expired, the learners and teacher record concerned, whether an account was removed or kept;
-- never the e-mail address).
--
-- It stops before any change (SQLSTATE 55000) unless: the ledger's ceiling is 152 with no row 153;
-- portal_security.queue_role_invitation is byte for byte the definition of 135; none of the four new names
-- exists; the role running it may delete from auth.users (the privilege, and row security off or bypassed).
--
-- One transaction: the file holds its own begin and commit (as 144 to 152 do); a release wrapper that adds
-- its own transaction strips these two lines and keeps everything between. No psql-only command.
-- Restore: scripts/rollback/153_cancel_invitation_restore.sql (application first, then the database). A
-- cancelled invitation and a removed account do not come back.

begin;

set local lock_timeout = '5s';

do $$
begin
  -- 1. The ledger's ceiling.
  if to_regclass('supabase_migrations.schema_migrations') is null
     or (select max(version) from supabase_migrations.schema_migrations) is distinct from '152'
     or exists (select 1 from supabase_migrations.schema_migrations where version = '153') then
    raise exception 'Migration 153: the ledger''s ceiling is not 152' using errcode = '55000';
  end if;
  -- 2. queue_role_invitation is the definition of 135 (its body, owner-run, pinned search path).
  if (select md5(p.prosrc) || '|' || p.prosecdef || '|' || coalesce(p.proconfig::text, '')
      from pg_proc p where p.oid = to_regprocedure('portal_security.queue_role_invitation(text,text)'))
     is distinct from '9dfa395a14db0c0ffc9d19e79a94d47c|true|{"search_path=pg_catalog, pg_temp"}' then
    raise exception 'Migration 153: portal_security.queue_role_invitation is missing or not the definition of 135' using errcode = '55000';
  end if;
  -- 3. The new names are absent.
  if to_regprocedure('public.cancel_invitation(uuid)') is not null
     or to_regprocedure('public.cancel_family_invitation(uuid)') is not null
     or to_regprocedure('public.remove_pending_account(uuid)') is not null
     or to_regprocedure('portal_security.remove_roleless_account(uuid)') is not null then
    raise exception 'Migration 153: an object with one of the new names already exists' using errcode = '55000';
  end if;
  -- 4. The role running the migration (the owner of the new functions) may delete a sign-in account.
  if not has_schema_privilege(current_user, 'auth', 'usage') then
    raise exception 'Migration 153: the role % may not delete from auth.users', current_user using errcode = '55000';
  end if;
  if to_regclass('auth.users') is null
     or not coalesce(has_table_privilege(current_user, to_regclass('auth.users'), 'delete'), false)
     or exists (select 1 from pg_class c, pg_roles r where c.oid = to_regclass('auth.users') and r.rolname = current_user
                and c.relrowsecurity and not r.rolbypassrls and not r.rolsuper) then
    raise exception 'Migration 153: the role % may not delete from auth.users', current_user using errcode = '55000';
  end if;
end $$;

-- 1. The only place that deletes a sign-in account. Private: no role can call it.
create function portal_security.remove_roleless_account(p_user uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_role text; v_has_profile boolean;
begin
  if p_user is null or p_user = auth.uid() then return false; end if;
  perform 1 from auth.users u where u.id = p_user for update;
  if not found then return false; end if;
  select p.role into v_role from public.profiles p where p.id = p_user for update;
  v_has_profile := found;
  if v_has_profile and v_role is distinct from 'pending' then return false; end if;
  begin
    delete from auth.users u where u.id = p_user;
  exception when foreign_key_violation or restrict_violation then
    return false;
  end;
  return true;
end $$;
comment on function portal_security.remove_roleless_account(uuid) is
  'The only place that deletes a sign-in account: only one that is not the caller and whose profile is absent or pending, read under lock; a refusing row keeps it (plan GCI-r1, migration 153).';
revoke all on function portal_security.remove_roleless_account(uuid) from public, anon, authenticated, service_role;

-- 2. Cancel one invitation line (director: any role; admin: parent, learner, teacher).
create function public.cancel_invitation(p_invitation_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor text; v_email text; v_line public.pending_roles%rowtype;
  v_students uuid[]; v_links integer; v_account uuid; v_account_role text; v_has_profile boolean;
  v_state text := 'none'; v_removed boolean := false;
begin
  v_actor := portal_security.require_manager();
  select portal_security.norm_email(r.email) into v_email from public.pending_roles r where r.id = p_invitation_id;
  if v_email is null then
    perform portal_security.fail('invitation_gone', 'PT409', 'Cette invitation n’existe plus : elle a été acceptée, remplacée ou déjà annulée. Rechargez.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal.invite:' || v_email, 0));
  update role_security.director_guard set director_count = director_count where singleton;
  select * into v_line from public.pending_roles r where r.id = p_invitation_id for update;
  if v_line.id is null then
    perform portal_security.fail('invitation_gone', 'PT409', 'Cette invitation n’existe plus : elle a été acceptée, remplacée ou déjà annulée. Rechargez.');
  end if;
  if not (v_actor = 'director' or (v_actor = 'admin' and v_line.role in ('parent', 'student', 'teacher'))) then
    perform portal_security.fail('forbidden', '42501', 'Seule la direction peut annuler une invitation du personnel.');
  end if;
  select u.id into v_account from auth.users u where lower(btrim(u.email)) = v_email order by u.created_at, u.id limit 1;
  if v_account is not null then
    select p.role into v_account_role from public.profiles p where p.id = v_account for update;
    v_has_profile := found;
  end if;
  select coalesce(array_agg(fl.student_id order by fl.student_id), '{}'), count(*) into v_students, v_links
    from public.family_links fl where fl.pending_role_id = v_line.id and fl.status = 'pending';
  delete from public.pending_roles r where r.id = v_line.id;
  if v_account is not null then
    if v_has_profile and v_account_role is distinct from 'pending' then
      v_state := 'has_role';
    else
      v_removed := portal_security.remove_roleless_account(v_account);
      v_state := case when v_removed then 'removed' else 'kept' end;
    end if;
  end if;
  perform portal_security.log('DELETE', 'pending_roles', v_line.id, jsonb_build_object(
    'cancelled', true, 'role', v_line.role, 'invited_by', v_line.invited_by, 'sent_at', v_line.updated_at,
    'expires_at', v_line.expires_at, 'links_removed', v_links, 'student_ids', to_jsonb(v_students),
    'teacher_id', v_line.teacher_id, 'account', v_state));
  return jsonb_build_object('cancelled', true, 'role', v_line.role, 'accountRemoved', v_removed, 'linksRemoved', v_links);
end $$;
comment on function public.cancel_invitation(uuid) is
  'Cancel a waiting or expired invitation and remove its role-less sign-in account (director: any role; admin: parent, learner, teacher). Plan GCI-r1, migration 153.';

-- 3. Cancel the invitation a waiting family link belongs to (director, admin, accueil; parent or learner only).
create function public.cancel_family_invitation(p_link_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_actor text; v_queue uuid; v_email text; v_line public.pending_roles%rowtype;
  v_students uuid[]; v_links integer; v_account uuid; v_account_role text; v_has_profile boolean;
  v_state text := 'none'; v_removed boolean := false;
begin
  v_actor := portal_security.require_family_inviter();
  select fl.pending_role_id into v_queue from public.family_links fl where fl.id = p_link_id and fl.status = 'pending';
  select portal_security.norm_email(r.email) into v_email from public.pending_roles r where r.id = v_queue;
  if v_email is null then
    perform portal_security.fail('invitation_gone', 'PT409', 'Cette invitation n’existe plus : elle a été acceptée, remplacée ou déjà annulée. Rechargez.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal.invite:' || v_email, 0));
  update role_security.director_guard set director_count = director_count where singleton;
  select * into v_line from public.pending_roles r where r.id = v_queue for update;
  if v_line.id is null or not exists (select 1 from public.family_links fl
      where fl.id = p_link_id and fl.pending_role_id = v_line.id and fl.status = 'pending') then
    perform portal_security.fail('invitation_gone', 'PT409', 'Cette invitation n’existe plus : elle a été acceptée, remplacée ou déjà annulée. Rechargez.');
  end if;
  if v_line.role not in ('parent', 'student') then
    perform portal_security.fail('forbidden', '42501', 'Seule une invitation de parent ou d’apprenant s’annule depuis le dossier.');
  end if;
  select u.id into v_account from auth.users u where lower(btrim(u.email)) = v_email order by u.created_at, u.id limit 1;
  if v_account is not null then
    select p.role into v_account_role from public.profiles p where p.id = v_account for update;
    v_has_profile := found;
  end if;
  select coalesce(array_agg(fl.student_id order by fl.student_id), '{}'), count(*) into v_students, v_links
    from public.family_links fl where fl.pending_role_id = v_line.id and fl.status = 'pending';
  delete from public.pending_roles r where r.id = v_line.id;
  if v_account is not null then
    if v_has_profile and v_account_role is distinct from 'pending' then
      v_state := 'has_role';
    else
      v_removed := portal_security.remove_roleless_account(v_account);
      v_state := case when v_removed then 'removed' else 'kept' end;
    end if;
  end if;
  perform portal_security.log('DELETE', 'pending_roles', v_line.id, jsonb_build_object(
    'cancelled', true, 'role', v_line.role, 'invited_by', v_line.invited_by, 'sent_at', v_line.updated_at,
    'expires_at', v_line.expires_at, 'links_removed', v_links, 'student_ids', to_jsonb(v_students),
    'teacher_id', v_line.teacher_id, 'account', v_state));
  if v_actor = 'receptionist' then
    return jsonb_build_object('cancelled', true);
  end if;
  return jsonb_build_object('cancelled', true, 'role', v_line.role, 'accountRemoved', v_removed, 'linksRemoved', v_links);
end $$;
comment on function public.cancel_family_invitation(uuid) is
  'From a waiting family link, cancel its parent or learner invitation and remove the role-less sign-in account (director, admin, accueil). Plan GCI-r1, migration 153.';

-- 4. Remove a waiting account that has no invitation line (director, admin; D7).
create function public.remove_pending_account(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_email text; v_role text; v_removed boolean;
begin
  perform portal_security.require_manager();
  if p_user_id is not distinct from auth.uid() then
    perform portal_security.fail('forbidden', '42501', 'Vous ne pouvez pas supprimer votre propre compte.');
  end if;
  select portal_security.norm_email(u.email) into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then
    perform portal_security.fail('account_gone', 'PT409', 'Ce compte n’existe plus. Rechargez.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal.invite:' || v_email, 0));
  update role_security.director_guard set director_count = director_count where singleton;
  select p.role into v_role from public.profiles p where p.id = p_user_id for update;
  if not found or not exists (select 1 from auth.users u where u.id = p_user_id) then
    perform portal_security.fail('account_gone', 'PT409', 'Ce compte n’existe plus. Rechargez.');
  end if;
  if v_role is distinct from 'pending' then
    perform portal_security.fail('account_active', 'PT409', 'Ce compte a un rôle : utilisez la gestion des rôles.');
  end if;
  if exists (select 1 from public.pending_roles r where r.target_user_id = p_user_id
             or portal_security.norm_email(r.email) = v_email) then
    perform portal_security.fail('invitation_pending', 'PT409', 'Une invitation est en attente pour ce compte : utilisez « Annuler l’invitation ».');
  end if;
  v_removed := portal_security.remove_roleless_account(p_user_id);
  return jsonb_build_object('removed', v_removed);
end $$;
comment on function public.remove_pending_account(uuid) is
  'Remove an account that is still pending and has no invitation line (director, admin; plan GCI-r1 D7, migration 153).';

revoke all on function public.cancel_invitation(uuid), public.cancel_family_invitation(uuid), public.remove_pending_account(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.cancel_invitation(uuid), public.cancel_family_invitation(uuid), public.remove_pending_account(uuid)
  to authenticated;

-- 5. queue_role_invitation: the definition of 135 with one added step (D8), marked below.
create or replace function portal_security.queue_role_invitation(p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$ declare
  actor_role text; target public.profiles%rowtype;
  normalized_email text := lower(btrim(p_email)); queue_id uuid; orphan_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if normalized_email is null or length(normalized_email) > 254 or normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal.invite:' || normalized_email, 0));
  update role_security.director_guard set director_count = director_count where singleton;
  -- GCI-r1 D8 (migration 153): a sign-in account at this address with no profile (pull request #140)
  -- is removed; if it cannot be, the invitation is refused. A refused invitation rolls the removal back.
  for orphan_id in select u.id from auth.users u where lower(btrim(u.email)) = normalized_email
      and not exists (select 1 from public.profiles p where p.id = u.id) order by u.id loop
    if not portal_security.remove_roleless_account(orphan_id) then
      perform portal_security.fail('orphan_account', 'PT409', 'Un ancien compte existe encore pour cette adresse. Contactez le support.');
    end if;
  end loop;
  select role into actor_role from public.profiles where id = auth.uid();
  -- Auth email is authoritative. Refuse profile/Auth disagreement, not a
  -- second invitation that could later attach to the wrong identity.
  if exists (select 1 from public.profiles p join auth.users u on u.id=p.id
    where (lower(btrim(p.email))=normalized_email or lower(btrim(u.email))=normalized_email)
    and lower(btrim(p.email)) is distinct from lower(btrim(u.email))) then
    raise exception 'Account email requires reconciliation' using errcode = '23514';
  end if;
  select p.* into target from public.profiles p join auth.users u on u.id=p.id
    where lower(btrim(u.email)) = normalized_email for update of p;
  -- Review N1: her family invitation never replaces a pending staff or teacher invitation.
  if actor_role = 'receptionist' and exists (
    select 1 from public.pending_roles where lower(btrim(email))=normalized_email and role not in ('parent', 'student')
  ) then
    perform portal_security.fail('staff_invitation_pending', 'PT409',
      'Une invitation du personnel est déjà en attente à cette adresse. Seule la direction ou l’administration peut la remplacer.');
  end if;
  if actor_role is distinct from 'director' and exists (
    select 1 from public.pending_roles where lower(btrim(email))=normalized_email and role='receptionist'
  ) then raise exception 'Director required for receptionist invitation' using errcode='42501'; end if;
  -- RPW-r2 item 7: reception invites families only (parent or student, a new or same-role
  -- account, at an address a learner's dossier carries); assert_transition is not widened.
  if actor_role = 'receptionist' then
    if p_role is null or p_role not in ('parent', 'student')
      or coalesce(target.role, 'pending') not in ('pending', 'parent', 'student')
      or cardinality(portal_security.family_matches(normalized_email, p_role)) = 0 then
      raise exception 'Forbidden role transition' using errcode = '42501';
    end if;
  else
    perform role_security.assert_transition(actor_role, coalesce(target.role, 'pending'), p_role);
  end if;
  if target.id is not null and target.role <> 'pending' then
    if target.role <> p_role then
      raise exception 'Use explicit role management for an existing account' using errcode = '23514';
    end if;
    delete from public.pending_roles where lower(btrim(email)) = normalized_email;
    return jsonb_build_object('success', true, 'alreadyRegistered', true, 'needsDelivery', false,
      'userId', target.id, 'role', target.role, 'email', normalized_email);
  end if;
  insert into public.pending_roles(email,role,invited_by,target_user_id,expires_at)
    values(normalized_email,p_role,auth.uid(),target.id,now()+interval '7 days')
    on conflict (lower(btrim(email))) do update set role=excluded.role,
      invited_by=excluded.invited_by, target_user_id=excluded.target_user_id,
      expires_at=excluded.expires_at, teacher_id=null
    returning id into queue_id;
  delete from public.family_links where pending_role_id = queue_id and status = 'pending';
  insert into public.activity_log(actor_id,action,target_table,target_id,changed_columns,after)
    values(auth.uid(),'INSERT','pending_roles',queue_id,array['role','invited_by','target_user_id','expires_at'],
      jsonb_build_object('role',p_role,'invited_by',auth.uid(),'target_user_id',target.id));
  return jsonb_build_object('success',true,'alreadyRegistered',target.id is not null,
    'needsDelivery',not exists(select 1 from auth.users where id=target.id and email_confirmed_at is not null),
    'userId',target.id,'role',p_role,'email',normalized_email,'queueId',queue_id);
end $$;

notify pgrst, 'reload schema';

commit;
