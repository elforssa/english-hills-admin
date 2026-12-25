// LOCAL synthetic upgrade rehearsal 149 → 150 (plan new-centre-scripts.md NCS-r3, « The mark in each
// database », test strategy, acceptance 1, review note 4). Production is on 149, so the lane starts there.
// Run after `node scripts/lib/local-stack.mjs db-reset --version 149 --no-seed`:
//   0. the repository holds no statement that disables, re-enables without ALWAYS, replaces or drops the
//      guard (the restore of 150 alone drops the mark's table and functions, as a whole);
//   A. an EMPTY database at 149:
//      1. a receipts_number_required of another definition, or not validated, stops 150 and changes nothing;
//      2. 150 applies with `supabase migration up --local`: the mark is 'live' without key; the rule is
//         added, validated; the catalogue difference is exactly the manifest; no row of a public table
//         changes; a second apply is refused and changes nothing;
//      3. the restore gives back the 149 catalogue plus the rule (digests of section 2's picture); run
//         again it changes nothing; 150 applies again; a clean reset to 150 has the same catalogue;
//      4. a mark in set-up: the restore refuses and changes nothing;
//   B. a database at 149 WITH synthetic business rows (an account, a learner, a group, an enrollment, a
//      charge, a numbered receipt and an unnumbered one):
//      1. the unnumbered receipt stops 150 before any change, with a clear message;
//      2. once it is numbered the historical way and the rule is added as Production's D1 added it, 150
//         applies, leaves that constraint as it is (same object), rewrites and deletes no row; the mark
//         is 'live' without key; opening is refused (triggers on and off);
//      3. the enrolment file: dry form (DRYRUN_OK, nothing changed), another key refused, real form,
//         second run refused by its handshake;
//      4. a dump of that database restored into an empty one through the release kit's restore_all.sh
//         (scripts/release-kit, used as it is): its proof passes; the same catalogue, rows and mark; the
//         guard is still ENABLE ALWAYS and still refuses.
//   node scripts/test-centre-mark-150-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.CENTRE_MARK_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stdout}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const json = input => JSON.parse(sql(input));
const MIGRATION = join(ROOT, 'supabase/migrations/150_centre_deployment_mark.sql');
const RESTORE = join(ROOT, 'scripts/rollback/150_centre_deployment_mark_restore.sql');
const RESTORE_147 = join(ROOT, 'scripts/rollback/147_centre_identity_restore.sql');
const ENROL = join(ROOT, 'supabase/manual/centre_mark_enrol.sql');
const KIT = join(ROOT, 'scripts/release-kit');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
const mark = () => json(`select coalesce((select to_jsonb(d) - 'id' from centre_security.deployment d), 'null'::jsonb)`);
const RULE = `select coalesce((select jsonb_build_object('oid', oid, 'def', pg_get_constraintdef(oid), 'valid', convalidated) from pg_constraint
  where conrelid = 'public.receipts'::regclass and conname = 'receipts_number_required'), 'null'::jsonb)`;
const OPEN = `update centre_security.deployment set centre_key = 'c03', state = 'setup', sheet_sha256 = repeat('a', 64)`;

// Every object outside the system schemas, keyed by identity, valued by its definition (as the 149 rehearsal).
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
      from pg_class c join s on s.oid = c.relnamespace where c.relkind in ('r','p','v','m','S','f','i')
    union all select 'policy ' || schemaname || '.' || tablename || '.' || policyname, md5(row(permissive, roles, cmd, qual, with_check)::text) from pg_policies
    union all select 'trigger ' || c.oid::regclass || '.' || t.tgname, md5(pg_get_triggerdef(t.oid) || t.tgenabled::text) from pg_trigger t join pg_class c on c.oid = t.tgrelid join s on s.oid = c.relnamespace where not t.tgisinternal
    union all select 'constraint ' || c.conrelid::regclass || '.' || c.conname, md5(pg_get_constraintdef(c.oid)) from pg_constraint c join s on s.oid = c.connamespace
    union all select 'type ' || s.nspname || '.' || t.typname, t.typtype::text from pg_type t join s on s.oid = t.typnamespace where t.typtype in ('e','c','d') and t.typrelid = 0
  ) select coalesce(jsonb_object_agg(k, v), '{}') from (select distinct on (k) k, v from items order by k) x`;
const ROWS = `select coalesce(jsonb_object_agg(t, h), '{}') from (select c.relname t,
  (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(to_jsonb(x)::text, E''\\n'' order by to_jsonb(x)::text), '''')) h from public.%I x', c.relname), false, true, '')))[1]::text h
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r') q`;
const AUTH_ROWS = `select md5(coalesce(string_agg(id::text, ',' order by id), '')) from auth.users`;
// A fingerprint of a catalogue picture, for the implementation record: entries and SHA-256 of the sorted entries.
const print = picture => `${Object.keys(picture).length} entries, sha256 ${createHash('sha256').update(JSON.stringify(Object.keys(picture).sort().map(k => [k, picture[k]]))).digest('hex').slice(0, 16)}`;
const diffKeys = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort();
const sameCatalog = (a, b, label) => assert.deepEqual(diffKeys(a, b), [], `${label}: catalogue differs`);
const sameRows = (a, b, label) => assert.deepEqual(diffKeys(a, b), [], `${label}: rows differ`);

// The manifest: every object 150 adds (it removes and changes none).
const RULE_KEY = 'constraint receipts.receipts_number_required';
const MARK_ITEMS = ['relation centre_security.deployment', 'relation centre_security.deployment_pkey',
  'constraint centre_security.deployment.deployment_pkey', 'constraint centre_security.deployment.deployment_one_row',
  'constraint centre_security.deployment.deployment_key_form', 'constraint centre_security.deployment.deployment_state',
  'constraint centre_security.deployment.deployment_sheet_form', 'constraint centre_security.deployment.deployment_steps_array',
  'constraint centre_security.deployment.deployment_setup_has_key', 'function centre_security.guard_deployment()',
  'function centre_security.step_ok(p_step jsonb)', 'trigger centre_security.deployment.deployment_guard',
  'trigger centre_security.deployment.deployment_no_truncate'];
function manifest(before, after, { ruleAdded }) {
  const added = Object.keys(after).filter(k => !(k in before)).sort();
  const removed = Object.keys(before).filter(k => !(k in after)).sort();
  const changed = Object.keys(after).filter(k => k in before && before[k] !== after[k]).sort();
  assert.deepEqual(removed, [], 'removed: nothing');
  assert.deepEqual(changed, [], 'changed: nothing (no existing table, function, trigger, policy or grant)');
  assert.deepEqual(added, [...MARK_ITEMS, ...(ruleAdded ? [RULE_KEY] : [])].sort(), 'added: exactly the mark' + (ruleAdded ? ' and the receipt rule' : ''));
  return added.length;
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
  const up = workdir('ncs150-up-', 150);
  try {
    execFileSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`supabase migration up failed: ${e.stderr || e.message}`);
  } finally { rmSync(up, { recursive: true, force: true }); }
}
const migrationUpRefused = () => {
  const up = workdir('ncs150-up-', 150);
  try {
    const r = spawnSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000 });
    assert.notEqual(r.status, 0, 'supabase migration up was expected to fail');
    return `${r.stdout}${r.stderr}`;
  } finally { rmSync(up, { recursive: true, force: true }); }
};
// Each forbidden change with triggers on and with triggers off: refused, nothing kept.
function refusedBothWays(statement, pattern, label) {
  for (const mode of ['origin', 'replica']) {
    assert.match(psql(`begin; set local session_replication_role = ${mode}; ${statement}; commit;`, { ok: false }), pattern, `${label} (${mode})`);
  }
}

// ── 0. No statement in the repository disables or drops the guard ─────────────
{
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => /\.(sql|mjs|js|cjs|py|sh|ts|tsx|jsx|yml|yaml)$/.test(f));
  const T = 'centre_security\\.deployment';
  const rules = [
    [new RegExp(`alter\\s+table\\s+(only\\s+)?(if\\s+exists\\s+)?${T}\\b[^;]*\\bdisable\\b`, 'i'), 'disables a trigger of the mark', []],
    [new RegExp(`alter\\s+table\\s+(only\\s+)?(if\\s+exists\\s+)?${T}\\b[^;]*\\benable\\s+(replica\\s+)?trigger\\b`, 'i'), 'enables a guard trigger without ALWAYS', []],
    [/drop\s+trigger\s+(if\s+exists\s+)?"?(deployment_guard|deployment_no_truncate)\b/i, 'drops a guard trigger', []],
    [/alter\s+trigger\s+"?(deployment_guard|deployment_no_truncate)\b/i, 'alters a guard trigger', []],
    [/(create\s+or\s+replace|alter)\s+function\s+centre_security\.(guard_deployment|step_ok)\b/i, 'replaces or alters the guard', []],
    [/drop\s+function\s+(if\s+exists\s+)?centre_security\.(guard_deployment|step_ok)\b/i, 'drops the guard function', ['scripts/rollback/150_centre_deployment_mark_restore.sql']],
    [new RegExp(`drop\\s+table\\s+(if\\s+exists\\s+)?${T}\\b`, 'i'), 'drops the mark', ['scripts/rollback/150_centre_deployment_mark_restore.sql']],
    [/drop\s+schema\s+(if\s+exists\s+)?centre_security\b[^;]*\bcascade\b/i, 'drops the schema of the mark with cascade', []],
    // The 147 restore drops the schema without cascade: with the mark present it fails and changes nothing (A2 proves it).
    [/drop\s+schema\s+(if\s+exists\s+)?centre_security\b/i, 'drops the schema of the mark', ['scripts/rollback/147_centre_identity_restore.sql']],
  ];
  assert.ok(files.length > 500, `the scan reads the repository's tracked files (${files.length})`);
  const found = [];
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const [re, what, allowed] of rules) if (re.test(text) && !allowed.includes(file)) found.push(`${file}: ${what}`);
  }
  assert.deepEqual(found, [], 'no file disables, replaces or drops the guard');
  console.log(`PASS repository scan (${files.length} files): no statement disables, re-enables without ALWAYS, replaces or drops the guard; only the 150 restore drops the mark as a whole`);
}

// ══ A. An empty database ══════════════════════════════════════════════════════
assert.equal(ledger(), '149', 'run on a database at migration 149');
assert.equal(sql(`select (to_regclass('centre_security.deployment') is null and to_regprocedure('centre_security.guard_deployment()') is null
  and to_regnamespace('centre_security') is not null)::text`), 'true', 'no object with a name 150 creates; schema centre_security from 147');
assert.deepEqual(json(RULE), null, 'a clean 149 build has no receipts_number_required');
assert.equal(sql(`select count(*) from public.receipts`), '0', 'empty database');
const emptyBefore = json(STRUCT), emptyRows = json(ROWS);
console.log('PASS A start: empty database at 149, no object of the same name, no receipt rule');

// A1. A rule of another definition, or not validated, stops 150.
for (const [definition, why] of [[`check (receipt_number is not null and receipt_number <> '')`, 'another definition'],
  [`check (receipt_number is not null) not valid`, 'not validated']]) {
  sql(`alter table public.receipts add constraint receipts_number_required ${definition}`);
  const pic = json(STRUCT);
  assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /receipts_number_required exists with another definition/, why);
  sameCatalog(pic, json(STRUCT), `${why}: nothing changed`);
  sql(`alter table public.receipts drop constraint receipts_number_required`);
}
sameCatalog(emptyBefore, json(STRUCT), 'back to the 149 catalogue');
console.log('PASS A1 a receipts_number_required of another definition, or not validated, stops 150 and changes nothing');

// A2. Apply.
migrationUp();
assert.equal(ledger(), '150', 'supabase migration up recorded 150');
const emptyAfter = json(STRUCT);
const nAdded = manifest(emptyBefore, emptyAfter, { ruleAdded: true });
sameRows(emptyRows, json(ROWS), 'no row of a public table changed');
assert.deepEqual(mark(), { centre_key: null, state: 'live', sheet_sha256: null, steps: [], opened_at: null, sealed_at: null }, 'the mark: live, no key');
const rule = json(RULE);
assert.equal(rule.def, 'CHECK ((receipt_number IS NOT NULL))');
assert.equal(rule.valid, true, 'the rule is validated');
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 150: an object of the same name already exists/);
sameCatalog(emptyAfter, json(STRUCT), 'a refused second apply changes nothing');
assert.equal(ledger(), '150');
// The 147 restore cannot take the mark with it: its plain drop of the schema (no cascade) fails, and the whole
// restore with it (restores run newest first; 150's goes before 147's).
const refused147 = /cannot drop schema (\w+) because other objects depend on it/.exec(psql(`\\i ${RESTORE_147}`, { ok: false }));
assert.equal(refused147?.[1], ['centre', 'security'].join('_'), 'the 147 restore stops at the schema the mark lives in');
sameCatalog(emptyAfter, json(STRUCT), 'the refused 147 restore changed nothing');
console.log(`     catalogue 149 empty: ${print(emptyBefore)}; 150 empty: ${print(emptyAfter)}`);
console.log(`PASS A2 150 applied on an empty database: mark live without key, rule added and validated, catalogue difference = the manifest (${nAdded} added, 0 removed, 0 changed), no row changed, second apply refused; the 147 restore is refused while the mark exists`);

// A3. Restore, again, re-apply, clean reset.
sql(`\\i ${RESTORE}`);
const restored = json(STRUCT);
assert.deepEqual(diffKeys(emptyBefore, restored), [RULE_KEY], 'the restore gives back the 149 catalogue plus the receipt rule, nothing else');
assert.equal(restored[RULE_KEY], emptyAfter[RULE_KEY], 'the rule kept as 150 added it');
assert.equal(ledger(), '150', 'the restore leaves ledger row 150');
sql(`\\i ${RESTORE}`);
sameCatalog(restored, json(STRUCT), 'the restore run again changes nothing');
psql(`\\i ${MIGRATION}`);
sameCatalog(emptyAfter, json(STRUCT), 're-applied 150 over the kept rule: the same catalogue');
resetLocalDatabase(['--no-seed', '--version', '150'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '150');
sameCatalog(emptyAfter, json(STRUCT), 'clean reset to 150 vs upgraded');
console.log(`     catalogue after the restore: ${print(restored)}`);
console.log('PASS A3 the restore gives back the 149 catalogue plus the receipt rule; again: no change; 150 applies again; a clean reset to 150 has the same catalogue');

// A4. A mark in set-up: the restore refuses.
sql(OPEN);
assert.equal(mark().state, 'setup', 'opened on the empty database');
const setupPic = json(STRUCT), setupMark = mark();
assert.match(psql(`\\i ${RESTORE}`, { ok: false }), /the mark is in set-up/);
sameCatalog(setupPic, json(STRUCT), 'the refused restore changed nothing');
assert.deepEqual(mark(), setupMark, 'the mark unchanged');
console.log('PASS A4 the restore refuses a mark in set-up and changes nothing');

// ══ B. A database with business rows ══════════════════════════════════════════
resetLocalDatabase(['--no-seed', '--version', '149'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '149');
sql(`insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('15000000-0000-4000-8000-0000000000a1', 'ncs-upgrade-1@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '15000000-0000-4000-8000-0000000000a1';
  insert into public.students(id, full_name) values ('15000000-0000-4000-8000-0000000000b1', 'Apprenant Synthétique');
  insert into public.groups(id, name, niveau) values ('15000000-0000-4000-8000-0000000000c1', 'Groupe Synthétique', 'A1');
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Synthétique', current_date, 100, 100, 'Espèces', 'skipped');`);
sql(`begin; set local session_replication_role = replica;
  insert into public.enrollments(student_id, status, session_type, school_year) values ('15000000-0000-4000-8000-0000000000b1', 'Submitted', 'Adults', '2026/2027');
  insert into public.charges(student_id, session_type, service_description, gross_amount, legacy) values ('15000000-0000-4000-8000-0000000000b1', 'Legacy', 'Reçu historique synthétique', 50, true);
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Historique', '2026-01-15', 50, 50, 'Espèces', 'skipped');
  commit;`);
assert.deepEqual(json(`select jsonb_build_object('users', (select count(*) from auth.users), 'profiles', (select count(*) from public.profiles),
  'students', (select count(*) from public.students), 'groups', (select count(*) from public.groups), 'enrollments', (select count(*) from public.enrollments),
  'charges', (select count(*) from public.charges), 'receipts', (select count(*) from public.receipts),
  'unnumbered', (select count(*) from public.receipts where receipt_number is null))`),
  { users: 1, profiles: 1, students: 1, groups: 1, enrollments: 1, charges: 1, receipts: 2, unnumbered: 1 }, 'synthetic business rows, one receipt without a number');

// B1. The unnumbered receipt stops 150 before any change.
const withHole = json(STRUCT), withHoleRows = json(ROWS);
const stop = migrationUpRefused();
assert.match(stop, /Migration 150: 1 receipt\(s\) without a number; nothing was changed/, 'a clear message');
assert.equal(ledger(), '149', 'nothing recorded');
sameCatalog(withHole, json(STRUCT), 'a stopped migration changes no object');
sameRows(withHoleRows, json(ROWS), 'a stopped migration changes no row');
console.log('PASS B1 a receipt without a number stops 150 before any change, with a clear message');

// B2. Numbered the historical way; the rule added as Production's D1 added it; then 150.
sql(`begin; set local english_hills.historical_receipt_numbering = 'on';
  update public.receipts set receipt_number = 'EH-HIST-2026-0001' where nom_prenom = 'Apprenant Historique' and receipt_number is null; commit;
  alter table public.receipts add constraint receipts_number_required check (receipt_number is not null) not valid;
  alter table public.receipts validate constraint receipts_number_required;`);
const prodRule = json(RULE), dataBefore = json(STRUCT), dataRows = json(ROWS), authRows = sql(AUTH_ROWS);
migrationUp();
assert.equal(ledger(), '150', 'supabase migration up recorded 150');
const dataAfter = json(STRUCT);
manifest(dataBefore, dataAfter, { ruleAdded: false });
assert.deepEqual(json(RULE), prodRule, 'the existing rule left as it is (same object, same definition, validated)');
sameRows(dataRows, json(ROWS), '150 rewrites and deletes no row');
assert.equal(sql(AUTH_ROWS), authRows, 'accounts unchanged');
assert.deepEqual(mark(), { centre_key: null, state: 'live', sheet_sha256: null, steps: [], opened_at: null, sealed_at: null }, 'the mark: live, no key');
refusedBothWays(OPEN, /centre mark: the database is not empty \(auth\.users, profiles, students, groups, enrollments, charges, receipts, receipt_number_counters\)/, 'opening a database in use');
refusedBothWays('delete from centre_security.deployment', /the mark cannot be deleted/, 'delete');
assert.equal(mark().state, 'live');
console.log(`     catalogue 149 with rows and Production's rule: ${print(dataBefore)}; 150: ${print(dataAfter)}; public rows ${Object.keys(dataRows).length} tables, unchanged`);
console.log('PASS B2 with business rows and Production\'s rule: 150 leaves the rule as it is, rewrites and deletes no row; the mark is live without key; opening and deletion refused with triggers on and off');

// B3. The enrolment file.
const enrolText = readFileSync(ENROL, 'utf8');
assert.ok(enrolText.includes(`select set_config('centre_mark.dry_run', 'on', true);`), 'the file is dry by default');
const beforeEnrol = mark();
assert.match(psql(enrolText, { ok: false }), /DRYRUN_OK centre mark enrolment key=home state=live/, 'dry form');
assert.deepEqual(mark(), beforeEnrol, 'the dry form changed nothing');
assert.match(psql(enrolText.replace(`'centre_mark.key', 'home'`, `'centre_mark.key', 'c03'`), { ok: false }), /enrols English Hills only/, 'another key refused');
const real = enrolText.replace(`select set_config('centre_mark.dry_run', 'on', true);`, `select set_config('centre_mark.dry_run', 'off', true);`);
const out = psql(real);
assert.match(out, /^home\|live\|0\|\|$/m, 'real form: the row returned');
assert.deepEqual(mark(), { ...beforeEnrol, centre_key: 'home' }, 'enrolled as home, nothing else changed');
assert.match(psql(real, { ok: false }), /the mark is not the starting mark/, 'second run refused by the handshake');
assert.match(psql(enrolText, { ok: false }), /the mark is not the starting mark/, 'second dry run refused too');
refusedBothWays(`update centre_security.deployment set centre_key = 'c04'`, /in use with a key cannot be changed/, 'enrolled: key change');
console.log('PASS B3 enrolment: dry form DRYRUN_OK and nothing changed; another key refused; real form enrols home; a second run is refused by the handshake');

// B4. A dump restored through the release kit.
const upgraded = json(STRUCT), upgradedRows = json(ROWS), upgradedMark = mark();
// For the kit comparison: definitions in clear, and a schema's or a relation's ACL as its effective value. A dump
// leaves an owner-only ACL implicit: NULL is the same privileges as {postgres=arwdDxtm/postgres}. The 149 rehearsal
// needs this for schemas only; the mark is the first owner-only table outside the public schema, whose default
// privileges make every ACL explicit there. The privileges of the API roles are checked one by one after the restore.
const KIT_STRUCT = STRUCT.replaceAll('md5(', '(').replace("coalesce(n.nspacl::text, '')", "coalesce(n.nspacl, acldefault('n', n.nspowner))::text")
  .replace("coalesce(c.relacl::text, '')", "coalesce(c.relacl, case when c.relkind = 'S' then acldefault('s', c.relowner) else acldefault('r', c.relowner) end)::text");
assert.notEqual(KIT_STRUCT.indexOf("acldefault('r', c.relowner)"), -1, 'the relation ACL normalisation applies');
const upgradedClear = json(KIT_STRUCT);
const ledgerVersions = sql(`select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations`);
const kit = mkdtempSync(join(tmpdir(), 'ncs150-kit-'));
const scratch = mkdtempSync(join(tmpdir(), 'ncs150-kit-work-'));
const empty = workdir('ncs150-empty-', 0);
try {
  const dump = args => execFileSync('supabase', ['db', 'dump', '--local', ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  dump(['--role-only', '-f', join(kit, 'roles.sql')]);
  dump(['-f', join(kit, 'schema.sql')]);
  dump(['--data-only', '-f', join(kit, 'data.sql')]);
  assert.match(readFileSync(join(kit, 'schema.sql'), 'utf8'), /ENABLE ALWAYS TRIGGER "deployment_guard"/, 'the dump carries the guard as ENABLE ALWAYS');
  assert.match(readFileSync(join(kit, 'data.sql'), 'utf8'), /centre_security"?\."?deployment"?/, 'the dump carries the mark row');
  const query = file => readFileSync(join(KIT, file), 'utf8').replace(/set transaction read only;\s*/i, '').trim().replace(/;\s*$/, '');
  writeFileSync(join(kit, 'ledger.json'), sql(`select json_build_object('rows', json_agg(to_jsonb(m) || '{"ro":"on"}' order by m.version))
    from supabase_migrations.schema_migrations m`));
  writeFileSync(join(kit, 'privileges_before.json'), sql(`select json_build_object('rows', json_agg(t)) from (${query('q_privileges.sql')}) t`));
  for (const file of readdirSync(KIT).filter(f => f !== 'README.md')) cpSync(join(KIT, file), join(kit, file));
  chmodSync(join(kit, 'restore_all.sh'), 0o755);
  resetLocalDatabase(['--no-seed'], { root: empty, env, stdio: ['ignore', 'pipe', 'ignore'] });
  assert.equal(sql(`select (to_regclass('public.students') is null and to_regclass('centre_security.deployment') is null)::text`), 'true', 'the target database is empty');
  const kitOut = execFileSync(join(kit, 'restore_all.sh'), [port, scratch], { cwd: kit, env, encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(kitOut, /relations 0\/\d+ differ; functions 0\/\d+ differ \(\+0 only on copy\); columns differ 0; public defaults equal True/, `kit proof: ${kitOut}`);
  assert.equal(ledger(), '150', 'the ledger restored');
  assert.equal(sql(`select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations`), ledgerVersions, 'every ledger row restored');
  // What the kit leaves different, all of it independent of 150, pinned exactly as in the 149 rehearsal:
  // the ledger table (Production's shape; rows compared above), realtime's dated partitions, checks
  // reprinted without parentheses, and on a database-only stack the three storage receptionist_no_truncate triggers.
  const restoredClear = json(KIT_STRUCT);
  const comparable = picture => Object.fromEntries(Object.entries(picture)
    .filter(([k]) => !/^(schema|relation|constraint|function|trigger|policy|type) (supabase_migrations|realtime)[._ ]/.test(k)
      && k !== 'schema supabase_migrations' && k !== 'schema realtime')
    .map(([k, v]) => [k, k.startsWith('constraint ') ? String(v).replace(/[()\s]/g, '') : v]));
  const u = comparable(upgradedClear), r = comparable(restoredClear);
  const STORAGE_TRIGGERS = ['buckets', 'buckets_analytics', 'objects'].map(t => `trigger storage.${t}.receptionist_no_truncate`);
  const present = STORAGE_TRIGGERS.filter(k => k in u);
  assert.ok(present.length === 0 || present.length === 3, `the storage triggers before the dump, all or none: ${present}`);
  const KIT_DIFFERENCES = STORAGE_TRIGGERS.filter(k => !(k in u)).sort();
  const keys = diffKeys(u, r);
  if (keys.some(k => !KIT_DIFFERENCES.includes(k))) console.log(JSON.stringify(Object.fromEntries(keys.filter(k => !KIT_DIFFERENCES.includes(k))
    .map(k => [k, [u[k] ?? null, r[k] ?? null].map(v => v && String(v).slice(0, 700))])), null, 1));
  console.log(`     kit proof: ${(kitOut.match(/relations \d+\/\d+ differ[^\n]*/) || ['?'])[0]}; catalogue before dump ${print(u)}, after restore ${print(r)}; differences ${keys.length} (storage triggers of a database-only stack)`);
  assert.deepEqual(keys, KIT_DIFFERENCES, 'the dump restored through the kit: the same catalogue apart from the pinned kit differences');
  for (const k of MARK_ITEMS) assert.equal(r[k], u[k], `restored as it was: ${k}`);
  sameRows(upgradedRows, json(ROWS), 'the dump restored through the kit: rows');
  assert.deepEqual(mark(), upgradedMark, 'the mark restored: key home, live');
  assert.equal(sql(`select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) from pg_trigger where tgrelid = 'centre_security.deployment'::regclass and not tgisinternal`),
    'deployment_guard:A,deployment_no_truncate:A', 'the guard is ENABLE ALWAYS after the restore');
  assert.deepEqual(json(RULE).def, 'CHECK ((receipt_number IS NOT NULL))', 'the rule restored');
  assert.equal(sql(`select count(*) from unnest(array['public', 'anon', 'authenticated', 'service_role']) r
    where has_schema_privilege(r, 'centre_security', 'usage')
       or has_table_privilege(r, 'centre_security.deployment', 'select, insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege(r, 'centre_security.deployment', 'select, insert, update, references')
       or has_function_privilege(r, 'centre_security.guard_deployment()', 'execute')
       or has_function_privilege(r, 'centre_security.step_ok(jsonb)', 'execute')`), '0', 'restored: no API role or PUBLIC holds a privilege on the mark');
  refusedBothWays('delete from centre_security.deployment', /the mark cannot be deleted/, 'restored: delete');
  refusedBothWays(`update centre_security.deployment set centre_key = 'c05'`, /in use with a key cannot be changed/, 'restored: key change');
} finally {
  for (const dir of [kit, scratch, empty]) rmSync(dir, { recursive: true, force: true });
}
console.log('PASS B4 a dump with the mark restored through the release kit\'s restore_all.sh: proof passes; same catalogue (apart from the pinned kit differences, none of 150), rows and mark; the guard ENABLE ALWAYS and still refusing');
console.log('PASS centre mark 149 → 150 rehearsal');
