// Release tools of plan NCS-r3, pull request 2 — the parts that need no database (acceptance 2; review
// notes 3 and 5). Synthetic values only; no network, no hosted project, no stack.
//   T1 the register: form, duplicates, private folder, a register inside a git checkout is refused, update order
//   T2 state records: form and differences
//   T3 the target guard: local and hosted names never cross, the local stack guard, pinned CLI, token reach,
//      the mark, the typed confirmation
//   T4 transports: the hosting transport sends read requests only; request builders against recorded
//      shapes; responses cut down to names and versions; no token or secret in any message
//   T5 the wrapper generator: the generated pair for a past migration (150) equals, statement for
//      statement, the wrapper of WORKFLOWS; the key is the only per-centre difference; refusals
//   T6 the nine digest files
//   T7 no option skips a guard; T8 no project reference, address, key or centre name in the tools
//   T12 the online add-on (plan CRF-r2): status's two comparisons with the register line, N4 and R1
//   node scripts/test-centres-tools.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CentresRefusal, insideGitCheckout, loadRegister, REPO_ROOT, updateOrder, validateRegister } from './centres/lib/register.mjs';
import { DIGEST_NAMES, stateDifferences, validateState } from './centres/lib/state.mjs';
import { assertMark, assertPinnedCli, assertRegisterState, assertTokenReach, confirmKey, MARK_SQL, parseMark, parseTarget, PINNED_CLI, resolveLocal } from './centres/lib/target.mjs';
import {
  authTemplatesSha256, hostingRequests, hostingTokenName, hostingTransport, parseRemoteRows, pickDeployments, pickEnv, pickFunction,
  pickHostingProject, pickProjects, platformRequests, platformTransport, webTransport,
} from './centres/lib/transport.mjs';
import { makeWrapper, migrationBody, PLACEHOLDER, renderWrapper } from './centres/make-wrapper.mjs';
import { assertFunctionSource, BACKUP_RECORD, checkBackup, firstStatementIsReadOnly, functionSource } from './centres/update.mjs';
import { checkCentre, COMMAND_CREDENTIALS, defaultTransports, digestQuery, DIGEST_FILES, JOBS_SQL, LEDGER_SQL, ONLINE_SQL, onlineDifferences, repoMigrations } from './centres/status.mjs';
import { UNGUARDED_SQL } from './centres/lib/known-differences.mjs';
import { operatorFile } from './centres/steps/sql.mjs';
import { requirementChecks } from './centres/proof.mjs';

const refused = async (fn, code, label) => {
  try { await fn(); } catch (error) {
    assert.ok(error instanceof CentresRefusal, `${label}: expected a refusal, got ${error.message}`);
    assert.equal(error.code, code, `${label}: refusal ${error.code} (${error.message})`);
    return error.message;
  }
  assert.fail(`${label}: expected refusal ${code}, nothing was refused`);
};
const work = mkdtempSync(join(tmpdir(), 'centres-tools-'));
chmodSync(work, 0o700);
const example = () => JSON.parse(readFileSync(join(REPO_ROOT, 'scripts/centres/schema/register.example.json'), 'utf8'));
const writePrivate = (name, value, mode = 0o600) => { const f = join(work, name); writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value), { mode }); chmodSync(f, mode); return f; };

try {
  // ── T1 the register ─────────────────────────────────────────────────────────
  validateRegister(example());
  assert.equal(insideGitCheckout(work), false, 'the temporary folder is outside every git checkout');
  assert.equal(insideGitCheckout(join(REPO_ROOT, 'scripts')), true);
  const reg = loadRegister(writePrivate('register.json', example()));
  assert.deepEqual(updateOrder(reg).map(c => c.key), ['demo', 'home'], 'update order: demo, home; the centre in setup is left aside');
  {
    const r = example();
    r.centres.push({ ...r.centres[2], key: 'c04', state: 'live', supabase_ref: 'exampleclientdaaaaaa', hosting_project: 'example-c04', url: null });
    r.centres.push({ ...r.centres[2], key: 'c02', state: 'live', supabase_ref: 'exampleclientbaaaaaa', hosting_project: 'example-c02', url: null });
    r.centres.unshift(r.centres.splice(1, 1)[0]); // home first in the file
    assert.deepEqual(updateOrder(validateRegister(r)).map(c => c.key), ['demo', 'home', 'c04', 'c02'], 'D13: demo, home, then clients in register order');
  }
  await refused(() => loadRegister(join(REPO_ROOT, 'centres-register.json')), 'private-path-in-git', 'a register inside a git checkout');
  await refused(() => loadRegister(join(REPO_ROOT, 'scripts/centres/schema/register.example.json')), 'private-path-in-git', 'the repository example used as a register');
  await refused(() => loadRegister(writePrivate('open.json', example(), 0o644)), 'private-path-mode', 'a register readable by others');
  await refused(() => loadRegister(undefined), 'private-path-missing', 'no register path');
  await refused(() => loadRegister(join(work, 'absent.json')), 'private-path-absent', 'an absent register');
  await refused(() => loadRegister(writePrivate('bad.json', '{not json')), 'register-form', 'a register that is not JSON');
  for (const [label, mutate] of [
    ['a key of another form', r => { r.centres[0].key = 'Demo'; }],
    ['a reference of another form', r => { r.centres[0].supabase_ref = 'short'; }],
    ['a local name of another form', r => { r.centres[0].supabase_ref = 'local:'; }],
    ['a field not in the form (a secret)', r => { r.centres[0].service_role_key = 'x'; }],
    ['a field not in the form (a person)', r => { r.centres[0].director_email = 'x'; }],
    ['a missing field', r => { delete r.centres[0].created; }],
    ['an unknown state', r => { r.centres[0].state = 'paused'; }],
    ['an address that is not https', r => { r.centres[0].url = 'http://demo.example.invalid'; }],
    ['two homes', r => { r.centres[0].kind = 'home'; }],
  ]) {
    const r = example(); mutate(r);
    await refused(() => validateRegister(r), 'register-form', label);
  }
  { const r = example(); r.centres[0].supabase_ref = 'local:ncsx'; await refused(() => validateRegister(r), 'register-local-remote', 'a local stack with a hosting project'); }
  { const r = example(); r.centres[2].supabase_ref = r.centres[0].supabase_ref; await refused(() => validateRegister(r), 'register-duplicate-ref', 'a reference on two lines'); }
  { const r = example(); r.centres[2].key = 'demo'; await refused(() => validateRegister(r), 'register-duplicate', 'a key on two lines'); }
  { const r = example(); r.centres[2].hosting_project = r.centres[1].hosting_project; await refused(() => validateRegister(r), 'register-duplicate', 'a hosting project on two lines'); }
  console.log('PASS T1 register: form, duplicates, private file, a register inside a git checkout refused, update order demo → home → clients');

  // ── T2 state records ────────────────────────────────────────────────────────
  const d = n => ({ count: n, md5: 'a'.repeat(32) });
  const record = {
    version: 1, centre: 'demo', updated_at: '2027-01-04T10:00:00.000Z', commit: 'b'.repeat(40), step: 'baseline', ceiling: '150',
    ledger: [{ version: '149', name: 'editable_lists', md5: 'c'.repeat(32) }, { version: '150', name: 'centre_deployment_mark', md5: 'd'.repeat(32) }],
    digests: Object.fromEntries(DIGEST_NAMES.map((n, i) => [n, d(i)])), jobs: [{ name: 'online-evidence-purge', active: true }],
    function: { slug: 'sendReceiptEmail', version: 3, verify_jwt: false }, auth_templates_sha256: 'e'.repeat(64),
    hosting_env: [{ key: 'RESEND_FROM_ADDRESS', targets: ['production'] }],
  };
  validateState(record);
  for (const [label, mutate] of [
    ['a value in the hosting list', r => { r.hosting_env[0].value = 'x'; }],
    ['a short commit', r => { r.commit = 'abc'; }],
    ['a digest missing', r => { delete r.digests.triggers; }],
    ['a field not in the form', r => { r.token = 'x'; }],
  ]) {
    const r = structuredClone(record); mutate(r);
    await refused(() => validateState(r), 'state-form', label);
  }
  const same = { ceiling: '150', ledger: record.ledger, digests: record.digests, jobs: record.jobs, function: record.function, auth_templates_sha256: record.auth_templates_sha256, hosting_env: record.hosting_env };
  assert.deepEqual(stateDifferences(record, same), []);
  assert.deepEqual(stateDifferences(null, same), ["no state record for this centre: its ledger rows' text, jobs and settings were NOT compared (not a pass; take its baseline first)"], 'no state record is drift, never a pass');
  const differs = (label, change, pattern) => { const o = structuredClone(same); change(o); assert.ok(stateDifferences(record, o).some(x => pattern.test(x)), label); };
  differs('ledger row', o => { o.ledger[1].md5 = 'f'.repeat(32); }, /ledger row 150 differs/);
  differs('missing row', o => { o.ledger.pop(); o.ceiling = '149'; }, /ceiling 149|row 150 of the state record is missing/);
  differs('digest', o => { o.digests.policies = d(99); }, /digest policies/);
  differs('job', o => { o.jobs.push({ name: 'crm-intake-primary', active: true }); }, /scheduled jobs/);
  differs('function', o => { o.function = { ...o.function, version: 4 }; }, /receipt function/);
  differs('templates', o => { o.auth_templates_sha256 = '0'.repeat(64); }, /Auth templates/);
  differs('hosting', o => { o.hosting_env = [{ key: 'RESEND_FROM_ADDRESS', targets: ['preview', 'production'] }]; }, /hosting settings/);
  console.log('PASS T2 state records: form (no value, no token), every kind of difference reported');

  // ── T3 the target guard ─────────────────────────────────────────────────────
  assert.deepEqual({ ...parseTarget('local:ncs2a') }, { kind: 'local', stack: 'ncs2a', label: 'local:ncs2a' });
  assert.deepEqual({ ...parseTarget('exampledemoaaaaaaaaa') }, { kind: 'remote', ref: 'exampledemoaaaaaaaaa', label: 'exampledemoaaaaaaaaa' });
  assert.equal(parseTarget('local:exampledemoaaaaaaaaa').kind, 'local', 'a local name that looks like a reference stays local');
  for (const bad of ['LOCAL:ncs', 'local:', 'exampledemoaaaaaaaa', 'exampledemoaaaaaaaaaa', 'Exampledemoaaaaaaaaa', 'remote:exampledemoaaaaaaaaa', 'postgres://127.0.0.1:59999/postgres', '']) {
    await refused(() => parseTarget(bad), 'target-form', `target ${JSON.stringify(bad)}`);
  }
  await refused(() => resolveLocal(parseTarget('exampledemoaaaaaaaaa')), 'target-not-local', 'a reference cannot resolve to a local stack');
  await refused(() => platformTransport('local:ncs2a', { env: { SUPABASE_ACCESS_TOKEN: 'x' } }), 'platform-local', 'a local name cannot reach the platform');
  // A private stack folder with its own config, checked by the existing local stack guard (docker is faked).
  const stackRoot = join(work, 'stackfake');
  mkdirSync(join(stackRoot, 'supabase'), { recursive: true });
  writeFileSync(join(stackRoot, 'supabase/config.toml'), 'project_id = "ncsfake"\n[api]\nport = 59921\n[db]\nport = 59922\n');
  const inspectOk = name => (name === 'supabase_db_ncsfake' ? JSON.stringify({ '5432/tcp': [{ HostPort: '59922' }] }) : (() => { throw new Error('not running'); })());
  const inspectOther = name => (name === 'supabase_db_ncsfake' ? JSON.stringify({ '5432/tcp': [{ HostPort: '59923' }] }) : (() => { throw new Error('not running'); })());
  const envFor = (stacks, roots = stackRoot) => ({ HILLS_LOCAL_STACK: stacks, CENTRES_LOCAL_ROOTS: roots });
  assert.equal(resolveLocal(parseTarget('local:ncsfake'), { env: envFor('hills-admin-next,ncsfake'), inspect: inspectOk }).dbPort, '59922', 'a named private stack (database only) is accepted');
  await refused(() => resolveLocal(parseTarget('local:ncsfake'), { env: envFor('ncsother'), inspect: inspectOk }), 'target-local-not-named', 'a stack the session did not name');
  await refused(() => resolveLocal(parseTarget('local:ncsfake'), { env: envFor(''), inspect: inspectOk }), 'target-local-not-named', 'HILLS_LOCAL_STACK unset');
  await refused(() => resolveLocal(parseTarget('local:ncsfake'), { env: envFor('ncsfake', join(work, 'none')), inspect: inspectOk }), 'target-local-root', 'no folder for the stack');
  assert.throws(() => resolveLocal(parseTarget('local:ncsfake'), { env: envFor('ncsfake'), inspect: inspectOther }), /Local-stack guard: container supabase_db_ncsfake publishes 59923/, 'the local stack guard refuses a port of another stack');
  assert.equal(assertPinnedCli({ run: () => `${PINNED_CLI}\n` }), PINNED_CLI);
  await refused(() => assertPinnedCli({ run: () => '3.8.0\n' }), 'cli-version', 'another CLI version');
  await refused(() => assertPinnedCli({ run: () => { throw new Error('ENOENT'); } }), 'cli-missing', 'no CLI');
  assert.equal(assertTokenReach(['aaaaaaaaaaaaaaaaaaaa'], ['aaaaaaaaaaaaaaaaaaaa'], 'approval'), true);
  assert.match(await refused(() => assertTokenReach(['aaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbb'], ['aaaaaaaaaaaaaaaaaaaa'], 'approval'), 'token-reach', 'a token reaching another project'),
    /the token reaches a project that is not one of the centres named in the approval \(1 such project\(s\)\)/, 'review note 3: the wording of the update refusal');
  await refused(() => assertTokenReach([], ['aaaaaaaaaaaaaaaaaaaa'], 'the centres given'), 'token-reach-missing', 'a token that does not reach its centre');
  assert.deepEqual(parseMark('demo|live'), { centre_key: 'demo', state: 'live' });
  assert.deepEqual(parseMark('|live'), { centre_key: null, state: 'live' });
  assert.equal(parseMark('-'), null);
  await refused(() => parseMark('demo|gone'), 'mark-unreadable', 'an unreadable mark');
  await refused(() => assertMark(null, { key: 'demo', state: 'live' }), 'mark-absent', 'no mark');
  await refused(() => assertMark({ centre_key: 'home', state: 'live' }, { key: 'demo', state: 'live' }), 'mark-key', 'a mark of another key');
  await refused(() => assertMark({ centre_key: null, state: 'live' }, { key: 'demo', state: 'live' }), 'mark-key', 'a mark without key');
  await refused(() => assertMark({ centre_key: 'demo', state: 'setup' }, { key: 'demo', state: 'live' }), 'mark-state', 'a mark in another state');
  await refused(() => assertRegisterState({ key: 'demo', state: 'suspended' }, 'live'), 'register-state', 'a register line in another state');
  assert.equal(await confirmKey({ ask: async () => 'demo\n' }, 'demo', 'a test'), true);
  await refused(() => confirmKey({ ask: async () => 'home' }, 'demo', 'a test'), 'confirmation', 'another key typed');
  await refused(() => confirmKey({ ask: async () => '' }, 'demo', 'a test'), 'confirmation', 'nothing typed');
  console.log('PASS T3 target guard: local and hosted names never cross, the local stack guard, pinned CLI, token reach (approval wording), mark, register state, typed key');

  // ── T4 transports ───────────────────────────────────────────────────────────
  const TOKEN = 'SECRET-MARKER-hosting-7f3a';
  let calls = 0;
  const hostFetch = async (url, init) => { calls++; assert.equal(init.method, 'GET'); return { ok: true, status: 200, json: async () => ({ projects: [{ name: 'example-c03' }] }) }; };
  const host = hostingTransport('example-c03', { token: TOKEN, fetchImpl: hostFetch });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) await refused(() => host.request({ method, path: '/v10/projects/example-c03/env' }), 'hosting-write', `hosting ${method}`);
  assert.equal(calls, 0, 'no write request left the hosting transport');
  assert.deepEqual(await host.listProjects(), ['example-c03']);
  for (const [name, req] of Object.entries({ listProjects: hostingRequests.listProjects(), project: hostingRequests.project('example-c03'), env: hostingRequests.env('example-c03'), deployments: hostingRequests.deployments('prj_example', 'preview') })) {
    assert.equal(req.method, 'GET', `hosting request ${name} is a read`);
    assert.doesNotMatch(req.path, /decrypt/i, `hosting request ${name} never asks for a value`);
  }
  assert.equal(hostingRequests.env('example-c03').path, '/v10/projects/example-c03/env');
  assert.equal(hostingRequests.deployments('prj_example', 'preview').path, '/v6/deployments?projectId=prj_example&target=preview&limit=20');
  {
    // The hosting section of the transport holds no write method at all.
    const src = readFileSync(join(REPO_ROOT, 'scripts/centres/lib/transport.mjs'), 'utf8');
    const section = src.slice(src.indexOf('// ── Hosting'), src.indexOf('// ── Web'));
    assert.doesNotMatch(section.replace(/if \(req\.method !== 'GET'\)/, ''), /['"](POST|PUT|PATCH|DELETE)['"]|method:\s*['"](?!GET)/, 'the hosting transport source has read requests only');
  }
  // Recorded shapes (synthetic): values are dropped as soon as they arrive.
  const envResponse = { envs: [
    { key: 'NEXT_PUBLIC_SUPABASE_URL', target: ['production'], type: 'plain', value: 'https://SECRET-MARKER-plain.example.invalid' },
    { key: 'SUPABASE_SERVICE_ROLE_KEY', target: ['production'], type: 'sensitive', value: 'SECRET-MARKER-sensitive' },
    { key: 'RESEND_FROM_ADDRESS', target: ['production', 'preview'], type: 'encrypted', value: 'SECRET-MARKER-enc' },
  ] };
  const env = pickEnv(envResponse);
  assert.deepEqual(env, [{ key: 'NEXT_PUBLIC_SUPABASE_URL', targets: ['production'] }, { key: 'SUPABASE_SERVICE_ROLE_KEY', targets: ['production'] }, { key: 'RESEND_FROM_ADDRESS', targets: ['preview', 'production'] }]);
  assert.doesNotMatch(JSON.stringify(env), /SECRET-MARKER/, 'no setting value survives the hosting read');
  assert.deepEqual(pickDeployments({ deployments: [{ uid: 'dpl_x', readyState: 'READY', target: 'production', meta: { githubCommitSha: 'a'.repeat(40), githubCommitAuthorName: 'someone' } }] }), [{ state: 'READY', target: 'production', sha: 'a'.repeat(40) }]);
  assert.deepEqual(pickHostingProject({ id: 'prj_example', name: 'example-c03', link: { productionBranch: 'main' }, commandForIgnoringBuildStep: 'exit 0', env: [{ value: 'SECRET-MARKER' }] }), { id: 'prj_example', name: 'example-c03', productionBranch: 'main', ignoreCommandSet: true });
  await refused(() => pickEnv({ nope: 1 }), 'hosting-output', 'an unreadable settings list');
  assert.deepEqual(platformRequests.listProjects(), { method: 'GET', path: '/v1/projects' });
  assert.deepEqual(platformRequests.functionVersion('exampledemoaaaaaaaaa', 'sendReceiptEmail'), { method: 'GET', path: '/v1/projects/exampledemoaaaaaaaaa/functions/sendReceiptEmail' });
  assert.deepEqual(platformRequests.authConfig('exampledemoaaaaaaaaa'), { method: 'GET', path: '/v1/projects/exampledemoaaaaaaaaa/config/auth' });
  await refused(() => platformRequests.authConfig('local:ncs2a'), 'platform-local', 'a platform request for a local name');
  assert.deepEqual(pickFunction({ id: 'x', slug: 'sendReceiptEmail', version: 21, verify_jwt: false, status: 'ACTIVE' }, 'sendReceiptEmail'), { slug: 'sendReceiptEmail', version: 21, verify_jwt: false });
  await refused(() => pickFunction({ slug: 'other', version: 1 }, 'sendReceiptEmail'), 'platform-output', 'another function');
  assert.deepEqual(pickProjects([{ ref: 'exampledemoaaaaaaaaa', name: 'x' }, { id: 'examplehomeaaaaaaaaa' }]), ['exampledemoaaaaaaaaa', 'examplehomeaaaaaaaaa']);
  const auth = { mailer_subjects_invite: 'Invitation', mailer_templates_invite_content: '<p>x</p>', smtp_pass: 'SECRET-MARKER-smtp', site_url: 'https://demo.example.invalid' };
  assert.equal(authTemplatesSha256(auth), authTemplatesSha256({ ...auth, smtp_pass: 'other', site_url: 'other' }), 'the templates fingerprint reads the eight template fields only');
  assert.notEqual(authTemplatesSha256(auth), authTemplatesSha256({ ...auth, mailer_subjects_invite: 'Autre' }));
  assert.deepEqual(parseRemoteRows('[{"result":"x"}]'), [{ result: 'x' }]);
  assert.deepEqual(parseRemoteRows('{"rows":[["x"]]}'), [['x']]);
  await refused(() => parseRemoteRows('result\n------\nx'), 'transport-output', 'hosted output that is not JSON');
  await refused(() => parseRemoteRows('{"message":"x"}'), 'transport-output', 'hosted output without rows');
  // No token in any message: a failing fetch, an error status.
  const PTOKEN = 'SECRET-MARKER-supabase-91c2';
  const throwing = async (url, init) => { throw new Error(`failed ${url} ${init.headers.Authorization}`); };
  const status401 = async () => ({ ok: false, status: 401, json: async () => ({ message: `bad token ${PTOKEN}` }) });
  for (const [label, fn] of [
    ['hosting unreachable', () => hostingTransport('example-c03', { token: TOKEN, fetchImpl: throwing }).listProjects()],
    ['hosting 401', () => hostingTransport('example-c03', { token: TOKEN, fetchImpl: status401 }).envNames()],
    ['platform unreachable', () => platformTransport('exampledemoaaaaaaaaa', { env: { SUPABASE_ACCESS_TOKEN: PTOKEN }, fetchImpl: throwing }).listProjects()],
    ['platform 401', () => platformTransport('exampledemoaaaaaaaaa', { env: { SUPABASE_ACCESS_TOKEN: PTOKEN }, fetchImpl: status401 }).functionVersion('sendReceiptEmail')],
    ['web unreachable', () => webTransport('https://demo.example.invalid', { fetchImpl: throwing }).get('/login')],
  ]) {
    let message = '';
    try { await fn(); } catch (error) { message = `${error.message} ${error.stack}`; }
    assert.ok(message, `${label}: refused`);
    assert.doesNotMatch(message, /SECRET-MARKER/, `${label}: no token in the message`);
    assert.doesNotMatch(message, /exampledemoaaaaaaaaa/, `${label}: no project reference in the message`);
  }
  await refused(() => hostingTransport('example-c03', {}), 'token-missing', 'no hosting token');
  await refused(() => platformTransport('exampledemoaaaaaaaaa', { env: {} }), 'token-missing', 'no Supabase token');
  await refused(() => webTransport('http://demo.example.invalid'), 'web-form', 'a centre address over http');
  assert.equal(hostingTokenName('c03'), 'CENTRES_HOSTING_TOKEN_C03');
  console.log('PASS T4 transports: the hosting transport sends read requests only (runtime and source), recorded shapes, values dropped, no token in any message');

  // ── T5 the wrapper generator, against WORKFLOWS ─────────────────────────────
  const repo = repoMigrations();
  const m150 = repo.find(m => m.version === '150'), m149 = repo.find(m => m.version === '149');
  assert.ok(m150 && m149, 'migrations 149 and 150 are in the checkout');
  const fakeDigests = (ceiling, extra = []) => ({ version: 1, ceiling, digests: Object.fromEntries(DIGEST_NAMES.map((n, i) => [n, {
    count: 10 + i + (ceiling === '150' ? 1 : 0), md5: createHash('md5').update(`${n}${ceiling}`).digest('hex'),
    keys: [...(n === 'relations' ? ['public.receipts', ...extra.filter(e => e.kind === 'r').map(e => e.k)] : []), ...(n === 'functions' ? extra.filter(e => e.kind === 'f').map(e => e.k) : [])],
  }])) });
  const pre = fakeDigests('149'), post = fakeDigests('150', [{ kind: 'r', k: 'centre_security.deployment' }, { kind: 'f', k: 'centre_security.guard_deployment()' }, { kind: 'f', k: 'centre_security.step_ok(jsonb)' }]);
  const probes = `do $probe$ begin if not exists (select 1 from centre_security.deployment) then raise exception 'R2_POST_PROBE_MARK: no mark'; end if; end $probe$;`;
  const w = makeWrapper({ migrationFile: m150.file, pre, post, probes });
  const fileText = readFileSync(m150.file, 'utf8');
  assert.equal(w.md5, m150.md5);
  assert.equal(w.prev, '149');
  // The statements of a file, in order, with their kind (comments dropped; DO blocks kept whole).
  const split = text => {
    const out = [];
    const lines = text.split('\n');
    let i = 0;
    const at = section => lines.findIndex(l => l.startsWith(`-- ${section}`));
    const s4 = at('§4'), s5 = at('§5');
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (i === s4) { out.push({ kind: 'body', text: lines.slice(s4 + 1, s5).join('\n') }); i = s5 - 1; continue; }
      if (!l.trim() || l.startsWith('--')) continue;
      const tag = /^do (\$[a-z_]+\$)/.exec(l)?.[1];
      if (tag) { let j = i; while (!lines[j].includes(`end ${tag}`)) j++; out.push({ kind: 'do', text: lines.slice(i, j + 1).join('\n') }); i = j; continue; }
      if (/^insert into supabase_migrations/.test(l)) { let j = i; while (!/\]\);$/.test(lines[j])) j++; out.push({ kind: 'insert', text: lines.slice(i, j + 1).join('\n') }); i = j; continue; }
      out.push({ kind: 'stmt', text: l.trim() });
    }
    return out;
  };
  const dry = split(w.dryrun), app = split(w.apply);
  // WORKFLOWS, « The wrapper », items 1–6, plus the handshake of plan NCS-r3 (target rule 3) at the head.
  assert.deepEqual(dry.slice(0, 3).map(s => s.text), ['begin;', "set local lock_timeout = '5s';", "set local statement_timeout = '60s';"], '1. begin, lock_timeout 5 s, a statement_timeout');
  assert.equal(dry[3].kind, 'do'); assert.match(dry[3].text, /R2_PRE_MARK/); assert.match(dry[3].text, new RegExp(`centre_key, state into v_key, v_state[\\s\\S]*'${PLACEHOLDER.replace(/[{}]/g, '\\$&')}'[\\s\\S]*'live'`), 'handshake: the mark names the centre, live');
  const preBlock = dry[4];
  assert.equal(preBlock.kind, 'do');
  assert.match(preBlock.text, /count\(\*\) from supabase_migrations\.schema_migrations\) <> 149[\s\S]*max\(version\)[\s\S]*is distinct from '149'[\s\S]*R2_PRE_LEDGER:/, '2. ledger count and maximum version');
  assert.match(preBlock.text, new RegExp(`version = '149'[\\s\\S]*md5\\(statements\\[1\\]\\) = '${m149.md5}'[\\s\\S]*R2_PRE_LEDGER_MD5`), '2. MD5 of the previous rows');
  assert.match(preBlock.text, /R2_PRE_LEDGER_ROWS/);
  assert.equal((preBlock.text.match(/R2_PRE_ABSENT/g) || []).length, 3, '2. the new objects are absent (one table, two functions)');
  assert.match(preBlock.text, /to_regclass\('centre_security\.deployment'\)/);
  assert.match(preBlock.text, /to_regprocedure\('centre_security\.step_ok\(jsonb\)'\)/);
  for (const n of DIGEST_NAMES) assert.match(preBlock.text, new RegExp(`v_digest->>'md5' <> '${pre.digests[n].md5}' or \\(v_digest->>'count'\\)::bigint <> ${pre.digests[n].count}[\\s\\S]{0,200}R2_PRE_DIGEST: digest ${n}`), `2. the catalogue digest ${n} equals the pre-image`);
  assert.equal(dry[5].kind, 'body');
  assert.equal(dry[5].text, migrationBody(fileText), '3. the migration body, verbatim');
  assert.ok(w.dryrun.includes(migrationBody(fileText)));
  assert.doesNotMatch(dry[5].text, /^begin;$|^commit;$/m, '3. without its own begin/commit');
  const insert = dry[6];
  assert.equal(insert.kind, 'insert', '4. the ledger row');
  const tag = /array\[(\$centres_file_[0-9a-f]{12}\$)/.exec(insert.text)[1];
  assert.equal(insert.text.slice(insert.text.indexOf(tag) + tag.length, insert.text.lastIndexOf(tag)), fileText, '4. statements = array[<file text>]');
  assert.match(insert.text, /\(version, name, statements\)\nvalues \('150', 'centre_deployment_mark', array\[/);
  assert.equal(dry[7].kind, 'do');
  assert.match(dry[7].text, /column_name = 'created_by'[\s\S]*set created_by = \(select p\.created_by from supabase_migrations\.schema_migrations p where p\.version = ''149''\) where version = ''150''/, '4. created_by copied from the previous row, where the ledger has the column');
  const post6 = dry[8];
  assert.match(post6.text, /<> 150 then\s+raise exception 'R2_POST_LEDGER/, '5. ledger count');
  assert.match(post6.text, new RegExp(`md5\\(statements\\[1\\]\\) = '${m150.md5}'[\\s\\S]*R2_POST_MD5`), '5. stored MD5 equals the reviewed file');
  assert.match(post6.text, /R2_POST_CREATED_BY/, '5. created_by');
  assert.match(post6.text, /R2_POST_MARK/);
  for (const n of DIGEST_NAMES) assert.match(post6.text, new RegExp(`v_digest->>'md5' <> '${post.digests[n].md5}'[\\s\\S]{0,200}R2_POST_DIGEST: digest ${n}`), `5. the catalogue digest ${n} equals a clean build at the new ceiling`);
  assert.equal(dry[9].text, probes, '5. functional probes, verbatim');
  assert.deepEqual(dry.slice(10).map(s => s.kind), ['do', 'stmt'], '6. the dry run ending');
  assert.match(dry[10].text, /raise exception 'DRYRUN_OK all 150 guards passed; centre=\{\{CENTRE_KEY\}\}'/, '6. the dry run raises DRYRUN_OK');
  assert.equal(dry[11].text, 'rollback;', '6. … and rolls back');
  assert.deepEqual(app.slice(10).map(s => s.text), ['commit;'], '6. the apply commits');
  assert.deepEqual(app.slice(0, 10), dry.slice(0, 10), 'the two files are the same up to the ending');
  assert.equal(dry.length, 12, 'nothing else in the dry run');
  // WORKFLOWS still describes these items (the comparison follows the document).
  const workflows = readFileSync(join(REPO_ROOT, 'docs/ai/WORKFLOWS.md'), 'utf8');
  const section = workflows.slice(workflows.indexOf('## Guarded release wrapper'), workflows.indexOf('## Production backup and restore proof'));
  for (const phrase of ['`begin`, `lock_timeout` 5 s and a `statement_timeout`', '(`R2_PRE_*`)', 'ledger count and maximum version', 'MD5 of the previous rows', 'the new objects are absent',
    'the catalog digest equals the pre-image', 'The migration body, verbatim, without its own `begin`/`commit`', '`statements = array[<file text>]`, `created_by` copied from the previous row',
    '(`R2_POST_*`)', 'stored MD5 equals the reviewed file', 'functional probes', 'the catalog digest equals a clean local build at the new ceiling', "`raise exception 'DRYRUN_OK …'` and `rollback`", 'the **apply** ends with `commit`']) {
    assert.ok(section.includes(phrase), `WORKFLOWS still says: ${phrase}`);
  }
  // The key is the only difference between two centres' files.
  const a = renderWrapper(w.apply, 'demo'), b = renderWrapper(w.apply, 'c03');
  const al = a.split('\n'), bl = b.split('\n');
  assert.equal(al.length, bl.length);
  const differing = al.map((l, i) => [l, bl[i]]).filter(([x, y]) => x !== y);
  assert.ok(differing.length > 0 && differing.every(([x, y]) => x.replaceAll('demo', 'c03') === y), 'only the key differs between centres');
  assert.doesNotMatch(a, /\{\{/);
  await refused(() => renderWrapper(w.apply, 'Demo'), 'centre-key-form', 'a key of another form');
  await refused(() => renderWrapper(w.apply, "demo'; drop table x; --"), 'centre-key-form', 'a key that would inject SQL');
  await refused(() => renderWrapper('select 1;', 'demo'), 'wrapper-form', 'a template without the key');
  assert.notEqual(makeWrapper({ migrationFile: m150.file, pre, post }).sha256, '', 'the pair has a fingerprint');
  // Refusals of the generator.
  await refused(() => makeWrapper({ migrationFile: m150.file, pre: fakeDigests('148'), post }), 'digests-ceiling', 'a pre-image at another ceiling');
  await refused(() => makeWrapper({ migrationFile: m150.file, pre, post: fakeDigests('149') }), 'digests-ceiling', 'a post-image at another ceiling');
  await refused(() => makeWrapper({ migrationFile: m150.file, pre, post, expect: 'any' }), 'usage', 'an expected state other than live or setup');
  await refused(() => makeWrapper({ migrationFile: m150.file, pre, post, probes: 'select 1;' }), 'probes-form', 'probes without a named error');
  await refused(() => makeWrapper({ migrationFile: m150.file, pre, post, probes: "do $p$ begin raise exception 'R2_POST_X'; end $p$; commit;" }), 'probes-form', 'probes with a commit');
  {
    const alt = join(work, 'alt'); mkdirSync(alt);
    writeFileSync(join(alt, '150_centre_deployment_mark.sql'), `${fileText}\n-- changed\n`);
    await refused(() => makeWrapper({ migrationFile: join(alt, '150_centre_deployment_mark.sql'), pre, post }), 'migration-differs', 'a migration file that differs from the repository');
    writeFileSync(join(alt, '151_not_in_repo.sql'), 'select 1;\n');
    await refused(() => makeWrapper({ migrationFile: join(alt, '151_not_in_repo.sql'), pre, post }), 'migration-not-in-repository', 'a migration that is not in the repository');
  }
  await refused(() => migrationBody('begin;\nselect 1;\n'), 'migration-form', 'begin without commit');
  await refused(() => migrationBody('select 0;\nbegin;\nselect 1;\ncommit;\n'), 'migration-form', 'a statement outside the transaction');
  await refused(() => migrationBody('begin;\n\\set x 1\ncommit;\n'), 'migration-form', 'a psql command');
  await refused(() => migrationBody('begin;\nselect 1;\ncommit;\nbegin;\nselect 2;\ncommit;\n'), 'migration-form', 'two transactions');
  assert.equal(migrationBody('-- c\nselect 1;\n'), '-- c\nselect 1;\n', 'a file without its own transaction is taken whole');
  console.log('PASS T5 wrapper generator: the pair for migration 150 equals, statement for statement, WORKFLOWS « The wrapper » (with the handshake at the head); only the key differs per centre; refusals');

  // ── T6 the nine digest files ────────────────────────────────────────────────
  assert.deepEqual(Object.keys(DIGEST_FILES), DIGEST_NAMES, 'exactly the nine digests, in order');
  const appCte = new Set();
  for (const name of DIGEST_NAMES) {
    const text = readFileSync(DIGEST_FILES[name], 'utf8');
    const code = text.split('\n').filter(l => !/^\s*--/.test(l)).join('\n').trim();
    assert.ok(code.startsWith('set transaction read only;\nset local search_path = pg_catalog, pg_temp;\n'), `${name}: read-only first, then the fixed search path`);
    assert.equal((code.match(/;\s*(\n|$)/g) || []).length, 3, `${name}: the two opening statements and one query`);
    assert.doesNotMatch(digestQuery(name), /;\s*$|set transaction|search_path =/, `${name}: the embedded form`);
    assert.match(code, /'path', current_setting\('search_path'\)/, `${name}: it reports the path it ran under`);
    assert.doesNotMatch(text, /\$\$|\{\{/, `${name}: embeddable in a DO block`);
    assert.doesNotMatch(code, /\b(insert|update|delete|truncate|drop|alter|create|grant|revoke)\b/i, `${name}: reads only`);
    appCte.add(/with app as \([\s\S]*?\n\)/.exec(text)[0]);
  }
  assert.equal(appCte.size, 1, 'the nine files use the same list of application schemas');
  console.log('PASS T6 nine digest files: read-only first, a fixed search path, one query each, embeddable, the same application schemas');

  // ── T7 no option skips a guard ──────────────────────────────────────────────
  const optionsOf = file => [...readFileSync(join(REPO_ROOT, file), 'utf8').matchAll(/'(--[a-z-]+)'/g)].map(m => m[1]);
  const uniq = list => [...new Set(list)].sort();
  assert.deepEqual(uniq(optionsOf('scripts/centres/status.mjs')), ['--centre', '--out', '--reference', '--reference-file', '--target']);
  // update.mjs: its own options, plus the read-only git flags of the U9 source check (git status, ls-tree).
  assert.deepEqual(uniq(optionsOf('scripts/centres/update.mjs')), ['--approval', '--commit', '--ignored', '--name-only', '--porcelain', '--slug', '--stack']);
  assert.deepEqual([...readFileSync(join(REPO_ROOT, 'scripts/centres/update.mjs'), 'utf8').matchAll(/'(--(?:ignored|name-only|porcelain))'/g)].length, 3, 'the git flags appear only in the source check');
  assert.deepEqual(uniq(optionsOf('scripts/centres/make-wrapper.mjs')), ['--expect', '--migration', '--migrations-dir', '--out', '--post', '--pre', '--probes', '--statement-timeout']);
  assert.deepEqual(uniq(optionsOf('scripts/centres/lib/transport.mjs')), ['--no-verify-jwt', '--project-ref', '--workdir'], 'the CLI is never called with --yes or a skip');
  for (const file of readdirSync(join(REPO_ROOT, 'scripts/centres'), { recursive: true }).filter(f => /\.(mjs|sql|json)$/.test(f))) {
    const text = readFileSync(join(REPO_ROOT, 'scripts/centres', file), 'utf8');
    assert.ok(!/--(yes|force|skip|no-dry|no-confirm|unsafe)\b|session_replication_role|disable\s+trigger|db\s+push|\bdecrypt=true/i.test(text), `${file}: no skip, no trigger switch, no db push, no decrypted value`);
  }
  console.log('PASS T7 no option skips the handshake, a dry run, a target check or the typed key; no db push, no trigger switch');

  // ── T8 no reference, address, key or centre name in the tools ───────────────
  const toolFiles = [...readdirSync(join(REPO_ROOT, 'scripts/centres'), { recursive: true }).filter(f => /\.(mjs|sql|json|md)$/.test(f)).map(f => join('scripts/centres', f)),
    'scripts/test-centres-tools.mjs', 'scripts/test-centres-update-local.mjs'];
  const CENTRE_NAME = new RegExp(['eng', 'lish', '\\s*', 'hil', 'ls'].join(''), 'i'); // spelled in pieces so that this file passes its own scan
  for (const file of toolFiles) {
    const text = readFileSync(join(REPO_ROOT, file), 'utf8');
    // A hosted reference is 20 lower-case letters; only the synthetic ones (« example… », one letter repeated) may appear.
    const refs = [...text.matchAll(/(?<![A-Za-z])[a-z]{20}(?![A-Za-z])/g)].map(m => m[0]).filter(r => !r.startsWith('example') && !/^([a-z])\1+$/.test(r));
    assert.deepEqual(refs, [], `${file}: no project reference`);
    assert.ok(!/\.supabase\.co\b|\.vercel\.app\b|eyJ[A-Za-z0-9_-]{10,}|\b(sk|re|sbp|vcp)_[A-Za-z0-9]{16,}/.test(text), `${file}: no hosted address or key`);
    assert.ok(!CENTRE_NAME.test(text), `${file}: no centre name`);
    assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[a-z]{2,}/.test(text), `${file}: no e-mail address`);
  }
  console.log(`PASS T8 no project reference, hosted address, key, e-mail address or centre name in ${toolFiles.length} files`);

  // ── T9 the guide's credentials table is the code's (review round 1, I1) ─────
  const guide = readFileSync(join(REPO_ROOT, 'scripts/centres/README.md'), 'utf8');
  const tableText = guide.slice(guide.indexOf('| Command | Supabase | Hosting | Other |'), guide.indexOf('\n\n', guide.indexOf('| Command | Supabase | Hosting | Other |')));
  const rows = tableText.split('\n').slice(2).map(r => r.split('|').slice(1, -1).map(c => c.trim()));
  const fromGuide = {};
  for (const [names, supa, host] of rows) {
    const commands = [...names.matchAll(/`([^`]+)`/g)].map(m => m[1].replace(/^centres (update )?/, ''));
    const cell = text => (/^None\b/.test(text) ? 'none' : /^`[A-Z_<>]+`, (required and read|required, not read)\b/.exec(text)?.[1] ?? `unreadable: ${text.slice(0, 40)}`);
    for (const c of commands) fromGuide[c] = { supabase: cell(supa), hosting: cell(host) };
  }
  assert.deepEqual(fromGuide, JSON.parse(JSON.stringify(COMMAND_CREDENTIALS)), 'the guide names, per command, what the code requires and reads');
  assert.ok(rows.filter(r => /CENTRES_HOSTING_TOKEN_<KEY>/.test(r[2])).every(r => /^`CENTRES_HOSTING_TOKEN_<KEY>`/.test(r[2])), 'the hosting cells name the variable');
  // « Required »: a hosted centre's transports are refused without its hosting token, as the guide says.
  const hostedCentre = { key: 'c01', kind: 'client', state: 'live', supabase_ref: 'qqqqqqqqqqqqqqqqqqqq', hosting_project: 'synthetic-hosting-project', url: null };
  await refused(() => defaultTransports(hostedCentre, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic' } }), 'token-missing', 'a hosted centre without its hosting token');
  assert.ok(defaultTransports(hostedCentre, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic', [hostingTokenName('c01')]: 'synthetic' } }).hosting, 'with it, the hosting transport is built');
  console.log('PASS T9 the guide\'s credentials table equals COMMAND_CREDENTIALS; a hosted centre is refused without its hosting token');

  // ── T10 U9 deploys the reviewed source only (review round 1, I2) ────────────
  const fnRoot = join(work, 'fn-repo');
  const fput = (path, text) => { mkdirSync(join(fnRoot, path, '..'), { recursive: true }); writeFileSync(join(fnRoot, path), text); };
  const fgit = (...a) => execFileSync('git', ['-c', 'user.name=centres-test', '-c', 'user.email=centres-test', '-c', 'commit.gpgsign=false', ...a], { cwd: fnRoot, encoding: 'utf8' }).trim();
  fput('supabase/functions/fnx/index.ts', "import { a } from './a.mjs';\nimport { s } from '../_shared/s.mjs';\nexport default () => a + s;\n");
  fput('supabase/functions/fnx/a.mjs', 'export const a = 1;\n');
  fput('supabase/functions/_shared/s.mjs', "export { t as s } from './t.mjs';\n");
  fput('supabase/functions/_shared/t.mjs', 'export const t = 2;\n');
  fput('supabase/functions/_shared/unused.mjs', 'export const u = 3;\n');
  fput('supabase/config.toml', 'project_id = "x"\n\n[functions.fnx]\nverify_jwt = false\n\n[functions.other]\nverify_jwt = true\n');
  fput('.gitignore', '*.log\n');
  fgit('init', '-q'); fgit('add', '.'); fgit('commit', '-q', '-m', 'one');
  const firstCommit = fgit('rev-parse', 'HEAD');
  const src = functionSource('fnx', { root: fnRoot });
  assert.deepEqual(src.files, ['supabase/config.toml#functions.fnx', 'supabase/functions/_shared/s.mjs', 'supabase/functions/_shared/t.mjs', 'supabase/functions/fnx/a.mjs', 'supabase/functions/fnx/index.ts'], 'the folder, the shared files it imports (followed through), its config section; not an unused shared file');
  const fnApproval = { slug: 'fnx', commit: firstCommit, source_sha256: src.sha256 };
  assert.equal(assertFunctionSource(fnApproval, { root: fnRoot }).sha256, src.sha256, 'the right source passes');
  assert.equal(functionSource('fnx', { root: fnRoot, commit: firstCommit }).sha256, src.sha256, 'the commit holds the same source');
  const fnRefused = (code, what) => refused(() => assertFunctionSource(fnApproval, { root: fnRoot }), code, what);
  const original = readFileSync(join(fnRoot, 'supabase/functions/fnx/a.mjs'), 'utf8');
  fput('supabase/functions/fnx/a.mjs', original.replace('1', '2'));
  await fnRefused('function-source-dirty', 'one changed byte, not committed');
  fput('supabase/functions/fnx/a.mjs', original);
  fput('supabase/functions/_shared/t.mjs', 'export const t = 9;\n');
  await fnRefused('function-source-dirty', 'one changed byte in a shared file it imports');
  fgit('checkout', '--', 'supabase/functions/_shared/t.mjs');
  fput('supabase/functions/fnx/extra.mjs', 'export const e = 1;\n');
  await fnRefused('function-source-dirty', 'an extra untracked file');
  rmSync(join(fnRoot, 'supabase/functions/fnx/extra.mjs'));
  fput('supabase/functions/fnx/debug.log', 'x\n');
  await fnRefused('function-source-dirty', 'an extra ignored file');
  rmSync(join(fnRoot, 'supabase/functions/fnx/debug.log'));
  assert.equal(assertFunctionSource(fnApproval, { root: fnRoot }).sha256, src.sha256, 'back to the approved source');
  fput('supabase/functions/fnx/a.mjs', original.replace('1', '2')); fgit('commit', '-q', '-am', 'two');
  await fnRefused('function-source', 'one changed byte, committed: the checkout is no longer the approved source');
  await refused(() => assertFunctionSource({ ...fnApproval, commit: fgit('rev-parse', 'HEAD'), source_sha256: functionSource('fnx', { root: fnRoot }).sha256.replace(/^./, c => (c === '0' ? '1' : '0')) }, { root: fnRoot }), 'function-source', 'a fingerprint that is not the checkout\'s');
  await refused(() => assertFunctionSource({ ...fnApproval, source_sha256: functionSource('fnx', { root: fnRoot }).sha256 }, { root: fnRoot }), 'function-commit', 'the wrong commit (it holds another source)');
  await refused(() => assertFunctionSource({ ...fnApproval, commit: 'e'.repeat(40) }, { root: fnRoot }), 'function-commit', 'a commit not in the repository');
  fput('supabase/functions/fnx/added.mjs', 'export const n = 1;\n'); fgit('add', '.'); fgit('commit', '-q', '-m', 'three');
  const three = functionSource('fnx', { root: fnRoot });
  assert.notEqual(three.sha256, functionSource('fnx', { root: fnRoot, commit: fgit('rev-parse', 'HEAD~1') }).sha256, 'an extra committed file changes the fingerprint');
  fput('supabase/config.toml', 'project_id = "x"\n\n[functions.fnx]\nverify_jwt = true\n\n[functions.other]\nverify_jwt = true\n'); fgit('commit', '-q', '-am', 'four');
  assert.notEqual(functionSource('fnx', { root: fnRoot }).sha256, three.sha256, 'the function\'s config section is part of the source');
  fput('supabase/config.toml', 'project_id = "y"\n\n[functions.fnx]\nverify_jwt = true\n\n[functions.other]\nverify_jwt = false\n'); fgit('commit', '-q', '-am', 'five');
  assert.equal(functionSource('fnx', { root: fnRoot }).sha256, functionSource('fnx', { root: fnRoot, commit: fgit('rev-parse', 'HEAD~1') }).sha256, 'other sections of the config are not');
  fput('supabase/functions/fnx/index.ts', "import { x } from '../../../src/x.mjs';\n"); fgit('commit', '-q', '-am', 'six');
  await refused(() => functionSource('fnx', { root: fnRoot }), 'function-source', 'an import outside supabase/functions');
  console.log('PASS T10 U9 source: the folder, its shared imports and config section; refused for one changed byte (uncommitted, committed, in a shared file), an extra file (untracked, ignored), the wrong or an unknown commit, an import outside the functions');

  // ── T11 backups tied to their centre; the pre-check's first statement (review round 1, I4) ──
  const now11 = new Date('2026-12-26T12:00:00Z');
  const bdir = (name, record, extraFiles = {}) => {
    const dir = join(work, name);
    mkdirSync(dir, { mode: 0o700 });
    chmodSync(dir, 0o700);
    const files = { 'dump.sql': `-- synthetic ${name}\n`, ...extraFiles };
    for (const [f, t] of Object.entries(files)) writeFileSync(join(dir, f), t, { mode: 0o600 });
    const sums = Object.entries(files).map(([f, t]) => `${createHash('sha256').update(t).digest('hex')}  ${f}`).join('\n') + '\n';
    writeFileSync(join(dir, 'SHA256SUMS'), sums, { mode: 0o600 });
    if (record) writeFileSync(join(dir, BACKUP_RECORD), JSON.stringify({ version: 1, sums_sha256: createHash('sha256').update(sums).digest('hex'), signed_off_by: 'operator', ...record }), { mode: 0o600 });
    return dir;
  };
  const centres11 = [{ key: 'demo', kind: 'demo', supabase_ref: 'local:d' }, { key: 'home', kind: 'home', supabase_ref: 'local:h' }, { key: 'c01', kind: 'client', supabase_ref: 'local:c' }];
  const loaded11 = backup => ({ approval: { backup: { max_age_hours: 24, ...backup } }, order: centres11, at: x => x, pre: { ceiling: '150' }, upgraded: [] });
  const full = (key, over = {}) => ({ kind: 'full', centre: key, supabase_ref: centres11.find(c => c.key === key).supabase_ref, ceiling: '150', taken_at: '2026-12-26T08:00:00Z', restore_proved: { at: '2026-12-26T10:00:00Z', how: 'restore_all.sh on a private stack, counts equal' }, ...over });
  const exp = (over = {}) => ({ kind: 'export', centre: null, supabase_ref: null, ceiling: '150', taken_at: '2026-12-26T08:00:00Z', restore_proved: null, ...over });
  assert.match(checkBackup(loaded11({ kind: 'export', folder: bdir('b-exp', exp()) }), { now: now11 })[0], /one export from the clean build at 150 serves every centre: 1 file\(s\) verified, taken 2026-12-26T08:00:00Z, signed off/);
  const bRefused = (backup, code, what, opts = { now: now11 }) => refused(() => checkBackup(loaded11(backup), opts), code, what);
  await bRefused({ kind: 'export', folder: bdir('b-norec', null) }, 'backup-record', 'an export without its record');
  await bRefused({ kind: 'export', folder: bdir('b-exp149', exp({ ceiling: '149' })) }, 'backup-record', 'an export from another clean build');
  await bRefused({ kind: 'export', folder: bdir('b-expfull', full('home')) }, 'backup-record', 'a full dump given as the export');
  const stale = bdir('b-stale', exp());
  writeFileSync(join(stale, 'more.sql'), 'x\n', { mode: 0o600 });
  writeFileSync(join(stale, 'SHA256SUMS'), `${readFileSync(join(stale, 'SHA256SUMS'), 'utf8')}${createHash('sha256').update('x\n').digest('hex')}  more.sql\n`, { mode: 0o600 });
  await bRefused({ kind: 'export', folder: stale }, 'backup-record', 'a record that vouches for an earlier SHA256SUMS');
  await bRefused({ kind: 'export', folder: bdir('b-old', exp({ taken_at: '2026-12-24T08:00:00Z' })) }, 'backup-date', 'an export older than the limit');
  await bRefused({ kind: 'export', folder: bdir('b-future', exp({ taken_at: '2026-12-27T08:00:00Z' })) }, 'backup-date', 'a date in the future');
  const fh = bdir('b-home', full('home')), fc = bdir('b-c01', full('c01'));
  assert.deepEqual(checkBackup(loaded11({ kind: 'full', folders: { home: fh, c01: fc } }), { now: now11 }).map(l => l.split(':')[0]), ['demo', 'home', 'c01']);
  await bRefused({ kind: 'full', folders: { home: fh, c01: fh } }, 'backup-shared', 'one folder for two centres');
  await bRefused({ kind: 'full', folders: { home: fh, c01: bdir('b-c01-other', full('home')) } }, 'backup-record', 'the folder of another centre');
  await bRefused({ kind: 'full', folders: { home: fh, c01: bdir('b-c01-ref', full('c01', { supabase_ref: 'local:x' })) } }, 'backup-record', 'the folder of another project');
  await bRefused({ kind: 'full', folders: { home: fh, c01: bdir('b-c01-norestore', full('c01', { restore_proved: null })) } }, 'backup-restore', 'a dump whose restore was not proved');
  await bRefused({ kind: 'full', folders: { home: fh, c01: bdir('b-c01-early', full('c01', { restore_proved: { at: '2026-12-26T07:00:00Z', how: 'before the dump' } })) } }, 'backup-restore', 'a restore proof older than the dump');
  await bRefused({ kind: 'full', folders: { home: fh, c01: bdir('b-c01-old', full('c01', { taken_at: '2026-12-20T08:00:00Z', restore_proved: { at: '2026-12-20T09:00:00Z', how: 'old proof' } })) } }, 'backup-date', 'a dump older than the limit');
  assert.match(checkBackup({ ...loaded11({ kind: 'full', folders: { c01: fc } }), upgraded: ['home'] }, { now: now11 })[1], /home: upgraded earlier; nothing is written to it/);
  assert.ok(firstStatementIsReadOnly('-- a pre-check\n\nset transaction read only;\nselect 1;'));
  assert.ok(!firstStatementIsReadOnly('select 1;\nset transaction read only;'), 'read-only on a later line is refused');
  assert.ok(!firstStatementIsReadOnly('/* x */ set transaction read only;\nselect 1;'), 'a block comment before it is refused');
  assert.ok(!firstStatementIsReadOnly('set transaction read only; delete from t;'), 'a second statement on the same line is refused');
  console.log('PASS T11 backups: each folder\'s signed-off record names its centre and project (or the clean build), its date within the limit, a restore proved after it; one folder for two centres, a stale or missing record refused; the pre-check\'s first statement is read-only');

  // ── T12 the online add-on (plan CRF-r2) ─────────────────────────────────────
  {
    const at150 = [{ version: '150' }], at151 = [{ version: '150' }, { version: '151' }];
    const ON = { online: true }, OFF = { online: false };
    const state = (offered, row = null, programmes = 2) => ({ programmes, offered, row });
    const row = v => ({ available: v, enabled: v });
    // (a) at any ceiling: the two online programmes against the register line (programmes.active).
    assert.deepEqual(onlineDifferences(state(2), ON, at150), [], 'home at 150: both offered, register online');
    assert.deepEqual(onlineDifferences(state(0), OFF, at150), [], 'client at 150: both retired, register without the add-on');
    assert.match(onlineDifferences(state(2), OFF, at150)[0], /2 of the 2 online programmes offered, the register line says no add-on/, 'offered while the register says none');
    assert.match(onlineDifferences(state(0), ON, at150)[0], /0 of the 2 online programmes offered, the register line says online/, 'retired while the register says online');
    assert.equal(onlineDifferences(state(1), ON, at150).length, 1, 'one of each: drift');
    assert.equal(onlineDifferences(state(1), OFF, at150).length, 1);
    assert.match(onlineDifferences(state(0, null, 3), OFF, at150)[0], /3 programme\(s\) of the system line online, expected 2/);
    // (b) only once the ledger holds 151: the switch row's « available ».
    assert.deepEqual(onlineDifferences(state(0, null), OFF, at150), [], 'at 150 the row is not compared (the release\'s own first step passes)');
    assert.deepEqual(onlineDifferences(state(2, row(true)), ON, at151), []);
    assert.deepEqual(onlineDifferences(state(0, row(false)), OFF, at151), []);
    assert.deepEqual(onlineDifferences(state(0, { available: false, enabled: true }), OFF, at151), [], 'only available is compared');
    assert.match(onlineDifferences(state(0, row(true)), OFF, at151)[0], /switch is available, the register line says no add-on/);
    assert.match(onlineDifferences(state(2, row(false)), ON, at151)[0], /switch is not available, the register line says online/);
    assert.match(onlineDifferences(state(2, null), ON, at151)[0], /ledger holds 151 and the « online » switch row is missing/);
    // checkCentre reads the add-on of a live centre only: a centre in set-up is not compared.
    const repo = repoMigrations();
    const EMPTY_MD5 = createHash('md5').update('').digest('hex');
    let onlineReads = 0;
    const fakeDb = (mark, online) => ({ read(sql) {
      if (sql === ONLINE_SQL) { onlineReads++; return JSON.stringify(online); }
      if (sql === LEDGER_SQL) return JSON.stringify(repo.map(m => ({ version: m.version, name: m.name, md5: m.md5, parts: 1 })));
      if (sql === MARK_SQL) return mark;
      if (sql === JOBS_SQL || sql === UNGUARDED_SQL) return '[]';
      const name = Object.keys(DIGEST_FILES).find(n => readFileSync(DIGEST_FILES[n], 'utf8') === sql);
      if (name) return JSON.stringify({ digest: name, path: 'pg_catalog, pg_temp', count: 0, md5: EMPTY_MD5, keys: [], ...(name === 'triggers' ? { entries: [] } : {}) });
      throw new Error('unexpected read ' + sql.slice(0, 50));
    } });
    const ref = { ceiling: repo.at(-1).version, digests: Object.fromEntries(Object.keys(DIGEST_FILES).map(n => [n, { count: 0, md5: EMPTY_MD5, keys: [] }])) };
    const setup = await checkCentre({ key: 'c01', kind: 'client', state: 'setup', online: false }, { db: fakeDb('c01|setup', state(2)), reference: ref, expectedCeiling: ref.ceiling, state: undefined });
    assert.equal(onlineReads, 0, 'a centre in set-up: its programmes are still offered until N4, not read');
    assert.ok(!setup.drift.some(d => /online add-on/.test(d)));
    const live = await checkCentre({ key: 'c01', kind: 'client', state: 'live', online: false }, { db: fakeDb('c01|live', state(2, row(false))), reference: ref, expectedCeiling: ref.ceiling, state: undefined });
    assert.equal(onlineReads, 1);
    assert.ok(live.drift.some(d => /2 of the 2 online programmes offered, the register line says no add-on/.test(d)), 'a live centre is compared');
    const good = await checkCentre({ key: 'c01', kind: 'client', state: 'live', online: false }, { db: fakeDb('c01|live', state(0, row(false))), reference: ref, expectedCeiling: ref.ceiling, state: undefined });
    assert.ok(good.lines.some(l => /^online add-on off: 0 of 2 online programmes offered, switch available false, as the register line says$/.test(l)), good.lines.join('\n'));
    // N4 and R1: « online » from the sheet's add-on field, never from its list.
    const reference = JSON.parse(readFileSync(join(REPO_ROOT, 'scripts/centres/reference-settings.json'), 'utf8'));
    assert.deepEqual(reference.modules, ['crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios', 'online'], 'nine switch names');
    assert.deepEqual(reference.modules_never_on, ['crm']);
    const sheetSchema = JSON.parse(readFileSync(join(REPO_ROOT, 'scripts/centres/schema/sheet.schema.json'), 'utf8'));
    assert.ok(!sheetSchema.properties.modules.items.enum.includes('online'), 'the sheet\'s list never names online: the add-on has one place');
    const sheet = JSON.parse(readFileSync(join(REPO_ROOT, 'scripts/centres/schema/sheet.example.json'), 'utf8'));
    const n4 = s => operatorFile({ key: 'c01', sheetSha256: 'a'.repeat(64), steps: [], ceiling: repo.at(-1).version, record: { name: 'N4', at: '2026-12-28T00:00:00Z', commit: 'b'.repeat(40) }, dry: true, sheet: s, reference });
    const onArray = text => /m\.module_key = any\((array\[[^\]]*\]|array\[''\])::text\[\]\)/.exec(text)[1];
    assert.equal(sheet.online, false);
    assert.ok(!onArray(n4(sheet)).includes("'online'"), 'N4: online stays off when the sheet says no add-on');
    assert.ok(onArray(n4({ ...sheet, online: true })).includes("'online'"), 'N4: online on only when the sheet says the add-on (refused in version 1 by the sheet check)');
    assert.match(n4(sheet), /array\['assessments', 'certificates', 'crm', 'dismissal', 'family_portal', 'messages', 'online', 'portfolios', 'teacher_portal'\]::text\[\]/, 'N4 compares with the nine names');
    assert.match(n4(sheet), /NEW_N4_MODULES: the switches are not the nine of the registry/);
    const modulesOf = (list, online) => Object.fromEntries(reference.modules.map(m => [m, (m === 'online' ? online : list.includes(m)) ? [true, true] : [false, false]]));
    const r1 = (f, s) => { try { return requirementChecks(f, { sheet: s, reference, jobs: [] }).find(c => c.name === 'R1'); } catch (error) { return { error }; } };
    const r1ok = (mods, s) => { const r = r1({ modules: mods, policies: [], identity: {}, logo_sha256: '', receipt: {}, business: { receipts: 0 }, counter: [], receipt_rule: {}, programmes: [], age_bands: [], terms: [], history_levels: [], app_config: [], vault: {} }, s); assert.ok(!r.error, String(r.error)); return r.ok; };
    assert.equal(r1ok(modulesOf(sheet.modules, false), sheet), true, 'R1: a new centre, online off, passes');
    assert.equal(r1ok(modulesOf(sheet.modules, true), sheet), false, 'R1: online on while the sheet says no add-on fails');
    assert.equal(r1ok(Object.fromEntries(Object.entries(modulesOf(sheet.modules, false)).filter(([k]) => k !== 'online')), sheet), false, 'R1: eight switches fail');
    assert.equal(r1ok(modulesOf(sheet.modules, true), { ...sheet, online: true }), true, 'R1: online follows the sheet\'s field');
    console.log('PASS T12 online add-on: status compares a live centre\'s programmes with its register line at any ceiling and its switch from 151, a centre in set-up not; N4 and R1 take online from the sheet\'s field; nine names');
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log('PASS test-centres-tools');
