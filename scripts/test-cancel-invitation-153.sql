-- Cancelling an invitation (migration 153, plan GCI-r1): synthetic local fixtures, fully rolled back. Run
-- on a clean database at 153.
--   The objects: the four functions owner-run with a pinned search path; the three commands executable by
--   authenticated only, the private helper by no client role; queue_role_invitation the 153 body.
--   Who may cancel which role (invariant 7): every role of line × the six roles, a signed-out caller and the
--   anonymous role, through cancel_invitation; through cancel_family_invitation, a link only, refused on a
--   teacher or staff invitation; accueil's answer is { cancelled } only.
--   A line replaced by a staff invitation is refused to an admin (the line's current role); an expired line
--   is cancelled; gone, active, revoked and unknown lines and links answer portal.invitation_gone.
--   Stop condition 4 / invariant 4: a line whose account holds any of the six roles (the caller's own
--   account and the last director included) is deleted and the account is never changed or removed; the
--   helper refuses such an account, the caller, and is callable by no client role.
--   An account named by a row that refuses its deletion is kept and reported (accountRemoved false,
--   account 'kept'); waiting links and the teacher reference go, the learners and the teacher record stay;
--   accueil may edit the teacher's address again; the journal line and its content, with no address in it.
--   remove_pending_account: removed; refused on an account with a role, on oneself, while a line exists, on
--   an unknown account, and to every other role.
--   D8: an orphan (account without profile) is cleared by a new invitation; refused (portal.orphan_account)
--   when a row refuses its deletion; a refused invitation rolls the clearing back. Invariant 8.
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('6c153000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
-- Run q as a caller: 1–6 the fixture accounts, 0 signed out (authenticated, no subject), -1 the anonymous
-- role. Answers the jsonb result as text, or 'ERR <sqlstate> <hint>'. A refusal changes nothing (its
-- subtransaction is rolled back).
create function pg_temp.try(caller integer, q text) returns text language plpgsql as $$
declare r jsonb; s text; h text;
begin
  begin
    if caller > 0 then perform pg_temp.act(caller);
    else
      execute 'reset role';
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
      if caller = 0 then execute 'set local role authenticated'; else execute 'set local role anon'; end if;
    end if;
    execute q into r;
    perform pg_temp.owner();
    return coalesce(r::text, 'null');
  exception when others then
    get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint;
    perform pg_temp.owner();
    return 'ERR ' || s || ' ' || coalesce(h, '');
  end;
end $$;
-- A waiting invitation line for an address, with (optionally) the sign-in account Auth creates at delivery
-- (its profile is made 'pending' by handle_new_auth_user).
create function pg_temp.line(addr text, r text, with_account boolean, expires timestamptz default now() + interval '7 days') returns uuid language plpgsql as $$
declare v uuid; begin
  insert into public.pending_roles(email, role, invited_by, expires_at) values (addr, r, pg_temp.id(1), expires) returning id into v;
  if with_account then
    insert into auth.users(id, email, aud, role, created_at, updated_at) values (gen_random_uuid(), addr, 'authenticated', 'authenticated', now(), now());
  end if;
  return v;
end $$;
create function pg_temp.account(addr text) returns uuid language sql as $$
  select id from auth.users where lower(btrim(email)) = lower(btrim(addr)) $$;
create function pg_temp.has_line(addr text) returns boolean language sql as $$
  select exists (select 1 from public.pending_roles where lower(btrim(email)) = lower(btrim(addr))) $$;
create function pg_temp.role_of(i uuid) returns text language sql as $$ select role from public.profiles where id = i $$;
-- Every row of an account, hashed: its Auth row (without the times Auth itself updates) and its profile.
create function pg_temp.account_hash(i uuid) returns text language sql as $$
  select md5(coalesce((select to_jsonb(u) - 'updated_at' - 'last_sign_in_at' from auth.users u where u.id = i)::text, '<none>')
    || coalesce((select to_jsonb(p)::text from public.profiles p where p.id = i), '<none>')) $$;
grant execute on all functions in schema pg_temp to public;

-- ── The objects ───────────────────────────────────────────────────────────
select pg_temp.ok(max(version) = '153', 'run on a database at 153') from supabase_migrations.schema_migrations;
select pg_temp.ok((select count(*) from pg_proc p where p.oid in ('public.cancel_invitation(uuid)'::regprocedure,
    'public.cancel_family_invitation(uuid)'::regprocedure, 'public.remove_pending_account(uuid)'::regprocedure,
    'portal_security.remove_roleless_account(uuid)'::regprocedure, 'portal_security.queue_role_invitation(text,text)'::regprocedure)
  and p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp'] and p.proowner = 'postgres'::regrole) = 5,
  'the five functions run with the owner''s rights and a pinned search path');
select pg_temp.ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute') and not has_function_privilege('public', f, 'execute'),
  f || ': authenticated only')
  from unnest(array['public.cancel_invitation(uuid)', 'public.cancel_family_invitation(uuid)', 'public.remove_pending_account(uuid)']) f;
select pg_temp.ok(not has_function_privilege(r, 'portal_security.remove_roleless_account(uuid)', 'execute'), r || ' cannot execute the helper')
  from unnest(array['public', 'anon', 'authenticated', 'service_role']) r;
select pg_temp.ok(md5(prosrc) = 'eb9ff4f42d8a096e9754f831ba10be82', 'queue_role_invitation is the 153 body')
  from pg_proc where oid = 'portal_security.queue_role_invitation(text,text)'::regprocedure;
-- The only function body that deletes from auth.users is the helper.
select pg_temp.ok((select array_agg(n.nspname || '.' || p.proname order by 1) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('auth', 'pg_catalog', 'information_schema', 'extensions', 'graphql', 'graphql_public', 'realtime', 'storage', 'vault', 'supabase_functions', 'net', 'pgsodium', 'cron')
    and p.prosrc ~* 'delete\s+from\s+auth\.users') = array['portal_security.remove_roleless_account'],
  'the helper is the only function that deletes a sign-in account');

-- ── Accounts: 1 director, 2 admin, 3 accueil, 4 teacher, 5 parent, 6 learner ──
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'gci153-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now() from generate_series(1, 6) i;
update public.profiles p set role = r.role, full_name = 'Synthetic ' || r.role
from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student')) r(i, role)
where p.id = pg_temp.id(r.i);
insert into public.teachers(id, full_name, email) values (pg_temp.id(200), 'Synthetic teacher record', 'gci153.teacher@example.test');
insert into public.students(id, full_name, status, session_type, age_category, email, parent_email) values
  (pg_temp.id(300), 'Synthetic child A', 'Prospect', 'Yearly', 'Young Learners (6-12)', null, 'gci153.parent@example.test'),
  (pg_temp.id(301), 'Synthetic child B', 'Prospect', 'Yearly', 'Young Learners (6-12)', null, 'gci153.parent@example.test'),
  (pg_temp.id(302), 'Synthetic teen', 'Prospect', 'Yearly', 'Teens (13-17)', 'gci153.teen@example.test', 'gci153.parent2@example.test');

-- ── Who may cancel which role, through cancel_invitation (invariant 7) ──────
do $$
declare
  lr text; c integer; v uuid; addr text; got text; allowed boolean; n integer := 0;
  callers constant text[] := array['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'];
begin
  foreach lr in array array['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'] loop
    for c in -1..6 loop
      n := n + 1;
      addr := format('who-%s-%s@example.test', lr, c + 1);
      v := pg_temp.line(addr, lr, true);
      got := pg_temp.try(c, format('select public.cancel_invitation(%L)', v));
      allowed := c = 1 or (c = 2 and lr in ('parent', 'student', 'teacher'));
      if allowed then
        if got is distinct from jsonb_build_object('cancelled', true, 'role', lr, 'accountRemoved', true, 'linksRemoved', 0)::text then
          raise exception 'FAIL: % cancelling a % invitation answered %', coalesce(callers[c], c::text), lr, got;
        end if;
        if pg_temp.has_line(addr) or pg_temp.account(addr) is not null then
          raise exception 'FAIL: % cancelling a % invitation left the line or the account', callers[c], lr;
        end if;
      else
        if got not like (case when c = -1 then 'ERR 42501 %' else 'ERR 42501 portal.forbidden' end) then
          raise exception 'FAIL: caller % on a % invitation answered %', c, lr, got;
        end if;
        if not pg_temp.has_line(addr) or pg_temp.role_of(pg_temp.account(addr)) is distinct from 'pending' then
          raise exception 'FAIL: a refused cancellation (caller %, %) changed something', c, lr;
        end if;
      end if;
    end loop;
  end loop;
  perform pg_temp.ok(n = 48, 'the full table: six line roles × eight callers');
end $$;

-- ── Through a family link (cancel_family_invitation) ──────────────────────
-- A parent invitation for two learners, prepared by the director (two waiting links).
select pg_temp.act(1);
select public.prepare_family_invitation('gci153.parent@example.test', 'parent', array[pg_temp.id(300), pg_temp.id(301)]);
select pg_temp.owner();
insert into auth.users(id, email, aud, role, created_at, updated_at) values (pg_temp.id(50), 'gci153.parent@example.test', 'authenticated', 'authenticated', now(), now());
select pg_temp.ok((select count(*) from public.family_links where invite_email = 'gci153.parent@example.test' and status = 'pending') = 2, 'two waiting links');
create temporary table fam as select id, student_id from public.family_links where invite_email = 'gci153.parent@example.test';
create temporary table qid as select id from public.pending_roles where email = 'gci153.parent@example.test';
grant select on fam, qid to public;
-- Refused to the teacher, the parent, the learner, a signed-out caller and the anonymous role.
select pg_temp.ok(pg_temp.try(c, format('select public.cancel_family_invitation(%L)', (select min(id::text)::uuid from fam)))
  like case when c = -1 then 'ERR 42501 %' else 'ERR 42501 portal.forbidden' end, 'family link refused to caller ' || c)
  from unnest(array[4, 5, 6, 0, -1]) c;
-- Accueil may not use cancel_invitation on it, even knowing the id.
select pg_temp.ok(pg_temp.try(3, format('select public.cancel_invitation(%L)', (select id from qid))) = 'ERR 42501 portal.forbidden',
  'accueil: cancel_invitation refused');
select pg_temp.ok(pg_temp.has_line('gci153.parent@example.test'), 'line kept after the refusals');
-- Accueil cancels through a link; her answer is { cancelled } only.
select pg_temp.ok(pg_temp.try(3, format('select public.cancel_family_invitation(%L)', (select min(id::text)::uuid from fam))) = '{"cancelled": true}',
  'accueil cancels from the link, answer { cancelled } only');
select pg_temp.ok(not pg_temp.has_line('gci153.parent@example.test'), 'the line is gone');
select pg_temp.ok(not exists (select 1 from public.family_links where id in (select id from fam)), 'both waiting links went with it');
select pg_temp.ok((select count(*) from public.students where id in (pg_temp.id(300), pg_temp.id(301))) = 2, 'the learners are untouched');
select pg_temp.ok(pg_temp.account('gci153.parent@example.test') is null, 'the role-less account is removed');
-- The journal line (D9): who, which role, who had invited, the learners, whether an account went; never the address.
select pg_temp.ok((select count(*) from public.activity_log a where a.target_table = 'pending_roles' and a.action = 'DELETE'
    and a.target_id = (select id from qid) and a.actor_id = pg_temp.id(3) and a.after->>'cancelled' = 'true'
    and a.after->>'role' = 'parent' and a.after->>'invited_by' = pg_temp.id(1)::text and a.after->>'account' = 'removed'
    and (a.after->>'links_removed')::int = 2
    and a.after->'student_ids' = jsonb_build_array(least(pg_temp.id(300), pg_temp.id(301)), greatest(pg_temp.id(300), pg_temp.id(301)))
    and a.after ? 'sent_at' and a.after ? 'expires_at' and a.after ? 'teacher_id'
    and (select array_agg(k order by k) from jsonb_object_keys(a.after) k) = array['account', 'cancelled', 'expires_at', 'invited_by',
      'links_removed', 'role', 'sent_at', 'student_ids', 'teacher_id']) = 1, 'the journal line and its content');
select pg_temp.ok((select count(*) from public.activity_log a where a.target_table = 'profiles' and a.action = 'DELETE'
  and a.target_id = pg_temp.id(50) and a.actor_id = pg_temp.id(3)) = 1, 'the profile''s removal is journaled in the canceller''s name');
select pg_temp.ok(not exists (select 1 from public.activity_log a where a.action = 'DELETE' and a.target_table in ('pending_roles', 'profiles')
  and (coalesce(a.before::text, '') || coalesce(a.after::text, '')) ilike '%gci153.parent@%'), 'no journal line of a cancellation carries the address');
-- The director and the admin through a link: full answer.
select pg_temp.act(1);
select public.prepare_family_invitation('gci153.teen@example.test', 'student', array[pg_temp.id(302)]);
select public.prepare_family_invitation('gci153.parent2@example.test', 'parent', array[pg_temp.id(302)]);
select pg_temp.owner();
select pg_temp.ok(pg_temp.try(2, format('select public.cancel_family_invitation(%L)',
    (select id from public.family_links where invite_email = 'gci153.teen@example.test')))
  = '{"role": "student", "cancelled": true, "linksRemoved": 1, "accountRemoved": false}', 'admin through a link: full answer (no account yet)');
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_family_invitation(%L)',
    (select id from public.family_links where invite_email = 'gci153.parent2@example.test')))
  = '{"role": "parent", "cancelled": true, "linksRemoved": 1, "accountRemoved": false}', 'director through a link');
-- Gone, active, revoked, unknown: portal.invitation_gone.
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_family_invitation(%L)', (select min(id::text)::uuid from fam))) = 'ERR PT409 portal.invitation_gone', 'a link already gone');
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_family_invitation(%L)', gen_random_uuid())) = 'ERR PT409 portal.invitation_gone', 'an unknown link');
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_invitation(%L)', gen_random_uuid())) = 'ERR PT409 portal.invitation_gone', 'an unknown line');
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_invitation(%L)', (select id from qid))) = 'ERR PT409 portal.invitation_gone', 'a line already cancelled');
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at)
  values (pg_temp.id(302), 'parent', pg_temp.id(5), 'gci153-5@example.test', 'active', now());
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_family_invitation(%L)',
  (select id from public.family_links where profile_id = pg_temp.id(5)))) = 'ERR PT409 portal.invitation_gone', 'an active link');
-- A waiting link attached to a teacher or a staff invitation: refused, line kept.
do $$
declare lr text; v uuid; l uuid; got text;
begin
  foreach lr in array array['teacher', 'admin', 'receptionist', 'director'] loop
    v := pg_temp.line('famline-' || lr || '@example.test', lr, true);
    insert into public.family_links(student_id, relation, invite_email, pending_role_id, status, created_by)
      values (pg_temp.id(302), 'parent', 'famline-' || lr || '@example.test', v, 'pending', pg_temp.id(1)) returning id into l;
    foreach got in array array[pg_temp.try(3, format('select public.cancel_family_invitation(%L)', l)),
                               pg_temp.try(1, format('select public.cancel_family_invitation(%L)', l))] loop
      if got is distinct from 'ERR 42501 portal.forbidden' then raise exception 'FAIL: a link on a % invitation answered %', lr, got; end if;
    end loop;
    if not pg_temp.has_line('famline-' || lr || '@example.test') then raise exception 'FAIL: % line lost', lr; end if;
  end loop;
end $$;

-- ── The line's current role; an expired line ──────────────────────────────
select pg_temp.line('replaced@example.test', 'parent', true) \gset replaced_
select pg_temp.act(1);
select public.prepare_role_invitation('replaced@example.test', 'admin');
select pg_temp.owner();
select pg_temp.ok((select role from public.pending_roles where id = :'replaced_line') = 'admin', 'the same line now invites an admin');
select pg_temp.ok(pg_temp.try(2, format('select public.cancel_invitation(%L)', :'replaced_line')) = 'ERR 42501 portal.forbidden',
  'an admin is judged on the line''s current role (staff): refused');
select pg_temp.ok(pg_temp.has_line('replaced@example.test'), 'the replaced line is kept');
select pg_temp.line('expired@example.test', 'teacher', true, now() - interval '1 day') \gset expired_
select pg_temp.ok(pg_temp.try(2, format('select public.cancel_invitation(%L)', :'expired_line'))
  = '{"role": "teacher", "cancelled": true, "linksRemoved": 0, "accountRemoved": true}', 'an expired line is cancelled');

-- ── Stop condition 4 / invariant 4: an account with a role is never touched ──
do $$
declare i integer; v uuid; h text; got text; c integer;
begin
  -- A line at the address of each of the six accounts (the director's own, the last director's).
  for i in 1..6 loop
    foreach c in array array[1, 2] loop
      if c = 2 and (select role from public.profiles where id = pg_temp.id(i)) in ('director', 'admin', 'receptionist') then continue; end if;
      h := pg_temp.account_hash(pg_temp.id(i));
      v := pg_temp.line('gci153-' || i || '@example.test', (select role from public.profiles where id = pg_temp.id(i)), false);
      got := pg_temp.try(c, format('select public.cancel_invitation(%L)', v));
      if got not like '{%"cancelled": true%' or got not like '%"accountRemoved": false%' then
        raise exception 'FAIL: line at account % by % answered %', i, c, got;
      end if;
      if pg_temp.account_hash(pg_temp.id(i)) is distinct from h then
        raise exception 'FAIL: STOP 4 — cancelling a line changed the account holding role % (caller %)', i, c;
      end if;
      if (select after->>'account' from public.activity_log where target_table = 'pending_roles' and target_id = v and action = 'DELETE') is distinct from 'has_role' then
        raise exception 'FAIL: the journal does not say the account has a role (%)', i;
      end if;
    end loop;
  end loop;
end $$;
select pg_temp.ok((select count(*) from public.profiles where role = 'director') = 1, 'still exactly one director');
-- A line naming an account with a role as its target (target_user_id), at another address.
insert into public.pending_roles(email, role, invited_by, target_user_id, expires_at)
  values ('target-elsewhere@example.test', 'parent', pg_temp.id(1), pg_temp.id(5), now() + interval '7 days');
select pg_temp.account_hash(pg_temp.id(5)) as h5 \gset
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_invitation(%L)', (select id from public.pending_roles where email = 'target-elsewhere@example.test')))
  like '{%"cancelled": true%', 'a line targeting an account with a role is cancelled');
select pg_temp.ok(pg_temp.account_hash(pg_temp.id(5)) = :'h5', 'STOP 4 — the targeted account with a role is untouched');
-- The helper itself: refuses every account with a role, the caller, an unknown id; no client role may call it.
select pg_temp.ok(portal_security.remove_roleless_account(pg_temp.id(i)) is false, 'the helper refuses the account with a role ' || i)
  from generate_series(1, 6) i;
select pg_temp.ok((select count(*) from auth.users where id in (select pg_temp.id(i) from generate_series(1, 6) i)) = 6, 'the six accounts are all there');
insert into auth.users(id, email, aud, role, created_at, updated_at) values (pg_temp.id(60), 'self-pending@example.test', 'authenticated', 'authenticated', now(), now());
select set_config('request.jwt.claim.sub', pg_temp.id(60)::text, true);
select pg_temp.ok(portal_security.remove_roleless_account(pg_temp.id(60)) is false, 'the helper refuses the caller''s own account');
select pg_temp.owner();
select pg_temp.ok(pg_temp.role_of(pg_temp.id(60)) = 'pending', 'the caller''s pending account stays');
select pg_temp.ok(portal_security.remove_roleless_account(gen_random_uuid()) is false and portal_security.remove_roleless_account(null) is false, 'unknown or no id: false');
select pg_temp.ok(pg_temp.try(c, format('select to_jsonb(portal_security.remove_roleless_account(%L))', pg_temp.id(60))) like 'ERR 42501%',
  'caller ' || c || ' cannot call the helper') from unnest(array[1, 2, 3, 0, -1]) c;

-- ── An account named by a row that refuses its deletion ───────────────────
select pg_temp.line('kept@example.test', 'parent', true) \gset kept_
update public.age_bands set updated_by = pg_temp.account('kept@example.test') where code = 'Corporate';
select pg_temp.ok(pg_temp.try(1, format('select public.cancel_invitation(%L)', :'kept_line'))
  = '{"role": "parent", "cancelled": true, "linksRemoved": 0, "accountRemoved": false}', 'a refusing row: the cancellation succeeds, the account is kept');
select pg_temp.ok(not pg_temp.has_line('kept@example.test') and pg_temp.role_of(pg_temp.account('kept@example.test')) = 'pending', 'line gone, account kept');
select pg_temp.ok((select after->>'account' from public.activity_log where target_table = 'pending_roles' and target_id = :'kept_line' and action = 'DELETE') = 'kept',
  'the journal says the account was kept');

-- ── A teacher invitation: the reference goes, the record stays, accueil edits the address again ──
select pg_temp.act(1);
select public.prepare_teacher_invitation('gci153.teacher@example.test', pg_temp.id(200));
select pg_temp.owner();
select md5(to_jsonb(t)::text) as teacher_hash, t.updated_at as teacher_ts from public.teachers t where t.id = pg_temp.id(200) \gset
select id as teacher_line from public.pending_roles where email = 'gci153.teacher@example.test' \gset
select pg_temp.ok(pg_temp.try(3, format($q$select to_jsonb(x) from public.save_receptionist_teacher_operations(%L, %L, '{"email": "gci153.teacher2@example.test"}') x$q$,
  pg_temp.id(200), :'teacher_ts')) = 'ERR 42501 rpw.teacher_email_locked', 'before: accueil may not edit the address of an invited teacher');
select pg_temp.ok(pg_temp.try(2, format('select public.cancel_invitation(%L)', :'teacher_line'))
  = '{"role": "teacher", "cancelled": true, "linksRemoved": 0, "accountRemoved": false}', 'the admin cancels the teacher invitation');
select pg_temp.ok((select md5(to_jsonb(t)::text) from public.teachers t where t.id = pg_temp.id(200)) = :'teacher_hash', 'the teacher record is untouched');
select pg_temp.ok((select after->>'teacher_id' from public.activity_log where target_table = 'pending_roles' and action = 'DELETE'
  and target_id = :'teacher_line' and actor_id = pg_temp.id(2)) = pg_temp.id(200)::text, 'the journal names the teacher record');
select pg_temp.ok(pg_temp.try(3, format($q$select to_jsonb(x) from public.save_receptionist_teacher_operations(%L, %L, '{"email": "gci153.teacher2@example.test"}') x$q$,
  pg_temp.id(200), :'teacher_ts')) like '{%', 'after: accueil edits the teacher''s address again');

-- ── remove_pending_account (D7) ───────────────────────────────────────────
insert into auth.users(id, email, aud, role, created_at, updated_at) values
  (pg_temp.id(70), 'waiting-70@example.test', 'authenticated', 'authenticated', now(), now()),
  (pg_temp.id(71), 'waiting-71@example.test', 'authenticated', 'authenticated', now(), now()),
  (pg_temp.id(72), 'waiting-72@example.test', 'authenticated', 'authenticated', now(), now()),
  (pg_temp.id(73), 'waiting-73@example.test', 'authenticated', 'authenticated', now(), now());
select pg_temp.ok(pg_temp.try(c, format('select public.remove_pending_account(%L)', pg_temp.id(70))) like case when c = -1 then 'ERR 42501 %' else 'ERR 42501 portal.forbidden' end,
  'remove_pending_account refused to caller ' || c) from unnest(array[3, 4, 5, 6, 0, -1]) c;
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', pg_temp.id(70))) = '{"removed": true}', 'the director removes a waiting account');
select pg_temp.ok(pg_temp.try(2, format('select public.remove_pending_account(%L)', pg_temp.id(71))) = '{"removed": true}', 'the admin removes a waiting account');
select pg_temp.ok(pg_temp.account('waiting-70@example.test') is null and pg_temp.account('waiting-71@example.test') is null, 'both accounts are gone');
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', pg_temp.id(i))) = 'ERR PT409 portal.account_active',
  'an account with a role is refused: ' || i) from generate_series(2, 6) i;
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', pg_temp.id(1))) = 'ERR 42501 portal.forbidden', 'oneself is refused');
select pg_temp.ok(pg_temp.try(2, format('select public.remove_pending_account(%L)', pg_temp.id(1))) = 'ERR PT409 portal.account_active', 'the director, by the admin: refused');
insert into public.pending_roles(email, role, invited_by, expires_at) values ('waiting-72@example.test', 'parent', pg_temp.id(1), now() - interval '2 days');
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', pg_temp.id(72))) = 'ERR PT409 portal.invitation_pending', 'a line exists (even expired): refused');
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', gen_random_uuid())) = 'ERR PT409 portal.account_gone', 'an unknown account');
update public.age_bands set updated_by = pg_temp.id(73) where code = 'Teens (13-17)';
select pg_temp.ok(pg_temp.try(1, format('select public.remove_pending_account(%L)', pg_temp.id(73))) = '{"removed": false}', 'a refusing row keeps the account');
select pg_temp.ok(pg_temp.role_of(pg_temp.id(72)) = 'pending' and pg_temp.role_of(pg_temp.id(73)) = 'pending', 'refused and kept accounts stay pending');
select pg_temp.ok((select count(*) from auth.users where id in (select pg_temp.id(i) from generate_series(1, 6) i)) = 6
  and (select count(*) from public.profiles where id in (select pg_temp.id(i) from generate_series(1, 6) i) and role <> 'pending') = 6, 'STOP 4 — no account with a role was removed in this suite');

-- ── D8: an orphan at the invited address ──────────────────────────────────
insert into auth.users(id, email, aud, role, created_at, updated_at) values
  (pg_temp.id(80), 'orphan-80@example.test', 'authenticated', 'authenticated', now(), now()),
  (pg_temp.id(81), 'orphan-81@example.test', 'authenticated', 'authenticated', now(), now()),
  (pg_temp.id(82), 'gci153.parent@example.test', 'authenticated', 'authenticated', now(), now());
delete from public.profiles where id in (pg_temp.id(80), pg_temp.id(81), pg_temp.id(82));
insert into public.storage_assets(bucket_id, object_path, purpose, uploader_id) values ('documents', 'gci153/orphan-81', 'legacy_unclassified', pg_temp.id(81));
select pg_temp.ok(pg_temp.try(1, $q$select public.prepare_role_invitation('orphan-80@example.test', 'admin')$q$) like '%"needsDelivery": true%',
  'an invitation clears the orphan and is written');
select pg_temp.ok(not exists (select 1 from auth.users where id = pg_temp.id(80)) and pg_temp.has_line('orphan-80@example.test')
  and (select target_user_id from public.pending_roles where email = 'orphan-80@example.test') is null, 'the orphan is gone, the new line names no account');
select pg_temp.ok(pg_temp.try(1, $q$select public.prepare_role_invitation('orphan-81@example.test', 'admin')$q$) = 'ERR PT409 portal.orphan_account',
  'an orphan a row refers to: the invitation is refused');
select pg_temp.ok(exists (select 1 from auth.users where id = pg_temp.id(81)) and not pg_temp.has_line('orphan-81@example.test'), 'the orphan stays, no line');
-- A refused invitation (accueil, an address no dossier carries as a learner address) rolls the clearing back.
select pg_temp.ok(pg_temp.try(3, format('select public.prepare_family_invitation(%L, %L, array[%L]::uuid[])', 'gci153.parent@example.test', 'student', pg_temp.id(300)))
  like 'ERR %', 'accueil: a refused family invitation');
select pg_temp.ok(exists (select 1 from auth.users where id = pg_temp.id(82)), 'the orphan stays when the invitation is refused');
select pg_temp.ok(pg_temp.try(3, format('select public.prepare_family_invitation(%L, %L, array[%L]::uuid[])', 'gci153.parent@example.test', 'parent', pg_temp.id(300)))
  like '%"needsDelivery": true%', 'accueil: an allowed family invitation clears the orphan');
select pg_temp.ok(not exists (select 1 from auth.users where id = pg_temp.id(82)), 'the orphan is gone');
-- Invariant 8: no command left an account without a profile (the only one is the orphan kept on purpose).
select pg_temp.ok((select array_agg(u.id) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)
  and u.email like any (array['%@example.test'])) = array[pg_temp.id(81)], 'invariant 8: only the deliberately kept orphan has no profile');

select 'PASS cancel invitation 153' as result;
rollback;
