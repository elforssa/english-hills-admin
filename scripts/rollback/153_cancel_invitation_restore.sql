-- Restore for migration 153 (cancelling an invitation, plan GCI-r1). Run only with its own owner
-- approval, and only AFTER the application is reverted: the new build calls the three commands this
-- restore removes. Through the same handshake, dry run and real run as an apply.
--
-- What it does: drops public.cancel_invitation(uuid), public.cancel_family_invitation(uuid),
-- public.remove_pending_account(uuid) and portal_security.remove_roleless_account(uuid), then puts
-- portal_security.queue_role_invitation(text, text) back to its definition of migration 135 (the text
-- below is copied from 135 unchanged). It changes no other object and no row.
--
-- What does not come back: a cancelled invitation, a removed sign-in account (the person is invited
-- again), and an orphan account an invitation cleared. The journal lines stay.
--
-- It refuses, changing nothing, when 153 is only partly applied (the four functions and the 153 body of
-- queue_role_invitation are counted as five parts); run on a database where 153 is already undone, it
-- changes nothing. It does NOT remove ledger row 153; a forward migration must bring repository and
-- database back to the same shape before any other release. No psql-only command.
begin;

set local lock_timeout = '5s';

do $$
declare
  v_parts integer;
  v_queue text := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('portal_security.queue_role_invitation(text,text)'));
begin
  if v_queue is null or v_queue not in ('9dfa395a14db0c0ffc9d19e79a94d47c', 'eb9ff4f42d8a096e9754f831ba10be82') then
    raise exception 'Restore 153: portal_security.queue_role_invitation is missing or neither the 135 nor the 153 definition' using errcode = '55000';
  end if;
  v_parts := (to_regprocedure('public.cancel_invitation(uuid)') is not null)::integer
    + (to_regprocedure('public.cancel_family_invitation(uuid)') is not null)::integer
    + (to_regprocedure('public.remove_pending_account(uuid)') is not null)::integer
    + (to_regprocedure('portal_security.remove_roleless_account(uuid)') is not null)::integer
    + (v_queue = 'eb9ff4f42d8a096e9754f831ba10be82')::integer;
  if v_parts not in (0, 5) then
    raise exception 'Restore 153: only part of migration 153 is in place (% of 5 parts)', v_parts using errcode = '55000';
  end if;
  if v_parts = 0 then
    raise notice 'Restore 153: migration 153 is already undone; nothing to do';
  end if;
end $$;

drop function if exists public.cancel_invitation(uuid);
drop function if exists public.cancel_family_invitation(uuid);
drop function if exists public.remove_pending_account(uuid);
drop function if exists portal_security.remove_roleless_account(uuid);

-- The definition of migration 135, unchanged.
create or replace function portal_security.queue_role_invitation(p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$ declare
  actor_role text; target public.profiles%rowtype;
  normalized_email text := lower(btrim(p_email)); queue_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if normalized_email is null or length(normalized_email) > 254 or normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal.invite:' || normalized_email, 0));
  update role_security.director_guard set director_count = director_count where singleton;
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
