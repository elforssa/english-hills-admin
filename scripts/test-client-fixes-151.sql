-- Client readiness fixes (migration 151, plan CRF-r2): synthetic local fixtures, fully rolled back.
-- Run on a clean database at 151 (the seed's two online programmes offered).
--   Switches: the nine rows and the nine-name check; the « online » row from the online programmes
--   (programmes.active; offered here → on); set_module_switch('online', …) by the director only, refused
--   for every other role and when the module is not available.
--   Teachers: two and three without an address (an empty text, and one of spaces only), written by the
--   direction and edited through the reception command; one real address refused active/active,
--   active/archived, in capitals and with outer spaces, by the index that names it; a teacher stored with
--   spaces only refused on edit by reception and accepted for the direction (invariant 6, pinned);
--   reception's creation without an address still refused (D4 = A); a teacher without an address cannot
--   be invited (teacher_mismatch); an archived teacher's address still refused as a family address (D2 = A).
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('7c151000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.tid(i integer) returns uuid language sql immutable as $$
  select ('7c151100-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
-- Refused with this SQLSTATE, and (when given) this hint and this constraint or index name.
create function pg_temp.refused(q text, st text, h text, con text, label text) returns void language plpgsql as $$
declare s text; hh text; m text; c text; begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics s = returned_sqlstate, hh = pg_exception_hint, m = message_text, c = constraint_name;
    if s is distinct from st or (h is not null and hh is distinct from h) or (con is not null and c is distinct from con and m not like '%"' || con || '"%') then
      raise exception 'FAIL: % raised % / % / % / %', label, s, hh, c, m;
    end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', label;
end $$;
create function pg_temp.ts(k text) returns timestamptz language sql security definer as $$
  select updated_at from public.center_modules where module_key = k $$;
create function pg_temp.tts(t uuid) returns timestamptz language sql security definer as $$
  select updated_at from public.teachers where id = t $$;
create function pg_temp.changes(name text, email text) returns jsonb language sql immutable as $$
  select jsonb_build_object('full_name', name, 'telephone', '', 'email', email, 'certifications', '[]'::jsonb,
    'niveaux_autorises', '[]'::jsonb, 'notes', '', 'photo_url', '') $$;
grant execute on all functions in schema pg_temp to public;

-- ── The nine switches ─────────────────────────────────────────────────────
select pg_temp.ok((select count(*) from public.center_modules) = 9, 'nine rows');
select pg_temp.ok((select array_agg(module_key order by module_key) from public.center_modules)
  = array['assessments','certificates','crm','dismissal','family_portal','messages','online','portfolios','teacher_portal'], 'the nine registry keys');
select pg_temp.ok((select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.center_modules'::regclass and conname = 'center_modules_module_key_check')
  = 'CHECK ((module_key = ANY (ARRAY[''crm''::text, ''dismissal''::text, ''teacher_portal''::text, ''family_portal''::text, ''messages''::text, ''assessments''::text, ''certificates''::text, ''portfolios''::text, ''online''::text])))',
  'the check lists the nine names');
select pg_temp.ok((select count(*) = 2 and bool_and(active) from public.programmes where system_line = 'online'), 'the clean build: both online programmes offered (programmes.active)');
select pg_temp.ok((select available and enabled and updated_by is null from public.center_modules where module_key = 'online'), 'offered → the online switch on');
select pg_temp.refused($q$ insert into public.center_modules (module_key, available, enabled) values ('library', true, true) $q$, '23514', null, 'center_modules_module_key_check', 'an unknown name is still refused');
select pg_temp.ok(module_security.is_on('online'), 'is_on reads the ninth row like the others');

insert into auth.users(id, email, aud, role, created_at, updated_at)
select pg_temp.id(i), 'client-fixes-' || i || '@example.invalid', 'authenticated', 'authenticated', now(), now() from generate_series(1, 6) i;
update public.profiles set role = (array['director','admin','receptionist','teacher','parent','student'])[right(id::text, 1)::integer]
  where id in (select pg_temp.id(i) from generate_series(1, 6) i);

select pg_temp.act(i), pg_temp.ok((select count(*) from public.get_module_switches() where module_key = 'online') = 1, 'role ' || i || ' reads the online switch')
  from generate_series(1, 6) i;
select pg_temp.act(i), pg_temp.refused(format($q$ select public.set_module_switch('online', false, %L) $q$, pg_temp.ts('online')), '42501', null, null, 'role ' || i || ' cannot set online')
  from generate_series(2, 6) i;
select pg_temp.act(1);
select pg_temp.ok((public.set_module_switch('online', false, pg_temp.ts('online'))->>'enabled')::boolean = false, 'the director turns online off');
select pg_temp.ok((public.set_module_switch('online', true, pg_temp.ts('online'))->>'enabled')::boolean = true, 'and on again');
select pg_temp.owner();
update public.center_modules set available = false, enabled = false where module_key = 'online';
select pg_temp.act(1);
select pg_temp.refused(format($q$ select public.set_module_switch('online', true, %L) $q$, pg_temp.ts('online')), '42501', 'modules.unavailable', null, 'not available: the director cannot turn it on (supplier lock)');
select pg_temp.owner();
update public.center_modules set available = true, enabled = true where module_key = 'online';

-- ── Teachers without an address (direction) ───────────────────────────────
select pg_temp.owner();
select pg_temp.ok(to_regclass('public.teachers_email_reserved') is not null
  and not exists (select 1 from pg_constraint where conrelid = 'public.teachers'::regclass and conname = 'teachers_email_key')
  and to_regclass('public.teachers_active_email_normalized') is not null, 'the old rule replaced, the active rule kept');
select pg_temp.act(1);
insert into public.teachers(id, full_name, email) values (pg_temp.tid(1), 'Synthetic teacher one', '');
insert into public.teachers(id, full_name, email) values (pg_temp.tid(2), 'Synthetic teacher two', '');
insert into public.teachers(id, full_name, email) values (pg_temp.tid(3), 'Synthetic teacher three', '   ');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.teachers where id in (pg_temp.tid(1), pg_temp.tid(2), pg_temp.tid(3)) and btrim(email) = '') = 3,
  'two and three teachers without an address are saved (an empty text, and spaces only kept as stored)');
select pg_temp.act(1);
update public.teachers set notes = 'edited by the direction' where id = pg_temp.tid(2);
update public.teachers set notes = 'edited by the direction' where id = pg_temp.tid(3);
select pg_temp.ok((select count(*) from public.teachers where notes = 'edited by the direction') = 2, 'the direction edits both kinds (invariant 6)');

-- ── Reception's command ───────────────────────────────────────────────────
select pg_temp.act(3);
select public.save_receptionist_teacher_operations(pg_temp.tid(1), pg_temp.tts(pg_temp.tid(1)), pg_temp.changes('Synthetic teacher one, edited', ''));
select pg_temp.owner();
select pg_temp.ok((select full_name = 'Synthetic teacher one, edited' and email = '' from public.teachers where id = pg_temp.tid(1)), 'reception edits a teacher whose address is an empty text');
select pg_temp.act(3);
select pg_temp.refused(format($q$ select public.save_receptionist_teacher_operations(%L, %L, pg_temp.changes('Synthetic teacher three', '   ')) $q$, pg_temp.tid(3), pg_temp.tts(pg_temp.tid(3))),
  '22023', 'rpw.teacher_identity_required', null, 'reception: a teacher stored with spaces only is refused on edit (invariant 6, unchanged)');
select pg_temp.refused(format($q$ select public.save_receptionist_teacher_operations(%L, null, pg_temp.changes('Synthetic new teacher', '')) $q$, pg_temp.tid(4)),
  '22023', 'rpw.teacher_identity_required', null, 'reception still must give an address at creation (D4 = A)');
select public.save_receptionist_teacher_operations(pg_temp.tid(5), null, pg_temp.changes('Synthetic reception teacher', 'Reception.Teacher@Example.invalid'));
select pg_temp.owner();
select pg_temp.ok((select email = 'reception.teacher@example.invalid' from public.teachers where id = pg_temp.tid(5)), 'reception creates with an address (stored normalised)');
select pg_temp.act(3);
select pg_temp.refused(format($q$ select public.save_receptionist_teacher_operations(%L, null, pg_temp.changes('Synthetic duplicate', ' RECEPTION.teacher@example.invalid ')) $q$, pg_temp.tid(6)),
  '23505', null, null, 'reception: a taken address answers 23505 (the form translates it)');

-- ── One real address, one teacher record ──────────────────────────────────
select pg_temp.act(1);
insert into public.teachers(id, full_name, email) values (pg_temp.tid(7), 'Synthetic holder', 'holder@example.invalid');
select pg_temp.refused(format($q$ insert into public.teachers(id, full_name, email) values (%L, 'Synthetic second', 'holder@example.invalid') $q$, pg_temp.tid(8)),
  '23505', null, null, 'the same address for a second active teacher');
select pg_temp.refused(format($q$ insert into public.teachers(id, full_name, email) values (%L, 'Synthetic second', '  HOLDER@Example.Invalid ') $q$, pg_temp.tid(8)),
  '23505', null, null, 'the same address in capitals and with outer spaces, active/active');
select pg_temp.refused(format($q$ update public.teachers set email = 'Holder@example.invalid' where id = %L $q$, pg_temp.tid(2)),
  '23505', null, null, 'an edit that takes an active teacher''s address');
select public.soft_delete_teacher(pg_temp.tid(7));
select pg_temp.owner();
select pg_temp.ok((select deleted_at is not null and email = 'holder@example.invalid' from public.teachers where id = pg_temp.tid(7)), 'archived; the address is kept');
select pg_temp.act(1);
select pg_temp.refused(format($q$ insert into public.teachers(id, full_name, email) values (%L, 'Synthetic second', 'holder@example.invalid') $q$, pg_temp.tid(8)),
  '23505', null, 'teachers_email_reserved', 'an archived teacher''s address stays reserved (D2 = A), by the new index');
select pg_temp.refused(format($q$ insert into public.teachers(id, full_name, email) values (%L, 'Synthetic second', ' Holder@EXAMPLE.invalid  ') $q$, pg_temp.tid(8)),
  '23505', null, 'teachers_email_reserved', 'also in capitals and with outer spaces');
select pg_temp.refused(format($q$ update public.teachers set email = 'HOLDER@example.invalid' where id = %L $q$, pg_temp.tid(1)),
  '23505', null, 'teachers_email_reserved', 'an edit that takes an archived teacher''s address');
insert into public.teachers(id, full_name, email) values (pg_temp.tid(8), 'Synthetic other', 'other@example.invalid');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.teachers where btrim(email) <> '' group by lower(btrim(email)) order by 1 desc limit 1) = 1, 'every real address on one record (invariant 5)');

-- ── Invitation and family address ─────────────────────────────────────────
select pg_temp.act(1);
select pg_temp.refused(format($q$ select public.prepare_teacher_invitation('nobody@example.invalid', %L) $q$, pg_temp.tid(2)),
  '22023', 'portal.teacher_mismatch', null, 'a teacher without an address cannot be invited');
select pg_temp.refused(format($q$ select public.prepare_teacher_invitation('', %L) $q$, pg_temp.tid(2)),
  '22023', 'portal.invalid_email', null, 'nor with an empty address');
select pg_temp.owner();
select pg_temp.refused($q$ select portal_security.check_family_address('holder@example.invalid', 'parent') $q$,
  '42501', 'portal.teacher_address', null, 'an archived teacher''s address is still refused as a family address');

rollback;
\echo PASS client readiness fixes (migration 151)
