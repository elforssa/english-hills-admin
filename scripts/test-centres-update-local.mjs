// LOCAL test of `centres update` and `centres status` on three private stacks (plan NCS-r3, pull request
// 2, acceptance line 2 and « Tests » of the plan). Synthetic data only; no hosted project, no network: the
// platform and hosting parts are recorded fakes.
//
// It needs three database-only stacks of this session, each in its own folder whose supabase/config.toml
// carries its own project_id and ports (WORKFLOWS « Local stack guard »). Either the caller gives them:
//   export CENTRES_TEST_ROOTS=<folder a>:<folder b>:<folder c>
//   export HILLS_LOCAL_STACK=<project_id a>,<project_id b>,<project_id c>
//   node scripts/test-centres-update-local.mjs
// or the test starts them itself (as Verify does) and stops and removes them at the end:
//   CENTRES_TEST_START_STACKS=ncsci HILLS_LOCAL_STACK=ncscia,ncscib,ncscic node scripts/test-centres-update-local.mjs
// The test RESETS these three databases several times, through the local stack guard (resetLocalDatabase).
// It refuses the checkout's own stack.
//
// The tools run from a scratch copy of the repository (scripts/centres, the stack guard, the migrations)
// to which a synthetic next migration is added (151 while the repository's ceiling is 150); the real
// repository is not changed. The ceiling's ledger row on each stack is rewritten to the form a wrapper
// writes (`statements = array[<file text>]`), the form Production has after gate G1 of pull request 1.
//
//   L1  digests: two stacks built from the same ceiling are equal; a hand-made change differs (one digest)
//   L2  the clean builds before and after the next migration and the wrapper pair; the rehearsal (U3) and
//       its refusals
//   L3  without state records: drift said plainly, never a pass; baselines; the approval, register, backup
//       and private-folder refusals (nothing changed anywhere)
//   L4  a centre changed by hand: reported as drift by status and by update, the run refused
//   L5  the second centre fails its pre-check: nothing is changed anywhere
//   L6  the second centre fails at the apply: the first stays upgraded, the second is unchanged, the third
//       untouched, the script says so and stops
//   L7  a clean run, verify (U7), status after; a second apply is refused (U0 and the ledger guard)
//   L8  platform-target-u9: no platform request when the mark, the register line or the token's reach does
//       not match; the typed key; a failure at the second centre is reported
//   L9  status with recorded hosting and web answers: the client rules, the token's reach, no value kept
//   L12 a client holding the three storage TRUNCATE guards (lib/known-differences.mjs, any kind): baseline,
//       status, U0, a guard lost during the run, a stopped apply completed, U7 and status; a later drift
//   L13 the real release 151 (plan CRF-r2) on centres at 150, with the tools of this checkout: U0 passes on
//       home (programmes offered, register « online ») and on centres without the add-on (retired); stops,
//       nothing written, on a live centre whose programmes disagree with its register line, either way; a
//       centre in set-up with its programmes offered is not reported; rehearsal, apply: the « online » row
//       is on at home, off where the programmes are retired; U7 and status; at 151 a row whose `available`
//       differs from the register line is a drift
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertLocalStack, readStackConfig, resetLocalDatabase } from './lib/local-stack.mjs';

const REPO = resolve('.');
const md5 = t => createHash('md5').update(t).digest('hex');
const sha256 = t => createHash('sha256').update(t).digest('hex');

// ── The three stacks ──────────────────────────────────────────────────────────
// Either given (CENTRES_TEST_ROOTS), or started here (CENTRES_TEST_START_STACKS=<prefix>): three
// database-only stacks <prefix>a, <prefix>b, <prefix>c, each in a scratch folder with a copy of
// supabase/config.toml whose project_id and every port are its own (253xx, 254xx, 255xx: below Linux's
// ephemeral range), stopped and removed at the end.
const START = process.env.CENTRES_TEST_START_STACKS || '';
const started = [];
let stackBase = null;
function stopStarted() {
  if (!started.length) return;
  const ids3 = started.map(dir => basename(dir));
  for (const dir of started.splice(0)) {
    const r = spawnSync('supabase', ['stop', '--no-backup', '--workdir', dir], { cwd: dir, stdio: 'ignore', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } });
    console.log(`stack ${basename(dir)}: supabase stop --no-backup ${r.status === 0 ? 'done' : `FAILED (${r.status})`}`);
  }
  if (stackBase) rmSync(stackBase, { recursive: true, force: true });
  stackBase = null;
  // Nothing of the three stacks is left: no container, no volume.
  const names = args => String(spawnSync('docker', args, { encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean);
  const left = [...names(['ps', '-a', '--format', '{{.Names}}']), ...names(['volume', 'ls', '--format', '{{.Name}}'])].filter(n => ids3.some(id => n.endsWith(`_${id}`)));
  if (left.length) { console.error(`FAIL the started stacks left ${left.length} container(s) or volume(s): ${left.join(', ')}`); process.exitCode = 1; }
  else console.log(`stacks ${ids3.join(', ')} removed: no container or volume of theirs is left`);
}
let roots;
if (START) {
  if (process.env.CENTRES_TEST_ROOTS) { console.error('test-centres-update-local: give CENTRES_TEST_ROOTS or CENTRES_TEST_START_STACKS, not both'); process.exit(2); }
  if (!/^[a-z][a-z0-9]{1,10}$/.test(START)) { console.error('test-centres-update-local: CENTRES_TEST_START_STACKS is a short lower-case prefix'); process.exit(2); }
  const config = readFileSync(join(REPO, 'supabase/config.toml'), 'utf8');
  stackBase = mkdtempSync(join(tmpdir(), 'centres-stacks-'));
  roots = ['a', 'b', 'c'].map((suffix, i) => {
    const dir = join(stackBase, `${START}${suffix}`);
    mkdirSync(join(dir, 'supabase', 'migrations'), { recursive: true });
    const hundreds = String(253 + i);
    const text = config.replace(/^project_id = ".*"$/m, `project_id = "${START}${suffix}"`)
      .replace(/\b5432(\d)\b/g, `${hundreds}2$1`).replace(/^inspector_port = \d+$/m, `inspector_port = ${hundreds}30`);
    assert.ok(!/\b5432\d\b/.test(text), 'every port of the copy is its own');
    writeFileSync(join(dir, 'supabase', 'config.toml'), text);
    cpSync(join(REPO, 'supabase/templates'), join(dir, 'supabase/templates'), { recursive: true }); // the config names them
    for (const f of readdirSync(join(REPO, 'supabase/migrations')).filter(f => f.endsWith('.sql'))) cpSync(join(REPO, 'supabase/migrations', f), join(dir, 'supabase/migrations', f));
    return dir;
  });
  process.on('exit', stopStarted);
  for (const dir of roots) {
    started.push(dir);
    const r = spawnSync('supabase', ['db', 'start', '--workdir', dir], { cwd: dir, encoding: 'utf8', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' }, timeout: 900000 });
    if (r.status !== 0) { console.error(`test-centres-update-local: db start in ${dir} failed: ${String(r.stderr).slice(-600)}`); process.exit(1); }
  }
} else {
  roots = (process.env.CENTRES_TEST_ROOTS || '').split(delimiter).filter(Boolean).map(p => resolve(p));
}
if (roots.length !== 3) {
  console.error('test-centres-update-local: set CENTRES_TEST_ROOTS to the folders of three private stacks, or CENTRES_TEST_START_STACKS (see the head of this file)');
  process.exit(2);
}
const ids = roots.map(r => readStackConfig(r).projectId);
const own = (() => { try { return readStackConfig(REPO).projectId; } catch { return null; } })();
assert.equal(new Set(ids).size, 3, 'three different stacks');
assert.ok(!ids.includes(own), 'the checkout\'s own stack is never one of the test stacks');
assert.deepEqual((process.env.HILLS_LOCAL_STACK || '').split(',').map(s => s.trim()).filter(Boolean).sort(), [...ids].sort(), 'HILLS_LOCAL_STACK names exactly the three stacks');
const ports = roots.map((root, i) => assertLocalStack({ root, env: { ...process.env, HILLS_LOCAL_STACK: ids[i], HILLS_LOCAL_STACK_VERIFIED: '' } }).dbPort);
const A = 0, B = 1, C = 2;
const KEYS = ['demo', 'home', 'c01'];

const pgEnv = { ...process.env, PGPASSWORD: 'postgres', PGOPTIONS: '' };
function psql(i, input, { ok = true } = {}) {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', String(ports[i]), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input, encoding: 'utf8', env: pgEnv, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql on stack ${i} failed: ${r.stderr}`);
  return ok ? r.stdout.trim() : r;
}

// Each reset goes through the local stack guard (resetLocalDatabase checks the stack, then runs
// « db reset --local » in that stack's own folder).
function resetOne(i) {
  resetLocalDatabase(['--no-seed'], { root: roots[i], stdio: 'pipe', env: { ...process.env, HILLS_LOCAL_STACK: ids[i], HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' } });
}
// The repository's ceiling (150 or later: the mark exists from 150) and the synthetic next migration.
const LAST = readdirSync(join(REPO, 'supabase/migrations')).filter(f => /^\d{3,14}_[a-z0-9_]+\.sql$/.test(f)).sort().at(-1);
const CEIL = /^(\d+)_/.exec(LAST)[1];
assert.ok(Number(CEIL) >= 150, 'the mark (migration 150) is in the repository');
const NEXT = String(Number(CEIL) + 1).padStart(CEIL.length, '0');
const FILE_LAST = readFileSync(join(REPO, 'supabase/migrations', LAST), 'utf8');
assert.ok(!FILE_LAST.includes('$centres_fixture$'));
async function freshStacks(list, keys = {}) {
  for (const i of list) resetOne(i);
  for (const i of list) {
    assert.equal(psql(i, 'select max(version) from supabase_migrations.schema_migrations'), CEIL, `the reset stack is at ${CEIL}`);
    psql(i, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE_LAST}$centres_fixture$] where version = '${CEIL}';`);
    if (keys[i]) psql(i, `update centre_security.deployment set centre_key = '${keys[i]}';`);
    // Plan CRF-r2: a centre without the add-on has its two online programmes retired (and, from 151, its
    // « online » switch off), as N4 leaves a real one. Only home's register line says « online ».
    if (i !== B) withoutAddOn(i);
  }
}
function withoutAddOn(i) {
  psql(i, `update public.programmes set active = false where system_line = 'online';
    do $centres_fixture$ begin
      if to_regclass('public.center_modules') is not null then
        update public.center_modules set available = false, enabled = false where module_key = 'online';
      end if;
    end $centres_fixture$;`);
}

// ── The scratch copy of the repository, with a synthetic next migration ───────
const WORK = mkdtempSync(join(tmpdir(), 'centres-update-'));
chmodSync(WORK, 0o700);
const MINI = join(WORK, 'repo');
cpSync(join(REPO, 'scripts/centres'), join(MINI, 'scripts/centres'), { recursive: true });
mkdirSync(join(MINI, 'scripts/lib'), { recursive: true });
cpSync(join(REPO, 'scripts/lib/local-stack.mjs'), join(MINI, 'scripts/lib/local-stack.mjs'));
mkdirSync(join(MINI, 'supabase/migrations'), { recursive: true });
cpSync(join(REPO, 'supabase/functions/sendReceiptEmail'), join(MINI, 'supabase/functions/sendReceiptEmail'), { recursive: true });
for (const f of readdirSync(join(REPO, 'supabase/migrations')).filter(f => f.endsWith('.sql'))) cpSync(join(REPO, 'supabase/migrations', f), join(MINI, 'supabase/migrations', f));
const RELEASE = `${NEXT}_centres_update_probe`;
const MNEXT = join(MINI, 'supabase/migrations', `${RELEASE}.sql`);
writeFileSync(MNEXT, `-- Synthetic migration for the local test of centres update (never in the repository).
begin;
create table public.centres_update_probe (id bigint generated always as identity primary key, label text not null);
alter table public.centres_update_probe enable row level security;
revoke all on table public.centres_update_probe from anon, authenticated;
create function public.centres_update_probe_count() returns bigint language sql stable set search_path = ''
as $probe$ select count(*) from public.centres_update_probe $probe$;
revoke all on function public.centres_update_probe_count() from public, anon, authenticated;
-- The data condition of this release: no settings row may hold the key below.
alter table public.app_config add constraint centres_update_probe_marker check (key <> 'centres-probe-marker');
commit;
`);
const FILE_NEXT = readFileSync(MNEXT, 'utf8');
const git = args => execFileSync('git', ['-c', 'user.name=centres-test', '-c', 'user.email=centres-test', '-c', 'commit.gpgsign=false', ...args], { cwd: MINI, stdio: 'pipe' });
git(['init', '-q']); git(['add', '.']); git(['commit', '-q', '-m', 'scratch copy']);

const tool = p => import(pathToFileURL(join(MINI, 'scripts/centres', p)).href);
const U = await tool('update.mjs'), S = await tool('status.mjs'), W = await tool('make-wrapper.mjs');
const T = await tool('lib/transport.mjs'), TG = await tool('lib/target.mjs'), ST = await tool('lib/state.mjs');

// ── The private folder ────────────────────────────────────────────────────────
const PRIVATE = join(WORK, 'private');
mkdirSync(PRIVATE, { mode: 0o700 });
const STATE = join(PRIVATE, 'state');
mkdirSync(STATE, { mode: 0o700 });
const priv = (name, value) => {
  const file = join(PRIVATE, name);
  writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return file;
};
const ref = i => `local:${ids[i]}`;
const line = (key, i, kind) => ({ key, kind, state: 'live', supabase_ref: ref(i), hosting_project: null, url: null, online: key === 'home', created: '2026-12-24' });
const REG0 = priv('register0.json', { version: 1, centres: [line('demo', A, 'demo'), line('home', B, 'home')] });
const REG1 = priv('register1.json', { version: 1, centres: [line('demo', A, 'demo'), line('home', B, 'home'), line('c01', C, 'client')] });
const baseEnv = { ...process.env, HILLS_LOCAL_STACK: ids.join(','), CENTRES_LOCAL_ROOTS: roots.join(delimiter), CENTRES_STATE_DIR: STATE };
delete baseEnv.SUPABASE_ACCESS_TOKEN;
const envWith = register => ({ ...baseEnv, CENTRES_REGISTER: register });

const SECRET = 'SECRET-MARKER-c7f1';
const allOutput = [];
function recIo(answer = q => /on ([a-z0-9]+): $/.exec(q)?.[1] ?? '') {
  const lines = [];
  const io = { lines, log: (...a) => { lines.push(a.join(' ')); allOutput.push(a.join(' ')); }, ask: async q => { lines.push(q.trim()); return answer(q); } };
  io.text = () => lines.join('\n');
  return io;
}
async function refused(fn, code, what) {
  try { await fn(); } catch (error) {
    if (error?.code === code) return error.message;
    throw new Error(`${what}: expected refusal ${code}, got ${error?.code || ''} ${error?.message}`);
  }
  throw new Error(`${what}: expected refusal ${code}, the call succeeded`);
}
const status = (argv, register = REG1, io = recIo(), extra = {}) => S.main(argv, { env: envWith(register), io, ...extra }).then(code => ({ code, io }));
const update = (argv, register = REG1, io = recIo(), extra = {}) => U.main(argv, { env: envWith(register), io, ...extra }).then(code => ({ code, io }));
const db = i => T.databaseTransport(ref(i), { env: baseEnv });
const observe = i => S.observeDatabase(db(i));
const same = (o, refd) => o.ceiling === refd.ceiling && S.digestDifferences(o.digests, refd.digests).length === 0;
function where(i, refd, label) {
  const o = observe(i);
  assert.ok(same(o, refd), `${label}: stack ${KEYS[i]} is the clean build at ${refd.ceiling}`);
  return o;
}

const passed = [];
const pass = msg => { passed.push(msg); console.log(`PASS ${msg}`); };

try {
  // ── L1 digests ──────────────────────────────────────────────────────────────
  await freshStacks([A, B, C]);
  const dA = S.readDigests(db(A)), dC = S.readDigests(db(C));
  for (const n of ST.DIGEST_NAMES) assert.deepEqual([dA[n].count, dA[n].md5], [dC[n].count, dC[n].md5], `digest ${n}: two stacks from the same ceiling are equal`);
  psql(A, 'create function public.centres_hand_made() returns int language sql as $f$ select 1 $f$;');
  const dA2 = S.readDigests(db(A));
  assert.deepEqual(ST.DIGEST_NAMES.filter(n => dA2[n].md5 !== dC[n].md5), ['functions'], 'a hand-made function changes the functions digest only');
  assert.match(S.digestDifferences(dA2, dC).join(), /^digest functions differs from the clean build: \d+ vs \d+; 1 added \([^)]*centres_hand_made[^)]*\)?\), 0 removed/, 'the difference names the object');
  psql(A, 'drop function public.centres_hand_made();');
  assert.deepEqual(S.digestDifferences(S.readDigests(db(A)), dC), [], 'dropped again, equal again');
  // Review round 1 (B1): one attribute that changes behaviour, changed inside a rolled-back transaction,
  // gives another MD5 in the digest that covers it, and in no other.
  const inTx = (change, { path = '' } = {}) => {
    const out = psql(A, `begin;\n${path}${change}\n${S.digestSelects()}\nrollback;\n`);
    return Object.fromEntries(out.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, d]));
  };
  const changed = (a, b) => ST.DIGEST_NAMES.filter(n => a[n].md5 !== b[n].md5);
  const pick = sql => { const v = psql(A, sql); assert.ok(v, `a fixture object for: ${sql}`); return v; };
  const policyOn = pick("select format('%I on %I.%I', polname, n.nspname, c.relname) from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and p.polcmd in ('r', '*') and p.polqual is not null order by 1 limit 1");
  const triggerOn = pick("select format('%I.%I disable trigger %I', n.nspname, c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'O' order by 1 limit 1");
  const defaultOn = pick("select format('%I.%I alter column %I drop default', n.nspname, c.relname, a.attname) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum join pg_class c on c.oid = d.adrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and a.attidentity = '' and a.attgenerated = '' order by 1 limit 1");
  const base = inTx('');
  assert.deepEqual(changed(base, dC), [], 'the in-transaction form equals the files');
  const cases = [
    ['a view option (security_invoker off)', 'alter view public.charge_balances set (security_invoker = false);', ['relations']],
    ['a policy expression', `alter policy ${policyOn} using (current_user = 'centres_neg');`, ['policies']],
    ["a trigger's enabled state", `alter table ${triggerOn};`, ['triggers']],
    ['a column default', `alter table ${defaultOn};`, ['columns']],
    ['a sequence parameter', 'alter sequence public.receipt_number_seq increment by 7;', ['relations']],
  ];
  for (const [what, sql, expect] of cases) assert.deepEqual(changed(inTx(sql), base), expect, `${what} changes the ${expect.join(', ')} digest only`);
  // Attributes of objects made in the transaction: the same object twice, one attribute apart.
  const pairs = [
    ['an argument default', 'create function public.centres_neg(a int default 1) returns int language sql as $f$ select a $f$;', 'create function public.centres_neg(a int default 2) returns int language sql as $f$ select a $f$;', ['functions']],
    ['parallel safety', 'create function public.centres_neg() returns int language sql parallel unsafe as $f$ select 1 $f$;', 'create function public.centres_neg() returns int language sql parallel safe as $f$ select 1 $f$;', ['functions']],
    ['an SQL-standard body', 'create function public.centres_neg() returns int language sql begin atomic select 1; end;', 'create function public.centres_neg() returns int language sql begin atomic select 2; end;', ['functions']],
    ['an enum label', "create type public.centres_neg as enum ('a', 'b');", "create type public.centres_neg as enum ('a', 'c');", ['schemas']],
    ['a rule', 'create rule centres_neg as on insert to public.app_config do instead nothing;', 'create rule centres_neg as on update to public.app_config do instead nothing;', ['triggers']],
  ];
  for (const [what, a, b, expect] of pairs) {
    const da = inTx(a), dbb = inTx(b);
    assert.equal(da[expect[0]].count, dbb[expect[0]].count, `${what}: the same object`);
    assert.deepEqual(changed(da, dbb), expect, `${what} changes the ${expect.join(', ')} digest only`);
  }
  // The session's search path does not change any digest: the file form (its own « set local ») and the
  // wrapper's embedded form (digestSelects) both run under the digest path; without it, a digest differs.
  const other = 'set local search_path = public, extensions, centre_security;\n';
  assert.deepEqual(changed(inTx('', { path: other }), base), [], 'the embedded form under another session path');
  const fileForm = psql(A, `begin;\n${other}${ST.DIGEST_NAMES.map(n => readFileSync(S.DIGEST_FILES[n], 'utf8')).join('\n')}\nrollback;\n`);
  const fileDigests = Object.fromEntries(fileForm.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, d]));
  assert.deepEqual(changed(fileDigests, base), [], 'the files under another session path');
  assert.ok(Object.values(fileDigests).every(d => d.path === S.DIGEST_PATH), 'each file reports the digest path');
  const rawForm = psql(A, `begin;\n${other}${ST.DIGEST_NAMES.map(n => `select (${S.digestQuery(n)})::text;`).join('\n')}\nrollback;\n`);
  const rawDigests = Object.fromEntries(rawForm.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, d]));
  assert.ok(changed(rawDigests, base).length > 0, 'the queries alone, under another path, would differ (the fixed path is what makes them equal)');
  assert.ok(Object.values(rawDigests).every(d => d.path !== S.DIGEST_PATH), 'and they say so in their path field');
  await refused(async () => S.readDigests({ read: sql => psql(A, `begin;\n${sql.replace(/^set local search_path = [^;]+;$/m, '')}\nrollback;\n`).split('\n').at(-1) }), 'digest-path', 'a digest read under another search path');
  where(A, { ceiling: CEIL, digests: dC }, 'every rolled-back change left nothing');
  pass(`L1 nine digests equal on two stacks at ${CEIL} (functions ${dC.functions.count}/${dC.functions.md5.slice(0, 8)}…), a hand-made function differs in one digest; one MD5 changes for a view option, a policy, a trigger's enabled state, a column default, a sequence parameter, an argument default, parallel safety, an SQL body, an enum label, a rule; the same MD5s under another search path`);

  // ── L2 clean builds, wrapper pair, rehearsal ────────────────────────────────
  const PRE = join(PRIVATE, 'pre.json');
  assert.equal((await status(['digests', '--target', ref(C), '--out', PRE])).code, 0);
  const pre = JSON.parse(readFileSync(PRE, 'utf8'));
  assert.equal(pre.ceiling, CEIL);
  await refused(() => status(['digests', '--target', ref(C), '--out', join(MINI, 'pre.json')]), 'private-path-in-git', 'a digests file inside a git checkout');
  await refused(() => status(['digests', '--target', 'qqqqqqqqqqqqqqqqqqqq', '--out', PRE]), 'reference-not-local', 'a reference that is a hosted project');
  // The post-image: the next migration applied inside a transaction on a clean stack, read, rolled back.
  const body = W.migrationBody(FILE_NEXT);
  const out = psql(C, `begin;\n${body}\n${S.digestSelects()}\nrollback;\n`);
  const postDigests = Object.fromEntries(out.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, { count: d.count, md5: d.md5, keys: d.keys }]));
  assert.deepEqual(Object.keys(postDigests), ST.DIGEST_NAMES);
  const POST = priv('post.json', { version: 1, source: 'in-transaction apply on a clean stack', ceiling: NEXT, digests: postDigests });
  const post = JSON.parse(readFileSync(POST, 'utf8'));
  where(C, pre, 'the in-transaction post-image left nothing');
  const PROBES = priv('probes.sql', `do $centres_probe$ begin
  if public.centres_update_probe_count() <> 0 then raise exception 'R2_POST_PROBE: the probe table is not empty' using errcode = 'P0001'; end if;
end $centres_probe$;\n`);
  const WRAP = join(PRIVATE, 'wrapper');
  const w = W.main(['--migration', MNEXT, '--pre', PRE, '--post', POST, '--out', WRAP, '--probes', PROBES], recIo());
  await refused(() => W.main(['--migration', MNEXT, '--pre', PRE, '--post', POST, '--out', WRAP, '--probes', PROBES], recIo()), 'wrapper-exists', 'a second wrapper into the same folder');
  // A wrapper whose probe always fails (for the refused rehearsal) and one never rehearsed.
  const BADPROBES = priv('probes-bad.sql', `do $centres_probe$ begin raise exception 'R2_POST_PROBE: always' using errcode = 'P0001'; end $centres_probe$;\n`);
  const WRAP_BAD = join(PRIVATE, 'wrapper-bad');
  const wBad = W.main(['--migration', MNEXT, '--pre', PRE, '--post', POST, '--out', WRAP_BAD, '--probes', BADPROBES], recIo());
  const WRAP_NEW = join(PRIVATE, 'wrapper-new');
  const wNew = W.main(['--migration', MNEXT, '--pre', PRE, '--post', POST, '--out', WRAP_NEW, '--probes', PROBES, '--statement-timeout', '30s'], recIo());

  const PRECHECK = priv('precheck.sql', `set transaction read only;
select json_build_object('ok', count(*) = 0, 'counts', json_build_object('marker_rows', count(*)))::text
from public.app_config where key = 'centres-probe-marker';\n`);
  const EXPORT = join(PRIVATE, 'export');
  mkdirSync(EXPORT, { mode: 0o700 });
  writeFileSync(join(EXPORT, 'objects.sql'), '-- synthetic export of the objects the release replaces (none)\n', { mode: 0o600 });
  writeFileSync(join(EXPORT, 'SHA256SUMS'), `${sha256(readFileSync(join(EXPORT, 'objects.sql')))}  objects.sql\n`, { mode: 0o600 });
  // The operator's signed-off record beside SHA256SUMS (review round 1, I4).
  writeFileSync(join(EXPORT, U.BACKUP_RECORD), JSON.stringify({ version: 1, kind: 'export', centre: null, supabase_ref: null, ceiling: CEIL, taken_at: new Date(Date.now() - 60000).toISOString(), restore_proved: null, sums_sha256: sha256(readFileSync(join(EXPORT, 'SHA256SUMS'))), signed_off_by: 'synthetic operator' }), { mode: 0o600 });
  const hour = 3600 * 1000;
  let n = 0;
  const approval = (over = {}) => priv(`approval-${++n}.json`, {
    version: 1, release: RELEASE, migration_md5: md5(FILE_NEXT), wrapper: { dir: WRAP, sha256: w.sha256 }, reference: { pre: PRE, post: POST },
    precheck: { file: PRECHECK, sha256: sha256(readFileSync(PRECHECK, 'utf8')) },
    window: { from: new Date(Date.now() - hour).toISOString(), to: new Date(Date.now() + 3 * hour).toISOString() },
    centres: ['demo', 'home', 'c01'], backup: { kind: 'export', folder: EXPORT, max_age_hours: 24 }, function: null, ...over,
  });

  // U3: the rehearsal runs on a private stack that is not a centre (register 0 has demo and home; C is the rehearsal stack).
  psql(A, "update centre_security.deployment set centre_key = 'demo';");
  psql(B, "update centre_security.deployment set centre_key = 'home';");
  const ap0 = approval({ centres: ['demo', 'home'] });
  await refused(() => update(['rehearse', '--approval', ap0, '--stack', ref(C)], REG0), 'rehearsal-mark', 'a rehearsal stack without a key');
  psql(C, "update centre_security.deployment set centre_key = 'c01';");
  await refused(() => update(['rehearse', '--approval', ap0, '--stack', ref(A)], REG0), 'rehearsal-is-centre', 'a rehearsal on a centre');
  await refused(() => update(['rehearse', '--approval', ap0, '--stack', 'qqqqqqqqqqqqqqqqqqqq'], REG0), 'rehearsal-not-local', 'a rehearsal on a hosted project');
  const apBad = approval({ centres: ['demo', 'home'], wrapper: { dir: WRAP_BAD, sha256: wBad.sha256 } });
  assert.match(await refused(() => update(['rehearse', '--approval', apBad, '--stack', ref(C)], REG0), 'rehearsal-dry', 'a wrapper whose dry run fails'), /R2_POST_PROBE/);
  where(C, pre, 'the refused rehearsal changed nothing');
  // A hosted ledger has a created_by column (a CLI-built one does not): give the rehearsal stack one, so
  // that the wrapper's copy of created_by from the previous row is exercised too.
  psql(C, "alter table supabase_migrations.schema_migrations add column created_by text; update supabase_migrations.schema_migrations set created_by = 'synthetic-operator';");
  const reh = await update(['rehearse', '--approval', ap0, '--stack', ref(C)], REG0);
  assert.equal(reh.code, 0, reh.io.text());
  assert.match(reh.io.text(), /U3 rehearsal on local:[^:]+: dry run DRYRUN_OK, apply ok, second apply refused by the ledger guard/);
  where(C, post, 'after the rehearsal');
  assert.ok(ST.readRehearsal(STATE, w.sha256), 'the rehearsal record is written, keyed by the wrapper pair');
  assert.equal(psql(C, `select created_by from supabase_migrations.schema_migrations where version = '${NEXT}'`), 'synthetic-operator', 'created_by copied from the previous row where the ledger has the column');
  await refused(() => update(['rehearse', '--approval', ap0, '--stack', ref(C)], REG0), 'rehearsal-stack', 'a rehearsal on a stack that is not the clean build');
  pass(`L2 clean builds ${CEIL}/${NEXT}, wrapper ${w.sha256.slice(0, 12)}…, rehearsal on a private stack (DRYRUN_OK, apply, second apply refused); created_by copied; refusals: mark, centre, hosted, failing dry run, stack not clean, file in git`);

  // ── L3 baselines and refusals before any change ─────────────────────────────
  await freshStacks([C], { [C]: 'c01' });
  const allAt = (refd, label) => [A, B, C].map(i => where(i, refd, label));
  allAt(pre, `fleet at ${CEIL}`);
  // Before any baseline: no state record is drift, said plainly, never a pass.
  const st00 = await status(['--reference-file', PRE]);
  assert.equal(st00.code, 4, st00.io.text());
  for (const k of KEYS) assert.match(st00.io.text(), new RegExp(`DRIFT ${k}: no state record for this centre: its ledger rows' text, jobs and settings were NOT compared \\(not a pass; take its baseline first\\)`));
  assert.doesNotMatch(st00.io.text(), /equal to the state record|no drift/);
  assert.equal((await update(['check', '--approval', approval()])).code, 4, 'update refuses to start without state records');
  for (const k of KEYS) {
    const io = recIo();
    try { await status(['baseline', '--centre', k, '--reference-file', PRE], REG1, io); } catch (error) { throw new Error(`baseline ${k}: ${error.message}\n${io.text()}`); }
  }
  await refused(() => status(['baseline', '--centre', 'demo', '--reference-file', PRE]), 'baseline-exists', 'a second baseline');
  const st0 = await status(['--reference-file', PRE]);
  assert.equal(st0.code, 0, st0.io.text());
  assert.match(st0.io.text(), /no drift on 3 centre\(s\)/);
  const ap = approval();
  const chk = await update(['check', '--approval', ap]);
  assert.equal(chk.code, 0, chk.io.text());
  assert.ok(chk.io.text().includes(`release ${RELEASE}: demo → home → c01`));
  assert.match(chk.io.text(), /OK    home: pre-check marker_rows=0/);

  await refused(() => update(['apply', '--approval', approval({ centres: ['demo', 'home'] })]), 'approval-centres', 'a live centre not named');
  await refused(() => update(['apply', '--approval', approval({ window: { from: new Date(Date.now() - 3 * hour).toISOString(), to: new Date(Date.now() - 2 * hour).toISOString() } })]), 'approval-window', 'outside the window');
  await refused(() => update(['apply', '--approval', approval({ wrapper: { dir: WRAP, sha256: 'f'.repeat(64) } })]), 'approval-wrapper', 'another wrapper fingerprint');
  await refused(() => update(['apply', '--approval', approval({ migration_md5: '0'.repeat(32) })]), 'approval-migration', 'another migration fingerprint');
  await refused(() => update(['apply', '--approval', approval({ precheck: { file: PRECHECK, sha256: '0'.repeat(64) } })]), 'approval-precheck', 'another pre-check');
  await refused(() => update(['apply', '--approval', approval({ reference: { pre: POST, post: POST } })]), 'approval-reference', 'clean builds at the wrong ceilings');
  await refused(() => update(['apply', '--approval', approval({ centres: ['demo', 'home', 'c01', 'c02'] })]), 'centre-unknown', 'a centre not in the register');
  await refused(() => update(['function', '--approval', ap]), 'approval-function', 'U9 without a function in the approval');
  await refused(() => update(['after-merge', '--approval', ap]), 'usage', 'after-merge without a commit');
  await refused(() => update(['apply', '--approval', ap, '--skip-dry-run', 'yes']), 'usage', 'an option that would skip a guard does not exist');
  await refused(() => update(['apply', '--approval', approval({ backup: { kind: 'full', folders: {}, max_age_hours: 24 } })]), 'backup-missing', 'a centre with data without its backup');
  await refused(() => update(['apply', '--approval', approval({ backup: { kind: 'full', folders: { home: EXPORT }, max_age_hours: 24 } })]), 'backup-record', 'the export given as the home centre\'s full backup');
  await refused(() => update(['check', '--approval', approval({ backup: { kind: 'export', folder: EXPORT, max_age_hours: 0 } })]), 'approval-form', 'a backup age limit of zero');
  const PRECHECK2 = priv('precheck-late.sql', `select 1;\nset transaction read only;\n${readFileSync(PRECHECK, 'utf8')}`);
  await refused(() => update(['check', '--approval', approval({ precheck: { file: PRECHECK2, sha256: sha256(readFileSync(PRECHECK2, 'utf8')) } })]), 'approval-precheck', 'a pre-check whose read-only statement is not the first');
  const BADSUMS = join(PRIVATE, 'export-bad');
  mkdirSync(BADSUMS, { mode: 0o700 });
  writeFileSync(join(BADSUMS, 'objects.sql'), 'changed\n', { mode: 0o600 });
  writeFileSync(join(BADSUMS, 'SHA256SUMS'), `${'0'.repeat(64)}  objects.sql\n`, { mode: 0o600 });
  await refused(() => update(['apply', '--approval', approval({ backup: { kind: 'export', folder: BADSUMS, max_age_hours: 24 } })]), 'backup-sums', 'a backup that differs from its sums');
  await refused(() => update(['apply', '--approval', approval({ wrapper: { dir: WRAP_NEW, sha256: wNew.sha256 } })]), 'rehearsal-missing', 'a wrapper pair never rehearsed');
  // Private folder rules: a register or an approval inside a git checkout, or readable by others.
  writeFileSync(join(MINI, 'register.json'), readFileSync(REG1), { mode: 0o600 });
  await refused(() => status(['--reference-file', PRE], join(MINI, 'register.json')), 'private-path-in-git', 'a register inside a git checkout');
  writeFileSync(join(MINI, 'approval.json'), readFileSync(ap), { mode: 0o600 });
  await refused(() => update(['check', '--approval', join(MINI, 'approval.json')]), 'private-path-in-git', 'an approval inside a git checkout');
  const open = priv('approval-open.json', readFileSync(ap, 'utf8'));
  chmodSync(open, 0o644);
  await refused(() => update(['check', '--approval', open]), 'private-path-mode', 'an approval readable by others');
  // A local name the session did not name, and a hosted name with no token.
  const REGX = priv('register-x.json', { version: 1, centres: [line('demo', A, 'demo'), { ...line('home', B, 'home'), supabase_ref: 'local:notastackofthissession' }] });
  await refused(() => status(['--reference-file', PRE], REGX), 'target-local-not-named', 'a local stack the session did not name');
  await refused(() => S.main(['--reference-file', PRE], { env: { ...envWith(REG1), HILLS_LOCAL_STACK: ids[A] }, io: recIo() }), 'target-local-not-named', 'a stack left out of HILLS_LOCAL_STACK');
  allAt(pre, 'after every refusal');
  pass('L3 without state records: drift, said plainly, update refused; baselines; refused before any change: centre not named, window, wrapper, migration, pre-check (another, or read-only not first), references, unknown centre, no function, no commit, unknown option, backup missing, backup of another kind, backup age limit, backup sums, not rehearsed, register/approval in git, open file mode, stack not named');

  // ── L4 a centre changed by hand ─────────────────────────────────────────────
  psql(B, 'create function public.centres_hand_made() returns int language sql as $f$ select 1 $f$;');
  const drift = await update(['check', '--approval', ap]);
  assert.equal(drift.code, 4);
  assert.match(drift.io.text(), /DRIFT home: digest functions differs from the clean build: \d+ vs \d+; 1 added \([^;]*centres_hand_made/);
  assert.match(drift.io.text(), /DRIFT home: digest functions differs from the state record/);
  assert.match(drift.io.text(), /STOP U0: drift on 1 centre\(s\); nothing was changed/);
  const driftApply = await update(['apply', '--approval', ap]);
  assert.equal(driftApply.code, 4, 'the run is refused');
  assert.doesNotMatch(driftApply.io.text(), /^DRY|^APPLY/m);
  const driftStatus = await status(['--reference-file', PRE]);
  assert.equal(driftStatus.code, 4);
  assert.match(driftStatus.io.text(), /DRIFT home: digest functions differs from the clean build/);
  assert.match(driftStatus.io.text(), /DRIFT on 1 centre\(s\) of 3/);
  psql(B, 'drop function public.centres_hand_made();');
  [A, C].forEach(i => where(i, pre, 'drift run'));
  assert.equal((await update(['check', '--approval', ap])).code, 0, 'without the change, the check passes');
  pass('L4 a hand-made change on the second centre: status and update report it as drift; the run is refused; nothing changed');

  // ── L5 the second centre fails its pre-check ────────────────────────────────
  psql(B, "insert into public.app_config (key, value) values ('centres-probe-marker', 'synthetic');");
  const pc = await update(['apply', '--approval', ap]);
  assert.equal(pc.code, 4, pc.io.text());
  assert.match(pc.io.text(), /OK    demo: pre-check marker_rows=0/);
  assert.match(pc.io.text(), /STOP  home: pre-check marker_rows=1/);
  assert.match(pc.io.text(), /STOP U1: a centre fails the release's pre-check; nothing was changed/);
  assert.doesNotMatch(pc.io.text(), /^DRY|^APPLY/m);
  allAt(pre, 'after the refused pre-check');
  psql(B, "delete from public.app_config where key = 'centres-probe-marker';");
  pass('L5 the second centre fails its pre-check: nothing is changed anywhere');

  // ── L6 the second centre fails at the apply ─────────────────────────────────
  // Its dry run passes; between the dry run and the apply (at the typed key) a row arrives that the
  // migration's new rule refuses: the apply fails inside its transaction.
  const failIo = recIo(q => {
    const key = /on ([a-z0-9]+): $/.exec(q)[1];
    if (key === 'home') psql(B, "insert into public.app_config (key, value) values ('centres-probe-marker', 'arrived after the dry run');");
    return key;
  });
  const statesBefore = Object.fromEntries(KEYS.map(k => [k, readFileSync(join(STATE, `${k}.state.json`), 'utf8')]));
  const fa = await update(['apply', '--approval', ap], REG1, failIo);
  assert.equal(fa.code, 5, fa.io.text());
  const ft = fa.io.text();
  assert.ok(ft.includes(`DRY   demo: DRYRUN_OK all ${NEXT} guards passed`));
  assert.ok(ft.includes(`APPLY demo: at ${NEXT}, nine digests equal the clean build; state record written`));
  assert.ok(ft.includes(`DRY   home: DRYRUN_OK all ${NEXT} guards passed`));
  assert.match(ft, /FAIL  home: the apply failed/);
  assert.ok(ft.includes(`home is unchanged (at ${CEIL})`));
  assert.match(ft, /upgraded: demo; not touched: c01\. The merge waits/);
  assert.ok(!ft.includes('c01: DRYRUN_OK') && !ft.includes(`confirm the apply of ${RELEASE} on c01`));
  where(A, post, 'the first stays upgraded');
  where(B, pre, 'the second is unchanged');
  where(C, pre, 'the third is untouched');
  assert.equal(TG.parseMark(db(A).read(TG.MARK_SQL)).centre_key, 'demo');
  assert.equal(JSON.parse(readFileSync(join(STATE, 'demo.state.json'), 'utf8')).ceiling, NEXT, 'the first centre\'s state record is at the new ceiling');
  assert.equal(readFileSync(join(STATE, 'home.state.json'), 'utf8'), statesBefore.home, 'the second centre\'s record is unchanged');
  assert.equal(readFileSync(join(STATE, 'c01.state.json'), 'utf8'), statesBefore.c01, 'the third centre\'s record is unchanged');
  pass('L6 the second centre fails at the apply: demo stays upgraded, home unchanged at the previous ceiling, c01 untouched; the script says so (exit 5) and stops');

  // ── L6b correct and continue (review round 1, I3) ───────────────────────────
  // The cause is corrected (the row removed); a new approval names demo as upgraded. demo is proved, read
  // only, to hold this release and is skipped; home and c01 are applied. Nothing is rebuilt.
  psql(B, "delete from public.app_config where key = 'centres-probe-marker';");
  const old = await update(['check', '--approval', ap]);
  assert.equal(old.code, 4, 'the first approval no longer fits: demo is ahead');
  assert.ok(old.io.text().includes(`DRIFT demo: ahead: ledger at ${NEXT}, the fleet's ceiling is ${CEIL}`));
  const wrongUp = await update(['check', '--approval', approval({ upgraded: ['demo', 'home'] })]);
  assert.equal(wrongUp.code, 4, wrongUp.io.text());
  assert.ok(wrongUp.io.text().includes(`DRIFT home: named as upgraded, but its ledger is at ${CEIL}, not ${NEXT}`));
  const demoState = readFileSync(join(STATE, 'demo.state.json'), 'utf8');
  writeFileSync(join(STATE, 'demo.state.json'), demoState.replace(`"step": "update:${RELEASE}"`, '"step": "baseline"'), { mode: 0o600 });
  const otherStep = await update(['check', '--approval', approval({ upgraded: ['demo'] })]);
  assert.equal(otherStep.code, 4, otherStep.io.text());
  assert.match(otherStep.io.text(), /DRIFT demo: named as upgraded, but its state record was not written by this release \(baseline\)/);
  writeFileSync(join(STATE, 'demo.state.json'), demoState, { mode: 0o600 });
  psql(A, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE_NEXT}-- another text\n$centres_fixture$] where version = '${NEXT}';`);
  assert.match(await refused(() => update(['check', '--approval', approval({ upgraded: ['demo'] })]), 'continue-text-differs', 'an upgraded centre that received another text'), /the release's restore, or a new migration/);
  psql(A, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE_NEXT}$centres_fixture$] where version = '${NEXT}';`);
  await refused(() => update(['check', '--approval', approval({ upgraded: ['c02'] })]), 'approval-upgraded', 'an upgraded centre not among the centres');
  const apC = approval({ upgraded: ['demo'] });
  const chkC = await update(['check', '--approval', apC]);
  assert.equal(chkC.code, 0, chkC.io.text());
  assert.ok(chkC.io.text().includes(`OK    demo: upgraded earlier: at ${NEXT} with the approved text`));
  assert.match(chkC.io.text(), /SKIP  demo: upgraded earlier; the pre-check is for centres still at/);
  const demoBefore = observe(A);
  const okC = await update(['apply', '--approval', apC]);
  assert.equal(okC.code, 0, okC.io.text());
  assert.match(okC.io.text(), /SKIP  demo: upgraded earlier \(proved at U0\); nothing is sent to it/);
  assert.match(okC.io.text(), /U4–U6 done on 3 centre\(s\): demo, home, c01 \(demo upgraded earlier, not written to\)/);
  assert.equal((okC.io.text().match(/^Type the centre key to confirm the apply/gm) || []).length, 2, 'one typed key per centre written to');
  assert.ok(!okC.io.text().includes('DRY   demo'), 'no dry run on the upgraded centre');
  assert.deepEqual(observe(A), demoBefore, 'the upgraded centre was not written to');
  assert.equal(readFileSync(join(STATE, 'demo.state.json'), 'utf8'), demoState, 'nor its state record');
  pass('L6b correct and continue: a new approval names demo as upgraded; refused if it names a centre still at the previous ceiling, if the upgraded centre\'s state record is not this release\'s, or if it received another text; demo proved read-only and skipped, home and c01 applied');

  // ── L7 every centre upgraded, verify, a second apply ────────────────────────
  for (const i of [A, B, C]) {
    const o = where(i, post, 'after the continuation');
    const row = o.ledger.at(-1);
    assert.deepEqual([row.version, row.name, row.parts, row.md5], [NEXT, 'centres_update_probe', 1, md5(FILE_NEXT)], 'the ledger row holds the reviewed file');
    assert.equal(TG.parseMark(db(i).read(TG.MARK_SQL)).centre_key, KEYS[i], 'the mark is unchanged');
    assert.equal(JSON.parse(readFileSync(join(STATE, `${KEYS[i]}.state.json`), 'utf8')).step, `update:${RELEASE}`);
  }
  assert.match(okC.io.text(), /U2 one export from the clean build at \d+ serves every centre: 1 file\(s\) verified, taken .*, signed off/);
  const ver = await update(['verify', '--approval', apC]);
  assert.equal(ver.code, 0, ver.io.text());
  assert.ok(ver.io.text().includes(`U7: every centre at ${NEXT}, no difference`));
  const st1 = await status(['--reference-file', POST]);
  assert.equal(st1.code, 0, st1.io.text());
  const again = await update(['apply', '--approval', ap]);
  assert.equal(again.code, 4, 'a second apply is refused');
  assert.ok(again.io.text().includes(`DRIFT demo: ahead: ledger at ${NEXT}, the fleet's ceiling is ${CEIL}`));
  await refused(() => update(['apply', '--approval', approval({ upgraded: ['demo', 'home', 'c01'] })]), 'approval-upgraded', 'every centre named as upgraded: nothing to apply');
  const raw = db(A).run(W.renderWrapper(W.loadWrapper(WRAP).apply, 'demo'));
  assert.notEqual(raw.status, 0);
  assert.match(raw.stderr, /R2_PRE_LEDGER/, 'the wrapper itself refuses a second apply (ledger guard)');
  allAt(post, 'after the refused second apply');
  pass(`L7 every centre at ${NEXT} (ledger row = file ${md5(FILE_NEXT).slice(0, 8)}…), verify, status; a second apply refused by U0 and by the wrapper's ledger guard; an approval naming every centre as upgraded refused`);

  // ── L8 platform-target-u9 ───────────────────────────────────────────────────
  const miniHead = git(['rev-parse', 'HEAD']).toString().trim();
  const fnSource = U.functionSource('sendReceiptEmail');
  const apF = approval({ function: { slug: 'sendReceiptEmail', commit: miniHead, source_sha256: fnSource.sha256 } });
  const allowed = KEYS.map((_, i) => ref(i));
  function recorder({ extra = [] } = {}) {
    const calls = [];
    const versions = Object.fromEntries(KEYS.map(k => [k, 20]));
    const platformFor = c => ({
      async listProjects() { calls.push(`${c.key}:list`); return [...allowed, ...extra]; },
      async functionVersion(slug) { calls.push(`${c.key}:version`); return { slug, version: versions[c.key], verify_jwt: false }; },
      async authTemplatesSha256() { calls.push(`${c.key}:auth`); return 'a'.repeat(64); },
      deployCheck() { return true; },
      async deployFunction() { calls.push(`${c.key}:DEPLOY`); versions[c.key]++; return true; },
    });
    return { calls, platformFor };
  }
  const u9 = (rec, dbFor = c => db(KEYS.indexOf(c.key))) => c => ({ db: dbFor(c), platform: rec.platformFor(c), hosting: null, web: null });
  {
    const rec = recorder();
    const r = await update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec) });
    assert.equal(r.code, 0, r.io.text());
    assert.deepEqual(rec.calls, KEYS.flatMap(k => [`${k}:list`, `${k}:version`, `${k}:DEPLOY`, `${k}:version`]));
    assert.match(r.io.text(), /DEPLOY c01: sendReceiptEmail version 20 → 21, no JWT check/);
    assert.deepEqual(JSON.parse(readFileSync(join(STATE, 'home.state.json'), 'utf8')).function, { slug: 'sendReceiptEmail', version: 21, verify_jwt: false });
  }
  {
    // Follow-up of #275 (2026-12-27): a token the pinned CLI cannot use is refused before any request.
    const rec = recorder();
    const platformFor = rec.platformFor;
    rec.platformFor = c => ({ ...platformFor(c), deployCheck() { throw Object.assign(new Error('REFUSED deploy-token-form: synthetic'), { code: 'deploy-token-form' }); } });
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec) }), 'deploy-token-form', 'a token of another form');
    assert.deepEqual(rec.calls, [], 'no platform request when the token has another form');
  }
  {
    const rec = recorder();
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec, c => db(c.key === 'demo' ? B : KEYS.indexOf(c.key))) }), 'mark-key', 'the mark names another centre');
    assert.deepEqual(rec.calls, [], 'no platform request when the mark does not match');
  }
  {
    const rec = recorder();
    const setupDb = { read: () => 'demo|setup', run: () => assert.fail('nothing runs') };
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec, c => (c.key === 'demo' ? setupDb : db(KEYS.indexOf(c.key)))) }), 'mark-state', 'the mark is in set-up');
    assert.deepEqual(rec.calls, [], 'no platform request when the mark is not live');
  }
  {
    const rec = recorder();
    const REGS = priv('register-suspended.json', { version: 1, centres: [line('demo', A, 'demo'), { ...line('home', B, 'home'), state: 'suspended' }, line('c01', C, 'client')] });
    await refused(() => update(['function', '--approval', apF], REGS, recIo(), { makeTransports: u9(rec) }), 'register-state', 'the register line is not live');
    assert.deepEqual(rec.calls, [], 'no platform request when the register line does not match');
  }
  {
    const rec = recorder({ extra: ['zzzzzzzzzzzzzzzzzzzz'] });
    const msg = await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec) }), 'token-reach', 'a token that reaches another project');
    assert.match(msg, /the token reaches a project that is not one of the centres named in the approval/);
    assert.deepEqual(rec.calls, ['demo:list'], 'only the reach read, no other platform request');
  }
  {
    const rec = recorder();
    await refused(() => update(['function', '--approval', apF], REG1, recIo(() => 'home'), { makeTransports: u9(rec) }), 'confirmation', 'a wrong typed key');
    assert.ok(!rec.calls.some(c => c.endsWith('DEPLOY')), 'no deployment without the typed key');
  }
  {
    const rec = recorder();
    const r = await update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec, c => db(c.key === 'home' ? C : KEYS.indexOf(c.key))) });
    assert.equal(r.code, 5);
    assert.match(r.io.text(), /FAIL  home: REFUSED mark-key: .*nothing was sent to it\. Upgraded: demo; not touched: c01/);
    assert.deepEqual(rec.calls, ['demo:list', 'demo:version', 'demo:DEPLOY', 'demo:version'], 'the second centre received no request');
  }
  {
    // The mark changes between U9's two reads (after the version read, before the typed key).
    const rec = recorder();
    let reads = 0;
    const flipDb = { read: sql => (sql === TG.MARK_SQL && ++reads === 2 ? 'home|live' : db(A).read(sql)), run: () => assert.fail('nothing runs') };
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec, c => (c.key === 'demo' ? flipDb : db(KEYS.indexOf(c.key)))) }), 'mark-key', 'the mark changed between the two reads');
    assert.deepEqual(rec.calls, ['demo:list', 'demo:version'], 'no deployment after the second read');
  }
  {
    // The reviewed source of the function (I2): a changed byte, an extra file, the wrong commit — no platform request.
    const rec = recorder();
    const fnFile = join(MINI, 'supabase/functions/sendReceiptEmail/index.ts');
    const fnText = readFileSync(fnFile, 'utf8');
    writeFileSync(fnFile, `${fnText} `);
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec) }), 'function-source-dirty', 'one changed byte in the function');
    writeFileSync(fnFile, fnText);
    writeFileSync(join(MINI, 'supabase/functions/sendReceiptEmail/extra.ts'), 'export {};\n');
    await refused(() => update(['function', '--approval', apF], REG1, recIo(), { makeTransports: u9(rec) }), 'function-source-dirty', 'an extra file in the function folder');
    rmSync(join(MINI, 'supabase/functions/sendReceiptEmail/extra.ts'));
    await refused(() => update(['function', '--approval', approval({ function: { slug: 'sendReceiptEmail', commit: miniHead, source_sha256: 'f'.repeat(64) } })], REG1, recIo(), { makeTransports: u9(rec) }), 'function-source', 'another fingerprint');
    await refused(() => update(['function', '--approval', approval({ function: { slug: 'sendReceiptEmail', commit: 'e'.repeat(40), source_sha256: fnSource.sha256 } })], REG1, recIo(), { makeTransports: u9(rec) }), 'function-commit', 'a commit not in the repository');
    assert.deepEqual(rec.calls, [], 'no platform request when the source is not the approved one');
  }
  await refused(() => update(['function', '--approval', apF]), 'platform-local', 'a local stack has no platform');
  pass('L8 platform-target-u9: no platform request when the mark (other key, set-up), the register line or the token\'s reach does not match; no deployment without the typed key; a failure at the second centre is reported; the mark changing between the two reads stops it; the source must be the approved commit and fingerprint (changed byte, extra file, other fingerprint, unknown commit refused before any request); local stacks have no platform');

  // ── L9 status with recorded hosting and web answers ─────────────────────────
  const methods = [];
  const hostingFetch = answers => async (url, init) => {
    methods.push(init.method);
    const path = new URL(url).pathname + new URL(url).search;
    const body = answers(path);
    return { ok: true, status: 200, json: async () => body };
  };
  const goodHosting = path => {
    if (path.startsWith('/v9/projects?')) return { projects: [{ name: 'example-client-c', id: 'prj_x' }] };
    if (path.startsWith('/v9/projects/')) return { id: 'prj_x', name: 'example-client-c', link: { productionBranch: 'main' }, commandForIgnoringBuildStep: 'exit 0', env: [{ value: SECRET }] };
    if (path.includes('/env')) return { envs: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'RESEND_FROM_ADDRESS'].map(key => ({ key, value: SECRET, target: ['production'] })) };
    if (path.startsWith('/v6/deployments')) return { deployments: [] };
    throw new Error(`unexpected ${path}`);
  };
  const badHosting = path => {
    if (path.startsWith('/v9/projects/')) return { id: 'prj_x', name: 'example-client-c', link: { productionBranch: 'develop' } };
    if (path.includes('/env')) return { envs: [{ key: 'NEXT_PUBLIC_SUPABASE_URL', value: SECRET, target: ['production', 'preview'] }, { key: 'CRM_SECRET', value: SECRET, target: ['production'] }] };
    if (path.startsWith('/v6/deployments')) return { deployments: [{ readyState: 'READY', target: null, meta: { githubCommitSha: 'b'.repeat(40) } }] };
    return goodHosting(path);
  };
  const headers = { 'strict-transport-security': 'max-age=63072000', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'", 'referrer-policy': 'strict-origin-when-cross-origin' };
  const web = bad => ({ async get(path) {
    if (path === '/login') return { status: 200, headers: bad ? { ...headers, 'x-frame-options': undefined } : headers, text: '<html></html>' };
    if (path === '/dashboard') return { status: 307, headers: { location: bad ? '/' : '/login' }, text: '' };
    return { status: 200, headers: {}, text: JSON.stringify(bad && path.endsWith('insights') ? { ok: true } : { skipped: true, reason: 'module_off' }) };
  } });
  const client = { ...line('c01', C, 'client'), hosting_project: 'example-client-c', url: 'https://c01.example.invalid' };
  const host = answers => T.hostingTransport('example-client-c', { token: `token-${SECRET}`, fetchImpl: hostingFetch(answers) });
  const good = await S.checkCentre(client, { db: db(C), hosting: host(goodHosting), web: web(false), reference: post, expectedCeiling: NEXT, state: undefined });
  assert.deepEqual(good.drift, [], 'a client as the rules want it');
  const bad = await S.checkCentre(client, { db: db(C), hosting: host(badHosting), web: web(true), reference: post, expectedCeiling: NEXT, state: undefined });
  assert.deepEqual(bad.drift, [
    'hosting: required settings missing: NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM_ADDRESS',
    'hosting: 1 setting(s) exist for an environment other than Production',
    'hosting: 1 forbidden setting(s) (CRM_*, ONLINE_*)',
    'hosting: 1 preview deployment(s)',
    'hosting: the production branch is not main',
    'hosting: no rule stops other branches from building',
    'web: security headers missing: x-frame-options',
    'web: a protected page does not redirect to /login',
    'web: /api/cron/crm-insights does not answer « skipped, module off »',
  ]);
  await refused(() => S.checkCentre(client, { db: db(C), hosting: host(p => (p.startsWith('/v9/projects?') ? { projects: [{ name: 'example-client-c' }, { name: 'example-other' }] } : goodHosting(p))), reference: post, expectedCeiling: NEXT, state: undefined }), 'hosting-token-reach', 'a hosting token that reaches another project');
  assert.ok(methods.length > 0 && methods.every(m => m === 'GET'), 'the hosting received read requests only');
  assert.ok(!JSON.stringify([good, bad]).includes(SECRET), 'no setting value is kept');
  pass('L9 status with recorded hosting and web answers: client rules, anonymous checks, hosting token reach; GET only; no value kept');

  // ── L10 the apply stopped between its commit and its state record ────────────
  // Owner, 2026-12-25: « Add the fix ». Three fresh centres at the previous ceiling with baselines; the run
  // is stopped right after home's apply has committed, before its state record is written.
  await freshStacks([A, B, C], { [A]: 'demo', [B]: 'home', [C]: 'c01' });
  for (const k of KEYS) rmSync(join(STATE, `${k}.state.json`), { force: true });
  for (const k of KEYS) assert.equal((await status(['baseline', '--centre', k, '--reference-file', PRE])).code, 0, `baseline ${k}`);
  const homeApply = W.renderWrapper(W.loadWrapper(WRAP).apply, 'home');
  const killing = c => {
    const real = db(KEYS.indexOf(c.key));
    return { db: { ...real, run: text => { const r = real.run(text); if (text === homeApply) throw new Error('KILLED after the commit'); return r; } }, platform: null, hosting: null, web: null };
  };
  const HOME_STATE = join(STATE, 'home.state.json');
  const homeOld = readFileSync(HOME_STATE, 'utf8');
  await assert.rejects(update(['apply', '--approval', ap], REG1, recIo(), { makeTransports: killing }), /KILLED after the commit/);
  where(A, post, 'demo applied with its record');
  const homeAt = where(B, post, 'home committed');
  where(C, pre, 'c01 untouched');
  assert.equal(JSON.parse(readFileSync(join(STATE, 'demo.state.json'), 'utf8')).step, `update:${RELEASE}`);
  assert.equal(readFileSync(HOME_STATE, 'utf8'), homeOld, 'home\'s record is still the one before the release');
  // Every later call goes through a spy: nothing may be run on home (reads only).
  const homeRuns = [];
  let homeMark = null; // a mark read as another one (the trigger of 150 refuses changing a live keyed mark)
  const spy = c => {
    const real = db(KEYS.indexOf(c.key));
    return { db: { ...real, read: sql => (c.key === 'home' && homeMark && sql === TG.MARK_SQL ? homeMark : real.read(sql)), run: text => { if (c.key === 'home') homeRuns.push(text.slice(0, 40)); return real.run(text); } }, platform: null, hosting: null, web: null };
  };
  const apK = approval({ upgraded: ['demo', 'home'] });
  const checkK = () => update(['check', '--approval', apK], REG1, recIo(), { makeTransports: spy });
  // check reports it and writes nothing.
  const ck = await checkK();
  assert.equal(ck.code, 0, ck.io.text());
  assert.match(ck.io.text(), /OK    home: upgraded earlier, its apply stopped before the state record: at \d+ with the approved text, equal to the clean build after; its record is exactly the one before this release\. check writes nothing; apply writes the record of this release; nothing is sent to it/);
  assert.equal(readFileSync(HOME_STATE, 'utf8'), homeOld, 'check writes no record');
  // A refusal for each missing proof; the record and the centre stay as they were.
  const refusedK = async (what, pattern) => {
    const r = await checkK();
    assert.equal(r.code, 4, `${what}: ${r.io.text()}`);
    assert.match(r.io.text(), pattern, what);
    assert.doesNotMatch(r.io.text(), /OK    home: upgraded earlier/, what);
  };
  rmSync(HOME_STATE);
  await refusedK('no record', /DRIFT home: no state record for this centre/);
  writeFileSync(HOME_STATE, homeOld, { mode: 0o600 });
  const oldRec = JSON.parse(homeOld);
  writeFileSync(HOME_STATE, JSON.stringify({ ...oldRec, jobs: [...oldRec.jobs, { name: 'centres-synthetic-job', active: true }] }), { mode: 0o600 });
  await refusedK('an altered old record', /DRIFT home: named as upgraded after a stopped apply, but its state record is not exactly the one before this release: scheduled jobs differ/);
  writeFileSync(HOME_STATE, JSON.stringify({ ...oldRec, digests: { ...oldRec.digests, functions: { ...oldRec.digests.functions, md5: '0'.repeat(32) } } }), { mode: 0o600 });
  await refusedK('an old record whose digests are not the clean build before', /DRIFT home: named as upgraded after a stopped apply, but its state record is not exactly the one before this release: digest functions differs from the state record/);
  writeFileSync(HOME_STATE, JSON.stringify({ ...oldRec, ceiling: oldRec.ledger.at(-2).version, ledger: oldRec.ledger.slice(0, -1) }), { mode: 0o600 });
  await refusedK('a record of another release (an older ceiling)', /DRIFT home: named as upgraded, but its state record was not written by this release/);
  writeFileSync(HOME_STATE, homeOld, { mode: 0o600 });
  psql(B, 'create function public.centres_hand_made() returns int language sql as $f$ select 1 $f$;');
  await refusedK('a digest that differs from the clean build after', /DRIFT home: digest functions differs from the clean build/);
  psql(B, 'drop function public.centres_hand_made();');
  homeMark = 'c01|live';
  await refusedK('a changed mark (another key)', /DRIFT home: the mark names another centre/);
  homeMark = 'home|setup';
  await refusedK('a changed mark (another state)', /DRIFT home: the mark is setup, expected live/);
  homeMark = null;
  psql(B, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE_NEXT}-- another text\n$centres_fixture$] where version = '${NEXT}';`);
  await refused(() => checkK(), 'continue-text-differs', 'a stopped apply whose row holds another text');
  psql(B, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE_NEXT}$centres_fixture$] where version = '${NEXT}';`);
  assert.equal(readFileSync(HOME_STATE, 'utf8'), homeOld, 'the record is back to the one before');
  assert.deepEqual(observe(B), homeAt, 'home is as the stopped apply left it');
  // Continue to a normal end: apply writes home's record, applies c01; verify passes.
  const contK = await update(['apply', '--approval', apK], REG1, recIo(), { makeTransports: spy });
  assert.equal(contK.code, 0, contK.io.text());
  assert.match(contK.io.text(), /SKIP  home: upgraded earlier \(proved at U0\); nothing is sent to it\nRECORD home: its earlier apply stopped before the state record; the record of \S+ is written now \(local file only\)/);
  assert.ok(contK.io.text().includes(`APPLY c01: at ${NEXT}, nine digests equal the clean build; state record written`));
  assert.deepEqual(homeRuns, [], 'nothing was run on home after the stop');
  assert.deepEqual(observe(B), homeAt, 'home was not written to');
  const homeNew = JSON.parse(readFileSync(HOME_STATE, 'utf8'));
  assert.deepEqual([homeNew.step, homeNew.ceiling, homeNew.function, homeNew.auth_templates_sha256, homeNew.hosting_env], [`update:${RELEASE}`, NEXT, oldRec.function, oldRec.auth_templates_sha256, oldRec.hosting_env]);
  const verK = await update(['verify', '--approval', apK]);
  assert.equal(verK.code, 0, verK.io.text());
  assert.ok(verK.io.text().includes(`U7: every centre at ${NEXT}, no difference`));
  pass('L10 an apply stopped between its commit and its state record: check reports it and writes nothing; refused with no record, an altered old record, old digests not the clean build before, a record of another release, a digest that differs, a changed mark, another text; apply writes the record (nothing run on the centre) and continues to c01; verify passes');

  // ── L11 the stop on the last centre, and in a fleet of one ───────────────────
  // Every centre is then named as upgraded: apply only completes the proven record(s), sends nothing to
  // any centre, and a second apply is refused as « nothing to apply ».
  const stopOn = key => {
    const text = W.renderWrapper(W.loadWrapper(WRAP).apply, key);
    return c => { const real = db(KEYS.indexOf(c.key)); return { db: { ...real, run: t => { const r = real.run(t); if (t === text) throw new Error(`KILLED after the commit on ${key}`); return r; } }, platform: null, hosting: null, web: null }; };
  };
  const spyAll = runs => c => { const real = db(KEYS.indexOf(c.key)); return { db: { ...real, run: t => { runs.push(`${c.key}:${t.slice(0, 30)}`); return real.run(t); } }, platform: null, hosting: null, web: null }; };
  async function stoppedLast({ register, keys, label, apFirst, apAll }) {
    const idx = keys.map(k => KEYS.indexOf(k));
    await freshStacks(idx, Object.fromEntries(idx.map(i => [i, KEYS[i]])));
    for (const k of KEYS) rmSync(join(STATE, `${k}.state.json`), { force: true });
    for (const k of keys) assert.equal((await status(['baseline', '--centre', k, '--reference-file', PRE], register)).code, 0, `${label}: baseline ${k}`);
    const last = keys.at(-1);
    const oldLast = readFileSync(join(STATE, `${last}.state.json`), 'utf8');
    await assert.rejects(update(['apply', '--approval', apFirst], register, recIo(), { makeTransports: stopOn(last) }), /KILLED after the commit/);
    const at = Object.fromEntries(idx.map(i => [KEYS[i], where(i, post, `${label}: ${KEYS[i]} at the new ceiling`)]));
    assert.equal(readFileSync(join(STATE, `${last}.state.json`), 'utf8'), oldLast, `${label}: the last centre's record is the one before`);
    const runs = [];
    const ck = await update(['check', '--approval', apAll], register, recIo(), { makeTransports: spyAll(runs) });
    assert.equal(ck.code, 0, ck.io.text());
    assert.match(ck.io.text(), new RegExp(`OK    ${last}: upgraded earlier, its apply stopped before the state record`));
    assert.equal(readFileSync(join(STATE, `${last}.state.json`), 'utf8'), oldLast, `${label}: check writes nothing`);
    const ap = await update(['apply', '--approval', apAll], register, recIo(), { makeTransports: spyAll(runs) });
    assert.equal(ap.code, 0, ap.io.text());
    const t = ap.io.text();
    assert.ok(t.includes('U2–U3 not needed: every centre was upgraded earlier and nothing is sent to any of them'), t);
    assert.ok(!/^U2 |^DRY|^APPLY|confirm the apply/m.test(t), `${label}: no backup line, dry run, apply or typed key`);
    assert.ok(t.includes(`RECORD ${last}: its earlier apply stopped before the state record`));
    assert.ok(t.includes(`U4–U6: nothing applied; 1 state record(s) completed (${last}); every centre was upgraded earlier. Next: verify (U7)`));
    assert.deepEqual(runs, [], `${label}: nothing was run on any centre`);
    for (const i of idx) assert.deepEqual(observe(i), at[KEYS[i]], `${label}: ${KEYS[i]} not written to`);
    assert.equal(JSON.parse(readFileSync(join(STATE, `${last}.state.json`), 'utf8')).step, `update:${RELEASE}`);
    const ver = await update(['verify', '--approval', apAll], register);
    assert.equal(ver.code, 0, ver.io.text());
    assert.ok(ver.io.text().includes(`U7: every centre at ${NEXT}, no difference`));
    await refused(() => update(['apply', '--approval', apAll], register), 'approval-upgraded', `${label}: a second apply, nothing to apply`);
  }
  await stoppedLast({ register: REG1, keys: KEYS, label: 'the last of three', apFirst: ap, apAll: approval({ upgraded: ['demo', 'home', 'c01'] }) });
  const REG_ONE = priv('register-one.json', { version: 1, centres: [line('home', B, 'home')] });
  await stoppedLast({ register: REG_ONE, keys: ['home'], label: 'a fleet of one', apFirst: approval({ centres: ['home'] }), apAll: approval({ centres: ['home'], upgraded: ['home'] }) });
  pass('L11 a stop on the last of three centres, and in a fleet of one: check reports it and writes nothing; apply completes the record with no backup line, dry run, apply or typed key and nothing run on any centre; verify passes; a second apply is refused as nothing to apply');

  // ── L12 a client holding the three storage TRUNCATE guards (2026-12-27) ─────
  // As on a platform that grants TRUNCATE on three storage tables to authenticated: 077 then creates the
  // three guards. The rule (lib/known-differences.mjs) accepts them on a centre of any kind, on its own
  // line. A guard lost during the run stops the client's apply; a whole run, a stopped apply completed,
  // verify and status pass with the three kept unchanged; a guard lost after the record is a drift.
  // Whether this stack's platform grants TRUNCATE on storage depends on its image (GitHub Verify's does, a
  // local image of 2026-12-27 does not): every stack is first brought to the form without those grants and
  // guards, and this part takes its own clean builds, wrapper and rehearsal from that form.
  const GUARDS = ['buckets', 'buckets_analytics', 'objects'];
  // The storage tables belong to the platform's storage role: a grant or revoke by postgres on one it may
  // not grant on is a warning, not an error, so the platform's form is changed as supabase_admin.
  const admin = (i, input) => {
    const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', String(ports[i]), '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8', env: pgEnv });
    if (r.status !== 0) throw new Error(`psql as supabase_admin on stack ${i} failed: ${r.stderr}`);
    return r.stdout.trim();
  };
  const withoutStorageGrants = i => {
    const form = JSON.parse(admin(i, `select json_build_object(
      'guards', coalesce((select json_agg(c.relname order by c.relname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'storage' and t.tgname = 'receptionist_no_truncate' and not t.tgisinternal), '[]'::json),
      'grants', coalesce((select json_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'storage' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'TRUNCATE')), '[]'::json))::text`));
    const sql = [...form.guards.map(t => `drop trigger receptionist_no_truncate on storage.${t};`), ...form.grants.map(t => `revoke truncate on storage.${t} from authenticated;`)];
    if (sql.length) admin(i, sql.join('\n'));
    return form;
  };
  const guardsOn = i => admin(i, GUARDS.map(t => `grant truncate on storage.${t} to authenticated;\ncreate trigger receptionist_no_truncate before truncate on storage.${t} for each statement execute function role_security.block_receptionist_truncate();`).join('\n'));
  const dropGuard = (i, t) => admin(i, `drop trigger receptionist_no_truncate on storage.${t};`);
  const createGuard = (i, t) => admin(i, `create trigger receptionist_no_truncate before truncate on storage.${t} for each statement execute function role_security.block_receptionist_truncate();`);
  const knownAt = (i, refd, label) => {
    const o = observe(i);
    assert.equal(o.ceiling, refd.ceiling, `${label}: ceiling`);
    assert.deepEqual(S.compareDigests(o.digests, refd.digests, { allowKnown: true }), { drift: [], known: true }, `${label}: the clean build plus exactly the three`);
    assert.deepEqual(o.unguarded, [], `${label}: every TRUNCATE grant guarded`);
    return o;
  };
  const KNOWN_RE = key => new RegExp(`^KNOWN ${key}: digest triggers holds the three storage TRUNCATE guards of migration 077 \\(storage\\.buckets, storage\\.buckets_analytics, storage\\.objects\\), each exact and enabled: a known difference`, 'm');
  await freshStacks([A, B, C], { [A]: 'demo', [B]: 'home', [C]: 'c01' });
  const platformForm = [A, B, C].map(withoutStorageGrants)[2];
  const PRE12 = join(PRIVATE, 'pre12.json');
  assert.equal((await status(['digests', '--target', ref(C), '--out', PRE12])).code, 0);
  const pre12 = JSON.parse(readFileSync(PRE12, 'utf8'));
  assert.ok(!GUARDS.some(t => pre12.digests.triggers.keys.includes(`storage.${t}.receptionist_no_truncate`)), 'the clean build of this part holds none of the three');
  const out12 = psql(C, `begin;\n${W.migrationBody(FILE_NEXT)}\n${S.digestSelects()}\nrollback;\n`);
  const POST12 = priv('post12.json', { version: 1, source: 'in-transaction apply on a clean stack', ceiling: NEXT,
    digests: Object.fromEntries(out12.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, { count: d.count, md5: d.md5, keys: d.keys }])) });
  const post12 = JSON.parse(readFileSync(POST12, 'utf8'));
  const WRAP12 = join(PRIVATE, 'wrapper12');
  const w12 = W.main(['--migration', MNEXT, '--pre', PRE12, '--post', POST12, '--out', WRAP12, '--probes', PROBES], recIo());
  const approval12 = (over = {}) => approval({ wrapper: { dir: WRAP12, sha256: w12.sha256 }, reference: { pre: PRE12, post: POST12 }, ...over });
  const reh12 = await update(['rehearse', '--approval', approval12({ centres: ['demo', 'home'] }), '--stack', ref(C)], REG0);
  assert.equal(reh12.code, 0, reh12.io.text());
  await freshStacks([C], { [C]: 'c01' });
  withoutStorageGrants(C);
  guardsOn(C);
  knownAt(C, pre12, 'c01 before the run');
  for (const i of [A, B]) where(i, pre12, `${KEYS[i]} before the run`);
  for (const k of KEYS) rmSync(join(STATE, `${k}.state.json`), { force: true });
  for (const k of KEYS) {
    const b = await status(['baseline', '--centre', k, '--reference-file', PRE12]);
    assert.equal(b.code, 0, b.io.text());
    if (k === 'c01') assert.match(b.io.text(), KNOWN_RE('c01')); else assert.doesNotMatch(b.io.text(), /^KNOWN/m);
  }
  const c01Baseline = JSON.parse(readFileSync(join(STATE, 'c01.state.json'), 'utf8'));
  const c01Read = observe(C).digests.triggers;
  assert.deepEqual([c01Baseline.digests.triggers.count, c01Baseline.digests.triggers.md5], [c01Read.count, c01Read.md5], 'the record holds the digest as read');
  assert.equal(c01Baseline.digests.triggers.count, pre12.digests.triggers.count + 3, 'with the three');
  const st12 = await status(['--reference-file', PRE12]);
  assert.equal(st12.code, 0, st12.io.text());
  assert.match(st12.io.text(), KNOWN_RE('c01'));
  assert.match(st12.io.text(), /no drift on 3 centre\(s\)/);
  const ap12 = approval12();
  const chk12 = await update(['check', '--approval', ap12]);
  assert.equal(chk12.code, 0, chk12.io.text());
  assert.match(chk12.io.text(), KNOWN_RE('c01'), 'U0 prints the known difference on its own line');
  // (a) A guard dropped on c01 between its dry run and its apply (at the typed key): the wrapper's
  // R2_PRE_DIGEST refuses the other form; demo and home are upgraded, c01 is not changed by the release.
  const loseIo = recIo(q => { const key = /on ([a-z0-9]+): $/.exec(q)[1]; if (key === 'c01') dropGuard(C, 'objects'); return key; });
  const c01Before = readFileSync(join(STATE, 'c01.state.json'), 'utf8');
  const lose = await update(['apply', '--approval', ap12], REG1, loseIo);
  assert.equal(lose.code, 5, lose.io.text());
  assert.match(lose.io.text(), /^KNOWN c01: the known trigger difference is there before the release; it must be there, unchanged, after it$/m);
  assert.ok(lose.io.text().includes(`DRY   c01: DRYRUN_OK all ${NEXT} guards passed`));
  assert.match(lose.io.text(), /FAIL  c01: the apply failed \(R2_PRE_DIGEST\)/);
  assert.match(lose.io.text(), /c01 DIFFERS from the clean build: report it/, 'the lost guard is reported, not taken as unchanged');
  assert.match(lose.io.text(), /upgraded: demo, home; not touched: none/);
  assert.equal(observe(C).ceiling, CEIL, 'c01 did not receive the release');
  assert.equal(readFileSync(join(STATE, 'c01.state.json'), 'utf8'), c01Before, 'nor a new record');
  const lostSt = await status(['--centre', 'c01', '--reference-file', PRE12]);
  assert.equal(lostSt.code, 4, lostSt.io.text());
  assert.match(lostSt.io.text(), /DRIFT c01: digest triggers differs from the clean build: .*2 of the three storage TRUNCATE guards present, 2 exact/);
  assert.match(lostSt.io.text(), /DRIFT c01: digest triggers differs from the state record/);
  createGuard(C, 'objects');
  knownAt(C, pre12, 'c01 with the guard back');
  // (b) The cause corrected; the run continues (demo and home named as upgraded) and stops right after
  // c01's commit, before its record: check proves the stop with the three; apply completes the record.
  const stopOn12 = key => {
    const text = W.renderWrapper(W.loadWrapper(WRAP12).apply, key);
    return c => { const real = db(KEYS.indexOf(c.key)); return { db: { ...real, run: t => { const r = real.run(t); if (t === text) throw new Error(`KILLED after the commit on ${key}`); return r; } }, platform: null, hosting: null, web: null }; };
  };
  const ap12b = approval12({ upgraded: ['demo', 'home'] });
  await assert.rejects(update(['apply', '--approval', ap12b], REG1, recIo(), { makeTransports: stopOn12('c01') }), /KILLED after the commit on c01/);
  const c01At = knownAt(C, post12, 'c01 after the stopped apply');
  assert.equal(readFileSync(join(STATE, 'c01.state.json'), 'utf8'), c01Before, 'the record is still the one before');
  const ap12c = approval12({ upgraded: ['demo', 'home', 'c01'] });
  const chk12c = await update(['check', '--approval', ap12c]);
  assert.equal(chk12c.code, 0, chk12c.io.text());
  assert.match(chk12c.io.text(), /OK    c01: upgraded earlier, its apply stopped before the state record/);
  const runs12 = [];
  const done12 = await update(['apply', '--approval', ap12c], REG1, recIo(), { makeTransports: spyAll(runs12) });
  assert.equal(done12.code, 0, done12.io.text());
  assert.ok(done12.io.text().includes('RECORD c01: its earlier apply stopped before the state record'));
  assert.deepEqual(runs12, [], 'nothing was run on any centre');
  assert.deepEqual(observe(C), c01At, 'c01 not written to');
  const c01Rec = JSON.parse(readFileSync(join(STATE, 'c01.state.json'), 'utf8'));
  assert.deepEqual([c01Rec.step, c01Rec.ceiling], [`update:${RELEASE}`, NEXT]);
  assert.deepEqual([c01Rec.digests.triggers.count, c01Rec.digests.triggers.md5], [c01At.digests.triggers.count, c01At.digests.triggers.md5], 'the record keeps the digest as read');
  assert.equal(c01Rec.digests.triggers.count, post12.digests.triggers.count + 3, 'the new record holds the three');
  // (c) verify and status after: the three kept, on their own line; a guard disabled after the record: a drift.
  const ver12 = await update(['verify', '--approval', ap12c]);
  assert.equal(ver12.code, 0, ver12.io.text());
  assert.ok(ver12.io.text().includes(`U7: every centre at ${NEXT}, no difference`));
  assert.match(ver12.io.text(), KNOWN_RE('c01'), 'U7 prints the known difference on its own line');
  const st12b = await status(['--reference-file', POST12]);
  assert.equal(st12b.code, 0, st12b.io.text());
  assert.match(st12b.io.text(), KNOWN_RE('c01'));
  for (const i of [A, B]) where(i, post12, `${KEYS[i]} after the run`);
  admin(C, 'alter table storage.buckets disable trigger receptionist_no_truncate;');
  const dis = await status(['--centre', 'c01', '--reference-file', POST12]);
  assert.equal(dis.code, 4, dis.io.text());
  assert.match(dis.io.text(), /DRIFT c01: digest triggers differs from the clean build: .*3 of the three storage TRUNCATE guards present, 2 exact/);
  assert.match(dis.io.text(), /DRIFT c01: authenticated holds TRUNCATE on storage\.buckets and no enabled receptionist_no_truncate trigger guards it/);
  assert.match(dis.io.text(), /DRIFT c01: digest triggers differs from the state record/);
  admin(C, 'alter table storage.buckets enable trigger receptionist_no_truncate;');
  assert.equal((await status(['--reference-file', POST12])).code, 0, 'enabled again, no drift');
  pass(`L12 (this stack's platform: ${platformForm.guards.length} storage guards, ${platformForm.grants.length} storage TRUNCATE grants to authenticated; the part runs without them) a client holding the three storage TRUNCATE guards: baseline and status with the KNOWN line (U0 and U7 too); a guard lost during the run stops its apply at R2_PRE_DIGEST and is reported; a run stopped after its commit completed with the three in the record; verify and status pass; a guard disabled after the record is a drift`);

  // ── L13 the real release 151 on centres at 150 (plan CRF-r2) ────────────────
  // A scratch copy holding the migrations up to 151 only, so the tools take 151 as the release (at any
  // later ceiling of the repository too); the stacks start at 150.
  {
    const M5 = join(WORK, 'repo151');
    cpSync(join(REPO, 'scripts/centres'), join(M5, 'scripts/centres'), { recursive: true });
    mkdirSync(join(M5, 'scripts/lib'), { recursive: true });
    cpSync(join(REPO, 'scripts/lib/local-stack.mjs'), join(M5, 'scripts/lib/local-stack.mjs'));
    mkdirSync(join(M5, 'supabase/migrations'), { recursive: true });
    cpSync(join(REPO, 'supabase/functions/sendReceiptEmail'), join(M5, 'supabase/functions/sendReceiptEmail'), { recursive: true });
    for (const f of readdirSync(join(REPO, 'supabase/migrations')).filter(f => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) <= 151)) cpSync(join(REPO, 'supabase/migrations', f), join(M5, 'supabase/migrations', f));
    execFileSync('git', ['-c', 'user.name=centres-test', '-c', 'user.email=centres-test', '-c', 'commit.gpgsign=false', 'init', '-q'], { cwd: M5, stdio: 'pipe' });
    execFileSync('git', ['add', '.'], { cwd: M5, stdio: 'pipe' });
    execFileSync('git', ['-c', 'user.name=centres-test', '-c', 'user.email=centres-test', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'scratch copy at 151'], { cwd: M5, stdio: 'pipe' });
    const tool5 = q => import(pathToFileURL(join(M5, 'scripts/centres', q)).href);
    const U5 = await tool5('update.mjs'), S5 = await tool5('status.mjs'), W5 = await tool5('make-wrapper.mjs');
    const status5 = (argv, register = REG1, io = recIo()) => S5.main(argv, { env: envWith(register), io }).then(code => ({ code, io }));
    const update5 = (argv, register = REG1, io = recIo()) => U5.main(argv, { env: envWith(register), io }).then(code => ({ code, io }));
    const LAST5 = readdirSync(join(M5, 'supabase/migrations')).filter(f => /^150_/.test(f))[0];
    const FILE150 = readFileSync(join(M5, 'supabase/migrations', LAST5), 'utf8');
    const R151 = readdirSync(join(M5, 'supabase/migrations')).filter(f => /^151_/.test(f))[0];
    const FILE151 = readFileSync(join(M5, 'supabase/migrations', R151), 'utf8');
    const REL151 = R151.replace(/\.sql$/, '');
    const offered = i => psql(i, `select count(*) filter (where active) from public.programmes where system_line = 'online'`);
    const setOffered = (i, on) => psql(i, `update public.programmes set active = ${on} where system_line = 'online';`);
    const onlineRow = i => psql(i, `select coalesce((select available || ':' || enabled from public.center_modules where module_key = 'online'), 'none')`);
    async function at150(list) {
      for (const i of list) {
        resetLocalDatabase(['--no-seed', '--version', '150'], { root: roots[i], stdio: 'pipe', env: { ...process.env, HILLS_LOCAL_STACK: ids[i], HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' } });
        assert.equal(psql(i, 'select max(version) from supabase_migrations.schema_migrations'), '150', `stack ${KEYS[i]} reset to 150`);
        psql(i, `update supabase_migrations.schema_migrations set statements = array[$centres_fixture$${FILE150}$centres_fixture$] where version = '150';`);
        psql(i, `update centre_security.deployment set centre_key = '${KEYS[i]}';`);
        if (i !== B) setOffered(i, false);
      }
    }
    await at150([A, B, C]);
    assert.deepEqual([A, B, C].map(offered), ['0', '2', '0'], 'demo and c01 retired, home offered');
    assert.deepEqual([A, B, C].map(onlineRow), ['none', 'none', 'none'], 'no « online » row at 150');
    const PRE5 = join(PRIVATE, 'pre151.json');
    assert.equal((await status5(['digests', '--target', ref(C), '--out', PRE5])).code, 0);
    const pre5 = JSON.parse(readFileSync(PRE5, 'utf8'));
    assert.equal(pre5.ceiling, '150');
    const out5 = psql(C, `begin;\n${W5.migrationBody(FILE151)}\n${S5.digestSelects()}\nrollback;\n`);
    const POST5 = priv('post151.json', { version: 1, source: 'in-transaction apply on a clean stack', ceiling: '151',
      digests: Object.fromEntries(out5.split('\n').filter(l => l.startsWith('{"digest"')).map(l => JSON.parse(l)).map(d => [d.digest, { count: d.count, md5: d.md5, keys: d.keys }])) });
    const post5 = JSON.parse(readFileSync(POST5, 'utf8'));
    assert.deepEqual(ST.DIGEST_NAMES.filter(k => pre5.digests[k].md5 !== post5.digests[k].md5).sort(), ['constraints', 'indexes'], '151 changes the constraints and indexes digests only');
    // The release's own reviewed files (plan CRF-r2, acceptance 6): the probes and the data pre-check.
    const PROBES5 = join(M5, 'scripts/centres/releases/151_probes.sql');
    const PRECHECK5 = join(M5, 'scripts/centres/releases/151_precheck.sql');
    const WRAP5 = join(PRIVATE, 'wrapper151');
    const w5 = W5.main(['--migration', join(M5, 'supabase/migrations', R151), '--pre', PRE5, '--post', POST5, '--out', WRAP5, '--probes', PROBES5], recIo());
    const EXPORT5 = join(PRIVATE, 'export151');
    mkdirSync(EXPORT5, { mode: 0o700 });
    writeFileSync(join(EXPORT5, 'objects.sql'), '-- synthetic export of the objects 151 replaces\n', { mode: 0o600 });
    writeFileSync(join(EXPORT5, 'SHA256SUMS'), `${sha256(readFileSync(join(EXPORT5, 'objects.sql')))}  objects.sql\n`, { mode: 0o600 });
    writeFileSync(join(EXPORT5, U5.BACKUP_RECORD), JSON.stringify({ version: 1, kind: 'export', centre: null, supabase_ref: null, ceiling: '150', taken_at: new Date(Date.now() - 60000).toISOString(), restore_proved: null, sums_sha256: sha256(readFileSync(join(EXPORT5, 'SHA256SUMS'))), signed_off_by: 'synthetic operator' }), { mode: 0o600 });
    const approval5 = (over = {}) => priv(`approval151-${++n}.json`, {
      version: 1, release: REL151, migration_md5: md5(FILE151), wrapper: { dir: WRAP5, sha256: w5.sha256 }, reference: { pre: PRE5, post: POST5 },
      precheck: { file: PRECHECK5, sha256: sha256(readFileSync(PRECHECK5, 'utf8')) },
      window: { from: new Date(Date.now() - hour).toISOString(), to: new Date(Date.now() + 3 * hour).toISOString() },
      centres: ['demo', 'home', 'c01'], backup: { kind: 'export', folder: EXPORT5, max_age_hours: 24 }, function: null, ...over,
    });
    for (const k of KEYS) rmSync(join(STATE, `${k}.state.json`), { force: true });
    for (const k of KEYS) { const b = await status5(['baseline', '--centre', k, '--reference-file', PRE5]); assert.equal(b.code, 0, b.io.text()); }
    const pictures = () => [A, B, C].map(i => JSON.stringify([observe(i), offered(i), onlineRow(i)]));
    // (1) U0 passes: home offered with « online », demo and c01 retired without.
    const ap5 = approval5();
    const chk5 = await update5(['check', '--approval', ap5]);
    assert.equal(chk5.code, 0, chk5.io.text());
    assert.match(chk5.io.text(), /U0 and U1 passed on every centre; nothing was changed/);
    for (const k of KEYS) assert.match(chk5.io.text(), new RegExp(`OK    ${k}: pre-check p1_ceiling=150 p1_rows_151=0 p2_rows=8 p2_online_rows=0 p2_check_is_146=1 p3_online_programmes=2 p3_offered=${k === 'home' ? 2 : 0} .* p5_shared_real_addresses=0 .* p8_lessons_in_window=0$`, 'm'), `the release pre-check passes on ${k}`);
    const stOk5 = await status5(['--reference-file', PRE5]);
    assert.equal(stOk5.code, 0, stOk5.io.text());
    assert.match(stOk5.io.text(), /online add-on on: 2 of 2 online programmes offered, no switch row before 151, as the register line says/);
    assert.equal((stOk5.io.text().match(/online add-on off: 0 of 2 online programmes offered, no switch row before 151, as the register line says/g) || []).length, 2, 'demo and c01 agree with their lines');
    // (2) A live centre whose programmes disagree with its register line, either way: U0 stops, nothing written.
    for (const [i, on, says] of [[B, false, /DRIFT home: online add-on: 0 of the 2 online programmes offered, the register line says online \(both offered\)/],
      [C, true, /DRIFT c01: online add-on: 2 of the 2 online programmes offered, the register line says no add-on \(both retired\)/]]) {
      setOffered(i, on);
      const before5 = pictures();
      const stop5 = await update5(['check', '--approval', ap5]);
      assert.equal(stop5.code, 4, stop5.io.text());
      assert.match(stop5.io.text(), says);
      assert.match(stop5.io.text(), /STOP U0: drift on 1 centre\(s\); nothing was changed/);
      assert.deepEqual(pictures(), before5, 'nothing written anywhere');
      const st5 = await status5(['--reference-file', PRE5]);
      assert.equal(st5.code, 4, 'status reports it too');
      setOffered(i, !on);
    }
    // (3) A centre in set-up with its programmes still offered is not reported.
    const REG_SETUP = priv('register-setup151.json', { version: 1, centres: [line('demo', A, 'demo'), line('home', B, 'home'), { ...line('c01', C, 'client'), state: 'setup' }] });
    setOffered(C, true);
    const sst = await status5(['--reference-file', PRE5], REG_SETUP);
    assert.doesNotMatch(sst.io.text(), /c01: online add-on/, 'the set-up centre is not compared');
    setOffered(C, false);
    // (4) Rehearsal on a private stack that is not a centre, then the apply on the three.
    const REG_TWO = priv('register-two151.json', { version: 1, centres: [line('demo', A, 'demo'), line('home', B, 'home')] });
    const reh5 = await update5(['rehearse', '--approval', approval5({ centres: ['demo', 'home'] }), '--stack', ref(C)], REG_TWO);
    assert.equal(reh5.code, 0, reh5.io.text());
    assert.equal(onlineRow(C), 'false:false', 'the rehearsal stack, retired programmes: the row off');
    await at150([C]);
    rmSync(join(STATE, 'c01.state.json'), { force: true });
    assert.equal((await status5(['baseline', '--centre', 'c01', '--reference-file', PRE5])).code, 0);
    const apl5 = await update5(['apply', '--approval', approval5()]);
    assert.equal(apl5.code, 0, apl5.io.text());
    assert.deepEqual([A, B, C].map(onlineRow), ['false:false', 'true:true', 'false:false'], 'after 151: on at home, off where the programmes are retired');
    for (const i of [A, B, C]) where(i, post5, `${KEYS[i]} after 151`);
    const ver5 = await update5(['verify', '--approval', approval5({ upgraded: ['demo', 'home', 'c01'] })]);
    assert.equal(ver5.code, 0, ver5.io.text());
    const st5b = await status5(['--reference-file', POST5]);
    assert.equal(st5b.code, 0, st5b.io.text());
    assert.match(st5b.io.text(), /online add-on on: 2 of 2 online programmes offered, switch available true, as the register line says/);
    // (5) At 151, a row whose `available` differs from the register line is a drift.
    psql(A, `update public.center_modules set available = true, enabled = true where module_key = 'online';`);
    const dr5 = await status5(['--centre', 'demo', '--reference-file', POST5]);
    assert.equal(dr5.code, 4, dr5.io.text());
    assert.match(dr5.io.text(), /DRIFT demo: online add-on: the « online » switch is available, the register line says no add-on/);
    psql(A, `update public.center_modules set available = false, enabled = false where module_key = 'online';`);
    assert.equal((await status5(['--reference-file', POST5])).code, 0, 'off again, no drift');
    pass('L13 the real release 151 on centres at 150: U0 passes on home (offered, « online ») and on demo and c01 (retired); stops, nothing written, when home is retired or c01 offered; a set-up centre is not compared; rehearsal, apply: « online » on at home, off at demo and c01; U7 and status pass; at 151 a row available against the register line is a drift');
  }

  // ── Nothing secret anywhere ─────────────────────────────────────────────────
  const files = readdirSync(STATE, { recursive: true }).map(f => join(STATE, f)).filter(f => f.endsWith('.json'));
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!text.includes(SECRET) && !/postgres:postgres|service_role|eyJ/.test(text), `no secret in ${f.slice(STATE.length)}`);
  }
  assert.ok(!allOutput.join('\n').includes(SECRET), 'no secret in any output');
  pass(`no token, key or value in ${files.length} state and rehearsal files nor in the output`);
  console.log(`fingerprints: pre functions ${pre.digests.functions.count}/${pre.digests.functions.md5.slice(0, 8)}…, post functions ${post.digests.functions.count}/${post.digests.functions.md5.slice(0, 8)}…, relations ${pre.digests.relations.count}→${post.digests.relations.count}, wrapper ${w.sha256}`);
  console.log(`PASS test-centres-update-local (${passed.length} parts)`);
} finally {
  rmSync(WORK, { recursive: true, force: true });
}
if (existsSync(WORK)) process.exitCode = 1;
