// LOCAL synthetic upgrade rehearsal 152 → 153 (plan group-category-invitation-cancel.md GCI-r1, PR 2,
// test strategy and acceptance 1 and 4). Production is on 152, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 152 --no-seed`, on a local stack:
//   A. an EMPTY database at 152:
//      1. the release pre-check answers ok at 152 (V1–V9) and not ok when queue_role_invitation is not the
//         135 text or a new name exists;
//      2. the stops of 153 refuse and change nothing: (1) the ledger's ceiling is not 152; (2)
//         queue_role_invitation is not the definition of 135; (3) one of the four new names exists; (4) the
//         role running it may not delete from auth.users;
//      3. the release probes pass after the migration body and fail when a profile was written or the
//         helper is granted to a client role;
//      4. 153 applies with `supabase migration up --local`: the catalogue difference is exactly the four
//         functions added and queue_role_invitation changed (invariant 10); nothing online (invariant 9);
//         no row of any table changes; the centres digests that change are exactly the functions digest;
//         a second apply is refused and changes nothing;
//      5. the restore gives back the 152 catalogue and rows (ledger row 153 kept); it refuses a half-applied
//         153; run again it changes nothing;
//   B. the same database with synthetic invitation rows (waiting, expired and old-format lines, waiting
//      accounts with and without a line, family links, a teacher line, an account with a role, one orphan):
//      the pre-check counts them; 153 applies again; no line, account, profile or link changes (the migration
//      changes no row); then the orphan is cleared by a new invitation and a cancellation removes its
//      role-less account while an account with a role is untouched; the restore changes no row;
//   C. a clean reset to 153 has the catalogue of the upgraded database.
//   node scripts/test-cancel-invitation-153-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';
import { migrationBody } from './centres/make-wrapper.mjs';
import { digestSelects } from './centres/status.mjs';
import { DIGEST_NAMES } from './centres/lib/state.mjs';

const port = process.env.GCI_UPGRADE_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stdout}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const json = input => JSON.parse(sql(input));
// The last line's JSON (a session that first sets its caller prints that line too).
const lastJson = input => JSON.parse(sql(input).split('\n').pop());
const MIGRATION = join(ROOT, 'supabase/migrations/153_cancel_invitation.sql');
const RESTORE = join(ROOT, 'scripts/rollback/153_cancel_invitation_restore.sql');
const PRECHECK = join(ROOT, 'scripts/centres/releases/153_precheck.sql');
const PROBES = join(ROOT, 'scripts/centres/releases/153_probes.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');

// Every object outside the system schemas, keyed by identity, valued by its definition (as the 151 rehearsal).
const STRUCT = `with s as (select oid, nspname from pg_namespace where nspname not in ('pg_catalog','information_schema','pg_toast')
    and nspname not like 'pg_temp%' and nspname not like 'pg_toast_temp%'),
  items(k, v) as (
    select 'schema ' || s.nspname, coalesce(n.nspacl::text, '') from s join pg_namespace n on n.oid = s.oid
    union all select 'function ' || s.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
      md5(coalesce(p.prosrc, '') || '|' || pg_get_function_result(p.oid) || '|' || coalesce(p.proconfig::text, '') || '|' || p.prosecdef || '|' || p.provolatile::text || '|' || coalesce(p.proacl::text, ''))
      from pg_proc p join s on s.oid = p.pronamespace
    union all select 'relation ' || s.nspname || '.' || c.relname, c.relkind::text || '|' || coalesce(c.relacl::text, '') || '|' || c.relrowsecurity || '|' || c.relforcerowsecurity
      || '|' || coalesce((select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' || coalesce(a.attacl::text, '')
        || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attname) from pg_attribute a
        left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '')
      || case when c.relkind = 'i' then '|' || pg_get_indexdef(c.oid) else '' end
      from pg_class c join s on s.oid = c.relnamespace where c.relkind in ('r','p','v','m','S','f','i')
    union all select 'policy ' || schemaname || '.' || tablename || '.' || policyname, md5(row(permissive, roles, cmd, qual, with_check)::text) from pg_policies
    union all select 'trigger ' || c.oid::regclass || '.' || t.tgname, md5(pg_get_triggerdef(t.oid) || t.tgenabled::text) from pg_trigger t join pg_class c on c.oid = t.tgrelid join s on s.oid = c.relnamespace where not t.tgisinternal
    union all select 'constraint ' || c.conrelid::regclass || '.' || c.conname, md5(pg_get_constraintdef(c.oid) || '|' || c.convalidated) from pg_constraint c join s on s.oid = c.connamespace
    union all select 'type ' || s.nspname || '.' || t.typname, t.typtype::text from pg_type t join s on s.oid = t.typnamespace where t.typtype in ('e','c','d') and t.typrelid = 0
  ) select coalesce(jsonb_object_agg(k, v), '{}') from (select distinct on (k) k, v from items order by k) x`;
// Every table of every non-system schema, hashed (auth and the ledger included; the ledger is compared apart).
const ROWS = `select coalesce(jsonb_object_agg(t, h), '{}') from (select n.nspname || '.' || c.relname t,
  (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(to_jsonb(x)::text, E''\\n'' order by to_jsonb(x)::text), '''')) h from %I.%I x', n.nspname, c.relname), false, true, '')))[1]::text h
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'auth', 'storage', 'lists_security', 'centre_security') and c.relkind = 'r') q`;
const ADDED = ['function portal_security.remove_roleless_account(p_user uuid)', 'function public.cancel_family_invitation(p_link_id uuid)',
  'function public.cancel_invitation(p_invitation_id uuid)', 'function public.remove_pending_account(p_user_id uuid)'];
const CHANGED = ['function portal_security.queue_role_invitation(p_email text, p_role text)'];
function diff(a, b) {
  const removed = Object.keys(a).filter(k => !(k in b)).sort();
  const added = Object.keys(b).filter(k => !(k in a)).sort();
  const changed = Object.keys(b).filter(k => k in a && a[k] !== b[k]).sort();
  return { removed, added, changed };
}
function sameCatalog(a, b, label) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
  assert.deepEqual(keys, [], `${label}: catalogue differs`);
}
function sameRows(a, b, label, except = []) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k] && !except.includes(k)).sort();
  assert.deepEqual(keys, [], `${label}: rows differ`);
}
// The centres tools' nine digests, as the release wrapper's pre and post images read them.
const digests = () => Object.fromEntries(sql(digestSelects()).split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, d.md5]));
function workdir(prefix, upTo) {
  const work = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(work, 'supabase/migrations'), { recursive: true });
  cpSync(join(ROOT, 'supabase/config.toml'), join(work, 'supabase/config.toml'));
  if (existsSync(join(ROOT, 'supabase/templates'))) cpSync(join(ROOT, 'supabase/templates'), join(work, 'supabase/templates'), { recursive: true });
  for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(f => /^\d{3}_/.test(f) && Number(f.slice(0, 3)) <= upTo)) {
    cpSync(join(ROOT, 'supabase/migrations', file), join(work, 'supabase/migrations', file));
  }
  return work;
}
function migrationUp() {
  const up = workdir('gci153-up-', 153);
  try {
    execFileSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`supabase migration up failed: ${e.stderr || e.message}`);
  } finally { rmSync(up, { recursive: true, force: true }); }
}

// A stop: the set-up statements, then the migration, in one session; the migration raises 55000 with
// the expected message, psql stops, the session ends and the set-up is rolled back with it.
function stops(setup, pattern, label) {
  const before = json(STRUCT), rows = json(ROWS);
  const err = psql(`begin;\n${setup}\n\\i ${MIGRATION}\n`, { ok: false });
  assert.match(err, pattern, `${label}: the migration's message`);
  assert.match(err, /ERROR:\s+Migration 153:/, `${label}: refused by a guard of 153`);
  sameCatalog(before, json(STRUCT), `${label}: nothing changed`);
  sameRows(rows, json(ROWS), `${label}: nothing changed`);
  assert.equal(ledger(), '152', `${label}: ledger still 152`);
  console.log(`PASS stop: ${label}`);
}
const precheck = (setup = '') => {
  const out = sql(`begin;\n${setup}\n\\i ${PRECHECK}\nrollback;`).split('\n').filter(l => l.startsWith('{')).pop();
  return JSON.parse(out);
};
// queue_role_invitation with one character of its body changed (a trailing comment): not the 135 text.
const ALTER_QUEUE = `do $a$ declare d text := pg_get_functiondef('portal_security.queue_role_invitation(text,text)'::regprocedure);
  begin execute replace(d, 'end $function$', '-- changed
end $function$'); end $a$;`;

// ── A. An empty database at 152 ───────────────────────────────────────────────
assert.equal(ledger(), '152', 'run on a database at migration 152');
assert.equal(sql('select count(*) from public.pending_roles'), '0', 'an empty database: no invitation');
const before = json(STRUCT), rowsBefore = json(ROWS), digestsBefore = digests();
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');
for (const k of CHANGED) assert.ok(k in before, `present at 152: ${k}`);
for (const k of ADDED) assert.ok(!(k in before), `absent at 152: ${k}`);
assert.deepEqual(Object.keys(digestsBefore).sort(), [...DIGEST_NAMES].sort(), 'the nine centres digests are read');

{
  const p = precheck();
  assert.equal(p.ok, true, `pre-check ok at 152: ${JSON.stringify(p)}`);
  assert.deepEqual(p.counts, { v1_ceiling: '152', v1_rows_153: 0, v2_queue_is_135: true, v2_names_absent: true,
    v3_postgres_may_delete: true, v3_auth_refusing_links: 0, v4_lines: 0, v4_director: 0, v4_admin: 0, v4_receptionist: 0,
    v4_teacher: 0, v4_parent: 0, v4_student: 0, v4_valid: 0, v4_expired: 0, v4_no_inviter: 0, v4_no_expiry: 0,
    v5_pending: 0, v5_with_line: 0, v5_without_line: 0, v5_named: 0, v6_no_profile: 0, v6_no_profile_referenced: 0,
    v7_roleless_referenced: 0, v8_address_differs: 0, v9_waiting_links: 0, v9_on_expired: 0 }, 'pre-check counts on an empty database');
  const changed = precheck(ALTER_QUEUE);
  assert.equal(changed.ok, false, 'pre-check not ok when queue_role_invitation is not the 135 text');
  assert.equal(changed.counts.v2_queue_is_135, false);
  const named = precheck(`create function public.cancel_invitation(p uuid) returns jsonb language sql as $f$ select null::jsonb $f$;`);
  assert.equal(named.ok, false, 'pre-check not ok when a new name exists');
  assert.equal(named.counts.v2_names_absent, false);
  const ledgerOff = precheck(`insert into supabase_migrations.schema_migrations(version, name) values ('153', 'synthetic');`);
  assert.equal(ledgerOff.ok, false, 'pre-check not ok with a ledger row 153');
  console.log('PASS release pre-check 153 at 152: ok with its counts; not ok with another queue body, a new name or a ledger row 153; read only');
}

// The four stops, each in its own session, each rolled back.
stops(`insert into supabase_migrations.schema_migrations(version, name) values ('153', 'synthetic');`, /the ledger's ceiling is not 152/, '1 — a ledger row 153 already there');
stops(`delete from supabase_migrations.schema_migrations where version = '152';`, /the ledger's ceiling is not 152/, '1 — the ledger at 151');
stops(ALTER_QUEUE, /queue_role_invitation is missing or not the definition of 135/, '2 — queue_role_invitation not the 135 text');
stops(`alter function portal_security.queue_role_invitation(text, text) reset search_path;`, /queue_role_invitation is missing or not the definition of 135/, '2 — queue_role_invitation without its pinned search path');
stops(`create function public.cancel_family_invitation(p uuid) returns jsonb language sql as $f$ select null::jsonb $f$;`,
  /an object with one of the new names already exists/, '3 — a public name taken');
stops(`create function portal_security.remove_roleless_account(p uuid) returns boolean language sql as $f$ select false $f$;`,
  /an object with one of the new names already exists/, '3 — the helper name taken');
// Stop 4: run by a role that may read the ledger and the catalogue but may not delete from auth.users.
stops(`create role gci153_no_delete nologin;
  grant gci153_no_delete to postgres;
  grant usage on schema supabase_migrations to gci153_no_delete;
  grant select on supabase_migrations.schema_migrations to gci153_no_delete;
  grant usage on schema portal_security to gci153_no_delete;
  set role gci153_no_delete;`, /the role gci153_no_delete may not delete from auth\.users/, '4 — the running role may not delete a sign-in account');

// The release probes after the migration body, in a rolled-back transaction: pass; and fail when a row was written.
{
  const body = migrationBody(readFileSync(MIGRATION, 'utf8'));
  sql(`begin;\n${body}\n\\i ${PROBES}\nrollback;`);
  const err = psql(`begin;\n${body}\ninsert into auth.users(id, email, aud, role, created_at, updated_at) values (gen_random_uuid(), 'gci153-probe@example.invalid', 'authenticated', 'authenticated', now(), now());\n\\i ${PROBES}\nrollback;`, { ok: false });
  assert.match(err, /R2_POST_ROWS: an invitation line or a profile was changed/, 'a profile written fails the probes');
  const err2 = psql(`begin;\n${body}\ngrant usage on schema portal_security to authenticated;\ngrant execute on function portal_security.remove_roleless_account(uuid) to authenticated;\n\\i ${PROBES}\nrollback;`, { ok: false });
  assert.match(err2, /R2_POST_INVITATIONS: a client role may execute the private helper of 153/, 'a granted helper fails the probes');
  const err3 = psql(`begin;\n${body}\ngrant execute on function public.cancel_invitation(uuid) to anon;\n\\i ${PROBES}\nrollback;`, { ok: false });
  assert.match(err3, /R2_POST_ANON/, 'a command granted to anon fails the probes');
  sameCatalog(before, json(STRUCT), 'the probe runs changed nothing');
  assert.equal(ledger(), '152');
  console.log('PASS release probes 153: pass after the migration body; fail on a written profile, a granted helper or an anon grant; nothing kept');
}

// 153 through the CLI.
migrationUp();
assert.equal(ledger(), '153', 'supabase migration up recorded 153');
const after = json(STRUCT), rowsAfter = json(ROWS), digestsAfter = digests();
const d = diff(before, after);
assert.deepEqual(d.removed, [], 'removed: nothing');
assert.deepEqual(d.added, ADDED, 'added: exactly the four functions');
assert.deepEqual(d.changed, CHANGED, 'changed: exactly queue_role_invitation (invariant 10; acceptance 4: every other object\'s digest equal)');
assert.ok([...d.removed, ...d.added, ...d.changed].every(k => !/online/i.test(k)), 'invariant 9: no online database object is added, removed or changed');
sameRows(rowsBefore, rowsAfter, 'after 153: no row of any table changed');
assert.deepEqual(DIGEST_NAMES.filter(k => digestsBefore[k] !== digestsAfter[k]).sort(), ['functions'], '153 changes the functions digest only');
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 153: the ledger's ceiling is not 152/, 'second apply refused');
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
sameRows(rowsAfter, json(ROWS), 'a refused second apply changes nothing');
assert.equal(ledger(), '153');
sql(`begin;\n\\i ${PROBES}\nrollback;`);
console.log('PASS 153 applied on an empty database: catalogue difference = four functions added, queue_role_invitation changed; no row changed; digest functions only; second apply refused; probes pass');

// The restore.
{
  const half = psql(`begin;\ndrop function public.remove_pending_account(uuid);\n\\i ${RESTORE}\n`, { ok: false });
  assert.match(half, /Restore 153: only part of migration 153 is in place \(4 of 5 parts\)/, 'a half-applied 153 is refused');
  const other = psql(`begin;\n${ALTER_QUEUE}\n\\i ${RESTORE}\n`, { ok: false });
  assert.match(other, /Restore 153: portal_security\.queue_role_invitation is missing or neither the 135 nor the 153 definition/, 'an unknown queue body is refused');
  sameCatalog(after, json(STRUCT), 'a refused restore changes nothing');
  console.log('PASS restore refuses, changing nothing, a half-applied 153 and an unknown queue body');
}
sql(`\\i ${RESTORE}`);
sameCatalog(before, json(STRUCT), 'the restore gives back the 152 catalogue');
sameRows(rowsBefore, json(ROWS), 'the restore gives back the 152 rows', ['supabase_migrations.schema_migrations']);
assert.equal(ledger(), '153', 'the restore leaves ledger row 153');
assert.deepEqual(digests(), digestsBefore, 'the nine digests are those of 152 again');
const again = spawnSync('psql', base, { input: `\\i ${RESTORE}`, encoding: 'utf8', env });
assert.equal(again.status, 0, 'a second restore succeeds');
assert.match(again.stderr, /Restore 153: migration 153 is already undone; nothing to do/, 'a second restore says so');
sameCatalog(before, json(STRUCT), 'a second restore changes nothing');
console.log('PASS restore: back to the 152 catalogue, rows and digests, ledger row kept; a second restore changes nothing');

// ── B. The same database with synthetic invitation rows, back at 152 ──────────
sql(`delete from supabase_migrations.schema_migrations where version = '153';`);
assert.equal(ledger(), '152');
const U = n => `6c153200-0000-4000-8000-${String(n).padStart(12, '0')}`;
sql(`insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at) values
  ('${U(1)}', 'gci153-up-director@example.invalid', 'authenticated', 'authenticated', now(), now(), now()),
  ('${U(2)}', 'gci153-up-parent@example.invalid', 'authenticated', 'authenticated', now(), now(), now()),
  ('${U(3)}', 'gci153-up-waiting@example.invalid', 'authenticated', 'authenticated', null, now(), now()),
  ('${U(4)}', 'gci153-up-waiting-nolines@example.invalid', 'authenticated', 'authenticated', null, now(), now()),
  ('${U(5)}', 'gci153-up-orphan@example.invalid', 'authenticated', 'authenticated', null, now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '${U(1)}';
  update public.profiles set role = 'parent', full_name = 'Synthetic parent' where id = '${U(2)}';
  update public.profiles set full_name = 'Synthetic waiting' where id = '${U(4)}';
  delete from public.profiles where id = '${U(5)}';
  insert into public.teachers(id, full_name, email) values ('${U(10)}', 'Synthetic teacher', 'gci153-up-teacher@example.invalid');
  insert into public.students(id, full_name, status, session_type, age_category, parent_email) values
    ('${U(20)}', 'Synthetic child', 'Prospect', 'Yearly', 'Young Learners (6-12)', 'gci153-up-waiting@example.invalid');
  insert into public.pending_roles(id, email, role, invited_by, target_user_id, expires_at, teacher_id) values
    ('${U(30)}', 'gci153-up-waiting@example.invalid', 'parent', '${U(1)}', '${U(3)}', now() + interval '7 days', null),
    ('${U(31)}', 'gci153-up-expired@example.invalid', 'admin', '${U(1)}', null, now() - interval '3 days', null),
    ('${U(32)}', 'gci153-up-teacher@example.invalid', 'teacher', '${U(1)}', null, now() + interval '7 days', '${U(10)}'),
    ('${U(33)}', 'gci153-up-old@example.invalid', 'student', null, null, null, null);
  insert into public.family_links(id, student_id, relation, invite_email, pending_role_id, status, created_by) values
    ('${U(40)}', '${U(20)}', 'parent', 'gci153-up-waiting@example.invalid', '${U(30)}', 'pending', '${U(1)}');`);
const fixtureBefore = json(STRUCT), fixtureRows = json(ROWS);
sameCatalog(before, fixtureBefore, 'synthetic rows change no object');
{
  const c = precheck().counts;
  assert.equal(precheck().ok, true, 'pre-check ok with invitation rows');
  assert.deepEqual([c.v4_lines, c.v4_admin, c.v4_teacher, c.v4_parent, c.v4_student, c.v4_valid, c.v4_expired, c.v4_no_inviter, c.v4_no_expiry],
    [4, 1, 1, 1, 1, 3, 1, 1, 1], 'V4 per role, valid, expired, old-format');
  assert.deepEqual([c.v5_pending, c.v5_with_line, c.v5_without_line, c.v5_named], [2, 1, 1, 1], 'V5 waiting accounts');
  assert.deepEqual([c.v6_no_profile, c.v6_no_profile_referenced, c.v7_roleless_referenced, c.v8_address_differs], [1, 0, 0, 0], 'V6–V8');
  assert.deepEqual([c.v9_waiting_links, c.v9_on_expired], [1, 0], 'V9');
  console.log('PASS release pre-check 153 with invitation rows: V4–V9 counted');
}
migrationUp();
assert.equal(ledger(), '153');
const upgraded = json(STRUCT), upgradedRows = json(ROWS);
sameCatalog(after, upgraded, 'the same catalogue as on the empty database');
const fd = diff(fixtureBefore, upgraded);
assert.deepEqual([fd.removed, fd.added, fd.changed], [[], ADDED, CHANGED], 'digests of every other object unchanged');
sameRows(fixtureRows, upgradedRows, 'with invitation rows the migration changed no line, account, profile or link', ['supabase_migrations.schema_migrations']);
console.log('PASS 153 applied with invitation rows: no line, account, profile or link changed; digests of every other object unchanged');
// The restore with these rows changes no row either.
sql(`\\i ${RESTORE}`);
sameRows(fixtureRows, json(ROWS), 'the restore changed no row', ['supabase_migrations.schema_migrations']);
sameCatalog(fixtureBefore, json(STRUCT), 'the restore gives back the 152 catalogue with rows');
sql(`delete from supabase_migrations.schema_migrations where version = '153';`);
migrationUp();
assert.equal(ledger(), '153');
console.log('PASS restore with invitation rows changes no row; 153 applied again');
// Behaviour on the upgraded rows.
const actAs = id => `select set_config('request.jwt.claim.sub', '${id}', true), set_config('request.jwt.claims', json_build_object('sub', '${id}', 'role', 'authenticated')::text, true);\nset local role authenticated;`;
const parentHash = sql(`select md5(to_jsonb(p)::text) from public.profiles p where p.id = '${U(2)}'`);
const cancelled = lastJson(`begin;\n${actAs(U(1))}\nselect public.cancel_invitation('${U(30)}');\ncommit;`);
assert.deepEqual(cancelled, { cancelled: true, role: 'parent', accountRemoved: true, linksRemoved: 1 }, 'an upgraded waiting line is cancelled with its link and account');
assert.equal(sql(`select count(*) from auth.users where id = '${U(3)}'`), '0', 'the waiting account is gone');
assert.equal(sql(`select count(*) from public.students where id = '${U(20)}'`), '1', 'the learner stays');
assert.equal(lastJson(`begin;\n${actAs(U(1))}\nselect public.cancel_invitation('${U(33)}');\ncommit;`).cancelled, true, 'an old-format line (no inviter, no expiry) is cancelled');
const invited = lastJson(`begin;\n${actAs(U(1))}\nselect public.prepare_role_invitation('gci153-up-orphan@example.invalid', 'admin');\ncommit;`);
assert.equal(invited.needsDelivery, true, 'an invitation at the orphan\'s address is written');
assert.equal(sql(`select count(*) from auth.users where id = '${U(5)}'`), '0', 'D8: the orphan was cleared');
sql(`insert into public.pending_roles(id, email, role, invited_by, expires_at) values ('${U(34)}', 'gci153-up-parent@example.invalid', 'parent', '${U(1)}', now() + interval '7 days');`);
assert.deepEqual(lastJson(`begin;\n${actAs(U(1))}\nselect public.cancel_invitation('${U(34)}');\ncommit;`), { cancelled: true, role: 'parent', accountRemoved: false, linksRemoved: 0 },
  'a line at the address of an account with a role is cancelled; the account is not removed');
assert.equal(sql(`select md5(to_jsonb(p)::text) from public.profiles p where p.id = '${U(2)}'`), parentHash, 'the account with a role is untouched');
console.log('PASS on the upgraded rows: a waiting line and an old-format line cancelled, the orphan cleared by an invitation, the account with a role untouched');

// ── C. A clean reset to 153 has the catalogue of the upgraded database ────────
resetLocalDatabase(['--no-seed', '--version', '153'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '153');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 153 has the catalogue of the upgraded database');
console.log('PASS cancel invitation 152 → 153 rehearsal');
