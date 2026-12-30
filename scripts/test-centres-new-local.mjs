#!/usr/bin/env node
// Local tests of `centres new`, `centres repair` and the readiness proof (plan NCS-r3, PR 3; acceptance
// line 3; « What is tested with synthetic data on local stacks only »; review notes 1, 2 and 3).
//
// Synthetic data and private local stacks only. Platform, hosting and web are recorded fakes: no request
// leaves this machine and no e-mail is ever sent (the vault's function address ends in .invalid).
//
//   HILLS_LOCAL_STACK=<subject>,<reference> CENTRES_LOCAL_ROOTS=<subject folder>:<reference folder> \
//   CENTRES_TEST_SUBJECT=<subject> CENTRES_TEST_REFERENCE=<reference> node scripts/test-centres-new-local.mjs [--only <prefix>]
//
//   subject    a private database-only stack whose supabase/migrations folder is EMPTY: a reset leaves a
//              blank database (no migration), which the tests build file by file. It is reset several times.
//   reference  a private stack whose supabase/migrations folder holds this checkout's migrations: the clean
//              build. The resumption test resets it to an earlier version and back to the ceiling.
// Both go through the local stack guard (scripts/lib/local-stack.mjs).
//
// Or the test starts its own two database-only stacks (Verify; the shared stack is never touched):
//   CENTRES_TEST_START_STACKS=<prefix> HILLS_LOCAL_STACK=<prefix>s,<prefix>r node scripts/test-centres-new-local.mjs
// <prefix>s (subject, empty migrations folder) and <prefix>r (clean build) in scratch folders, each with a copy of
// supabase/config.toml carrying its own project_id and ports (256xx, 257xx: below Linux's ephemeral range); then
// scripts/test-centres-secrets.mjs runs on the same two stacks; both are stopped and removed at the end.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CentresRefusal } from './centres/lib/register.mjs';
import { readState, writeState } from './centres/lib/state.mjs';
import { resolveLocal, parseTarget } from './centres/lib/target.mjs';
import { authTemplatesSha256, databaseTransport, gitHead } from './centres/lib/transport.mjs';
import { makeWrapper } from './centres/make-wrapper.mjs';
import { main as newMain, defaultNewTransports, fleetCeiling, LOCAL_STEPS, newCentre } from './centres/new.mjs';
import { BUSINESS_TABLES, NOT_BUSINESS_TABLES, runCancelled, factsSql } from './centres/proof.mjs';
import { main as repairMain } from './centres/repair.mjs';
import { functionSource } from './centres/update.mjs';
import { checkCentre, digestSelects, MIGRATIONS_DIR, observeDatabase, referenceFromStack, stateRecordFrom } from './centres/status.mjs';
import { build, chain, readMark, referenceDigests, runSecretSql, stepNames } from './centres/steps/database.mjs';
import { checkHosting, technicalAddress } from './centres/steps/hosting.mjs';
import { authSettingsBody, localFunctionUrl, newPlatformTransport, platformTargetCheck, siteUrl } from './centres/steps/platform.mjs';
import { homeSeed, loadReference, loadSheet } from './centres/steps/sheet.mjs';
import { ending, handshake, STEP_ORDER, stepRecord, vaultFile } from './centres/steps/sql.mjs';
import { resetLocalDatabase } from './lib/local-stack.mjs';

const START = process.env.CENTRES_TEST_START_STACKS || '';
const started = [];
let stackBase = null;
function stopStarted() {
  for (const dir of started.splice(0)) spawnSync('supabase', ['stop', '--no-backup', '--workdir', dir], { cwd: dir, stdio: 'ignore', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } });
  if (stackBase) rmSync(stackBase, { recursive: true, force: true });
  stackBase = null;
}
if (START) {
  if (process.env.CENTRES_TEST_SUBJECT || process.env.CENTRES_TEST_REFERENCE) { console.error('give CENTRES_TEST_START_STACKS or the two stacks, not both'); process.exit(2); }
  if (!/^[a-z][a-z0-9]{1,10}$/.test(START)) { console.error('CENTRES_TEST_START_STACKS is a short lower-case prefix'); process.exit(2); }
  const repo = new URL('..', import.meta.url).pathname;
  const config = readFileSync(join(repo, 'supabase/config.toml'), 'utf8');
  stackBase = mkdtempSync(join(tmpdir(), 'centres-new-stacks-'));
  const roots = [['s', 256, false], ['r', 257, true]].map(([suffix, hundreds, migrations]) => {
    const dir = join(stackBase, `${START}${suffix}`);
    mkdirSync(join(dir, 'supabase', 'migrations'), { recursive: true });
    const text = config.replace(/^project_id = ".*"$/m, `project_id = "${START}${suffix}"`)
      .replace(/\b5432(\d)\b/g, `${hundreds}2$1`).replace(/^inspector_port = \d+$/m, `inspector_port = ${hundreds}30`);
    assert.ok(!/\b5432\d\b/.test(text), 'every port of the copy is its own');
    writeFileSync(join(dir, 'supabase', 'config.toml'), text);
    cpSync(join(repo, 'supabase/templates'), join(dir, 'supabase/templates'), { recursive: true }); // the config names them
    if (migrations) for (const f of readdirSync(join(repo, 'supabase/migrations')).filter(f => f.endsWith('.sql'))) cpSync(join(repo, 'supabase/migrations', f), join(dir, 'supabase/migrations', f));
    return dir;
  });
  process.on('exit', stopStarted);
  for (const dir of roots) {
    started.push(dir);
    const r = spawnSync('supabase', ['db', 'start', '--workdir', dir], { cwd: dir, encoding: 'utf8', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' }, timeout: 900000 });
    if (r.status !== 0) { console.error(`db start in ${dir} failed: ${String(r.stderr).slice(-600)}`); process.exit(1); }
  }
  process.env.CENTRES_TEST_SUBJECT = `${START}s`;
  process.env.CENTRES_TEST_REFERENCE = `${START}r`;
  process.env.CENTRES_LOCAL_ROOTS = roots.join(':');
}
const SUBJECT = process.env.CENTRES_TEST_SUBJECT;
const REFSTACK = process.env.CENTRES_TEST_REFERENCE;
if (!SUBJECT || !REFSTACK) { console.error('set CENTRES_TEST_SUBJECT and CENTRES_TEST_REFERENCE (see the header)'); process.exit(2); }
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const SUB = `local:${SUBJECT}`, REF = `local:${REFSTACK}`;
const COMMIT = gitHead();
const OTHER_COMMIT = 'f'.repeat(40);
const reference = loadReference();
const env0 = process.env;

// ── A private folder for the register, the state records, the sheet and the approvals ──
const PRIV = mkdtempSync(join(tmpdir(), 'centres-new-test-'));
chmodSync(PRIV, 0o700);
const STATE = join(PRIV, 'state'); mkdirSync(STATE, { mode: 0o700 });
const SHEETS = join(PRIV, 'sheets'); mkdirSync(SHEETS, { mode: 0o700 });
const env = { ...env0, CENTRES_REGISTER: join(PRIV, 'register.json'), CENTRES_STATE_DIR: STATE };
const writePrivate = (file, value) => { writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 }); chmodSync(file, 0o600); return file; };
const EXAMPLE = JSON.parse(readFileSync(new URL('./centres/schema/sheet.example.json', import.meta.url), 'utf8'));
const LOGO = new URL('./fixtures/receipt-template-second-logo.jpg', import.meta.url);
function sheetFile(name, change = s => s) {
  const dir = join(SHEETS, name); mkdirSync(dir, { mode: 0o700, recursive: true });
  copyFileSync(LOGO, join(dir, 'logo.jpg')); chmodSync(join(dir, 'logo.jpg'), 0o600);
  return writePrivate(join(dir, 'sheet.json'), change(structuredClone(EXAMPLE)));
}
const SHEET = sheetFile('good');
const line = (o = {}) => ({ key: 'c03', kind: 'client', state: 'setup', supabase_ref: SUB, hosting_project: null, url: null, online: false, created: '2027-02-01', ...o });
const HOME = { key: 'home', kind: 'home', state: 'live', supabase_ref: 'local:ncsfleethome', hosting_project: null, url: null, online: true, created: '2024-09-01' };
function setRegister(lines) { writePrivate(env.CENTRES_REGISTER, { version: 1, centres: [HOME, ...lines] }); }
const sub = databaseTransport(SUB, { env });
const refDb = databaseTransport(REF, { env });
let homeBase = null;
const homeRecord = ceiling => {
  homeBase ||= stateRecordFrom({ key: 'home' }, observeDatabase(refDb), 'baseline', COMMIT);
  return { ...homeBase, ceiling: ceiling ?? homeBase.ceiling };
};
const setFleet = ceiling => writeState(STATE, homeRecord(ceiling));
const dropState = key => rmSync(join(STATE, `${key}.state.json`), { force: true });

// ── Results ───────────────────────────────────────────────────────────────────
const results = [];
// After every test the register and the fleet go back to the phase's own (a failed test leaves no change).
const phase = { lines: null, fleet: undefined };
async function test(name, fn) {
  if (only && !name.startsWith(only)) return;
  try { await fn(); results.push([name, true]); console.log(`PASS ${name}`); }
  catch (error) { results.push([name, false]); console.log(`FAIL ${name}: ${error.stack?.split('\n').slice(0, 3).join(' | ')}`); }
  finally { if (phase.lines) setRegister(phase.lines); setFleet(phase.fleet); }
}
// A step run in this process: the logs, the prompts and the refusal, if any.
async function run(args, { key = 'c03', answer = key, t = {}, opts = {}, main = newMain, centreFirst = true } = {}) {
  const logs = [], prompts = [];
  const io = { log: (...a) => logs.push(a.join(' ')), ask: async q => { prompts.push(q); if (typeof answer === 'function') return answer(q); return answer; } };
  const [command, ...rest] = args;
  const argv = main === newMain ? [command, key, ...rest] : [key, ...args];
  try {
    const code = await main(argv, { env, io, commit: COMMIT, makeTransports: c => ({ ...defaultNewTransports(c, { env }), ...t }), migrationsDir: opts.migrationsDir, referenceDb: v => referenceDigests(REF, v, { env, databaseTransport }), ...opts });
    return { code, logs, prompts, refusal: null };
  } catch (error) {
    if (!(error instanceof CentresRefusal)) throw error;
    return { code: 3, logs, prompts, refusal: error.code, message: error.message };
  }
}
const refused = (r, code) => { assert.equal(r.refusal, code, `expected refusal ${code}, got ${r.refusal ?? `exit ${r.code}`}: ${r.message ?? r.logs.join(' / ')}`); };
const refusedBy = async (fn, code) => { await assert.rejects(async () => fn(), e => { assert.ok(e instanceof CentresRefusal, `not a refusal: ${e.message}`); assert.equal(e.code, code, e.message); return true; }); };
const ok = r => { assert.equal(r.refusal, null, `refused ${r.refusal}: ${r.message}`); assert.equal(r.code, 0, r.logs.join(' / ')); };
const sheetArg = (f = SHEET) => ['--sheet', f];
// The repair's approval names the function's reviewed source (deviation 13): by default this checkout's commit
// and the fingerprint it holds, as `update.mjs source --slug` prints them.
const FN = { slug: reference.function.slug, commit: COMMIT, source_sha256: functionSource(reference.function.slug, { commit: COMMIT }).sha256 };
const approval = (key = 'c03', fn = FN, name = `repair-${key}.json`) => writePrivate(join(PRIV, name), { version: 1, kind: 'repair', centre: { key, state: 'live' }, reason: 'test of the repair', ...(fn ? { function: fn } : {}) });
const markSteps = () => stepNames(readMark(sub));
const markOf = () => readMark(sub);

// ── Stack preparation ─────────────────────────────────────────────────────────
const subjectRoot = resolveLocal(parseTarget(SUB), { env }).root;
assert.equal(readdirSync(join(subjectRoot, 'supabase', 'migrations')).length, 0, 'the subject stack\'s migrations folder must be empty');
function blank() {
  resetLocalDatabase(['--no-seed'], { root: subjectRoot, stdio: 'pipe', env: { ...env, HILLS_LOCAL_STACK: SUBJECT, HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' } });
}
const FILES = chain();
const CEILING = FILES.at(-1).version;
const refAt = v => referenceDigests(REF, v, { env, databaseTransport });
// The build asks for the centre's key once per run (rule 5); a direct call answers it.
const QUIET = { key: 'c03', io: { log() {}, ask: async () => 'c03' } };
async function built() { blank(); await build({ db: sub, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING }); }
const owner = sql => { const r = sub.run(`begin;\n${sql}\ncommit;\n`); assert.equal(r.status, 0, r.stderr); };
const synthetic = local => [local, `${SUBJECT}.invalid`].join(String.fromCharCode(64));
const addAccount = local => owner(`insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${synthetic(local)}', '{}', '{}', clock_timestamp(), clock_timestamp());`);
const dropAccount = local => owner(`do $d$ begin
  if to_regclass('public.profiles') is not null then
    delete from public.profiles where id in (select id from auth.users where email = '${synthetic(local)}');
  end if;
end $d$;
delete from auth.users where email = '${synthetic(local)}';`);

// ── Recorded fakes ────────────────────────────────────────────────────────────
function fakePlatform({ reach = [SUB] } = {}) {
  const writes = [], reads = [];
  const auth = {}, api = {}, secrets = new Set(['SUPABASE_URL']);
  let version = 4;
  const p = {
    kind: 'platform', ref: SUB, writes, reads, auth, lastToken: null,
    async listProjects() { reads.push('listProjects'); return reach; },
    async authSettings(fields) { reads.push('auth'); return Object.fromEntries(fields.map(k => [k, auth[k] ?? null])); },
    async apiSettings() { reads.push('api'); return { max_rows: api.max_rows ?? null, db_schema: api.db_schema ?? null, db_extra_search_path: api.db_extra_search_path ?? null }; },
    async secretNames() { reads.push('secrets'); return [...secrets]; },
    async functionUrl(ref) { reads.push('project'); return localFunctionUrl(SUBJECT, ref); },
    async functionVersion(slug) { reads.push('function'); return { slug, version, verify_jwt: false }; },
    async authTemplatesSha256() { return authTemplatesSha256(auth); },
    async setAuth(body) { writes.push('PATCH auth'); Object.assign(auth, body); return true; },
    async setApi(body) { writes.push('PATCH postgrest'); Object.assign(api, body); return true; },
    async setSecrets(pairs) { writes.push(`POST secrets ${pairs.map(x => x[0]).join(',')}`); p.lastToken = pairs[0][1]; for (const [n] of pairs) secrets.add(n); return true; },
    deployCheck() { return true; },
    async deployFunction() { writes.push('deploy'); version++; return true; },
  };
  return p;
}
const HOSTING_ENV = reference.hosting.required.map(key => ({ key, targets: ['production'] }));
function fakeHosting({ reach = [null], env: e = HOSTING_ENV, previews = [], branch = 'main', ignore = true, latest = { state: 'READY', target: 'production', sha: COMMIT } } = {}) {
  const requests = [];
  return {
    kind: 'hosting', requests,
    async listProjects() { requests.push('GET projects'); return reach; },
    async project() { requests.push('GET project'); return { id: 'prj_example', name: 'example-c03', productionBranch: branch, ignoreCommandSet: ignore }; },
    async envNames() { requests.push('GET env'); return e; },
    async deployments(_id, target) { requests.push(`GET deployments ${target}`); return target === 'preview' ? previews : latest ? [latest] : []; },
    async request() { requests.push('GET deployments raw'); return { deployments: [{ url: 'c03-technical.example.invalid', readyState: 'READY' }] }; },
  };
}
function fakeWeb({ name = EXAMPLE.identity.name, cookie = 'sb-session=x; Path=/; HttpOnly; Secure; SameSite=Lax' } = {}) {
  const headers = Object.fromEntries(reference.proof.security_headers.map(h => [h, 'set']));
  return {
    kind: 'web',
    async get(path) {
      if (path === '/login') return { status: 200, headers: { ...headers, 'set-cookie': cookie }, text: `<html><title>${name.replace(/'/g, '&#x27;')}</title></html>` };
      if (path === reference.proof.logo_path) return { status: 200, headers: {}, text: '' };
      if (path === reference.proof.protected_page) return { status: 307, headers: { location: '/login' }, text: '' };
      if (reference.proof.crm_schedulers.includes(path)) return { status: 200, headers: {}, text: JSON.stringify({ skipped: true, reason: 'module_off' }) };
      return { status: 404, headers: {}, text: '' };
    },
  };
}
function remoteFakes(o = {}) {
  const platform = o.platform || fakePlatform();
  const hosting = o.hosting || fakeHosting();
  const web = o.web || fakeWeb();
  return { platform, hosting, web, webAt: () => o.webAt || web };
}
// Everything a write could change, per table (the vault's two entries compared separately).
const SNAPSHOT_SQL = `set transaction read only;
select json_object_agg(t, h order by t)::text from (
  select table_schema || '.' || table_name as t,
    (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) as h from %I.%I x', '|', '', table_schema, table_name), false, true, '')))[1]::text as h
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema in ('public', 'auth', 'centre_security', 'supabase_migrations', 'cron', 'storage')
    and (table_schema, table_name) not in (('cron', 'job_run_details'))
  union all
  select 'vault:' || name, md5(decrypted_secret) from vault.decrypted_secrets
) s;`;
const snapshot = () => JSON.parse(sub.read(SNAPSHOT_SQL));
// The end state compared between two runs (no times, identifiers or token).
function endState() {
  const f = JSON.parse(sub.read(factsSql({ reference, vaultNeedle: `${SUBJECT}.local.invalid/` })));
  const o = observeDatabase(sub);
  delete f.vault.token_form;
  return { f, ledger: o.ledger.map(r => `${r.version}:${r.md5}`), digests: o.digests, jobs: o.jobs, mark: { key: markOf().centre_key, state: markOf().state } };
}

// A release: a synthetic migration after the ceiling, in a copy of the migrations folder (never the repository).
const NEXT = String(Number(CEILING) + 1);
const FAKE_DIR = join(PRIV, 'migrations'); mkdirSync(FAKE_DIR, { mode: 0o700 });
for (const f of readdirSync(MIGRATIONS_DIR)) copyFileSync(join(MIGRATIONS_DIR, f), join(FAKE_DIR, f));
const NEXT_FILE = join(FAKE_DIR, `${NEXT}_centres_catch_up_probe.sql`);
writeFileSync(NEXT_FILE, `-- synthetic release for the catch-up test (never in the repository)\ncreate table public.centres_catch_up_probe (id integer primary key);\nalter table public.centres_catch_up_probe enable row level security;\n`);
const pre = referenceFromStack(REF, { env });
function postDigests() {
  // The clean build at NEXT: the release applied on the reference inside a transaction that is rolled back.
  // The nine digests under the digest search path, as pull request 2's digestSelects gives them.
  const sql = `begin;\n${readFileSync(NEXT_FILE, 'utf8')}\n${digestSelects()}\nrollback;\n`;
  const r = refDb.run(sql);
  assert.equal(r.status, 0, r.stderr);
  const rows = r.stdout.trim().split('\n').filter(l => l.startsWith('{'));
  const digests = {};
  for (const raw of rows) { const d = JSON.parse(raw); digests[d.digest] = { count: d.count, md5: d.md5, keys: d.keys }; }
  return { version: 1, source: 'rolled back on the reference', ceiling: NEXT, digests };
}
const post = postDigests();
const W = join(PRIV, 'wrapper');
function writeWrapper(dir, expect) {
  const w = makeWrapper({ migrationFile: NEXT_FILE, pre, post, expect, migrationsDir: FAKE_DIR });
  mkdirSync(dir, { mode: 0o700 });
  writePrivate(join(dir, `${w.version}_${w.name}.dryrun.sql`), w.dryrun);
  writePrivate(join(dir, `${w.version}_${w.name}.apply.sql`), w.apply);
  writePrivate(join(dir, 'wrapper.json'), { version: w.version, name: w.name, prev: w.prev, migration_md5: w.md5, migration_blob: w.blob, expect: w.expect, sha256: w.sha256 });
  return w;
}
const wSetup = writeWrapper(W, 'setup');
writePrivate(join(PRIV, 'pre.json'), pre); writePrivate(join(PRIV, 'post.json'), post);
const catchUpApproval = (key = 'c03', dir = W, w = wSetup) => writePrivate(join(PRIV, `catch-up-${key}-${w.expect}.json`), { version: 1, kind: 'catch-up', release: `${w.version}_${w.name}`, migration_md5: w.md5, wrapper: { dir, sha256: w.sha256 }, reference: { pre: join(PRIV, 'pre.json'), post: join(PRIV, 'post.json') }, centre: { key, state: 'setup' } });
const C = { opts: { migrationsDir: FAKE_DIR } };

// ═════════════════════════════════════════════════════════════════════════════
// Flow A — a whole synthetic centre with recorded platform, hosting and web transports
// ═════════════════════════════════════════════════════════════════════════════
console.log(`subject ${SUB}, clean build ${REF}, ceiling ${CEILING}, commit ${COMMIT.slice(0, 12)}`);
phase.lines = [line()]; phase.fleet = undefined;
setRegister(phase.lines);
setFleet();

blank();
await test('catch-up-blank: refused on a blank stack (no mark)', async () => {
  setFleet(NEXT);
  refused(await run(['catch-up', '--approval', catchUpApproval()], C), 'mark-absent');
  setFleet();
});
await test('blank-account: a stack with one account is refused, nothing applied', async () => {
  addAccount('blank');
  const r = await run(['build', '--reference', REF]);
  refused(r, 'blank-account');
  assert.equal(sub.read("set transaction read only;\nselect to_regclass('supabase_migrations.schema_migrations') is null;"), 't');
  dropAccount('blank');
});
await test('blank-ledger-foreign: a ledger with a foreign row is refused', async () => {
  owner(`create schema if not exists supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations values ('000', array['select 1'], 'foreign');`);
  refused(await run(['build', '--reference', REF]), 'blank-ledger');
  owner(`delete from supabase_migrations.schema_migrations;
insert into supabase_migrations.schema_migrations values ('${FILES[1].version}', array[$t$${FILES[1].text}$t$], '${FILES[1].name}');`);
});
await test('blank-ledger-missing: a ledger missing a row is refused', async () => {
  refused(await run(['build', '--reference', REF]), 'blank-ledger');
  owner(`delete from supabase_migrations.schema_migrations;
insert into supabase_migrations.schema_migrations values ('${FILES[0].version}', array['select 1'], '${FILES[0].name}');`);
});
await test('blank-ledger-text: a row whose text is not its file is refused', async () => {
  refused(await run(['build', '--reference', REF]), 'blank-ledger');
  owner('drop schema supabase_migrations cascade;');
});
await test('blank-cli-built: a stack built by the CLI (other ledger shape) is refused', async () => {
  setRegister([line({ supabase_ref: REF })]);
  refused(await run(['build', '--reference', SUB]), 'blank-ledger');
  setRegister([line()]);
});
await test('build-reference: the clean build must be no centre of the register', async () => {
  refused(await run(['build', '--reference', SUB]), 'reference-is-centre');
});
await test('refuse-cli-version: a CLI other than the pinned one is refused', async () => {
  // A hosted centre: the pinned CLI is checked before anything else (a local stack uses the runner's CLI).
  setRegister([line(), line({ key: 'c08', supabase_ref: 'exampleclientcaaaaaa', hosting_project: 'example-c08', url: 'https://c08.example.invalid' })]);
  refused(await run(['check'], { key: 'c08', opts: { cli: () => '2.116.0' } }), 'cli-version');
  refused(await run(['--approval', approval('c08')], { key: 'c08', main: repairMain, opts: { cli: () => '2.116.0' } }), 'cli-version');
});
await test('refuse-typed-key-build: a wrong key on a first build applies nothing (rule 5), the ledger absent', async () => {
  const r = await run(['build', '--reference', REF], { answer: 'c09' });
  refused(r, 'confirmation');
  assert.equal(r.prompts.length, 1, 'asked once, after the blank checks');
  assert.match(r.prompts[0], new RegExp(`the build \\(N2\\): ${FILES.length} migration\\(s\\), ${FILES[0].version} to ${CEILING} on c03`));
  assert.equal(sub.read("set transaction read only;\nselect to_regclass('supabase_migrations.schema_migrations') is null;"), 't', 'no file was sent');
});
await test('build-equivalence: built file by file, the ledger equals the repository and the nine digests a CLI build', async () => {
  const r = await run(['build', '--reference', REF]);
  ok(r);
  assert.match(r.logs.join('\n'), new RegExp(`${FILES.length} migration\\(s\\) applied \\(0 already there\\); ledger 001–${CEILING} equals the repository file by file; nine digests equal a clean build`));
  const rows = observeDatabase(sub).ledger;
  assert.equal(rows.length, FILES.length);
  rows.forEach((row, i) => assert.equal(row.md5, FILES[i].md5, `row ${row.version} holds its whole file`));
});
await test('blank-second-run: a build run again on a finished stack applies nothing', async () => {
  const r = await run(['build', '--reference', REF]);
  ok(r);
  assert.match(r.logs.join('\n'), /0 migration\(s\) applied/);
  assert.equal(r.prompts.length, 0, 'nothing left to apply: no typed key asked');
});
await test('catch-up-not-open: refused on a built stack whose mark is the starting mark (and so is every later step)', async () => {
  setFleet(NEXT);
  refused(await run(['catch-up', '--approval', catchUpApproval()], C), 'mark-not-open');
  setFleet();
  refused(await run(['operator', ...sheetArg()]), 'mark-not-open');
});

// ── refusals before and at the opening ───────────────────────────────────────
await test('refuse-not-empty-at-opening: a database with a business row is not opened (the guard), nothing changes', async () => {
  owner(`insert into public.students(id, full_name) values (gen_random_uuid(), 'Ligne en usage');`);
  const r = await run(['open', ...sheetArg()]);
  refused(r, 'dry-run');
  assert.match(r.message, /centre mark: the database is not empty/);
  assert.equal(markOf().state, 'live'); assert.equal(markOf().centre_key, null);
  owner(`delete from public.students where full_name = 'Ligne en usage';`);
});
await test('refuse-in-use-fixture: an account and rows (the usual fixture) are refused at the opening', async () => {
  addAccount('fixture');
  refused(await run(['open', ...sheetArg()]), 'blank-account');
  dropAccount('fixture');
});
await test('refuse-sheet-home-prefix: a sheet with the prefix EH is refused', async () => {
  refused(await run(['open', ...sheetArg(sheetFile('eh', s => { s.receipt.number_prefix = homeSeed().receipt.number_prefix; return s; }))]), 'sheet-home-prefix');
});
await test('refuse-sheet-home-value: a sheet holding a seed value of the home centre is refused', async () => {
  refused(await run(['open', ...sheetArg(sheetFile('seedname', s => { s.identity.name = homeSeed().identity.name; return s; }))]), 'sheet-home-value');
  refused(await run(['check', ...sheetArg(sheetFile('seedprog', s => { s.programmes[0].label = homeSeed().programmes[1]; s.default_programme = s.programmes[0].label; return s; }))]), 'sheet-home-value');
});
await test('refuse-sheet-online: a sheet asking for the online add-on is refused (version 1)', async () => {
  refused(await run(['check', ...sheetArg(sheetFile('online', s => { s.online = true; return s; }))]), 'sheet-online');
});
await test('refuse-sheet-centre: a sheet for another centre is refused', async () => {
  refused(await run(['check', ...sheetArg(sheetFile('other', s => { s.centre_key = 'c09'; return s; }))]), 'sheet-centre');
});
await test('refuse-repo-ceiling: the checkout\'s ceiling is not the fleet\'s', async () => {
  setFleet(FILES.at(-2).version);
  refused(await run(['open', ...sheetArg()]), 'repo-ceiling');
  setFleet();
});
await test('refuse-fleet-state-missing: a live centre without a state record', async () => {
  dropState('home');
  refused(await run(['check']), 'fleet-state-missing');
  setFleet();
});
await test('refuse-register-not-setup: a register line in another state is refused', async () => {
  writeState(STATE, { ...homeRecord(), centre: 'c03' }); // a live line needs a state record to be in the fleet
  try {
    for (const state of ['planned', 'live']) {
      setRegister([line({ state })]);
      refused(await run(['open', ...sheetArg()]), 'register-state');
    }
  } finally { dropState('c03'); }
});
await test('refuse-register-home: the home centre has no path in centres new', async () => {
  refused(await run(['check'], { key: 'home' }), 'register-home');
});
await test('refuse-duplicate-ref: a reference on two lines is refused', async () => {
  setRegister([line(), line({ key: 'c04' })]);
  refused(await run(['check']), 'register-duplicate-ref');
  setRegister([line()]);
});
await test('refuse-supabase-reach: a Supabase token that reaches another project is refused', async () => {
  const platform = fakePlatform({ reach: [SUB, 'exampleotheraaaaaaaa'] });
  refused(await run(['check'], { t: { platform } }), 'token-reach');
  assert.deepEqual(platform.writes, []);
});
await test('refuse-old-settings-removable: R13 « removable » is refused while a source file reads the rows', async () => {
  assert.equal(reference.old_settings.removable, true, 'R13: the rows are removable since #270 (no reader in src/)');
  // A synthetic source folder that still names one key: refused, the real src/ is not changed.
  const src = join(PRIV, 'src-with-reader'); mkdirSync(src, { recursive: true, mode: 0o700 });
  writeFileSync(join(src, 'reader.mjs'), "export const key = 'current_term';\n");
  refused(await run(['check'], { opts: { srcDir: src } }), 'old-settings-read');
  ok(await run(['check']));
});
await test('refuse-dry-run-not-passed: the real form is never sent when the dry run did not pass in this run', async () => {
  const sent = [];
  const db = { ...sub, read: sub.read, run(text) { sent.push(/DRYRUN_OK/.test(text) ? 'dry' : 'real'); return { status: 3, stdout: '', stderr: 'ERROR:  simulated failure' }; } };
  const r = await run(['open', ...sheetArg()], { t: { db } });
  refused(r, 'dry-run');
  assert.deepEqual(sent, ['dry']);
  assert.equal(r.prompts.length, 0);
  assert.equal(markOf().state, 'live');
});
await test('refuse-typed-key: a wrong typed key sends nothing', async () => {
  refused(await run(['open', ...sheetArg()], { answer: 'c09' }), 'confirmation');
  assert.equal(markOf().centre_key, null);
});

// ── N3 → N13 with the recorded transports ────────────────────────────────────
const fakes = remoteFakes();
const T = { platform: fakes.platform, hosting: fakes.hosting, web: fakes.web, webAt: fakes.webAt };
await test('N3 open: the mark is setup with the key and the sheet\'s fingerprint, N3 recorded', async () => {
  ok(await run(['open', ...sheetArg()], { t: T }));
  const m = markOf();
  assert.equal(m.state, 'setup'); assert.equal(m.centre_key, 'c03');
  assert.deepEqual(markSteps(), ['N3']);
  assert.match(m.steps[0].at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}/); assert.equal(m.steps[0].commit, COMMIT);
  ok(await run(['open', ...sheetArg()], { t: T })); // restart: already open
  assert.deepEqual(markSteps(), ['N3']);
});
await test('refuse-sheet-fingerprint: a changed sheet is refused after the opening', async () => {
  refused(await run(['operator', ...sheetArg(sheetFile('changed', s => { s.identity.tagline = 'Autre'; return s; }))], { t: T }), 'sheet-fingerprint');
});
await test('refuse-step-order: a step out of order is refused', async () => {
  refused(await run(['account', ...sheetArg()], { t: T }), 'step-order');
});
await test('refuse-mark-other-key: a mark in setup with another key is refused', async () => {
  setRegister([line({ key: 'c09' })]);
  refused(await run(['operator', ...sheetArg(sheetFile('c09', s => { s.centre_key = 'c09'; return s; }))], { key: 'c09', t: T }), 'mark-other-key');
  setRegister([line()]);
});
await test('N4 operator: switches, staff domain, counter 0, intake job, online programmes', async () => {
  ok(await run(['operator', ...sheetArg()], { t: T }));
  assert.deepEqual(markSteps(), ['N3', 'N4']);
  // Plan CRF-r2: nine switches; the ninth, « online », off with the sheet's add-on field (false), as are
  // the two online programmes; the CRM off.
  assert.equal(sub.read(`set transaction read only;
select string_agg(module_key || ':' || available || ':' || enabled, ',' order by module_key) from public.center_modules;`),
  ['assessments', 'certificates', 'crm', 'dismissal', 'family_portal', 'messages', 'online', 'portfolios', 'teacher_portal']
    .map(k => { const on = EXAMPLE.modules.includes(k); return `${k}:${on}:${on}`; }).join(','),
  'the nine switches after N4: the sheet\'s modules on, every other one off');
  assert.equal(EXAMPLE.online, false, 'the sheet asks for no add-on');
  assert.equal(sub.read(`set transaction read only;
select count(*) filter (where active) || ' of ' || count(*) from public.programmes where system_line = 'online';`), '0 of 2', 'the two online programmes retired');
});

await test('refuse-supabase-reach-every-step: each writing step of a hosted centre checks the token\'s reach in its own run, first', async () => {
  const before = snapshot();
  for (const cmd of ['build', 'open', 'operator', 'platform', 'email', 'function', 'hosting', 'account', 'handover', 'address', 'proof', 'seal', 'catch-up']) {
    const p = fakePlatform({ reach: [SUB, 'exampleotheraaaaaaaa'] });
    const r = await run([cmd, ...sheetArg(), ...(cmd === 'build' ? ['--reference', REF] : cmd === 'catch-up' ? ['--approval', catchUpApproval()] : [])], { t: { ...T, platform: p } });
    refused(r, 'token-reach');
    assert.deepEqual(p.writes, [], `${cmd}: no platform write`);
    assert.deepEqual(p.reads, ['listProjects'], `${cmd}: the reach is the first request`);
    assert.equal(r.prompts.length, 0, `${cmd}: no typed key asked`);
  }
  assert.deepEqual(snapshot(), before, 'nothing written in the database');
  assert.deepEqual(markSteps(), ['N3', 'N4']);
});
for (const [step, cmd] of [['n5', 'platform'], ['n7', 'function']]) {
  await test(`platform-target-${step}: no platform write is recorded when the mark, the register line or the reach does not match`, async () => {
    // the mark with another key
    setRegister([line({ key: 'c09' })]);
    let p = fakePlatform();
    refused(await run([cmd, ...sheetArg(sheetFile('c09', s => { s.centre_key = 'c09'; return s; }))], { key: 'c09', t: { ...T, platform: p } }), 'mark-other-key');
    assert.deepEqual(p.writes, []);
    // the register line in the wrong state
    setRegister([line({ state: 'planned' })]);
    p = fakePlatform();
    refused(await run([cmd, ...sheetArg()], { t: { ...T, platform: p } }), 'register-state');
    assert.deepEqual(p.writes, []);
    setRegister([line()]);
    // the token reaches a second project
    p = fakePlatform({ reach: [SUB, 'exampleotheraaaaaaaa'] });
    refused(await run([cmd, ...sheetArg()], { t: { ...T, platform: p } }), 'token-reach');
    assert.deepEqual(p.writes, []);
    // the mark in the wrong state (the check itself, as it runs before each write)
    p = fakePlatform();
    await assert.rejects(platformTargetCheck({ centre: line({ state: 'live' }), state: 'live', db: sub, platform: p, allowed: [SUB], io: { ask: async () => 'c03' }, what: 'test' }), e => e.code === 'mark-state');
    assert.deepEqual(p.writes, []); assert.deepEqual(p.reads, []);
    // the typed key
    p = fakePlatform();
    refused(await run([cmd, ...sheetArg()], { t: { ...T, platform: p }, answer: 'c09' }), 'confirmation');
    assert.deepEqual(p.writes, []);
  });
  if (step === 'n5') {
    await test('refuse-platform-readback-n5: an Auth setting that reads back different is refused, N5 not recorded', async () => {
      const p = fakePlatform();
      p.setAuth = async () => { p.writes.push('PATCH auth (not kept)'); return true; };
      refused(await run(['platform', ...sheetArg()], { t: { ...T, platform: p } }), 'platform-readback');
      assert.deepEqual(markSteps(), ['N3', 'N4']);
    });
    await test('N5 platform: API and Auth settings and the four templates written, read back, N5 recorded', async () => {
      const r = await run(['platform', ...sheetArg()], { t: T });
      ok(r);
      assert.deepEqual(fakes.platform.writes, ['PATCH postgrest', 'PATCH auth']);
      const body = authSettingsBody({ centre: line(), sheet: EXAMPLE, reference });
      assert.ok(!Object.values(body).some(v => /english\s*hills/i.test(String(v))));
      assert.deepEqual(markSteps(), ['N3', 'N4', 'N5']);
    });
    await test('N6 email: refused until the owner set the e-mail server and the limit, then recorded', async () => {
      refused(await run(['email', ...sheetArg()], { t: T }), 'n6-smtp');
      Object.assign(fakes.platform.auth, { smtp_host: 'smtp.example.invalid', smtp_admin_email: synthetic('envoi'), rate_limit_email_sent: 2 });
      refused(await run(['email', ...sheetArg()], { t: T }), 'n6-limit');
      fakes.platform.auth.rate_limit_email_sent = reference.auth.rate_limit_email_sent;
      ok(await run(['email', ...sheetArg()], { t: T }));
      assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
    });
    await test('refuse-steps-recorded: steps recorded with a platform are not a beginning of the local order', async () => {
      refused(await run(['function', ...sheetArg()]), 'steps-recorded');
      assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
    });
    await test('refuse-step-not-here: a hosting without a platform makes N8 a step this centre does not have', async () => {
      refused(await run(['hosting', ...sheetArg()], { t: { hosting: fakeHosting() } }), 'step-not-here');
    });
  }
}
await test('refuse-function-source-n7: a commit whose function source is not the checkout\'s refuses N7 before any platform request', async () => {
  // A synthetic commit (git objects only: no branch, no change to the checkout or its index; it works in a
  // shallow clone) whose function source differs from the checkout's by one line.
  const slug = reference.function.slug;
  const file = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', `supabase/functions/${slug}/`], { encoding: 'utf8' }).trim().split('\n')[0];
  const index = join(PRIV, 'synthetic-index');
  const git = (args, input) => execFileSync('git', args, { encoding: 'utf8', input, env: { ...process.env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 'synthetic', GIT_AUTHOR_EMAIL: 'synthetic@example.invalid', GIT_COMMITTER_NAME: 'synthetic', GIT_COMMITTER_EMAIL: 'synthetic@example.invalid' } }).trim();
  const blob = git(['hash-object', '-w', '--stdin'], `${execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8' })}\n// synthetic change\n`);
  git(['read-tree', 'HEAD']);
  git(['update-index', '--cacheinfo', `100644,${blob},${file}`]);
  const other = git(['commit-tree', git(['write-tree']), '-p', 'HEAD', '-m', 'synthetic: another function source (test only)']);
  const p = fakePlatform();
  refused(await run(['function', ...sheetArg()], { t: { ...T, platform: p }, opts: { commit: other } }), 'function-source');
  assert.deepEqual([p.writes, p.reads], [[], []], 'no platform request');
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
});
await test('refuse-platform-readback-n7: JWT check on, a missing secret or a foreign address refuse N7 before the vault', async () => {
  const vaultBefore = snapshot();
  for (const change of [
    p => { p.functionVersion = async slug => ({ slug, version: 9, verify_jwt: true }); },
    p => { p.secretNames = async () => ['SUPABASE_URL']; },
    p => { p.functionUrl = async () => 'https://exampleotheraaaaaaaa.example.invalid/functions/v1/sendReceiptEmail'; },
  ]) {
    const p = fakePlatform(); change(p);
    refused(await run(['function', ...sheetArg()], { t: { ...T, platform: p } }), 'platform-readback');
  }
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
  assert.deepEqual(snapshot(), vaultBefore, 'nothing written in the database');
});
// Follow-up of #275 (2026-12-27): a token the pinned CLI cannot use, and a vault form that cannot read the
// facts, are refused before any write of N7.
await test('refuse-deploy-token-and-facts-n7: a token of another form, or facts unreadable through the vault form, refuse N7 before any write', async () => {
  const before = snapshot();
  const p = fakePlatform();
  p.deployCheck = () => { throw new CentresRefusal('deploy-token-form', 'synthetic: not the form the pinned CLI accepts'); };
  refused(await run(['function', ...sheetArg()], { t: { ...T, platform: p } }), 'deploy-token-form');
  assert.deepEqual([p.writes, p.reads], [[], []], 'no platform request');
  const q = fakePlatform();
  const sent = [];
  const secretSql = async sql => { sent.push(sql); return { status: 0, stop: null, sentinel: null }; };
  const db = { ...sub, readVault: () => { throw new CentresRefusal('read-failed', 'synthetic: the platform answered 403'); } };
  const r = await run(['function', ...sheetArg()], { t: { ...T, platform: q, db, secretSql } });
  refused(r, 'facts-unreadable');
  assert.match(r.message, /cannot be read through the vault form \(REFUSED read-failed: synthetic: the platform answered 403\); nothing was written/);
  assert.deepEqual([q.writes, sent], [[], []], 'no platform write and no vault write');
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
});
await test('refuse-vault-sentinel-n7: the vault write\'s dry run passes only with its own label and this key', async () => {
  const before = snapshot();
  for (const sentinel of ['DRYRUN_OK N7; centre=c09', 'DRYRUN_OK REPAIR_VAULT; centre=c03', 'DRYRUN_OK N7; centre=c031', null]) {
    const sent = [];
    const secretSql = async sql => { sent.push(/DRYRUN_OK/.test(sql) ? 'dry' : 'real'); return { status: 3, stop: 'DRYRUN_OK', sentinel }; };
    const r = await run(['function', ...sheetArg()], { t: { ...T, platform: fakePlatform(), secretSql } });
    refused(r, 'dry-run');
    assert.deepEqual(sent, ['dry'], `${sentinel}: the real form is never sent`);
    assert.ok(!r.message.includes('centre=c'), 'the refusal names the stop, never the output');
  }
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
});
await test('interrupt-n7-after-platform: killed between the platform writes and the vault, a re-run ends the same', async () => {
  let n = 0;
  const r = await run(['function', ...sheetArg()], { t: T, answer: () => { n++; if (n === 2) throw new Error('KILLED'); return 'c03'; } }).catch(e => ({ killed: e.message }));
  assert.equal(r.killed, 'KILLED');
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6']);
  const firstToken = fakes.platform.lastToken;
  ok(await run(['function', ...sheetArg()], { t: T }));
  assert.notEqual(fakes.platform.lastToken, firstToken, 'a new call token on the re-run');
  assert.deepEqual(markSteps(), ['N3', 'N4', 'N5', 'N6', 'N7']);
  const vault = sub.read(`set transaction read only;\nselect (select decrypted_secret from vault.decrypted_secrets where name = '${reference.vault.token_name}') = '${fakes.platform.lastToken}';`);
  assert.equal(vault, 't', 'the vault holds the token of the secrets');
});

const hostingCases = [
  ['outside-production', { env: [...HOSTING_ENV, { key: 'NEXT_PUBLIC_SUPABASE_URL', targets: ['preview'] }] }, 'hosting-outside-production'],
  ['preview', { previews: [{ state: 'READY', target: null, sha: COMMIT }] }, 'hosting-preview'],
  ['reach', { reach: [null, 'example-other'] }, 'hosting-token-reach'],
  ['forbidden', { env: [...HOSTING_ENV, { key: 'CRM_EXAMPLE', targets: ['production'] }] }, 'hosting-forbidden'],
  ['missing', { env: HOSTING_ENV.slice(1) }, 'hosting-missing'],
  ['branch', { branch: 'develop' }, 'hosting-branch'],
  ['ignore-rule', { ignore: false }, 'hosting-ignore-rule'],
  ['deployment', { latest: { state: 'READY', target: 'production', sha: OTHER_COMMIT } }, 'hosting-deployment'],
];
for (const [name, o, code] of hostingCases) {
  await test(`check-hosting:${name}`, async () => {
    const h = fakeHosting(o);
    refused(await run(['hosting', ...sheetArg()], { t: { ...T, hosting: h } }), code);
    assert.ok(h.requests.every(x => x.startsWith('GET')));
  });
}
await test('N8 hosting: the hosting checks pass, N8 recorded', async () => {
  ok(await run(['hosting', ...sheetArg()], { t: T }));
  assert.deepEqual(markSteps(), STEP_ORDER.slice(0, 6));
  assert.ok(fakes.hosting.requests.every(x => x.startsWith('GET')));
});
await test('N9 account: refused without exactly one account, then recorded', async () => {
  refused(await run(['account', ...sheetArg()], { t: T }), 'account-count');
  addAccount('directeur');
  ok(await run(['account', ...sheetArg()], { t: T }));
});
await test('refuse-two-accounts-n10: more than one account at N10 is refused', async () => {
  addAccount('second');
  refused(await run(['handover', ...sheetArg()], { t: T }), 'account-count');
  dropAccount('second');
});
await test('N10 handover: settings in the director\'s name, read back; the wait sees the name served', async () => {
  const notYet = fakeWeb({ name: 'Nom de départ' });
  const r = await run(['handover', ...sheetArg(), '--wait', '0'], { t: { ...T, webAt: () => notYet } });
  assert.equal(r.code, 5, 'the wait reports « not yet » when the technical address shows another name');
  assert.deepEqual(markSteps().at(-1), 'N10');
  ok(await run(['served', ...sheetArg(), '--wait', '0'], { t: T }));
});
await test('refuse-hosting-output: an unreadable technical address stops « served »', async () => {
  const h = fakeHosting(); h.request = async () => ({ deployments: [] });
  refused(await run(['served', ...sheetArg(), '--wait', '0'], { t: { ...T, hosting: h } }), 'hosting-output');
});
await test('refuse-n11-address: the address showing another name is refused, N11 not recorded', async () => {
  refused(await run(['address', ...sheetArg()], { t: { ...T, web: fakeWeb({ name: 'Autre centre' }) } }), 'n11-address');
  assert.equal(markSteps().at(-1), 'N10');
});
await test('N11 address: the public pages answer on the address, N11 recorded', async () => {
  ok(await run(['address', ...sheetArg()], { t: T }));
});
await test('proof-cancelled-receipt: the first receipt is <prefix>-<year>-00001, the counter unchanged, nothing kept, no e-mail call left', async () => {
  const m = markOf();
  const c = runCancelled({ db: sub, centre: line(), sheet: EXAMPLE, sheetSha256: m.sheet_sha256, reference, ceiling: CEILING, steps: stepNames(m), email: synthetic('preuve') });
  assert.ok(c.passed, c.stop);
  assert.ok(c.unchanged);
  assert.equal(c.before.counter, 0); assert.equal(c.after.counter, 0);
  assert.equal(c.after.receipts, 0); assert.equal(c.after.queue, c.before.queue);
});
await test('proof-cookie-domain: the proof fails on a cookie set for a whole domain, nothing recorded', async () => {
  const bad = fakeWeb({ cookie: 'sb-session=x; Domain=example.invalid; Path=/; Secure' });
  const r = await run(['proof', ...sheetArg()], { t: { ...T, web: bad } });
  assert.equal(r.code, 4);
  assert.match(r.logs.join('\n'), /FAIL {2}no cookie is set for a whole domain/);
  assert.equal(markSteps().at(-1), 'N11');
});
let proofLogs = [];
await test('whole-centre: the example sheet\'s centre passes the readiness proof, N12 recorded', async () => {
  const r = await run(['proof', ...sheetArg()], { t: T });
  ok(r);
  proofLogs = r.logs;
  assert.ok(!r.logs.some(l => l.startsWith('FAIL')), r.logs.filter(l => l.startsWith('FAIL')).join(' / '));
  assert.equal(markSteps().at(-1), 'N12');
});
for (let i = 1; i <= 16; i++) {
  await test(`requirements-R${i}: covered by a named check of the proof`, async () => {
    const hit = proofLogs.filter(l => new RegExp(`^(OK|WAIT) +R${i}(\\.|:)`).test(l));
    assert.ok(hit.length, `no line for R${i}`);
    assert.ok(hit.every(l => l.startsWith('OK')), hit.join(' / '));
  });
}
await test('refuse-proof-commit: the seal refuses a proof recorded from another commit (invariant 9)', async () => {
  refused(await run(['seal', ...sheetArg()], { t: T, opts: { commit: OTHER_COMMIT } }), 'proof-commit');
});
let endA;
await test('N13 seal: the mark live with N13 in the same update; the register line live; the state record written', async () => {
  ok(await run(['seal', ...sheetArg()], { t: T }));
  const m = markOf();
  assert.equal(m.state, 'live'); assert.deepEqual(stepNames(m), STEP_ORDER);
  assert.equal(JSON.parse(readFileSync(env.CENTRES_REGISTER, 'utf8')).centres[1].state, 'live');
  assert.equal(readState(STATE, 'c03').step, 'new:N13');
  endA = endState();
});
// The existing second-centre checks (scripts/test-lists-second-centre.sql, unchanged) on the centre built from
// the example sheet (coordinator, 2026-12-24). Read from that file at run time, so they cannot drift from it:
// its head (helpers), its synthetic staff, section 2 (what is offered) and section 3 (the rules on the new
// values), in one transaction that is rolled back. Left out, because they depend on the home centre's seed
// lists in the database: the count of « the starting rows » and section 1 (the director builds the lists and
// takes the home items out: here the scripts built them, and R9/R14 compare them with the sheet). The table of
// home items the checks compare with is filled from the recorded home lists (scripts/fixtures), and every home
// item counts as taken out by deletion: it never existed in this centre, so a reference to it is refused by
// its link, as for a deleted item.
function secondCentreVariant({ onlineRetired = true } = {}) {
  const src = readFileSync(new URL('./test-lists-second-centre.sql', import.meta.url), 'utf8');
  const cut = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, `section ${from}`); return src.slice(a, b); };
  const head = cut('\\set ON_ERROR_STOP on', "-- English Hills' items (the starting rows)");
  const staff = cut('insert into auth.users(id, email', '-- ── 1. The director builds');
  let offered = cut('-- ── 2. What is offered', '-- ── 3. The rules');
  const rules = cut('-- ── 3. The rules', '\\echo PASS test-lists-second-centre.sql');
  const lists = JSON.parse(readFileSync(new URL('./fixtures/english-hills-lists.json', import.meta.url), 'utf8'));
  const q = v => `'${String(v).replaceAll("'", "''")}'`;
  const rows = [
    ...lists.programmes.filter(x => x.system_line === null).map(x => ['programme', x.code]),
    ...lists.programmes.filter(x => x.system_line === null).flatMap(x => x.levels.map(l => ['level', l])),
    ...lists.age_bands.map(x => ['band', x.code]),
    ...lists.terms.map(x => ['term', x.name]),
  ];
  const eh = `create temp table eh(kind text, v text);
insert into eh values ${rows.map(([k, v]) => `(${q(k)}, ${q(v)})`).join(', ')};
grant select on eh to public;
create temp table taken_out(kind text, v text, how text);
insert into taken_out select kind, v, 'deleted' from eh where kind <> 'level';
grant all on taken_out to public;
`;
  if (onlineRetired) {
    // R12: a centre without the online add-on has its two online programmes retired, so of the system
    // lines only « Other » is offered (the home centre's database offers the two online lines too).
    const before = "= 'Online:online,Online One-to-One:online,Other:free', 'and the system lines that are offered (Legacy never)'";
    assert.equal(offered.split(before).length, 2, 'the system-lines check of section 2');
    offered = offered.replace(before, "= 'Other:free', 'and the system lines that are offered (Legacy never; the online lines retired by R12)'");
  }
  return `${head}${eh}${staff}${offered}${rules}\\echo PASS second-centre variant\nrollback;\n`;
}
await test('second-centre-checks: the existing second-centre checks pass on the centre built from the example sheet (rolled back)', async () => {
  const before = snapshot();
  const r = sub.run(secondCentreVariant());
  assert.equal(r.status, 0, `${r.stderr}`.slice(-800));
  for (const line of ['PASS offered:', 'PASS rules on the new values:', 'PASS second-centre variant']) assert.ok(r.stdout.includes(line), `missing « ${line} »`);
  // The one adapted expectation: unadapted, the checks stop exactly there (the online lines retired by R12).
  const raw = sub.run(secondCentreVariant({ onlineRetired: false }));
  assert.notEqual(raw.status, 0);
  assert.match(`${raw.stderr}`, /FAIL: and the system lines that are offered \(Legacy never\)/);
  assert.ok(raw.stdout.includes('PASS the second centre') === false && !raw.stdout.includes('PASS offered:'));
  assert.deepEqual(snapshot(), before, 'nothing kept');
});
phase.lines = [line({ state: 'live' })];
await test('refuse-mark-live: a sealed centre is refused by every step of centres new', async () => {
  setRegister([line()]);
  for (const cmd of ['open', 'operator', 'function', 'proof']) refused(await run([cmd, ...sheetArg()], { t: T }), 'mark-live');
  setRegister([line({ state: 'live' })]);
});
await test('proof-refused-on-sealed: the cancelled transaction is refused on a sealed stack; no row, no activity-log entry, no e-mail call', async () => {
  const m = markOf();
  const before = snapshot();
  const c = runCancelled({ db: sub, centre: line(), sheet: EXAMPLE, sheetSha256: m.sheet_sha256, reference, ceiling: CEILING, steps: stepNames(m).slice(0, -1), email: synthetic('preuve') });
  assert.equal(c.passed, false); assert.equal(c.stop, 'NEW_HANDSHAKE');
  assert.ok(c.unchanged);
  assert.deepEqual(snapshot(), before);
});

await test('catch-up-live: refused on a live stack', async () => {
  setRegister([line()]); setFleet(NEXT);
  refused(await run(['catch-up', '--approval', catchUpApproval()], C), 'mark-live');
  setFleet(); setRegister([line({ state: 'live' })]);
});

await test('N14 handed-over: recorded in the state record only', async () => {
  const before = snapshot();
  ok(await run(['handed-over'], { t: T }));
  assert.equal(readState(STATE, 'c03').step, 'new:N14');
  assert.deepEqual(snapshot(), before);
  refused(await run(['handed-over'], { t: T }), 'n14-state');
});
// ── centres repair on the sealed stack ───────────────────────────────────────
await test('platform-target-repair: no platform write is recorded when the mark, the register line or the reach does not match', async () => {
  // another key: the register line c09 on this stack, its own approval
  setRegister([line({ key: 'c09', state: 'live' })]);
  writeState(STATE, { ...homeRecord(), centre: 'c09' });
  let p = fakePlatform();
  try { refused(await run(['--approval', approval('c09')], { key: 'c09', main: repairMain, t: { ...T, platform: p } }), 'mark-key'); } finally { dropState('c09'); }
  assert.deepEqual(p.writes, []);
  // the register line in setup
  setRegister([line()]);
  p = fakePlatform();
  refused(await run(['--approval', approval()], { main: repairMain, t: { ...T, platform: p } }), 'register-state');
  assert.deepEqual(p.writes, []);
  setRegister([line({ state: 'live' })]);
  // the reach
  p = fakePlatform({ reach: [SUB, 'exampleotheraaaaaaaa'] });
  refused(await run(['--approval', approval()], { main: repairMain, t: { ...T, platform: p } }), 'token-reach');
  assert.deepEqual(p.writes, []);
  // the approval names another centre
  p = fakePlatform();
  refused(await run(['--approval', approval('c09')], { main: repairMain, t: { ...T, platform: p } }), 'approval-centre');
  assert.deepEqual(p.writes, []);
  // the typed key
  p = fakePlatform();
  refused(await run(['--approval', approval()], { main: repairMain, answer: 'c09', t: { ...T, platform: p } }), 'confirmation');
  assert.deepEqual(p.writes, []);
});
await test('refuse-deploy-token-and-facts-repair: a token of another form, or facts unreadable through the vault form, refuse the repair before any write', async () => {
  setRegister([line({ state: 'live' })]);
  const before = snapshot();
  const p = fakePlatform();
  p.deployCheck = () => { throw new CentresRefusal('deploy-token-form', 'synthetic: not the form the pinned CLI accepts'); };
  refused(await run(['--approval', approval()], { main: repairMain, t: { ...T, platform: p } }), 'deploy-token-form');
  assert.deepEqual([p.writes, p.reads], [[], []], 'no platform request');
  const q = fakePlatform();
  const sent = [];
  const secretSql = async sql => { sent.push(sql); return { status: 0, stop: null, sentinel: null }; };
  const db = { ...sub, readVault: () => { throw new CentresRefusal('read-failed', 'synthetic: the platform answered 403'); } };
  refused(await run(['--approval', approval()], { main: repairMain, t: { ...T, platform: q, db, secretSql } }), 'facts-unreadable');
  assert.deepEqual([q.writes, sent], [[], []], 'no platform write and no vault write');
  assert.deepEqual(snapshot(), before);
});
await test('refuse-function-source-repair: the repair deploys only the approved source; each refusal records no platform request (deviation 13)', async () => {
  setRegister([line({ state: 'live' })]);
  // A synthetic repository holding a copy of the function (git objects of its own; the checkout is never changed).
  const mini = join(PRIV, 'fn-repo'); mkdirSync(join(mini, 'supabase'), { recursive: true, mode: 0o700 });
  cpSync(new URL('../supabase/functions', import.meta.url).pathname, join(mini, 'supabase/functions'), { recursive: true });
  copyFileSync(new URL('../supabase/config.toml', import.meta.url).pathname, join(mini, 'supabase/config.toml'));
  const mgit = (...a) => execFileSync('git', ['-c', 'user.name=synthetic', '-c', 'user.email=synthetic@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: mini, encoding: 'utf8' }).trim();
  mgit('init', '-q'); mgit('add', '-A'); mgit('commit', '-q', '-m', 'synthetic: the function (test only)');
  const slug = reference.function.slug;
  const miniFn = { slug, commit: mgit('rev-parse', 'HEAD'), source_sha256: functionSource(slug, { root: mini }).sha256 };
  const repair = async (approvalFile, { root, answer } = {}) => {
    const p = fakePlatform();
    const r = await run(['--approval', approvalFile], { main: repairMain, t: { ...T, platform: p }, opts: root ? { functionRoot: root } : {}, ...(answer ? { answer } : {}) });
    return { r, p };
  };
  const none = (p, what) => assert.deepEqual([p.writes, p.reads], [[], []], `${what}: no platform request`);
  // The approved source passes the check (the run then stops at the typed key, before any write).
  let { r, p } = await repair(approval('c03', miniFn, 'repair-mini.json'), { root: mini, answer: 'c09' });
  refused(r, 'confirmation');
  assert.ok(r.logs.some(l => l.startsWith(`REPAIR source of ${slug}:`)), 'the source line is logged');
  assert.deepEqual(p.writes, []);
  // A changed file of the function.
  const file = join(mini, 'supabase/functions', slug, 'index.ts');
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, `${text}\n// synthetic change\n`);
  ({ r, p } = await repair(approval('c03', miniFn, 'repair-mini.json'), { root: mini }));
  refused(r, 'function-source-dirty'); none(p, 'a changed file');
  writeFileSync(file, text);
  // An untracked file in the function's folder.
  writeFileSync(join(mini, 'supabase/functions', slug, 'extra.ts'), 'export {};\n');
  ({ r, p } = await repair(approval('c03', miniFn, 'repair-mini.json'), { root: mini }));
  refused(r, 'function-source-dirty'); none(p, 'an untracked file');
  rmSync(join(mini, 'supabase/functions', slug, 'extra.ts'));
  // Another fingerprint, an unknown commit, another function, an approval without the fields (this checkout).
  ({ r, p } = await repair(approval('c03', { ...FN, source_sha256: FN.source_sha256.replace(/^./, c => (c === '0' ? '1' : '0')) }, 'repair-other-fp.json')));
  refused(r, 'function-source'); none(p, 'another fingerprint');
  ({ r, p } = await repair(approval('c03', { ...FN, commit: 'e'.repeat(40) }, 'repair-unknown-commit.json')));
  refused(r, 'function-commit'); none(p, 'an unknown commit');
  ({ r, p } = await repair(approval('c03', { ...FN, slug: 'otherFunction' }, 'repair-other-slug.json')));
  refused(r, 'approval-function'); none(p, 'another function');
  for (const [name, fn] of [['no-function', null], ['no-commit', { slug, source_sha256: FN.source_sha256 }], ['no-fingerprint', { slug, commit: COMMIT }]]) {
    ({ r, p } = await repair(approval('c03', fn, `repair-${name}.json`)));
    refused(r, 'approval-form'); none(p, `an approval without ${name.slice(3)}`);
  }
});
await test('refuse-vault-sentinel-repair: the repair\'s vault dry run passes only with its own label and this key', async () => {
  const before = snapshot();
  for (const sentinel of ['DRYRUN_OK REPAIR_VAULT; centre=c09', 'DRYRUN_OK N7; centre=c03', null]) {
    const sent = [];
    const secretSql = async sql => { sent.push(/DRYRUN_OK/.test(sql) ? 'dry' : 'real'); return { status: 3, stop: 'DRYRUN_OK', sentinel }; };
    const r = await run(['--approval', approval()], { main: repairMain, t: { secretSql } });
    refused(r, 'dry-run');
    assert.deepEqual(sent, ['dry'], `${sentinel}: the real form is never sent`);
    assert.equal(r.prompts.length, 0, 'no typed key asked');
  }
  assert.deepEqual(snapshot(), before);
});
await test('repair-platform: the settings again, the function, a new token; read back', async () => {
  const p = fakePlatform();
  ok(await run(['--approval', approval()], { main: repairMain, t: { ...T, platform: p } }));
  assert.deepEqual(p.writes, ['PATCH postgrest', 'PATCH auth', 'deploy', `POST secrets ${reference.function.secret_names[0]}`]);
});
await test('repair-vault-only: on a sealed local stack the repair changes the two vault entries and nothing else', async () => {
  const before = snapshot();
  const r = await run(['--approval', approval()], { main: repairMain });
  ok(r);
  const after = snapshot();
  const changed = Object.keys(before).filter(k => before[k] !== after[k]);
  assert.deepEqual(changed, [`vault:${reference.vault.token_name}`], `changed: ${changed.join(', ')}`);
});
await test('refuse-repair-step-failed: the vault write failing after its dry run is reported, the vault unchanged', async () => {
  const before = snapshot();
  let n = 0;
  const secretSql = async sql => (++n === 1 ? runSecretSql(SUB, sql, { env }) : { status: 1, stop: 'SIMULATED' });
  refused(await run(['--approval', approval()], { main: repairMain, t: { secretSql } }), 'step-failed');
  assert.deepEqual(snapshot(), before);
});
dropState('c03');
phase.lines = [line()];

// ═════════════════════════════════════════════════════════════════════════════
// Flow B — a local centre (no platform) killed after each step and restarted
// ═════════════════════════════════════════════════════════════════════════════
setRegister([line()]);
blank();
await test('refuse-typed-key-build-resume: a wrong key on a resumed build applies nothing, the ledger unchanged', async () => {
  let n = 0;
  const killer = { ...sub, read: sub.read, run(text) { if (++n > 60) throw new Error('KILLED'); return sub.run(text); } };
  await assert.rejects(build({ db: killer, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING }), /KILLED/);
  const r = await run(['build', '--reference', REF], { answer: 'c09' });
  refused(r, 'confirmation');
  assert.match(r.logs.join('\n'), new RegExp(`resumes after ${FILES[59].version}`), 'asked after the resumption checks');
  assert.match(r.prompts[0], new RegExp(`${FILES.length - 60} migration\\(s\\), ${FILES[60].version} to ${CEILING}`));
  assert.equal(observeDatabase(sub).ledger.length, 60, 'the ledger unchanged');
  blank();
});
await test('blank-killed: a build killed between two files resumes after the digests of a clean build stopped there', async () => {
  let n = 0;
  const killer = { ...sub, read: sub.read, run(text) { if (++n > 60) throw new Error('KILLED'); return sub.run(text); } };
  await assert.rejects(build({ db: killer, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING }), /KILLED/);
  assert.equal(observeDatabase(sub).ledger.length, 60);
  const r = await run(['build', '--reference', REF]);
  ok(r);
  assert.match(r.logs.join('\n'), new RegExp(`resumes after ${FILES[59].version}`));
  assert.match(r.logs.join('\n'), new RegExp(`${FILES.length - 60} migration\\(s\\) applied \\(60 already there\\)`));
});
await test('interruption: killed before each step\'s real run and restarted, the end state equals the uninterrupted run', async () => {
  const steps = [['open', 'N3'], ['operator', 'N4'], ['function', 'N7'], ['account', 'N9'], ['handover', 'N10'], ['proof', 'N12'], ['seal', 'N13']];
  for (const [cmd, step] of steps) {
    if (step === 'N9') addAccount('directeur');
    const before = markSteps();
    if (cmd !== 'proof') {
      const killed = await run([cmd, ...sheetArg()], { answer: () => { throw new Error('KILLED'); } }).catch(e => e.message);
      assert.equal(killed, 'KILLED', `${step} was killed at its typed key`);
      assert.deepEqual(markSteps(), before, `${step}: nothing written before the kill`);
    }
    ok(await run([cmd, ...sheetArg()]));
    if (cmd !== 'seal') { ok(await run([cmd, ...sheetArg()])); assert.equal(markSteps().filter(x => x === step).length, 1, `${step} recorded once`); }
  }
  assert.deepEqual(markSteps(), LOCAL_STEPS);
  // killed between the database's seal and the register line / state record
  setRegister([line()]); dropState('c03');
  ok(await run(['seal', ...sheetArg()]));
  assert.equal(JSON.parse(readFileSync(env.CENTRES_REGISTER, 'utf8')).centres[1].state, 'live');
  assert.equal(readState(STATE, 'c03').step, 'new:N13');
  const endB = endState();
  assert.deepEqual(endB.f, endA.f, 'the settings, lists, switches, policy, counter and vault address');
  assert.deepEqual(endB.ledger, endA.ledger); assert.deepEqual(endB.digests, endA.digests); assert.deepEqual(endB.jobs, endA.jobs); assert.deepEqual(endB.mark, endA.mark);
});
dropState('c03');
await test('refuse-platform-local: on a local stack N5 and N6 do not exist', async () => {
  refused(await run(['platform', ...sheetArg()]), 'platform-local');
  refused(await run(['email', ...sheetArg()]), 'platform-local');
});
await test('refuse-hosting-local: on a local stack N8 and N11 do not exist', async () => {
  refused(await run(['hosting', ...sheetArg()]), 'hosting-local');
  refused(await run(['address', ...sheetArg()]), 'hosting-local');
});

// ═════════════════════════════════════════════════════════════════════════════
// Flow C — a centre in setup behind the fleet catches up (review note 1)
// ═════════════════════════════════════════════════════════════════════════════
setRegister([line()]);
await built();
ok(await run(['open', ...sheetArg()]));
ok(await run(['operator', ...sheetArg()]));
phase.fleet = NEXT;
setFleet(NEXT);
await test('catch-up-behind-refusal: while behind, every later step refuses « not at the fleet\'s ceiling »', async () => {
  refused(await run(['function', ...sheetArg()], C), 'not-at-ceiling');
});
await test('catch-up-wrong-expect: a wrapper generated for live centres is refused', async () => {
  const wl = writeWrapper(join(PRIV, 'wrapper-live'), 'live');
  refused(await run(['catch-up', '--approval', catchUpApproval('c03', join(PRIV, 'wrapper-live'), wl)], C), 'approval-wrapper');
});
await test('catch-up-other-key: refused on a stack in setup with another key', async () => {
  setRegister([line({ key: 'c09' })]);
  refused(await run(['catch-up', '--approval', catchUpApproval('c09')], { ...C, key: 'c09' }), 'mark-other-key');
  setRegister([line()]);
});
await test('repair-refused-setup: centres repair refuses a stack in setup', async () => {
  refused(await run(['--approval', approval()], { main: repairMain, ...C }), 'register-state');
  setRegister([line({ state: 'live' })]);
  writeState(STATE, { ...homeRecord(NEXT), centre: 'c03' });
  try { refused(await run(['--approval', approval()], { main: repairMain, ...C }), 'mark-state'); } finally { dropState('c03'); }
  setRegister([line()]);
});
await test('catch-up-setup-behind: the wrapper with setup expected applies, then the digests equal a clean build', async () => {
  const r = await run(['catch-up', '--approval', catchUpApproval()], C);
  ok(r);
  const o = observeDatabase(sub);
  assert.equal(o.ceiling, NEXT);
  assert.equal(markOf().state, 'setup');
  ok(await run(['function', ...sheetArg()], C)); // the set-up continues
});
await test('catch-up-at-ceiling: refused on a stack already at the ceiling', async () => {
  refused(await run(['catch-up', '--approval', catchUpApproval()], C), 'catch-up-at-ceiling');
});
phase.fleet = undefined;
setFleet();

// ═════════════════════════════════════════════════════════════════════════════
// Flow D — the build's and the catch-up's own refusals, and a step that fails after its dry run
// ═════════════════════════════════════════════════════════════════════════════
setRegister([line()]);
const altered = d => { const c = structuredClone(d); (c.digests || c).functions.md5 = '0'.repeat(32); return c; };
const CEILING_DIGESTS = refAt(CEILING);
blank();
{
  let n = 0;
  const killer = { ...sub, read: sub.read, run(text) { if (++n > 5) throw new Error('KILLED'); return sub.run(text); } };
  await assert.rejects(build({ db: killer, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING }), /KILLED/);
}
await test('blank-resume-digests: a stopped build whose digests differ from a clean build stopped there is not resumed', async () => {
  await refusedBy(() => build({ db: sub, files: FILES, ...QUIET, referenceAt: () => CEILING_DIGESTS, ceiling: CEILING }), 'blank-resume-digests');
  assert.equal(observeDatabase(sub).ledger.length, 5, 'nothing applied');
});
await test('build-file: a migration that does not apply stops the build; its file leaves no ledger row', async () => {
  blank();
  const files = FILES.map((f, i) => (i === 5 ? { ...f, text: `${f.text}\nselect 1 / 0;\n` } : f));
  await refusedBy(() => build({ db: sub, files, ...QUIET, referenceAt: () => CEILING_DIGESTS, ceiling: CEILING }), 'build-file');
  assert.equal(observeDatabase(sub).ledger.length, 5);
});
await test('build-ledger: a ledger that does not equal the repository after the build is refused', async () => {
  blank();
  const last = FILES.at(-1);
  const files = [...FILES.slice(0, -1), { ...last, row: last.row.replace(/[0-9a-f]{32}$/, '0'.repeat(32)) }];
  await refusedBy(() => build({ db: sub, files, ...QUIET, referenceAt: () => CEILING_DIGESTS, ceiling: CEILING }), 'build-ledger');
});
await test('build-digests: digests that differ from the clean build at the ceiling are refused (stop condition 2)', async () => {
  await refusedBy(() => build({ db: sub, files: FILES, ...QUIET, referenceAt: () => altered(CEILING_DIGESTS), ceiling: CEILING }), 'build-digests');
});
await test('build-ceiling: a ceiling the repository does not hold, and a chain without the mark\'s migration, are refused', async () => {
  await refusedBy(() => build({ db: sub, files: FILES, ...QUIET, referenceAt: refAt, ceiling: '999999' }), 'ceiling');
  await refusedBy(() => build({ db: sub, files: FILES.filter(f => f.name !== 'centre_deployment_mark'), ...QUIET, referenceAt: refAt, ceiling: CEILING }), 'mark-migration-missing');
});
ok(await run(['open', ...sheetArg()]));
ok(await run(['operator', ...sheetArg()]));
await test('refuse-step-failed: a real run failing after its dry run is reported and records nothing', async () => {
  let n = 0;
  const secretSql = async sql => (++n === 1 ? runSecretSql(SUB, sql, { env }) : { status: 1, stop: 'SIMULATED' });
  refused(await run(['function', ...sheetArg()], { t: { secretSql } }), 'step-failed');
  assert.deepEqual(markSteps(), ['N3', 'N4']);
});
await test('catch-up-ceiling: a wrapper to another ceiling than the fleet\'s is refused', async () => {
  // A checkout two releases ahead: the fleet is at the second, the approval brings a centre to the first.
  const two = join(PRIV, 'migrations-two'); mkdirSync(two, { mode: 0o700 });
  for (const f of readdirSync(FAKE_DIR)) copyFileSync(join(FAKE_DIR, f), join(two, f));
  const AFTER = String(Number(NEXT) + 1);
  writeFileSync(join(two, `${AFTER}_centres_catch_up_probe_two.sql`), 'create table public.centres_catch_up_probe_two (id integer primary key);\n');
  setFleet(AFTER);
  refused(await run(['catch-up', '--approval', catchUpApproval()], { opts: { migrationsDir: two } }), 'catch-up-ceiling');
});
phase.fleet = NEXT;
setFleet(NEXT);
await test('catch-up-pre: a centre that is not the clean build at the previous ceiling is not caught up', async () => {
  owner('create function public.centres_drift() returns integer language sql as $f$ select 1 $f$;');
  try { refused(await run(['catch-up', '--approval', catchUpApproval()], C), 'catch-up-pre'); }
  finally { owner('drop function public.centres_drift();'); }
  assert.equal(observeDatabase(sub).ceiling, CEILING);
});
await test('catch-up-step-failed: an apply failing after its dry run is reported, the ledger unchanged', async () => {
  let n = 0;
  const db = { ...sub, read: sub.read, run(text) { if (++n === 2) return { status: 1, stdout: '', stderr: 'ERROR:  SIMULATED' }; return sub.run(text); } };
  refused(await run(['catch-up', '--approval', catchUpApproval()], { ...C, t: { db } }), 'step-failed');
  assert.equal(observeDatabase(sub).ceiling, CEILING);
});
await test('catch-up approval refusals: not JSON, wrong form, another migration file, clean builds at the wrong ceilings', async () => {
  refused(await run(['catch-up', '--approval', writePrivate(join(PRIV, 'bad.json'), '{ not json')], C), 'approval-form');
  refused(await run(['catch-up', '--approval', writePrivate(join(PRIV, 'form.json'), { version: 1, kind: 'catch-up' })], C), 'approval-form');
  const good = JSON.parse(readFileSync(catchUpApproval(), 'utf8'));
  refused(await run(['catch-up', '--approval', writePrivate(join(PRIV, 'md5.json'), { ...good, migration_md5: '0'.repeat(32) })], C), 'approval-migration');
  refused(await run(['catch-up', '--approval', writePrivate(join(PRIV, 'swap.json'), { ...good, reference: { pre: good.reference.post, post: good.reference.pre } })], C), 'approval-reference');
  refused(await run(['catch-up'], C), 'usage');
});
await test('catch-up-post: a centre that is not the clean build after the apply is reported', async () => {
  const good = JSON.parse(readFileSync(catchUpApproval(), 'utf8'));
  const badPost = writePrivate(join(PRIV, 'post-bad.json'), altered(post));
  refused(await run(['catch-up', '--approval', writePrivate(join(PRIV, 'post.json.approval'), { ...good, reference: { pre: good.reference.pre, post: badPost } })], C), 'catch-up-post');
});
phase.fleet = undefined;
setFleet();

// ── Pure: refusals that need no stack ─────────────────────────────────────────
await test('refuse-usage: unknown command, unknown or incomplete option, a centre that is not a key; repair alike', async () => {
  refused(await run(['nonsense']), 'usage');
  refused(await run(['check', '--bogus', 'x']), 'usage');
  refused(await run(['check', '--sheet']), 'usage');
  refused(await run(['check'], { key: 'Not-A-Key' }), 'usage');
  refused(await run(['--bogus', 'x'], { main: repairMain }), 'usage');
  refused(await run([], { main: repairMain }), 'usage');
  refused(await run(['--approval', writePrivate(join(PRIV, 'repair-bad.json'), '{ not json')], { main: repairMain }), 'approval-form');
  refused(await run(['--approval', writePrivate(join(PRIV, 'repair-form.json'), { version: 1, kind: 'repair' })], { main: repairMain }), 'approval-form');
});
await test('refuse-commit: a script not run from a commit is refused', async () => {
  refused(await run(['check'], { opts: { commit: 'not-a-commit' } }), 'commit');
});
await test('refuse-check: a missing extension or a missing vault is refused at N1', async () => {
  const fake = (ext, vault) => ({ read: q => (q.includes('pg_available_extensions') ? ext : q.includes("to_regnamespace('vault')") ? vault : 'f'), run() { throw new Error('no write at N1'); } });
  refused(await run(['check'], { t: { db: fake('4', 't') } }), 'check-extensions');
  refused(await run(['check'], { t: { db: fake('5', 'f') } }), 'check-vault');
});
await test('refuse-reference: the build without a clean build, a clean build that is not local, or one that cannot be brought to the version', async () => {
  refused(await run(['build']), 'reference-missing');
  await refusedBy(() => referenceDigests('exampleclientcaaaaaa', CEILING, { env, databaseTransport }), 'reference-not-local');
  let calls = 0;
  const stub = () => ({ read: q => (q.includes('to_regclass') ? 't' : (calls++ === 0 ? CEILING : '001')), run() { throw new Error('no write'); } });
  await refusedBy(() => referenceDigests(REF, CEILING, { env, databaseTransport: stub }), 'reference-ledger');
});
await test('refuse-mark-unreadable: a mark whose steps are not a list is refused', async () => {
  await refusedBy(() => readMark({ read: q => (q.includes('to_regclass') ? 't' : JSON.stringify({ centre_key: 'c03', state: 'setup', steps: 'N3' })) }), 'mark-unreadable');
});
await test('refuse-fleet: no live centre, or live centres at two ceilings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'centres-fleet-')); chmodSync(dir, 0o700);
  try {
    await refusedBy(() => fleetCeiling({ version: 1, centres: [line()] }, dir), 'fleet-empty');
    writeState(dir, homeRecord());
    writeState(dir, { ...homeRecord(String(Number(CEILING) - 1).padStart(3, '0')), centre: 'c09' });
    await refusedBy(() => fleetCeiling({ version: 1, centres: [HOME, line({ key: 'c09', state: 'live', supabase_ref: 'local:ncsother' })] }, dir), 'fleet-ceiling-split');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
await test('refuse-register-kind-and-url: a line of another kind; an Auth site address missing or with a path', async () => {
  await refusedBy(() => newCentre({ version: 1, centres: [{ ...line(), kind: 'partner' }] }, 'c03'), 'register-kind');
  const remote = { ...line(), supabase_ref: 'exampleclientcaaaaaa' };
  await refusedBy(() => siteUrl({ ...remote, url: null }), 'register-url');
  await refusedBy(() => siteUrl({ ...remote, url: 'https://c03.example.invalid/chemin' }), 'register-url');
});
await test('refuse-sql-forms: step records, the vault file, the handshake and a file ending refuse malformed values', async () => {
  const at = '2027-02-01T10:00:00.000Z';
  await refusedBy(() => stepRecord('X1', { at, commit: COMMIT }), 'step-form');
  await refusedBy(() => stepRecord('N3', { at: 'now', commit: COMMIT }), 'step-form');
  await refusedBy(() => stepRecord('N3', { at, commit: 'abc' }), 'step-form');
  const v = { key: 'c03', state: 'setup', ceiling: CEILING, dry: true, reference };
  await refusedBy(() => vaultFile({ ...v, url: 'not an address', token: 'a'.repeat(64) }), 'vault-form');
  await refusedBy(() => vaultFile({ ...v, url: localFunctionUrl(SUBJECT, reference), token: 'short' }), 'vault-form');
  await refusedBy(() => handshake({ key: 'C03!', state: 'setup', ceiling: CEILING }), 'centre-key-form');
  await refusedBy(() => handshake({ key: 'c03', state: 'planned', ceiling: CEILING }), 'usage');
  await refusedBy(() => handshake({ key: 'c03', state: 'setup', ceiling: 'latest' }), 'usage');
  await refusedBy(() => ending(true, 'N4', 'C03!'), 'centre-key-form');
});
await test('refuse-sheet-forms: form, duplicates, system lines, default programme, current term, hours, logo', async () => {
  const bad = (name, change) => () => loadSheet(sheetFile(name, change), { centre: line() });
  const notJson = join(SHEETS, 'not-json'); mkdirSync(notJson, { mode: 0o700 }); writePrivate(join(notJson, 'sheet.json'), '{ not json');
  await refusedBy(() => loadSheet(join(notJson, 'sheet.json'), { centre: line() }), 'sheet-form');
  await refusedBy(bad('no-key', x => { delete x.centre_key; return x; }), 'sheet-form');
  await refusedBy(bad('logo-name', x => { x.logo.file = '../logo.jpg'; return x; }), 'sheet-form');
  await refusedBy(bad('ages', x => { x.age_bands[0].min_age = 30; return x; }), 'sheet-form');
  await refusedBy(bad('extra', x => { x.unexpected = true; return x; }), 'sheet-form');
  await refusedBy(bad('dup-term', x => { x.terms = ['Trimestre 1', 'trimestre 1']; return x; }), 'sheet-duplicate');
  await refusedBy(bad('dup-module', x => { x.modules = ['messages', 'messages']; return x; }), 'sheet-duplicate');
  await refusedBy(bad('system', x => { x.programmes[2].label = 'Other'; return x; }), 'sheet-system-line');
  await refusedBy(bad('default-missing', x => { x.default_programme = 'Inconnu'; return x; }), 'sheet-default');
  await refusedBy(bad('default-closed', x => { x.programmes[0].enrollable = false; return x; }), 'sheet-default');
  await refusedBy(bad('term', x => { x.current_term = 'Trimestre 9'; return x; }), 'sheet-current-term');
  await refusedBy(bad('hours-order', x => { x.opening_hours['2'] = [['18:00', '09:00']]; return x; }), 'sheet-hours');
  await refusedBy(bad('hours-none', x => { for (const d of Object.keys(x.opening_hours)) x.opening_hours[d] = []; return x; }), 'sheet-hours');
  await refusedBy(bad('logo-sha', x => { x.logo.sha256 = '0'.repeat(64); return x; }), 'sheet-logo');
  await refusedBy(bad('logo-missing', x => { x.logo.file = 'absent.jpg'; return x; }), 'private-path-absent');
  const png = join(SHEETS, 'logo-type'); mkdirSync(png, { mode: 0o700 });
  copyFileSync(LOGO, join(png, 'logo.jpg')); chmodSync(join(png, 'logo.jpg'), 0o600);
  writePrivate(join(png, 'sheet.json'), { ...structuredClone(EXAMPLE), logo: { ...EXAMPLE.logo, mime: 'image/png' } });
  await refusedBy(() => loadSheet(join(png, 'sheet.json'), { centre: line() }), 'sheet-logo');
});
await test('refuse-platform-transport: no token, unreachable, an error status, unreadable answers, a local name', async () => {
  const REMOTE = 'exampleclientcaaaaaa';
  await refusedBy(() => runSecretSql(REMOTE, 'select 1;', { env: {} }), 'token-missing');
  const tokenEnv = { SUPABASE_ACCESS_TOKEN: 'example-token' };
  await refusedBy(() => runSecretSql(REMOTE, 'select 1;', { env: tokenEnv, fetchImpl: async () => { throw new Error('down'); } }), 'platform-unreachable');
  const answer = (status, body) => async () => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
  await refusedBy(() => newPlatformTransport(REMOTE, { env: tokenEnv, fetchImpl: async () => { throw new Error('down'); } }).listProjects(), 'platform-unreachable');
  await refusedBy(() => newPlatformTransport(REMOTE, { env: tokenEnv, fetchImpl: answer(500, {}) }).listProjects(), 'platform-status');
  await refusedBy(() => newPlatformTransport(REMOTE, { env: tokenEnv, fetchImpl: answer(200, { not: 'a list' }) }).secretNames(), 'platform-output');
  await refusedBy(() => newPlatformTransport(REMOTE, { env: tokenEnv, fetchImpl: answer(200, { database: { host: 'db.exampleotheraaaaaaaa.example.invalid' } }) }).functionUrl(reference), 'platform-output');
  await refusedBy(() => newPlatformTransport(SUB, { env: tokenEnv }), 'platform-local');
  await refusedBy(() => platformTargetCheck({ centre: line(), state: 'setup', db: sub, platform: null, allowed: [SUB], io: { ask: async () => 'c03' }, what: 'test' }), 'platform-local');
});
await test('refuse-hosting-output-pure: a technical address that is not a host name is refused', async () => {
  const h = fakeHosting(); h.request = async () => ({ deployments: [{ url: 'c03.example.invalid/path?x' }] });
  await refusedBy(() => technicalAddress(h), 'hosting-output');
});

// ── Pure: check-hosting and the target check without a database ──────────────
await test('check-hosting-pure: the passing case lists the four checks', async () => {
  const lines = await checkHosting(fakeHosting(), line(), { reference, commit: COMMIT });
  assert.equal(lines.length, 4);
});

await test('credentials-new-and-repair: a hosted centre\'s transports need both tokens (review note 3; the guide\'s table)', async () => {
  const hosted = { key: 'c08', kind: 'client', state: 'setup', supabase_ref: 'exampleclientcaaaaaa', hosting_project: 'example-c08', url: 'https://c08.example.invalid' };
  await refusedBy(() => defaultNewTransports(hosted, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic' } }), 'token-missing');
  await refusedBy(() => defaultNewTransports(hosted, { env: { CENTRES_HOSTING_TOKEN_C08: 'synthetic' } }), 'token-missing');
  const t = defaultNewTransports(hosted, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic', CENTRES_HOSTING_TOKEN_C08: 'synthetic' } });
  assert.ok(t.platform && t.hosting, 'with both, the platform and hosting transports are built (centres repair uses the same transports)');
});
await test('business-tables-complete: every public table of the clean build is a business table or a commented exception, never both (review note 3)', async () => {
  refAt(CEILING); // the clean build at the ceiling (a resumption test may have left it earlier)
  const tables = refDb.read(`set transaction read only;
select string_agg(c.relname, ',' order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition;`).split(',');
  const business = new Set(BUSINESS_TABLES), other = new Set(Object.keys(NOT_BUSINESS_TABLES));
  assert.deepEqual(tables.filter(t => !business.has(t) && !other.has(t)), [], 'a table in neither list');
  assert.deepEqual([...business].filter(t => other.has(t)), [], 'a table in both lists');
  assert.deepEqual([...business, ...other].filter(t => !tables.includes(t)), [], 'a listed table that does not exist');
  assert.equal(business.size, BUSINESS_TABLES.length, 'no table twice');
  for (const [t, why] of Object.entries(NOT_BUSINESS_TABLES)) assert.ok(why.length > 5, `${t}: the exception says why`);
});
await test('hosting-expectations-parity: reference-settings.json and status.mjs (pull request 2) expect the same hosting', async () => {
  // status.mjs keeps its own lists (not edited here); this test fails as soon as the two differ.
  const text = readFileSync(new URL('./centres/status.mjs', import.meta.url), 'utf8');
  const list = name => { const m = new RegExp(`const ${name} = \\[([^\\]]*)\\];`).exec(text); assert.ok(m, `${name} in status.mjs`); return m[1]; };
  const strings = src => [...src.matchAll(/'([^']*)'/g)].map(m => m[1]);
  assert.deepEqual(strings(list('REQUIRED_HOSTING')), reference.hosting.required, 'the required settings');
  assert.deepEqual([...list('FORBIDDEN_HOSTING').matchAll(/\/\^([A-Z_]+)\//g)].map(m => m[1]), reference.hosting.forbidden_prefixes, 'the forbidden prefixes');
  assert.ok(text.includes(`project.productionBranch !== '${reference.hosting.production_branch}'`), 'the production branch');
  assert.ok(text.includes(`t !== '${reference.hosting.environment}'`), 'settings for Production only');
  assert.deepEqual(strings(list('CRM_SCHEDULERS')), reference.proof.crm_schedulers, 'the CRM scheduler addresses');
});

// ═════════════════════════════════════════════════════════════════════════════
// Flow E — a client on a platform that grants TRUNCATE on three storage tables (2026-12-27)
// ═════════════════════════════════════════════════════════════════════════════
// 077 then creates the three storage guards in the centre (lib/known-differences.mjs, any kind). The clean
// build here holds them only if the reference stack's own platform grants it too (GitHub Verify's image
// does, a local image of 2026-12-27 does not): either way the build, its resumption before and after 077,
// the catch-up, the proof and the seal pass, the seal's state record holds the digest as read, and a
// guard lost after it is a drift. The grants are given on the subject before the build, as such a platform
// would; the subject is reset at the end.
{
  const GRANTED = ['buckets', 'buckets_analytics', 'objects'];
  // The storage tables belong to the platform's storage role: a grant by postgres on one it may not grant
  // on is a warning, not an error, so the platform's form is given as supabase_admin and then read back.
  const subPort = String(resolveLocal(parseTarget(SUB), { env }).dbPort);
  const superuser = sql => {
    const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', subPort, '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres', PGOPTIONS: '' } });
    assert.equal(r.status, 0, r.stderr);
    return String(r.stdout).trim();
  };
  const grantStorage = () => {
    superuser(GRANTED.map(t => `grant truncate on storage.${t} to authenticated;`).join('\n'));
    assert.equal(superuser(`select count(*) from unnest(array['buckets', 'buckets_analytics', 'objects']) t where has_table_privilege('authenticated', format('storage.%I', t), 'TRUNCATE')`), '3', 'the three grants are held');
  };
  const isGuard = k => /^storage\.[a-z_]+\.receptionist_no_truncate$/.test(k);
  const guardKeys = () => observeDatabase(sub).digests.triggers.keys.filter(isGuard);
  const refHolds = pre.digests.triggers.keys.some(isGuard);
  const I077 = FILES.findIndex(f => f.version === '077');
  assert.ok(I077 > 0, 'migration 077 is in the chain');
  const killAfter = async count => {
    let n = 0;
    const killer = { ...sub, read: sub.read, run(text) { if (++n > count) throw new Error('KILLED'); return sub.run(text); } };
    await assert.rejects(build({ db: killer, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING, allowKnown: true }), /KILLED/);
    assert.equal(observeDatabase(sub).ledger.length, count);
  };
  const knownLog = r => r.logs.some(l => /^KNOWN c03: digest triggers holds the three storage TRUNCATE guards of migration 077/.test(l));
  console.log(`Flow E: the clean build ${refHolds ? 'holds' : 'does not hold'} the three storage guards (its platform's form)`);
  setRegister([line()]); dropState('c03');
  await test('granting-build-before-077: stopped before 077 (no guard on either side), resumed; from 077 the three are there, accepted on its own line', async () => {
    blank(); grantStorage();
    await killAfter(I077);
    assert.deepEqual(guardKeys(), [], 'no guard before 077');
    const r = await run(['build', '--reference', REF]);
    ok(r);
    assert.match(r.logs.join('\n'), new RegExp(`resumes after ${FILES[I077 - 1].version}`));
    assert.equal(guardKeys().length, 3, 'the three guards, created by 077');
    assert.equal(knownLog(r), !refHolds, 'the KNOWN line exactly when the clean build lacks them');
  });
  await test('granting-build-after-077: stopped after 077 with the three, resumed (the comparison at that ceiling takes the rule); two of three refused', async () => {
    blank(); grantStorage();
    await killAfter(I077 + 3);
    assert.equal(guardKeys().length, 3);
    superuser('drop trigger receptionist_no_truncate on storage.objects;');
    await refusedBy(() => build({ db: sub, files: FILES, ...QUIET, referenceAt: refAt, ceiling: CEILING, allowKnown: true }), 'blank-resume-digests');
    assert.equal(observeDatabase(sub).ledger.length, I077 + 3, 'nothing applied');
    superuser('create trigger receptionist_no_truncate before truncate on storage.objects for each statement execute function role_security.block_receptionist_truncate();');
    const r = await run(['build', '--reference', REF]);
    ok(r);
    assert.match(r.logs.join('\n'), new RegExp(`resumes after ${FILES[I077 + 2].version}`));
    assert.equal(knownLog(r), !refHolds);
    assert.equal(guardKeys().length, 3);
  });
  await test('granting-catch-up: open, operator, the catch-up to the synthetic release with the three kept, the set-up continues', async () => {
    ok(await run(['open', ...sheetArg()]));
    ok(await run(['operator', ...sheetArg()]));
    phase.fleet = NEXT;
    setFleet(NEXT);
    const cu = await run(['catch-up', '--approval', catchUpApproval()], C);
    ok(cu);
    assert.equal(knownLog(cu), !refHolds, 'the catch-up names the known difference when it is one');
    assert.equal(observeDatabase(sub).ceiling, NEXT);
    assert.equal(guardKeys().length, 3, 'kept by the catch-up');
    ok(await run(['function', ...sheetArg()], C));
  });
  phase.fleet = undefined;
  setFleet();
  // The proof compares the ledger with the repository file by file: it runs on a centre at the repository's
  // own ceiling, built again on the granting platform.
  await test('granting-proof-seal: built again, the steps, the proof and the seal; the record holds the three; a guard disabled after it is a drift', async () => {
    blank(); grantStorage();
    ok(await run(['build', '--reference', REF]));
    assert.equal(guardKeys().length, 3);
    for (const cmd of ['open', 'operator', 'function']) ok(await run([cmd, ...sheetArg()]));
    addAccount('directeur');
    for (const cmd of ['account', 'handover']) ok(await run([cmd, ...sheetArg()]));
    const proof = await run(['proof', ...sheetArg()]);
    ok(proof);
    assert.equal(proof.logs.some(l => /nine digests equal a clean build at \d+, apart from the known difference: digest triggers holds the three storage TRUNCATE guards/.test(l)), !refHolds, proof.logs.join(' / '));
    ok(await run(['seal', ...sheetArg()]));
    assert.deepEqual(markSteps(), LOCAL_STEPS);
    const record = readState(STATE, 'c03');
    assert.equal(record.step, 'new:N13');
    const read = observeDatabase(sub).digests.triggers;
    assert.deepEqual([record.digests.triggers.count, record.digests.triggers.md5], [read.count, read.md5], 'the state record holds the digest as read');
    assert.equal(record.digests.triggers.count, pre.digests.triggers.count + (refHolds ? 0 : 3), 'with the three');
    const centre = { ...line(), state: 'live' };
    const r0 = await checkCentre(centre, { db: sub, reference: pre, expectedCeiling: CEILING, state: record });
    assert.deepEqual(r0.drift, [], r0.drift.join(' / '));
    assert.equal(r0.known.length, refHolds ? 0 : 1);
    superuser('alter table storage.objects disable trigger receptionist_no_truncate;');
    try {
      const r1 = await checkCentre(centre, { db: sub, reference: pre, expectedCeiling: CEILING, state: record });
      assert.ok(r1.drift.includes('digest triggers differs from the state record'), r1.drift.join(' / '));
      assert.ok(r1.drift.some(d => /^authenticated holds TRUNCATE on storage\.objects and no enabled receptionist_no_truncate trigger guards it/.test(d)), r1.drift.join(' / '));
    } finally { superuser('alter table storage.objects enable trigger receptionist_no_truncate;'); }
  });
  dropState('c03');
  setRegister([line()]);
  blank();
}

// ── Summary ───────────────────────────────────────────────────────────────────
rmSync(PRIV, { recursive: true, force: true });
if (START) {
  // The secrets test on the same two stacks, before they are removed.
  const r = spawnSync(process.execPath, [new URL('./test-centres-secrets.mjs', import.meta.url).pathname], { encoding: 'utf8', env: process.env, timeout: 900000 });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  results.push(['test-centres-secrets on the same stacks', r.status === 0]);
}
const failed = results.filter(([, passed]) => !passed);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
