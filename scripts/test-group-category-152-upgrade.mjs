// LOCAL synthetic upgrade rehearsal 151 → 152 (plan group-category-invitation-cancel.md GCI-r1, PR 1,
// test strategy and acceptance 1 and 4). Production is on 151, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 151 --no-seed`, on a local stack:
//   A. an EMPTY database at 151 (only what the migrations create; the four age bands of 149):
//      1. the stops of 152 refuse and change nothing: (1) the ledger's ceiling is not 151; (2)
//         groups_categorie_check missing or not its 001 text; (3) one of the four new names exists; stop (4),
//         a group outside the six words, is unreachable while the 001 rule stands (the pre-check counts it);
//      2. 152 applies with `supabase migration up --local`: the catalogue difference is exactly the rule
//         removed and the two functions and two triggers added; no row of any table changes; the centres
//         digests that change are exactly constraints, functions and triggers (the wrapper's pre and post
//         images); a second apply is refused and changes nothing;
//      3. the release files: the pre-check answers ok at 151 (K1–K4) and not ok with a group outside the
//         six words; the probes pass after the migration body and fail when a group row was written;
//      4. the restore stops, changing nothing, once a group carries an age band; without one it gives back
//         the 151 catalogue and rows (ledger row 152 kept); run again it changes nothing;
//   B. the same database with synthetic business rows (accounts, teachers, learners on each band, groups on
//      each of the six words and with none): 152 applies again; no row of any table changes (invariant 1);
//      the digests of every other object are equal; every value stored before is accepted after (invariant
//      2: each group saved again unchanged, through both ways of writing); a band a group carries cannot be
//      deleted;
//   C. a band deleted and a group saved with it at the same moment, on two connections, both orders: one
//      wins, never both;
//   D. a clean reset to 152 has the catalogue of the upgraded database.
//   node scripts/test-group-category-152-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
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
const MIGRATION = join(ROOT, 'supabase/migrations/152_group_category_age_bands.sql');
const RESTORE = join(ROOT, 'scripts/rollback/152_group_category_age_bands_restore.sql');
const PRECHECK = join(ROOT, 'scripts/centres/releases/152_precheck.sql');
const PROBES = join(ROOT, 'scripts/centres/releases/152_probes.sql');
const SIX = ['Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens'];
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
const REMOVED = ['constraint groups.groups_categorie_check'];
const ADDED = ['function lists_security.band_in_groups()', 'function lists_security.group_category()',
  'trigger age_bands.age_bands_groups_guard', 'trigger groups.groups_category_guard'];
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
  const up = workdir('gci152-up-', 152);
  try {
    execFileSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`supabase migration up failed: ${e.stderr || e.message}`);
  } finally { rmSync(up, { recursive: true, force: true }); }
}
const backTo151 = () => { sql(`\\i ${RESTORE}`); sql(`delete from supabase_migrations.schema_migrations where version = '152';`); assert.equal(ledger(), '151'); };

// A stop: the set-up statements, then the migration, in one session; the migration raises 55000 with
// the expected message, psql stops, the session ends and the set-up is rolled back with it.
function stops(setup, pattern, label) {
  const before = json(STRUCT), rows = json(ROWS);
  const err = psql(`begin;\n${setup}\n\\i ${MIGRATION}\n`, { ok: false });
  assert.match(err, pattern, `${label}: the migration's message`);
  assert.match(err, /ERROR:\s+Migration 152:/, `${label}: refused by a guard of 152`);
  sameCatalog(before, json(STRUCT), `${label}: nothing changed`);
  sameRows(rows, json(ROWS), `${label}: nothing changed`);
  assert.equal(ledger(), '151', `${label}: ledger still 151`);
  console.log(`PASS stop: ${label}`);
}
const precheck = (setup = '') => {
  const out = sql(`begin;\n${setup}\n\\i ${PRECHECK}\nrollback;`).split('\n').filter(l => l.startsWith('{')).pop();
  return JSON.parse(out);
};

// ── A. An empty database at 151 ───────────────────────────────────────────────
assert.equal(ledger(), '151', 'run on a database at migration 151');
assert.equal(sql('select count(*) from public.groups'), '0', 'an empty database: no group');
assert.equal(sql(`select string_agg(code, ',' order by sort_order) from public.age_bands`), 'Young Learners (6-12),Teens (13-17),Adults (18+),Corporate', 'the four bands of 149');
const before = json(STRUCT), rowsBefore = json(ROWS), digestsBefore = digests();
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');
for (const k of REMOVED) assert.ok(k in before, `present at 151: ${k}`);
for (const k of ADDED) assert.ok(!(k in before), `absent at 151: ${k}`);
assert.deepEqual(Object.keys(digestsBefore).sort(), [...DIGEST_NAMES].sort(), 'the nine centres digests are read');

// The release pre-check at 151 (K1–K4): ok, with its counts.
{
  const p = precheck();
  assert.equal(p.ok, true, `pre-check ok at 151: ${JSON.stringify(p)}`);
  assert.deepEqual(p.counts, { k1_ceiling: '151', k1_rows_152: 0, k2_check_is_001: true, k2_names_absent: true, k3_groups: 0, k3_enfants: 0, k3_ados: 0,
    k3_adultes: 0, k3_business: 0, k3_particulier: 0, k3_examens: 0, k3_none: 0, k3_other: 0, k4_bands: 4, k4_offered: 4, k4_code_is_a_word: 0 }, 'pre-check counts on an empty database');
  const stop = precheck(`alter table public.groups drop constraint groups_categorie_check;
    insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic outside', 'Yearly', 'Child 2', 'Autre chose');`);
  assert.equal(stop.ok, false, 'pre-check not ok with a group outside the six words');
  assert.equal(stop.counts.k3_other, 1);
  assert.equal(stop.counts.k2_check_is_001, false);
  const named = precheck('create function lists_security.group_category() returns trigger language plpgsql as $f$ begin return new; end $f$;');
  assert.equal(named.ok, false, 'pre-check not ok when a new name exists');
  assert.equal(named.counts.k2_names_absent, false);
  console.log('PASS release pre-check 152 at 151: ok with its counts; not ok with a group outside the six words or a new name present; read only');
}

// The four stops, each in its own session, each rolled back.
stops(`insert into supabase_migrations.schema_migrations(version, name) values ('152', 'synthetic');`, /the ledger's ceiling is not 151/, '1 — a ledger row 152 already there');
stops(`delete from supabase_migrations.schema_migrations where version = '151';`, /the ledger's ceiling is not 151/, '1 — the ledger at 150');
stops(`alter table public.groups drop constraint groups_categorie_check;`, /groups_categorie_check is missing or not its 001 definition/, '2 — the rule missing');
stops(`alter table public.groups drop constraint groups_categorie_check;
  alter table public.groups add constraint groups_categorie_check check (categorie in ('Enfants', 'Ados', 'Adultes', 'Business', 'Particulier'));`,
  /groups_categorie_check is missing or not its 001 definition/, '2 — the rule not the 001 text');
stops(`create function lists_security.band_in_groups() returns trigger language plpgsql as $f$ begin return old; end $f$;`,
  /an object with one of the new names already exists/, '3 — a function name taken');
stops(`create function pg_temp.noop() returns trigger language plpgsql as $f$ begin return new; end $f$;
  create trigger groups_category_guard before insert on public.groups for each row execute function pg_temp.noop();`,
  /an object with one of the new names already exists/, '3 — a trigger name taken');
// Stop 4 (a group outside the six words) cannot be reached while stop 2 passes: the 001 rule refuses such a
// row, and re-adding it NOT VALID changes its definition (stop 2 fires). The pre-check's K3 above counts it.
console.log('NOTE stop 4 is unreachable behind stop 2 (the 001 rule forbids the row); the pre-check K3 counts such rows');

// The release probes after the migration body, in a rolled-back transaction: pass; and fail when a row was written.
{
  const body = migrationBody(readFileSync(MIGRATION, 'utf8'));
  sql(`begin;\n${body}\n\\i ${PROBES}\nrollback;`);
  const err = psql(`begin;\n${body}\nupdate public.groups set salle = salle;\ninsert into public.groups(name, session_type, niveau, categorie) values ('Synthetic probe', 'Yearly', 'Child 2', 'Corporate');\n\\i ${PROBES}\nrollback;`, { ok: false });
  assert.match(err, /R2_POST_ROWS: a group carries a category outside the six words/, 'a group written with a band fails the probes');
  const err2 = psql(`begin;\n${body}\ndrop trigger age_bands_groups_guard on public.age_bands;\n\\i ${PROBES}\nrollback;`, { ok: false });
  assert.match(err2, /R2_POST_CATEGORY: a trigger of 152 is missing or not as written/, 'a missing trigger fails the probes');
  sameCatalog(before, json(STRUCT), 'the probe runs changed nothing');
  assert.equal(ledger(), '151');
  console.log('PASS release probes 152: pass after the migration body; fail on a group written with a band or a missing trigger; nothing kept');
}

// 152 through the CLI.
migrationUp();
assert.equal(ledger(), '152', 'supabase migration up recorded 152');
const after = json(STRUCT), rowsAfter = json(ROWS), digestsAfter = digests();
const d = diff(before, after);
assert.deepEqual(d.removed, REMOVED, 'removed: exactly groups_categorie_check');
assert.deepEqual(d.added, ADDED, 'added: exactly the two functions and the two triggers');
assert.deepEqual(d.changed, [], 'changed: nothing else (acceptance 4: every other object\'s digest equal); invariant 10: no existing function changed');
assert.ok([...d.removed, ...d.added, ...d.changed].every(k => !/online/i.test(k)), 'invariant 9: no online database object is added, removed or changed');
sameRows(rowsBefore, rowsAfter, 'after 152: no row of any table changed', ['public.activity_log']);
assert.equal(rowsBefore['public.activity_log'], rowsAfter['public.activity_log'], 'no journal line either');
assert.deepEqual(DIGEST_NAMES.filter(k => digestsBefore[k] !== digestsAfter[k]).sort(), ['constraints', 'functions', 'triggers'],
  '152 changes the constraints, functions and triggers digests only');
// A second apply is refused by guard 1 and changes nothing.
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 152: the ledger's ceiling is not 151/, 'second apply refused');
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
sameRows(rowsAfter, json(ROWS), 'a refused second apply changes nothing');
assert.equal(ledger(), '152');
sql(`begin;\n\\i ${PROBES}\nrollback;`);
console.log('PASS 152 applied on an empty database: catalogue difference = the rule and the four new objects; no row changed; digests constraints/functions/triggers only; second apply refused; probes pass');

// The restore stops once a group carries an age band.
{
  const err = psql(`begin;
    insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic band group', 'Yearly', 'Child 2', 'Adults (18+)');
    \\i ${RESTORE}\n`, { ok: false });
  assert.match(err, /Restore 152: 1 group\(s\) carry a category outside the six words \(an age band\)/, 'the restore names the one group');
  sameCatalog(after, json(STRUCT), 'a stopped restore changes nothing');
  sameRows(rowsAfter, json(ROWS), 'a stopped restore changes nothing');
  // Half in place: refused too.
  const half = psql(`begin;\ndrop trigger age_bands_groups_guard on public.age_bands;\n\\i ${RESTORE}\n`, { ok: false });
  assert.match(half, /Restore 152: only part of migration 152 is in place \(4 of 5 parts\)/, 'a half-applied 152 is refused');
  console.log('PASS restore stops, changing nothing, once a group carries an age band, and on a half-applied 152');
}
sql(`\\i ${RESTORE}`);
sameCatalog(before, json(STRUCT), 'the restore gives back the 151 catalogue');
sameRows(rowsBefore, json(ROWS), 'the restore gives back the 151 rows', ['supabase_migrations.schema_migrations']);
assert.equal(ledger(), '152', 'the restore leaves ledger row 152');
assert.deepEqual(digests(), digestsBefore, 'the nine digests are those of 151 again');
const again = spawnSync('psql', base, { input: `\\i ${RESTORE}`, encoding: 'utf8', env });
assert.equal(again.status, 0, 'a second restore succeeds');
assert.match(again.stderr, /Restore 152: migration 152 is already undone; nothing to do/, 'a second restore says so');
sameCatalog(before, json(STRUCT), 'a second restore changes nothing');
console.log('PASS restore: back to the 151 catalogue, rows and digests, ledger row kept; a second restore changes nothing');

// ── B. The same database with synthetic business rows, back at 151 ────────────
sql(`delete from supabase_migrations.schema_migrations where version = '152';`);
assert.equal(ledger(), '151');
sql(`insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('6c152200-0000-4000-8000-000000000001', 'gci-upgrade-director@example.invalid', 'authenticated', 'authenticated', now(), now()),
  ('6c152200-0000-4000-8000-000000000003', 'gci-upgrade-reception@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '6c152200-0000-4000-8000-000000000001';
  update public.profiles set role = 'receptionist', full_name = 'Synthetic reception' where id = '6c152200-0000-4000-8000-000000000003';
  insert into public.teachers(id, full_name, email) values ('6c152200-0000-4000-8000-0000000000a1', 'Synthetic teacher', 'gci-upgrade-teacher@example.invalid');
  insert into public.students(full_name, age_category) select 'Synthetic learner ' || b.code, b.code from public.age_bands b;
  insert into public.groups(id, name, session_type, niveau, categorie, teacher_id)
    select ('6c152200-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'Synthetic group ' || n, 'Yearly', 'Child 2', w, '6c152200-0000-4000-8000-0000000000a1'
    from unnest(array[${SIX.map(w => `'${w}'`).join(', ')}, null]) with ordinality x(w, n);`);
const fixtureBefore = json(STRUCT), fixtureRows = json(ROWS);
sameCatalog(before, fixtureBefore, 'synthetic rows change no object');
const fixtureCheck = precheck();
assert.equal(fixtureCheck.ok, true, 'pre-check ok with business rows');
assert.deepEqual([fixtureCheck.counts.k3_groups, fixtureCheck.counts.k3_enfants, fixtureCheck.counts.k3_examens, fixtureCheck.counts.k3_none, fixtureCheck.counts.k3_other], [7, 1, 1, 1, 0], 'pre-check counts per category');
migrationUp();
assert.equal(ledger(), '152');
const upgraded = json(STRUCT), upgradedRows = json(ROWS);
sameCatalog(after, upgraded, 'the same catalogue as on the empty database');
const fd = diff(fixtureBefore, upgraded);
assert.deepEqual([fd.removed, fd.added, fd.changed], [REMOVED, ADDED, []], 'digests of every other object unchanged');
sameRows(fixtureRows, upgradedRows, 'invariant 1: with business rows no row of any table changed (every group keeps its category)', ['supabase_migrations.schema_migrations']);
// Invariant 2: every value stored before is accepted after — each group saved again unchanged, both ways of writing.
const actAs = id => `select set_config('request.jwt.claim.sub', '${id}', true), set_config('request.jwt.claims', json_build_object('sub', '${id}', 'role', 'authenticated')::text, true);\nset local role authenticated;`;
sql(`begin;\n${actAs('6c152200-0000-4000-8000-000000000001')}
  update public.groups set categorie = categorie, salle = 'Salle synthétique' where name like 'Synthetic group %';
  reset role;
  do $t$ begin if (select count(*) from public.groups where salle = 'Salle synthétique') <> 7 then raise exception 'FAIL: not every group saved'; end if; end $t$;
  commit;`);
for (let n = 1; n <= 7; n += 1) {
  const id = `6c152200-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
  sql(`begin;\n${actAs('6c152200-0000-4000-8000-000000000003')}
    select id from public.save_receptionist_group('${id}', (select updated_at from public.groups where id = '${id}'),
      jsonb_build_object('horaire', '18h', 'categorie', (select categorie from public.groups where id = '${id}')));
    commit;`);
}
assert.equal(sql(`select string_agg(coalesce(categorie, '<none>'), ',' order by name) from public.groups where name like 'Synthetic group %' and horaire = '18h'`),
  [...SIX, '<none>'].join(','), 'invariant 2: each of the six words and no value saved again unchanged by the direction and by accueil');
// A band a learner carries was already locked against deletion; a band a group carries now is too.
assert.match(psql(`begin;\nupdate public.groups set categorie = 'Corporate' where name = 'Synthetic group 4';\ndelete from public.students where age_category = 'Corporate';\ndelete from public.age_bands where code = 'Corporate';\n`, { ok: false }),
  /Cette tranche d’âge est utilisé ; retirez-le au lieu de le supprimer\./, 'D4: a band a group carries is not deleted');
console.log('PASS 152 applied with synthetic business rows: no row changed (invariant 1); digests of every other object unchanged; every stored value saved again by both ways of writing (invariant 2); D4');

// ── C. A band deleted and a group saved with it at the same moment ────────────
// Two connections. The group's trigger locks the band's row (key share) before reading it; a delete
// locks the row before its trigger reads the groups. Whichever commits first wins.
function session(script) {
  return new Promise(res => {
    const p = spawn('psql', base, { env });
    let out = '', err = '';
    p.stdout.on('data', c => { out += c; });
    p.stderr.on('data', c => { err += c; });
    p.on('close', code => res({ code, out, err }));
    p.stdin.end(script);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
sql(`insert into public.age_bands(code, label_fr, min_age, max_age, sort_order) values ('Synthetic race band', 'Tranche de course', 30, 40, 90);`);
{
  // The group first: the delete waits, then is refused.
  const first = session(`begin;\ninsert into public.groups(name, session_type, niveau, categorie) values ('Synthetic race group', 'Yearly', 'Child 2', 'Synthetic race band');\nselect pg_sleep(2);\ncommit;\n`);
  await sleep(700);
  const second = await session(`delete from public.age_bands where code = 'Synthetic race band';\n`);
  const one = await first;
  assert.equal(one.code, 0, `the group is saved: ${one.err}`);
  assert.notEqual(second.code, 0, 'the delete is refused');
  assert.match(second.err, /Cette tranche d’âge est utilisé/, 'refused once the group is committed (in_use)');
  assert.equal(sql(`select count(*) from public.age_bands where code = 'Synthetic race band'`), '1', 'the band stays');
  sql(`delete from public.groups where name = 'Synthetic race group';`);
}
{
  // The delete first: the group waits, then is refused.
  const first = session(`begin;\ndelete from public.age_bands where code = 'Synthetic race band';\nselect pg_sleep(2);\ncommit;\n`);
  await sleep(700);
  const second = await session(`insert into public.groups(name, session_type, niveau, categorie) values ('Synthetic race group', 'Yearly', 'Child 2', 'Synthetic race band');\n`);
  const one = await first;
  assert.equal(one.code, 0, `the band is deleted: ${one.err}`);
  assert.notEqual(second.code, 0, 'the group is refused');
  assert.match(second.err, /Catégorie de groupe inconnue\./, 'refused once the band is gone');
  assert.equal(sql(`select count(*) from public.groups where name = 'Synthetic race group'`), '0', 'no group with a deleted band');
}
console.log('PASS a band deleted and a group saved with it at the same moment, both orders: the first to commit wins, never both');

// ── D. A clean reset to 152 has the catalogue of the upgraded database ────────
resetLocalDatabase(['--no-seed', '--version', '152'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '152');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 152 has the catalogue of the upgraded database');
console.log('PASS group category 151 → 152 rehearsal');
