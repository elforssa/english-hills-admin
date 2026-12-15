// Migration 147 re-creates four functions of migration 123 (plan BRC-r3, invariant 6, test
// strategy « Equivalence of the four functions »). On a local database at 147 or later:
//   node scripts/test-centre-identity-equivalence.mjs
// 1. Text: each 147 body equals the 123 body with exactly the stated literal swaps; signature,
//    result type, owner, security mode, volatility, search_path and grants are identical.
// 2. Outputs with the seed: for a teacher, a parent and a learner, the recipient list, the
//    « Accueil » label of a message sent to the office, the inbox fallback name, and the family
//    address rule give the same results with the 147 bodies as with the 123 bodies.
// 3. Second identity: the label and the fallback follow the short name; the domain rule follows
//    staff_email_domain; with an empty domain the rule is skipped and the other refusals stay.
// Everything runs in rolled-back transactions on synthetic rows.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { assertLocalStack } from './lib/local-stack.mjs';

const port = process.env.CENTRE_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres' };
const psql = input => {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};

// The literal swaps of migration 147, and nothing else.
export const SWAPS = [
  ["'Accueil English Hills'::text", "('Accueil ' || centre_security.short_name())::text"],
  ["v_to_name := 'Accueil English Hills';", "v_to_name := 'Accueil ' || centre_security.short_name();"],
  ["coalesce(v_from_name, 'English Hills')", 'coalesce(v_from_name, centre_security.short_name())'],
  ["coalesce(m.from_name, 'English Hills')", 'coalesce(m.from_name, centre_security.short_name())'],
  ["split_part(p_email, '@', 2) = 'english-hills.com'", "split_part(p_email, '@', 2) = nullif(centre_security.staff_email_domain(), '')"],
];
const FUNCTIONS = [
  ['portal_security.check_family_address', 'portal_security.check_family_address(text,text)'],
  ['public.portal_message_recipients', 'public.portal_message_recipients()'],
  ['public.portal_send_message', 'public.portal_send_message(text,text,text,uuid,uuid)'],
  ['public.portal_my_messages', 'public.portal_my_messages(text,timestamp with time zone)'],
];
// The 123 definitions, taken from the migration file itself.
const m123 = readFileSync('supabase/migrations/123_portal_readiness.sql', 'utf8').split('\n');
const old123 = FUNCTIONS.map(([name]) => {
  const start = m123.findIndex(line => line.startsWith(`create function ${name}(`));
  assert.ok(start >= 0, `123 defines ${name}`);
  const end = m123.findIndex((line, i) => i > start && line === 'end $$;');
  return m123.slice(start, end + 1).join('\n').replace(/^create function /, 'create or replace function ');
}).join('\n');
const restore123 = old123;

// ── 1. Text ─────────────────────────────────────────────────────────────────────
const PICTURE = `select coalesce(jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_object('src', p.prosrc,
  'meta', jsonb_build_array(pg_get_userbyid(p.proowner), p.proacl::text, p.proconfig::text, p.prosecdef, p.provolatile,
    pg_get_function_result(p.oid), pg_get_function_arguments(p.oid), p.prolang)))::text, '{}') from pg_proc p
  where p.oid in (${FUNCTIONS.map(([, sig]) => `'${sig}'::regprocedure`).join(', ')});`;
const [now147, then123] = psql(`begin;\n${PICTURE}\n${restore123}\n${PICTURE}\nrollback;`).split('\n').map(line => JSON.parse(line));
assert.equal(Object.keys(now147).length, 4);
let swapsUsed = 0;
for (const sig of Object.keys(now147)) {
  let expected = then123[sig].src;
  for (const [from, to] of SWAPS) { if (expected.includes(from)) { expected = expected.replaceAll(from, to); swapsUsed += 1; } }
  assert.equal(now147[sig].src, expected, `${sig}: the 147 body is the 123 body with the stated swaps only`);
  assert.deepEqual(now147[sig].meta, then123[sig].meta, `${sig}: owner, grants, settings, security, volatility and signature kept`);
  assert.ok(!now147[sig].src.includes('English Hills') && !now147[sig].src.includes('english-hills'), `${sig}: no literal left`);
}
assert.equal(swapsUsed, SWAPS.length, 'every swap applies');
console.log('PASS the four 147 bodies differ from the 123 bodies only by the stated literals; owner, grants and settings kept');

// ── 2–3. Outputs ────────────────────────────────────────────────────────────────
const FIXTURE = `
create function pg_temp.id(i integer) returns uuid language sql immutable as $$
  select ('c1471000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid $$;
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', pg_temp.id(i)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(i), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.try(p text) returns text language plpgsql as $$
declare r text; c text; h text; begin
  execute p into r; return 'OK:' || coalesce(r, '');
exception when others then get stacked diagnostics c = returned_sqlstate, h = pg_exception_hint; return 'ERR:' || c || ':' || coalesce(h, '');
end $$;
grant execute on function pg_temp.try(text), pg_temp.id(integer) to authenticated;
-- 1 teacher, 2 parent, 3 learner (adult, self link), 4 office login (admin), 5 staff admin.
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select pg_temp.id(i), 'eq147-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now() from generate_series(1, 5) i;
update public.profiles set role = (array['teacher','parent','student','admin','admin'])[('x' || right(id::text, 1))::bit(4)::integer]
  where id::text like 'c1471000-%';
insert into public.app_config(key, value, label) values ('portal_office_profile_id', pg_temp.id(4)::text, 'Accueil portail')
  on conflict (key) do update set value = excluded.value;
insert into public.teachers(id, full_name, email, contract_type) values (pg_temp.id(101), 'Teacher Eq', 'eq147-teacher@example.test', 'Freelance');
update public.profiles set linked_teacher_id = pg_temp.id(101) where id = pg_temp.id(1);
insert into public.groups(id, name, session_type, niveau, teacher_id, annee) values (pg_temp.id(301), 'EQ G1', 'Yearly', 'Child 1', pg_temp.id(101), '2026-2027');
insert into public.students(id, full_name, email, parent_email, status, age_category, session_type) values
  (pg_temp.id(201), 'Child Eq', null, 'eq147-2@example.test', 'Prospect', 'Young Learners (6-12)', 'Yearly'),
  (pg_temp.id(202), 'Adult Eq', 'eq147-3@example.test', null, 'Prospect', 'Adults (18+)', 'Adults'),
  (pg_temp.id(203), 'Family Eq', null, 'eq147-family@example.test', 'Prospect', 'Young Learners (6-12)', 'Yearly'),
  (pg_temp.id(204), 'Centre Eq', null, 'eq147@english-hills.com', 'Prospect', 'Young Learners (6-12)', 'Yearly'),
  (pg_temp.id(205), 'Other Centre Eq', null, 'eq147@autre.example', 'Prospect', 'Young Learners (6-12)', 'Yearly');
select set_config('eh.membership_sync', 'on', true), set_config('eh.enrollment_command', 'on', true);
insert into public.enrollments(student_id, group_id, status, session_type, school_year, level) values
  (pg_temp.id(201), pg_temp.id(301), 'Validated', 'Yearly', '2026/2027', 'Child 1'),
  (pg_temp.id(202), pg_temp.id(301), 'Validated', 'Yearly', '2026/2027', 'Child 1');
select set_config('eh.membership_sync', '', true), set_config('eh.enrollment_command', '', true);
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at) values
  (pg_temp.id(201), 'parent', pg_temp.id(2), 'eq147-2@example.test', 'active', now()),
  (pg_temp.id(202), 'self', pg_temp.id(3), 'eq147-3@example.test', 'active', now());
-- An inbox message without a sender name: the fallback name of portal_my_messages.
insert into public.messages(id, from_user_email, from_name, to_user_email, to_name, subject, body, type, student_id, read)
  values (pg_temp.id(901), 'eq147-4@example.test', null, 'eq147-2@example.test', 'Parent', 'Info', 'Corps', 'message', pg_temp.id(201), false);
-- Everything a caller can observe of the four functions.
create function pg_temp.capture() returns jsonb language plpgsql as $$
declare out jsonb := '{}'; who record; ids uuid[];
begin
  for who in select * from (values (1, 'teacher'), (2, 'parent'), (3, 'learner')) x(i, label) loop
    perform pg_temp.act(who.i);
    out := out || jsonb_build_object(who.label || '.recipients',
      (select coalesce(jsonb_agg(to_jsonb(r) order by r.recipient_key), '[]') from public.portal_message_recipients() r));
    out := out || jsonb_build_object(who.label || '.inbox',
      (select coalesce(jsonb_agg(jsonb_build_array(m.counterpart, m.subject, m.can_reply) order by m.created_at, m.id), '[]') from public.portal_my_messages('inbox') m));
    ids := public.portal_send_message('office', 'Objet ' || who.label, 'Message', null,
      case who.i when 1 then null when 2 then pg_temp.id(201) else pg_temp.id(202) end);
    execute 'reset role';
    out := out || jsonb_build_object(who.label || '.sent', (select jsonb_agg(jsonb_build_array(m.to_name, m.from_name) order by m.id)
      from public.messages m where m.id = any(ids)));
  end loop;
  -- A message whose sender's name cannot be resolved: the fallback sender name.
  update public.profiles set linked_teacher_id = null where id = pg_temp.id(1);
  perform pg_temp.act(2);
  ids := public.portal_send_message('office', 'Sans nom', 'Message', null, pg_temp.id(201));
  execute 'reset role';
  update public.profiles set linked_teacher_id = pg_temp.id(101) where id = pg_temp.id(1);
  out := out || jsonb_build_object('parent.sent_names', (select jsonb_agg(m.from_name) from public.messages m where m.id = any(ids)));
  -- The family address rule, as the invitation functions call it.
  out := out || jsonb_build_object('rule', (select jsonb_object_agg(a || '/' || r, pg_temp.try(format('select portal_security.check_family_address(%L, %L)::text', a, r)))
    from unnest(array['eq147-family@example.test', 'eq147@english-hills.com', 'eq147@autre.example', 'eq147-5@example.test',
      'nobody@example.test', 'not-an-address']) a, unnest(array['parent', 'student']) r));
  return out;
end $$;
`;
const out = psql(`begin;
${FIXTURE}
select pg_temp.capture()::text;
savepoint at147;
${restore123}
select pg_temp.capture()::text;
rollback to savepoint at147;
update public.centre_identity set short_name = 'Autre Centre', staff_email_domain = 'autre.example';
select pg_temp.capture()::text;
update public.centre_identity set staff_email_domain = '';
select pg_temp.capture()::text;
rollback;`).split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
assert.equal(out.length, 4, 'four captures');
const [seed147, seed123, other, noDomain] = out;
// Message ids differ between runs; everything compared here is names, labels and refusals.
assert.deepEqual(seed147, seed123, 'with the seed, the 147 outputs equal the 123 outputs');
assert.ok(JSON.stringify(seed147).includes('Accueil English Hills'), 'the seed label is « Accueil English Hills »');
assert.deepEqual(seed147['parent.sent'], [['Accueil English Hills', 'Parent de Child']]);
assert.deepEqual(seed147['parent.inbox'][0], ['English Hills', 'Info', false], 'the inbox fallback name with the seed');
assert.deepEqual(seed147['parent.sent_names'], ['Parent de Child'], 'a parent always has a name');
assert.equal(seed147.rule['eq147@english-hills.com/parent'], 'ERR:42501:portal.centre_address', 'the seed domain is refused');
assert.match(seed147.rule['eq147@autre.example/parent'], /^OK:/, 'another domain is not the centre’s');
console.log('PASS with the seed, the outputs of the four 147 functions equal those of the 123 bodies (teacher, parent, learner)');

const label = JSON.stringify(other);
assert.ok(!label.includes('English Hills') && label.includes('Accueil Autre Centre'), 'the label follows the short name');
assert.deepEqual(other['parent.inbox'][0], ['Autre Centre', 'Info', false], 'the inbox fallback follows the short name');
assert.deepEqual(other['teacher.recipients'], seed147['teacher.recipients'].map(r => r.recipient_key === 'office' ? { ...r, label: 'Accueil Autre Centre' } : r));
assert.equal(other.rule['eq147@autre.example/parent'], 'ERR:42501:portal.centre_address', 'the second domain is refused');
assert.match(other.rule['eq147@english-hills.com/parent'], /^OK:/, 'the first domain is no longer the centre’s');
console.log('PASS with a second identity, the label, the fallback name and the domain rule follow it');

for (const address of ['eq147@english-hills.com', 'eq147@autre.example']) {
  for (const role of ['parent', 'student']) assert.doesNotMatch(noDomain.rule[`${address}/${role}`], /centre_address/, 'empty domain: rule skipped');
}
for (const key of Object.keys(other.rule).filter(k => !k.startsWith('eq147@'))) {
  assert.equal(noDomain.rule[key], other.rule[key], `empty domain: the other outcomes stay (${key})`);
}
assert.equal(noDomain.rule['not-an-address/parent'], 'ERR:22023:portal.invalid_email');
assert.equal(noDomain.rule['eq147-5@example.test/parent'], 'ERR:42501:portal.staff_address', 'a staff address is still refused');
console.log('PASS with an empty domain the centre rule is skipped and the other refusals stay');
console.log('PASS centre identity equivalence (147 vs 123)');
