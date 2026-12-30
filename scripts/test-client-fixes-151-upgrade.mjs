// LOCAL synthetic upgrade rehearsal 150 → 151 (plan client-readiness-fixes.md CRF-r2, test strategy,
// acceptance 3 and 4). Production is on 150, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 150 --no-seed`, on a local stack:
//   A. an EMPTY database at 150 (only what the migrations create; its two online programmes offered):
//      1. each of the four stops of 151 refuses and changes nothing: (1) center_modules not the eight
//         switches of 146, or its check not the 146 text; (2) the online programmes: one offered and one
//         retired; (3) the address rules not as 020 and 123 left them, or a teachers_email_reserved
//         already there; (4) a real address carried by two teacher records (archived included);
//      2. 151 applies with `supabase migration up --local`: the catalogue difference is exactly the two
//         replaced rules (the check re-created, teachers_email_key → teachers_email_reserved); only
//         center_modules has rows that differ, by one row « online » on; a second apply is refused and
//         changes nothing;
//      3. the restore stops, changing nothing, while two teachers without an address exist; without them
//         it gives back the 150 catalogue and rows (ledger row 151 kept); run again it changes nothing;
//   B. the same database with synthetic business rows (accounts, teachers with and without an address,
//      one archived, a group): 151 applies again; no row of any other public table changes; the digests
//      of every object other than the two rules are equal; the previous commit's registry, given the
//      nine rows, returns its eight values unchanged; the teacher form's message helper against the
//      real refusals of the database; two teachers without an address can now be saved;
//   C. the seed off: with both online programmes retired, 151 writes the row off;
//   D. a clean reset to 151 has the catalogue of the upgraded database.
//   node scripts/test-client-fixes-151-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';
import { build } from 'esbuild';

const port = process.env.CRF_UPGRADE_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const PREVIOUS = '31cf85a5e1ad59db11addda4536d5265fad5edca'; // main before CRF-r2's implementation (plan merged, #278)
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
const MIGRATION = join(ROOT, 'supabase/migrations/151_online_switch_teacher_email.sql');
const RESTORE = join(ROOT, 'scripts/rollback/151_online_switch_teacher_email_restore.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
const switches = () => sql(`select string_agg(module_key || ':' || available || ':' || enabled, ',' order by module_key) from public.center_modules`);
const EIGHT = 'assessments:true:true,certificates:true:true,crm:true:true,dismissal:true:true,family_portal:true:true,messages:true:true,portfolios:true:true,teacher_portal:true:true';
const nine = online => EIGHT.replace('messages:true:true,', `messages:true:true,online:${online}:${online},`);

// Every object outside the system schemas, keyed by identity, valued by its definition (as the 146 rehearsal).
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
const ROWS = `select coalesce(jsonb_object_agg(t, h), '{}') from (select c.relname t,
  (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(to_jsonb(x)::text, E''\\n'' order by to_jsonb(x)::text), '''')) h from public.%I x', c.relname), false, true, '')))[1]::text h
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r') q`;
// The two rules 151 replaces, as catalogue keys.
const CHECK = 'constraint center_modules.center_modules_module_key_check';
const OLD_RULE = ['constraint teachers.teachers_email_key', 'relation public.teachers_email_key'];
const NEW_RULE = ['relation public.teachers_email_reserved'];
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
  const up = workdir('crf151-up-', 151);
  try {
    execFileSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`supabase migration up failed: ${e.stderr || e.message}`);
  } finally { rmSync(up, { recursive: true, force: true }); }
}
// The teacher form's helper, from the form itself: every import of TeacherForm.jsx is replaced by an inert
// stub, so only the module's own code runs (nothing is rendered).
async function loadTeacherForm() {
  const entry = join(ROOT, 'src/components/teachers/TeacherForm.jsx');
  // Every name the form imports, so that each stub module offers it (react/jsx-runtime's too).
  const names = [...new Set([...readFileSync(entry, 'utf8').matchAll(/^import\s*(?:\w+\s*,\s*)?\{([^}]*)\}\s*from/gm)]
    .flatMap(m => m[1].split(',').map(x => x.trim().split(/\s+as\s+/).pop()).filter(Boolean)).concat(['jsx', 'jsxs', 'Fragment']))];
  const out = await build({
    entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', logLevel: 'silent',
    plugins: [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /.*/ }, a => (a.kind === 'entry-point' ? undefined : { path: a.path, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents:
        `const f = function () { return p; }; const p = new Proxy(f, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : p), apply: () => p, construct: () => p });
export default p; ${names.map(name => `export const ${name} = p;`).join(' ')}` }));
    } }],
  });
  const dir = mkdtempSync(join(tmpdir(), 'crf151-form-'));
  try {
    writeFileSync(join(dir, 'form.mjs'), out.outputFiles[0].text);
    return await import(pathToFileURL(join(dir, 'form.mjs')).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// A stop: the set-up statements, then the migration, in one session; the migration raises 55000 with
// the expected message, psql stops, the session ends and the set-up is rolled back with it.
function stops(setup, pattern, label) {
  const before = json(STRUCT), rows = json(ROWS);
  const err = psql(`begin;\n${setup}\n\\i ${MIGRATION}\n`, { ok: false });
  assert.match(err, pattern, `${label}: the migration's message`);
  assert.match(err, /ERROR:\s+Migration 151:/, `${label}: refused by a guard of 151`);
  sameCatalog(before, json(STRUCT), `${label}: nothing changed`);
  sameRows(rows, json(ROWS), `${label}: nothing changed`);
  assert.equal(ledger(), '150', `${label}: ledger still 150`);
  console.log(`PASS stop: ${label}`);
}

// ── A. An empty database at 150 ───────────────────────────────────────────────
assert.equal(ledger(), '150', 'run on a database at migration 150');
assert.equal(switches(), EIGHT, 'the eight switches of 146, all on');
assert.equal(sql(`select count(*) || ':' || count(*) filter (where active) from public.programmes where system_line = 'online'`), '2:2', 'two online programmes, both offered');
assert.equal(sql('select count(*) from public.teachers'), '0', 'an empty database: no teacher');
const before = json(STRUCT), rowsBefore = json(ROWS);
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');
for (const k of [CHECK, ...OLD_RULE]) assert.ok(k in before, `present at 150: ${k}`);
assert.ok(!(NEW_RULE[0] in before), 'no teachers_email_reserved at 150');

// The four stops, each in its own session, each rolled back.
stops(`delete from public.center_modules where module_key = 'portfolios';`, /does not hold exactly the eight switches of 146/, '1 — a switch row missing');
stops(`alter table public.center_modules drop constraint center_modules_module_key_check;
  alter table public.center_modules add constraint center_modules_module_key_check check (module_key = any (array['crm','dismissal','teacher_portal','family_portal','messages','assessments','certificates','portfolios','library']));`,
  /center_modules_module_key_check does not have its 146 definition/, '1 — the check is not the 146 text');
stops(`update public.programmes set active = false where code = (select code from public.programmes where system_line = 'online' order by code limit 1);`,
  /one online programme is offered and the other retired/, '2 — one online programme offered, the other retired');
stops(`set local session_replication_role = replica; -- past the catalogue guard, inside the rolled-back set-up only
  update public.programmes set system_line = null where code = (select code from public.programmes where system_line = 'online' order by code limit 1); set local session_replication_role = origin;`,
  /1 programme\(s\) carry the system line online, expected 2/, '2 — one online programme instead of two');
stops(`alter table public.teachers drop constraint teachers_email_key;`, /teachers_email_key is not the unique rule on teachers\(email\)/, '3 — teachers_email_key missing');
stops(`create index teachers_email_reserved on public.teachers (email);`, /an object named teachers_email_reserved already exists/, '3 — teachers_email_reserved already there');
stops(`drop index public.teachers_active_email_normalized;`, /teachers_active_email_normalized is missing or not its 123 definition/, '3 — the 123 rule missing');
stops(`insert into public.teachers(full_name, email) values ('Synthetic teacher A', 'same@example.invalid');
  -- stored as an older record may hold it: the normalising trigger and teachers_email_normalized (its check,
  -- not validated on Production, plan P6) are set aside inside this rolled-back set-up only
  alter table public.teachers drop constraint teachers_email_normalized;
  set local session_replication_role = replica;
  insert into public.teachers(full_name, email, deleted_at) values ('Synthetic teacher B', ' Same@Example.invalid', now());
  set local session_replication_role = origin;`,
  /1 real address\(es\) are carried by more than one teacher record \(archived included\)/, '4 — one real address on an active and an archived record');

// 151 through the CLI.
migrationUp();
assert.equal(ledger(), '151', 'supabase migration up recorded 151');
const after = json(STRUCT), rowsAfter = json(ROWS);
const d = diff(before, after);
assert.deepEqual(d.removed, OLD_RULE.slice().sort(), 'removed: exactly teachers_email_key (rule and its index)');
assert.deepEqual(d.added, NEW_RULE, 'added: exactly teachers_email_reserved');
assert.deepEqual(d.changed, [CHECK], 'changed: exactly the check of center_modules');
assert.equal(sql(`select pg_get_indexdef('public.teachers_email_reserved'::regclass)`),
  "CREATE UNIQUE INDEX teachers_email_reserved ON public.teachers USING btree (lower(btrim(email))) WHERE (btrim(email) <> ''::text)", 'the new rule');
assert.equal(sql(`select indisvalid::text from pg_index where indexrelid = 'public.teachers_email_reserved'::regclass`), 'true', 'the new rule is valid');
assert.match(sql(`select pg_get_constraintdef(oid) from pg_constraint where conname = 'center_modules_module_key_check'`), /'portfolios'::text, 'online'::text\]/, 'the check has nine names');
sameRows(rowsBefore, rowsAfter, 'after 151', ['center_modules']);
assert.notEqual(rowsBefore.center_modules, rowsAfter.center_modules, 'center_modules has one more row');
assert.equal(switches(), nine(true), 'the seed: « online » on, the programmes being offered; the eight others unchanged');
assert.equal(sql(`select (updated_by is null)::text from public.center_modules where module_key = 'online'`), 'true', 'the seed row has no author');
// A second apply is refused by guard 1 and changes nothing.
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 151: center_modules does not hold exactly the eight switches of 146/, 'second apply refused');
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
sameRows(rowsAfter, json(ROWS), 'a refused second apply changes nothing');
assert.equal(ledger(), '151');
console.log('PASS 151 applied on an empty database: catalogue difference = the two rules; only the « online » row added, on; second apply refused');

// The restore stops while two teachers without an address exist (the old rule counts '' as an address).
{
  const err = psql(`begin;
    insert into public.teachers(full_name, email) values ('Synthetic teacher no address 1', ''), ('Synthetic teacher no address 2', '');
    \\i ${RESTORE}\n`, { ok: false });
  assert.match(err, /Restore 151: 2 teacher record\(s\) share a raw address with another one \(an empty address counts\)/, 'the restore names the two records');
  sameCatalog(after, json(STRUCT), 'a stopped restore changes nothing');
  sameRows(rowsAfter, json(ROWS), 'a stopped restore changes nothing');
  console.log('PASS restore stops, changing nothing, with two teachers without an address');
}
sql(`\\i ${RESTORE}`);
sameCatalog(before, json(STRUCT), 'the restore gives back the 150 catalogue');
sameRows(rowsBefore, json(ROWS), 'the restore gives back the 150 rows');
assert.equal(ledger(), '151', 'the restore leaves ledger row 151');
const again = spawnSync('psql', base, { input: `\\i ${RESTORE}`, encoding: 'utf8', env });
assert.equal(again.status, 0, 'a second restore succeeds');
assert.match(again.stderr, /Restore 151: migration 151 is already undone; nothing to do/, 'a second restore says so');
sameCatalog(before, json(STRUCT), 'a second restore changes nothing');
console.log('PASS restore: back to the 150 catalogue and rows, ledger row kept; a second restore changes nothing');

// ── B. The same database with synthetic business rows, back at 150 ────────────
sql(`delete from supabase_migrations.schema_migrations where version = '151';`);
assert.equal(ledger(), '150');
sql(`insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('7c151100-0000-4000-8000-000000000001', 'crf-upgrade-director@example.invalid', 'authenticated', 'authenticated', now(), now()),
  ('7c151100-0000-4000-8000-000000000002', 'crf-upgrade-teacher@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '7c151100-0000-4000-8000-000000000001';
  update public.profiles set role = 'teacher', full_name = 'Synthetic teacher' where id = '7c151100-0000-4000-8000-000000000002';
  insert into public.teachers(id, full_name, email) values
    ('7c151100-0000-4000-8000-0000000000a1', 'Synthetic teacher one', 'crf-upgrade-teacher@example.invalid'),
    ('7c151100-0000-4000-8000-0000000000a2', 'Synthetic teacher two', 'Mixed.Case@Example.invalid'),
    ('7c151100-0000-4000-8000-0000000000a3', 'Synthetic teacher without address', '');
  insert into public.teachers(id, full_name, email, deleted_at) values
    ('7c151100-0000-4000-8000-0000000000a4', 'Synthetic archived teacher', 'archived@example.invalid', now());`);
const fixtureBefore = json(STRUCT), fixtureRows = json(ROWS);
sameCatalog(before, fixtureBefore, 'synthetic rows change no object');
migrationUp();
assert.equal(ledger(), '151');
const upgraded = json(STRUCT), upgradedRows = json(ROWS);
sameCatalog(after, upgraded, 'the same catalogue as on the empty database');
const fd = diff(fixtureBefore, upgraded);
assert.deepEqual([fd.removed, fd.added, fd.changed], [OLD_RULE.slice().sort(), NEW_RULE, [CHECK]], 'digests of every other object unchanged');
sameRows(fixtureRows, upgradedRows, 'with business rows: no other row changed', ['center_modules']);
assert.equal(switches(), nine(true), 'with business rows: « online » on');
console.log('PASS 151 applied with synthetic business rows: no teacher, profile or other row changed; digests of every other object unchanged');

// Acceptance 4: the previous commit's registry, given the nine rows, returns its eight values unchanged.
{
  const tmp = mkdtempSync(join(tmpdir(), 'crf151-prev-'));
  try {
    const show = () => spawnSync('git', ['show', `${PREVIOUS}:src/lib/modules.mjs`], { cwd: ROOT, encoding: 'utf8' });
    let r = show();
    if (r.status !== 0) { // a shallow checkout: fetch that one commit
      execFileSync('git', ['fetch', '--quiet', '--depth=1', 'origin', PREVIOUS], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
      r = show();
    }
    assert.equal(r.status, 0, `the previous registry is readable: ${r.stderr}`);
    writeFileSync(join(tmp, 'modules.mjs'), r.stdout);
    const prev = await import(pathToFileURL(join(tmp, 'modules.mjs')).href);
    const cur = await import(pathToFileURL(join(ROOT, 'src/lib/modules.mjs')).href);
    assert.equal(prev.MODULE_KEYS.length, 8, 'the previous registry has eight keys');
    const rows = json(`select json_agg(json_build_object('module_key', module_key, 'available', available, 'enabled', enabled) order by module_key) from public.center_modules`);
    assert.equal(rows.length, 9, 'nine rows at 151');
    const eightRows = rows.filter(row => row.module_key !== 'online');
    assert.deepEqual(prev.effectiveModules(rows), prev.effectiveModules(eightRows), 'previous registry: nine rows give the same eight values as the eight rows');
    assert.deepEqual(Object.keys(prev.effectiveModules(rows)).sort(), prev.MODULE_KEYS.slice().sort(), 'previous registry: the ninth row is ignored');
    assert.ok(Object.values(prev.effectiveModules(rows)).every(Boolean), 'previous registry: all eight on');
    for (const path of ['/online', '/online/room/x', '/teacher-portal/online', '/parent-portal/online', '/student-portal/online', '/dashboard']) {
      assert.equal(prev.isPathClosed(path, prev.effectiveModules(rows)), false, `previous registry: ${path} stays open`);
    }
    const off = rows.map(row => (row.module_key === 'online' ? { ...row, enabled: false } : row));
    assert.deepEqual(prev.effectiveModules(off), prev.effectiveModules(rows), 'previous registry: « online » off changes nothing for it');
    assert.equal(cur.effectiveModules(rows).online, true, 'this registry reads the ninth row');
    console.log('PASS acceptance 4: the previous commit\'s registry, given the nine rows, returns its eight values unchanged');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// The teacher form's message helper against the database's real refusals (clarification 4).
{
  const { teacherSaveErrorMessage } = await loadTeacherForm();
  assert.equal(typeof teacherSaveErrorMessage, 'function', 'the form exports its message helper');
  const refusal = statement => {
    const r = spawnSync('psql', [...base, '-v', 'VERBOSITY=verbose'], { input: `\\set VERBOSITY verbose\nbegin;\n${statement};\nrollback;`, encoding: 'utf8', env });
    assert.notEqual(r.status, 0, `refused: ${statement}`);
    const code = (r.stderr.match(/ERROR:\s+([0-9A-Z]{5}):/) || [])[1];
    const message = (r.stderr.match(/ERROR:\s+[0-9A-Z]{5}:\s+(.*)/) || [])[1];
    const details = (r.stderr.match(/DETAIL:\s+(.*)/) || [])[1] || '';
    return { code, message, details };
  };
  const reserved = refusal(`insert into public.teachers(full_name, email) values ('Synthetic teacher', 'ARCHIVED@example.invalid ')`);
  assert.equal(reserved.code, '23505');
  assert.match(reserved.message, /teachers_email_reserved/, 'an archived teacher\'s address is refused by teachers_email_reserved');
  const active = refusal(`insert into public.teachers(full_name, email) values ('Synthetic teacher', ' mixed.case@example.INVALID')`);
  assert.equal(active.code, '23505');
  assert.match(active.message, /teachers_active_email_normalized|teachers_email_reserved/, 'an active teacher\'s address is refused by an address rule');
  const pkey = refusal(`insert into public.teachers(id, full_name, email) values ('7c151100-0000-4000-8000-0000000000a1', 'Synthetic teacher', 'other@example.invalid')`);
  assert.equal(pkey.code, '23505');
  assert.match(pkey.message, /teachers_pkey/, 'the primary key refusal');
  const notNull = refusal(`insert into public.teachers(full_name, email) values (null, 'x@example.invalid')`);
  assert.equal(notNull.code, '23502');
  const DIRECTION = 'Cette adresse e-mail est déjà utilisée par un autre enseignant (actif ou archivé). Vérifiez l’adresse ou laissez le champ vide.';
  const RECEPTION = 'Cette adresse e-mail est déjà utilisée par un autre enseignant (actif ou archivé). Vérifiez l’adresse.';
  for (const e of [reserved, active]) {
    assert.equal(teacherSaveErrorMessage(e), DIRECTION, `direction: address sentence for ${e.message}`);
    assert.equal(teacherSaveErrorMessage(e, { reception: true }), RECEPTION, `reception: address sentence for ${e.message}`);
  }
  // Both index names, each alone.
  for (const name of ['teachers_email_reserved', 'teachers_active_email_normalized']) {
    assert.equal(teacherSaveErrorMessage({ code: '23505', message: `duplicate key value violates unique constraint "${name}"` }), DIRECTION, `address sentence: ${name}`);
  }
  assert.equal(teacherSaveErrorMessage(pkey), 'Enregistrement impossible. Réessayez.', 'another 23505: the general sentence');
  assert.equal(teacherSaveErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "teachers_email_key"' }), 'Enregistrement impossible. Réessayez.', 'the old rule\'s name is not an address rule any more');
  assert.equal(teacherSaveErrorMessage(notNull), null, 'not a 23505: no sentence of its own');
  assert.equal(teacherSaveErrorMessage(null), null);
  console.log('PASS the teacher form\'s message: the address sentence for both address rules only; the general sentence for another 23505; nothing for other codes');
}
// Two more teachers without an address are now accepted (three in all), active and archived.
sql(`insert into public.teachers(full_name, email) values ('Synthetic teacher without address 2', ''), ('Synthetic teacher without address 3', '');
  update public.teachers set deleted_at = now() where full_name = 'Synthetic teacher without address 3';`);
assert.equal(sql(`select count(*) from public.teachers where email = ''`), '3', 'three teachers without an address');
console.log('PASS three teachers without an address saved at 151');

// ── C. The seed off: both online programmes retired ──────────────────────────
sql(`delete from public.teachers where full_name like 'Synthetic teacher without address _';`);
sql(`\\i ${RESTORE}`);
sql(`delete from supabase_migrations.schema_migrations where version = '151';
  update public.programmes set active = false where system_line = 'online';`);
migrationUp();
assert.equal(switches(), nine(false), 'retired programmes: the row « online » is written off (available and enabled false)');
console.log('PASS the seed off when both online programmes are retired');

// ── D. A clean reset to 151 has the catalogue of the upgraded database ────────
resetLocalDatabase(['--no-seed', '--version', '151'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '151');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
assert.equal(switches(), nine(true), 'clean reset: « online » on');
console.log('PASS a clean reset to 151 has the catalogue of the upgraded database');
console.log('PASS client readiness fixes 150 → 151 rehearsal');
