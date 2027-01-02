-- Release 153 post-check probes (plan GCI-r1), given to make-wrapper.mjs with --probes. They run inside
-- the wrapper, after the migration and before its commit, the same text for every centre; any failure
-- raises R2_POST_* and nothing is kept. The ledger 001–153 and the digests of every other object are
-- proved by the wrapper itself (R2_POST_LEDGER, R2_POST_DIGEST). Counts and yes/no values only.
do $centres_probe$
begin
  -- The four new functions and the re-created queue_role_invitation: owner-run, pinned search path.
  if (select count(*) from pg_proc p
      where p.oid in (coalesce(to_regprocedure('public.cancel_invitation(uuid)')::oid, 0::oid),
                      coalesce(to_regprocedure('public.cancel_family_invitation(uuid)')::oid, 0::oid),
                      coalesce(to_regprocedure('public.remove_pending_account(uuid)')::oid, 0::oid),
                      coalesce(to_regprocedure('portal_security.remove_roleless_account(uuid)')::oid, 0::oid),
                      coalesce(to_regprocedure('portal_security.queue_role_invitation(text,text)')::oid, 0::oid))
        and p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp']) <> 5 then
    raise exception 'R2_POST_INVITATIONS: a function of 153 is missing or not owner-run with a pinned search path' using errcode = 'P0001';
  end if;
  -- queue_role_invitation is the 153 body (the 135 text with the one added step).
  if (select md5(p.prosrc) from pg_proc p where p.oid = 'portal_security.queue_role_invitation(text,text)'::regprocedure)
     is distinct from 'eb9ff4f42d8a096e9754f831ba10be82' then
    raise exception 'R2_POST_INVITATIONS: queue_role_invitation is not the 153 definition' using errcode = 'P0001';
  end if;
  -- The three commands: executable by authenticated only; the helper by no client role.
  if not has_function_privilege('authenticated', 'public.cancel_invitation(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.cancel_family_invitation(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.remove_pending_account(uuid)', 'execute') then
    raise exception 'R2_POST_INVITATIONS: authenticated may not execute a command of 153' using errcode = 'P0001';
  end if;
  if has_function_privilege('anon', 'public.cancel_invitation(uuid)', 'execute')
     or has_function_privilege('anon', 'public.cancel_family_invitation(uuid)', 'execute')
     or has_function_privilege('anon', 'public.remove_pending_account(uuid)', 'execute')
     or has_function_privilege('service_role', 'public.cancel_invitation(uuid)', 'execute')
     or has_function_privilege('service_role', 'public.cancel_family_invitation(uuid)', 'execute')
     or has_function_privilege('service_role', 'public.remove_pending_account(uuid)', 'execute')
     or has_function_privilege('public', 'public.cancel_invitation(uuid)', 'execute')
     or has_function_privilege('public', 'public.cancel_family_invitation(uuid)', 'execute')
     or has_function_privilege('public', 'public.remove_pending_account(uuid)', 'execute') then
    raise exception 'R2_POST_ANON: anon, service_role or PUBLIC may execute a command of 153' using errcode = 'P0001';
  end if;
  if has_function_privilege('anon', 'portal_security.remove_roleless_account(uuid)', 'execute')
     or has_function_privilege('authenticated', 'portal_security.remove_roleless_account(uuid)', 'execute')
     or has_function_privilege('service_role', 'portal_security.remove_roleless_account(uuid)', 'execute')
     or has_function_privilege('public', 'portal_security.remove_roleless_account(uuid)', 'execute') then
    raise exception 'R2_POST_INVITATIONS: a client role may execute the private helper of 153' using errcode = 'P0001';
  end if;
  -- No row was written: no invitation line, profile or family link was changed by this transaction.
  if exists (select 1 from public.pending_roles r where r.updated_at >= now())
     or exists (select 1 from public.profiles p where p.updated_at >= now())
     or exists (select 1 from public.activity_log a where a.created_at >= now() and a.target_table in ('pending_roles', 'profiles')) then
    raise exception 'R2_POST_ROWS: an invitation line or a profile was changed' using errcode = 'P0001';
  end if;
end $centres_probe$;
