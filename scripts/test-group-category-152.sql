-- The group category from the centre's own age bands (migration 152, plan GCI-r1): synthetic local
-- fixtures, fully rolled back. Run on a clean database at 152 (the seed's four age bands).
--   The rule: each of the six historic words, no value, an offered band's code — accepted; an unknown
--   text, an empty text and a band's name (not its code) — refused (23514, lists.group_category); a
--   retired band refused for a new choice (lists.retired) and kept on a group that already has it; an
--   unchanged value never re-checked; through the direct write as the director and through
--   save_receptionist_group as accueil (invariants 2 and 3).
--   The bands: deleting a band a group uses is refused (23503, catalogue.in_use, {"groups": n}), by the
--   command and by a direct delete; retiring it is not; its ages stay editable while only a group uses it;
--   a band no group uses is still deleted.
--   The objects: groups_categorie_check gone; the two functions owner-run with a pinned search path and
--   executable by no client role; no function of 151 changed (invariant 10, with the upgrade rehearsal).
\set ON_ERROR_STOP on
begin;

create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin
  if v is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('6c152000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.gid(i integer) returns uuid language sql immutable as $$
  select ('6c152100-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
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
-- Refused with this SQLSTATE and (when given) this hint; the message must contain `msg` when given.
create function pg_temp.refused(q text, st text, h text, msg text, label text) returns void language plpgsql as $$
declare s text; hh text; m text; d text; begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics s = returned_sqlstate, hh = pg_exception_hint, m = message_text, d = pg_exception_detail;
    if s is distinct from st or (h is not null and hh is distinct from h) or (msg is not null and strpos(m || ' ' || coalesce(d, ''), msg) = 0) then
      raise exception 'FAIL: % raised % / % / % / %', label, s, hh, m, d;
    end if;
    return;
  end;
  raise exception 'FAIL: % was accepted', label;
end $$;
create function pg_temp.gts(g uuid) returns timestamptz language sql security definer as $$
  select updated_at from public.groups where id = g $$;
create function pg_temp.bver(c text) returns bigint language sql security definer as $$
  select version from public.age_bands where code = c $$;
create function pg_temp.cat(g uuid) returns text language sql security definer as $$
  select coalesce(categorie, '<none>') from public.groups where id = g $$;
grant execute on all functions in schema pg_temp to public;

-- ── The objects ───────────────────────────────────────────────────────────
select pg_temp.ok(max(version) >= '152', 'run on a database at 152 or later') from supabase_migrations.schema_migrations;
select pg_temp.ok(not exists (select 1 from pg_constraint where conrelid = 'public.groups'::regclass and conname = 'groups_categorie_check'),
  'groups_categorie_check is gone');
select pg_temp.ok((select count(*) from pg_proc p where p.oid in ('lists_security.group_category()'::regprocedure, 'lists_security.band_in_groups()'::regprocedure)
  and p.prosecdef and p.proconfig = array['search_path=pg_catalog, pg_temp']) = 2, 'the two functions run with the owner''s rights and a pinned search path');
select pg_temp.ok(not has_function_privilege(r, f, 'execute'), format('%s cannot execute %s', r, f))
  from unnest(array['anon', 'authenticated', 'service_role']) r,
       unnest(array['lists_security.group_category()', 'lists_security.band_in_groups()']) f;
select pg_temp.ok((select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.groups'::regclass and t.tgname = 'groups_category_guard')
  = 'CREATE TRIGGER groups_category_guard BEFORE INSERT OR UPDATE OF categorie ON public.groups FOR EACH ROW EXECUTE FUNCTION lists_security.group_category()',
  'the group trigger: before an insert or an update of categorie');
select pg_temp.ok((select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.age_bands'::regclass and t.tgname = 'age_bands_groups_guard')
  = 'CREATE TRIGGER age_bands_groups_guard BEFORE DELETE ON public.age_bands FOR EACH ROW EXECUTE FUNCTION lists_security.band_in_groups()',
  'the band trigger: before a delete');
select pg_temp.ok((select array_agg(code order by sort_order) from public.age_bands where active)
  = array['Young Learners (6-12)', 'Teens (13-17)', 'Adults (18+)', 'Corporate'], 'the seed''s four bands, offered');

-- ── Accounts ──────────────────────────────────────────────────────────────
insert into auth.users(id, email, aud, role, created_at, updated_at)
select pg_temp.id(i), 'group-category-' || i || '@example.invalid', 'authenticated', 'authenticated', now(), now() from generate_series(1, 3) i;
update public.profiles set role = (array['director', 'admin', 'receptionist'])[right(id::text, 1)::integer], full_name = 'Synthetic staff ' || right(id::text, 1)
  where id in (select pg_temp.id(i) from generate_series(1, 3) i);

-- ── The direction writes the table (rule « groups admin all ») ────────────
select pg_temp.act(1);
insert into public.groups(id, name, session_type, niveau, categorie)
select pg_temp.gid(n::int), 'Synthetic group ' || n, 'Yearly', 'Child 2', w
from unnest(array['Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens']) with ordinality x(w, n);
insert into public.groups(id, name, session_type, niveau, categorie) values (pg_temp.gid(7), 'Synthetic group no category', 'Yearly', 'Child 2', null);
insert into public.groups(id, name, session_type, niveau, categorie) values (pg_temp.gid(8), 'Synthetic group adults band', 'Yearly', 'Child 2', 'Adults (18+)');
insert into public.groups(id, name, session_type, niveau, categorie) values (pg_temp.gid(9), 'Synthetic group teens band', 'Yearly', 'Child 2', 'Teens (13-17)');
select pg_temp.owner();
select pg_temp.ok((select count(*) from public.groups where id in (select pg_temp.gid(n) from generate_series(1, 6) n)
  and categorie in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens')) = 6,
  'invariant 2: each of the six historic words is still accepted (director, direct write)');
select pg_temp.ok(pg_temp.cat(pg_temp.gid(7)) = '<none>', 'invariant 2: no value is still accepted');
select pg_temp.ok(pg_temp.cat(pg_temp.gid(8)) = 'Adults (18+)' and pg_temp.cat(pg_temp.gid(9)) = 'Teens (13-17)',
  'invariant 3: an offered band''s code is accepted (director, direct write)');

select pg_temp.act(1);
select pg_temp.refused($q$ insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic refused', 'Yearly', 'Child 2', 'Catégorie inventée') $q$,
  '23514', 'lists.group_category', 'Catégorie de groupe inconnue.', 'invariant 3: an unknown text is refused');
select pg_temp.refused($q$ insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic refused', 'Yearly', 'Child 2', '') $q$,
  '23514', 'lists.group_category', null, 'invariant 3: an empty text is refused, as under the 001 rule');
select pg_temp.refused($q$ insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic refused', 'Yearly', 'Child 2', 'Adultes (18 ans et plus)') $q$,
  '23514', 'lists.group_category', null, 'invariant 3: a band''s name is not its code');
select pg_temp.refused(format($q$ update public.groups set categorie = 'enfants' where id = %L $q$, pg_temp.gid(1)),
  '23514', 'lists.group_category', null, 'invariant 3: a word in other capitals is refused');
-- An existing group changes from an old word to a band, and back to a word.
update public.groups set categorie = 'Young Learners (6-12)' where id = pg_temp.gid(1);
select pg_temp.ok(pg_temp.cat(pg_temp.gid(1)) = 'Young Learners (6-12)', 'an old word changed to a band');
update public.groups set categorie = 'Enfants' where id = pg_temp.gid(1);
select pg_temp.ok(pg_temp.cat(pg_temp.gid(1)) = 'Enfants', 'and back to the old word');
select pg_temp.owner();

-- ── A retired band ───────────────────────────────────────────────────────
select pg_temp.act(1);
select public.catalogue_save_age_band('Teens (13-17)', pg_temp.bver('Teens (13-17)'), '{"active": false}');
select pg_temp.ok(not (select active from public.age_bands where code = 'Teens (13-17)'), 'retiring a band a group uses is accepted (D4)');
select pg_temp.refused($q$ insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic refused', 'Yearly', 'Child 2', 'Teens (13-17)') $q$,
  '23514', 'lists.retired', 'La tranche d’âge « Adolescents (13-17 ans) » est retirée.', 'a retired band is refused for a new group');
select pg_temp.refused(format($q$ update public.groups set categorie = 'Teens (13-17)' where id = %L $q$, pg_temp.gid(2)),
  '23514', 'lists.retired', null, 'a retired band is refused as a new choice on an existing group');
update public.groups set name = 'Synthetic group teens band, renamed', salle = 'B2' where id = pg_temp.gid(9);
update public.groups set categorie = 'Teens (13-17)' where id = pg_temp.gid(9);
select pg_temp.ok(pg_temp.cat(pg_temp.gid(9)) = 'Teens (13-17)', 'a group keeps a band retired since; saved with it unchanged');
select pg_temp.owner();

-- ── Accueil through save_receptionist_group ──────────────────────────────
select pg_temp.act(3);
select * from public.save_receptionist_group(pg_temp.gid(20), null,
  '{"name":"Synthetic reception group band","session_type":"Yearly","niveau":"Child 2","categorie":"Corporate"}');
select * from public.save_receptionist_group(pg_temp.gid(21), null,
  '{"name":"Synthetic reception group word","session_type":"Yearly","niveau":"Child 2","categorie":"Préparation aux examens"}');
select pg_temp.owner();
select pg_temp.ok(pg_temp.cat(pg_temp.gid(20)) = 'Corporate' and pg_temp.cat(pg_temp.gid(21)) = 'Préparation aux examens',
  'accueil: a band''s code and a historic word are accepted through the command');
select pg_temp.act(3);
select pg_temp.refused($q$ select * from public.save_receptionist_group('6c152100-0000-4000-8000-000000000016', null,
  '{"name":"Synthetic reception refused","session_type":"Yearly","niveau":"Child 2","categorie":"Inconnue"}') $q$,
  '23514', 'lists.group_category', 'Catégorie de groupe inconnue.', 'accueil: an unknown text is refused through the command');
select pg_temp.refused($q$ select * from public.save_receptionist_group('6c152100-0000-4000-8000-000000000017', null,
  '{"name":"Synthetic reception refused","session_type":"Yearly","niveau":"Child 2","categorie":"Teens (13-17)"}') $q$,
  '23514', 'lists.retired', null, 'accueil: a retired band is refused through the command');
-- An old group edited by accueil without touching its category (the command writes the column back).
select * from public.save_receptionist_group(pg_temp.gid(3), pg_temp.gts(pg_temp.gid(3)), '{"salle":"C3","categorie":"Adultes"}');
select * from public.save_receptionist_group(pg_temp.gid(9), pg_temp.gts(pg_temp.gid(9)), '{"horaire":"18h","categorie":"Teens (13-17)"}');
select * from public.save_receptionist_group(pg_temp.gid(20), pg_temp.gts(pg_temp.gid(20)), '{"categorie":"Business"}');
select pg_temp.owner();
select pg_temp.ok(pg_temp.cat(pg_temp.gid(3)) = 'Adultes' and (select salle from public.groups where id = pg_temp.gid(3)) = 'C3',
  'accueil: an old word saved unchanged');
select pg_temp.ok(pg_temp.cat(pg_temp.gid(9)) = 'Teens (13-17)' and (select horaire from public.groups where id = pg_temp.gid(9)) = '18h',
  'accueil: a retired band saved unchanged');
select pg_temp.ok(pg_temp.cat(pg_temp.gid(20)) = 'Business', 'accueil: a band changed to a word');
select pg_temp.ok(pg_temp.cat(pg_temp.gid(n::int)) = w, 'invariant 1: the historic word of group ' || n || ' is untouched by every step above')
  from unnest(array['Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens']) with ordinality x(w, n);

-- ── Deleting a band ──────────────────────────────────────────────────────
select pg_temp.act(1);
-- Its ages stay editable while only a group uses it (band_usage counts learners only).
select public.catalogue_save_age_band('Adults (18+)', pg_temp.bver('Adults (18+)'), '{"min_age": 19}');
select pg_temp.ok((select min_age from public.age_bands where code = 'Adults (18+)') = 19, 'a band''s ages are edited while only a group uses it');
select pg_temp.refused(format($q$ select public.catalogue_delete_age_band('Adults (18+)', %s) $q$, pg_temp.bver('Adults (18+)')),
  '23503', 'catalogue.in_use', '"groups": 1', 'D4: deleting a band a group uses is refused (the command), with the count');
select pg_temp.refused(format($q$ select public.catalogue_delete_age_band('Teens (13-17)', %s) $q$, pg_temp.bver('Teens (13-17)')),
  '23503', 'catalogue.in_use', null, 'D4: a retired band a group still carries is not deleted either');
select pg_temp.owner();
select pg_temp.refused($q$ delete from public.age_bands where code = 'Adults (18+)' $q$, '23503', 'catalogue.in_use',
  'Cette tranche d’âge est utilisé', 'D4: a direct delete is refused too');
-- A band no group uses is still deleted; one whose last group changed its category too.
select pg_temp.act(1);
select public.catalogue_delete_age_band('Young Learners (6-12)', pg_temp.bver('Young Learners (6-12)'));
select pg_temp.ok(not exists (select 1 from public.age_bands where code = 'Young Learners (6-12)'), 'a band no group uses is deleted');
update public.groups set categorie = 'Particulier' where id = pg_temp.gid(8);
select public.catalogue_delete_age_band('Adults (18+)', pg_temp.bver('Adults (18+)'));
select pg_temp.ok(not exists (select 1 from public.age_bands where code = 'Adults (18+)'), 'once no group carries it, the band is deleted');
select pg_temp.owner();

-- ── Another centre's own band ─────────────────────────────────────────────
select pg_temp.act(1);
select public.catalogue_add_age_band('{"label": "Petits (4-10)", "min_age": 4, "max_age": 10, "is_child": true}');
insert into public.groups(id, name, session_type, niveau, categorie) values (pg_temp.gid(30), 'Synthetic group own band', 'Yearly', 'Child 2', 'Petits (4-10)');
select pg_temp.owner();
select pg_temp.ok(pg_temp.cat(pg_temp.gid(30)) = 'Petits (4-10)', 'a band added by the director is accepted at once');

rollback;
\echo PASS group category 152: six words, no value and offered bands accepted; unknown, empty and band names refused; retired band refused for a new choice and kept; accueil command; delete refused while a group uses the band
