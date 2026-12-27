// Transports (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »; security points 4 and 6).
//
//  * Database. A local stack: psql on the stack's own [db] port, after the local stack guard. A hosted
//    project: Supabase's query interface, called directly over HTTPS with the Supabase token from the
//    environment (never on a command line), one request per file, sent once (plan, « Implementation
//    record — hosted database transport », 2026-12-26: the plan named `supabase db query --linked`, whose
//    first hosted use stopped before any read). Reads go to the READ-ONLY form, which the platform runs as
//    its read-only role; before the first read the transport proves that role (bypasses row security,
//    reads every table, starts every transaction read-only), so that a read can never return less than the
//    database holds without stopping. Each read file keeps its own `set transaction read only;`. A read
//    that must decrypt the vault (the proof's facts) goes to the general form with `read_only: true`.
//    Writes (a wrapper, a step file) go to the general form with exactly the body the pinned CLI sends
//    (`{"query": …}`); a file holds its own transaction.
//  * Platform (Supabase's interface): reads of the project list, the receipt function's version and the
//    four Auth templates; one write, the function's deployment (U9), through the pinned CLI.
//  * Hosting (Vercel): READS ONLY. The request function refuses any method but GET (security point 6:
//    the hosting offers no read-only token, so the limit is the scripts' own).
//  * Web: anonymous GETs of a centre's public address.
// No transport prints, logs or returns a token or a secret value: responses are cut down to the fields
// the scripts compare (names, versions, states, fingerprints) as soon as they arrive. A refusal names its
// cause (the answer's status class, a database error's SQLSTATE) and never quotes a platform answer.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refuse, REPO_ROOT } from './register.mjs';
import { assertCliTokenForm, assertPinnedCli, parseTarget, resolveLocal } from './target.mjs';

function withPrivateFile(text, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'centres-'));
  try {
    const file = join(dir, 'q.sql');
    writeFileSync(file, text, { mode: 0o600 });
    return fn(file, dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// The rows a hosted query returns: the documented answer is 201 with a JSON array of row objects (the
// last statement's rows). Anything but a list of rows is refused, so a change of shape stops instead of
// being misread.
export function parseRemoteRows(stdout) {
  let parsed;
  try { parsed = JSON.parse(String(stdout).trim()); } catch { refuse('transport-output', 'the hosted query output is not JSON'); }
  const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rows) ? parsed.rows : null;
  if (!rows) refuse('transport-output', 'the hosted query output holds no list of rows');
  return rows;
}
// The rows of an answer, or null when it holds no list of rows (never a refusal: a write's caller decides).
export function rowsOf(text) {
  try { const parsed = JSON.parse(String(text).trim()); return Array.isArray(parsed) ? parsed : null; } catch { return null; }
}
// A write succeeded only when the interface answered 201 with a list of rows. Any other status, a 201
// holding an error or anything but rows, and a lost answer are failures: never taken for a success.
export function writeProblem(answer) {
  return answerProblem(answer) ?? (rowsOf(answer.text) === null ? 'the outcome is unknown: an unreadable answer (201, no list of rows)' : null);
}
// The value of the last row's first column as text, as psql would print it for the same read: the
// interface returns values typed (review I1 of #275, 2026-12-27): a boolean as true/false (psql: t/f), a
// number as a number, a json or jsonb column as an object or a list (psql: its JSON text), null as null
// (psql: nothing). Callers compare through isTrue (steps/database.mjs) and JSON.parse/Number, which take
// both forms; an object is never turned into « [object Object] ».
export const lastValue = rows => {
  const row = rows.at(-1);
  if (row === undefined) return '';
  const value = Array.isArray(row) ? row[0] : Object.values(row)[0];
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

// ── Hosted database requests ──────────────────────────────────────────────────
// The three forms, and nothing else (tested: a read can leave only through the read-only form).
//   read   POST /v1/projects/{ref}/database/query/read-only  « Run a sql query as supabase_read_only_user »
//   vault  POST /v1/projects/{ref}/database/query  {query, read_only: true}: the read of the proof's facts,
//          which decrypts two vault entries (the read-only role may not decrypt: shown on a local stack)
//   write  POST /v1/projects/{ref}/database/query  {query}: the request of the pinned CLI's `db query --linked`
export const QUERY_FORMS = Object.freeze({
  read: Object.freeze({ suffix: '/database/query/read-only', body: sql => ({ query: sql }) }),
  vault: Object.freeze({ suffix: '/database/query', body: sql => ({ query: sql, read_only: true }) }),
  write: Object.freeze({ suffix: '/database/query', body: sql => ({ query: sql }) }),
});
export function queryRequest(ref, form, sql) {
  const f = QUERY_FORMS[form];
  if (!f) refuse('transport-form', 'not a form of the query interface');
  const target = parseTarget(ref);
  if (target.kind !== 'remote') refuse('platform-local', `${target.label}: the query interface is for hosted projects only`);
  if (form !== 'write' && !firstStatementReadOnly(sql)) refuse('transport-read-form', 'a read starts with « set transaction read only; »');
  return { method: 'POST', path: `/v1/projects/${target.ref}${f.suffix}`, body: JSON.stringify(f.body(sql)) };
}
const firstStatementReadOnly = sql => /^\s*set transaction read only;/.test(String(sql).replace(/^(\s*--[^\n]*\n)+/, ''));

// The role the read-only form runs as, proved before the first read of a transport. A role that does not
// bypass row security, or does not read every table, would see a mark-less, account-less database with no
// scheduled job (shown on a local stack) without any error: such a role stops the tools here.
export const ROLE_SQL = `set transaction read only;
select json_build_object('role', current_user,
  'bypass_rls', (select rolbypassrls from pg_catalog.pg_roles where rolname = current_user),
  'read_all', pg_catalog.pg_has_role(current_user, 'pg_read_all_data', 'MEMBER'),
  'starts_read_only', pg_catalog.current_setting('default_transaction_read_only'),
  'read_only', pg_catalog.current_setting('transaction_read_only'))::text;`;
export const READ_ROLE = 'supabase_read_only_user';
export function checkReadRole(raw) {
  let r;
  try { r = JSON.parse(raw); } catch { refuse('read-role', 'the role of the read-only form could not be read'); }
  const wrong = [];
  if (r?.role !== READ_ROLE) wrong.push(`it runs as ${/^[a-z_][a-z0-9_]{0,62}$/.test(String(r?.role)) ? r.role : 'another role'}, not ${READ_ROLE}`);
  if (r?.bypass_rls !== true) wrong.push('it does not bypass row security (rows would be hidden)');
  if (r?.read_all !== true) wrong.push('it does not read every table (pg_read_all_data)');
  if (r?.starts_read_only !== 'on') wrong.push('it does not start every transaction read-only');
  if (r?.read_only !== 'on') wrong.push('the read did not run in one read-only transaction');
  if (wrong.length) refuse('read-role', `the read-only form cannot be trusted for the tools' reads: ${wrong.join('; ')}`);
  return r;
}

// A database error in an answer: its SQLSTATE always, its first line only for classes whose messages hold
// object names and never a value (syntax and access rules, read-only transaction, unsupported feature,
// cancellation and resources). Every other class gives the SQLSTATE alone.
const NAMES_ONLY = /^(42|25|0A|57|53|54|3D|3F)/;
export function databaseMessage(text) {
  let message = null;
  try { const body = JSON.parse(String(text)); if (typeof body?.message === 'string') message = body.message; } catch { /* not JSON */ }
  return message !== null && /ERROR:/.test(message) ? message : null;
}
export function databaseError(text) {
  const message = databaseMessage(text);
  if (message === null) return null;
  const m = /ERROR:\s+([0-9A-Z]{5}):\s*([^\n]*)/.exec(message);
  if (!m) return { sqlstate: null, line: null };
  return { sqlstate: m[1], line: NAMES_ONLY.test(m[1]) ? m[2].replace(/\$[A-Za-z0-9_]*\$.*$/, '').slice(0, 120).trim() : null };
}
// Why a request did not give a usable answer: never a body, never a token.
export function answerProblem(answer) {
  if (!answer || typeof answer !== 'object') return 'the outcome is unknown: no answer came back';
  if (answer.failure === 'unreachable') return `the platform could not be reached (${answer.detail || 'nothing was sent'})`;
  if (answer.failure) return `the outcome is unknown: no complete answer came back (${answer.detail || 'connection lost'})`;
  const s = answer.status;
  if (s === 201) return null;
  if (s === 401) return 'the key was refused (401): the token is not accepted';
  if (s === 403) return 'a permission is missing (403): the token lacks the permission this request needs';
  if (s === 404) return 'not found (404): no project with this reference is reached with this token';
  if (s === 429) return 'rate limited (429): wait, then run the command again';
  const db = databaseError(answer.text);
  if (db) return `the database refused it (${s}): ${db.sqlstate ? `SQLSTATE ${db.sqlstate}${db.line ? ` (${db.line})` : ''}` : 'no SQLSTATE in the answer'}`;
  if (s >= 500) return `a server error (${s})`;
  if (s >= 200 && s < 300) return `an unexpected success status (${s}, the interface answers 201)`;
  return `the request was refused (${s})`;
}

// The request itself: a child process (lib/platform-request.mjs) sends it once and answers on standard
// output. The token goes in the child's environment only.
const SENDER = fileURLToPath(new URL('./platform-request.mjs', import.meta.url));
export function postOnce(req, token, { env = process.env, timeoutMs = 600000 } = {}) {
  const childEnv = { SUPABASE_ACCESS_TOKEN: token };
  if (env.NODE_EXTRA_CA_CERTS) childEnv.NODE_EXTRA_CA_CERTS = env.NODE_EXTRA_CA_CERTS;
  const r = spawnSync(process.execPath, [SENDER], {
    input: JSON.stringify({ url: `${PLATFORM_API}${req.path}`, body: req.body, timeoutMs: timeoutMs - 30000 }),
    encoding: 'utf8', env: childEnv, maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs,
  });
  if (r.error || r.status !== 0) return { failure: 'lost', detail: r.error?.code === 'ETIMEDOUT' ? 'timeout' : 'the request process stopped' };
  try { return JSON.parse(String(r.stdout).trim().split('\n').at(-1)); } catch { return { failure: 'lost', detail: 'the request process gave no answer' }; }
}

// ── Database ──────────────────────────────────────────────────────────────────
export function databaseTransport(ref, { env = process.env, inspect, post } = {}) {
  const target = parseTarget(ref);
  if (target.kind === 'local') {
    const stack = resolveLocal(target, { env, inspect });
    const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
    const penv = { ...env, PGPASSWORD: 'postgres', PGOPTIONS: '' };
    const psql = (args, file) => spawnSync('psql', [...base, ...args, '-f', file], { encoding: 'utf8', env: penv, maxBuffer: 64 * 1024 * 1024, timeout: 600000 });
    const read = sql => withPrivateFile(sql, file => {
      const r = psql(['-1'], file);
      if (r.status !== 0) refuse('read-failed', `a read on ${target.label} failed: ${String(r.stderr).split('\n').find(l => /ERROR/.test(l)) || 'psql error'}`);
      return String(r.stdout).trim().split('\n').at(-1) ?? '';
    });
    return Object.freeze({
      kind: 'local', label: target.label, port: stack.dbPort,
      read,
      readVault: read,
      run(text) {
        return withPrivateFile(text, file => {
          const r = psql([], file);
          return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr) };
        });
      },
    });
  }
  if (!env.SUPABASE_ACCESS_TOKEN) refuse('token-missing', 'SUPABASE_ACCESS_TOKEN is not set for the hosted project');
  const send = post || ((req, token) => postOnce(req, token, { env }));
  const ask = (form, sql) => send(queryRequest(target.ref, form, sql), env.SUPABASE_ACCESS_TOKEN);
  // A read: one request, a usable answer, at least one row (every read of the tools selects one row; an
  // empty answer would read as « nothing there »).
  const readAs = (form, sql) => {
    const answer = ask(form, sql);
    const problem = answerProblem(answer);
    if (problem) refuse('read-failed', `a read on ${target.label} failed: ${problem}`);
    const rows = parseRemoteRows(answer.text);
    if (rows.length === 0) refuse('read-empty', `a read on ${target.label} returned no row (every read of the tools returns one)`);
    return lastValue(rows).trim();
  };
  let roleProved = false;
  const read = sql => {
    if (!roleProved) { checkReadRole(readAs('read', ROLE_SQL)); roleProved = true; }
    return readAs('read', sql);
  };
  return Object.freeze({
    kind: 'remote', label: target.label, ref: target.ref,
    read,
    readVault: sql => readAs('vault', sql),
    // A write: sent once. Its answer feeds the callers' matchers (the sentinel, the guard's name, the first
    // error line) through stderr; a lost answer is reported as such and the caller never sends it again.
    run(text) {
      const answer = ask('write', text);
      const problem = writeProblem(answer);
      if (!problem) return { status: 0, stdout: String(answer.text ?? ''), stderr: '' };
      const message = answer.failure ? null : databaseMessage(answer.text);
      return { status: 1, stdout: '', stderr: message === null ? `ERROR:  platform: ${problem}\n` : `platform: the database refused it (${answer.status})\n${message}\n` };
    },
  });
}

// ── Platform (Supabase's interface) ───────────────────────────────────────────
export const PLATFORM_API = 'https://api.supabase.com';
export const AUTH_TEMPLATE_FIELDS = Object.freeze([
  'mailer_subjects_confirmation', 'mailer_templates_confirmation_content',
  'mailer_subjects_invite', 'mailer_templates_invite_content',
  'mailer_subjects_magic_link', 'mailer_templates_magic_link_content',
  'mailer_subjects_recovery', 'mailer_templates_recovery_content',
]);
const remoteRef = ref => {
  const target = parseTarget(ref);
  if (target.kind !== 'remote') refuse('platform-local', `${target.label}: platform calls exist for hosted projects only`);
  return target.ref;
};
// The request each platform read sends: pure, tested against recorded shapes, no network.
export const platformRequests = Object.freeze({
  listProjects: () => ({ method: 'GET', path: '/v1/projects' }),
  functionVersion: (ref, slug) => ({ method: 'GET', path: `/v1/projects/${remoteRef(ref)}/functions/${encodeURIComponent(slug)}` }),
  authConfig: ref => ({ method: 'GET', path: `/v1/projects/${remoteRef(ref)}/config/auth` }),
});
// The fingerprint of the four templates and four subjects, from the Auth settings read back.
export function authTemplatesSha256(config) {
  const picked = Object.fromEntries(AUTH_TEMPLATE_FIELDS.map(k => [k, typeof config?.[k] === 'string' ? config[k] : null]));
  return createHash('sha256').update(JSON.stringify(picked)).digest('hex');
}
export const pickFunction = (body, slug) => {
  if (!body || body.slug !== slug || !Number.isInteger(body.version)) refuse('platform-output', `the function ${slug} could not be read`);
  return { slug, version: body.version, verify_jwt: body.verify_jwt === true };
};
export const pickProjects = body => {
  if (!Array.isArray(body)) refuse('platform-output', 'the project list could not be read');
  return body.map(p => String(p.ref ?? p.id ?? ''));
};

export function platformTransport(ref, { env = process.env, fetchImpl = globalThis.fetch, cli } = {}) {
  const target = parseTarget(ref);
  remoteRef(ref);
  const token = env.SUPABASE_ACCESS_TOKEN;
  if (!token) refuse('token-missing', 'SUPABASE_ACCESS_TOKEN is not set');
  async function get(req) {
    if (req.method !== 'GET') refuse('platform-method', 'a platform read sends GET only');
    let res;
    try { res = await fetchImpl(`${PLATFORM_API}${req.path}`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }); } catch { refuse('platform-unreachable', 'the platform could not be reached'); }
    if (!res.ok) refuse('platform-status', `the platform answered ${res.status} to ${req.path.replace(/[a-z]{20}/, '<ref>')}`);
    return res.json();
  }
  const run = cli || ((args, options) => spawnSync('supabase', args, options));
  return Object.freeze({
    kind: 'platform', ref: target.ref,
    async listProjects() { return pickProjects(await get(platformRequests.listProjects())); },
    async functionVersion(slug) { return pickFunction(await get(platformRequests.functionVersion(target.ref, slug)), slug); },
    async authTemplatesSha256() { return authTemplatesSha256(await get(platformRequests.authConfig(target.ref))); },
    // Before the first write of a command that deploys the function: the pinned CLI, and a token of the form it
    // accepts (no request is sent).
    deployCheck() { assertPinnedCli(); assertCliTokenForm(token); return true; },
    // The one platform write of this pull request (U9). Sent only after the target check of update.mjs.
    async deployFunction(slug) {
      assertPinnedCli();
      assertCliTokenForm(token);
      const r = run(['functions', 'deploy', slug, '--project-ref', target.ref, '--no-verify-jwt', '--workdir', REPO_ROOT],
        { encoding: 'utf8', env: { ...env, SUPABASE_TELEMETRY_DISABLED: '1' }, cwd: REPO_ROOT, timeout: 600000 });
      if (r.status !== 0) refuse('platform-write-failed', `the deployment of ${slug} on ${target.label} failed`);
      return true;
    },
  });
}

// ── Hosting (Vercel): reads only ──────────────────────────────────────────────
export const HOSTING_API = 'https://api.vercel.com';
export const hostingRequests = Object.freeze({
  listProjects: () => ({ method: 'GET', path: '/v9/projects?limit=100' }),
  project: name => ({ method: 'GET', path: `/v9/projects/${encodeURIComponent(name)}` }),
  // Names and environments only: the scripts never ask for a value (no decrypt).
  env: name => ({ method: 'GET', path: `/v10/projects/${encodeURIComponent(name)}/env` }),
  deployments: (projectId, target) => ({ method: 'GET', path: `/v6/deployments?projectId=${encodeURIComponent(projectId)}&target=${encodeURIComponent(target)}&limit=20` }),
});
export const pickHostingProject = body => ({
  id: String(body?.id ?? ''), name: String(body?.name ?? ''),
  productionBranch: body?.link?.productionBranch ?? null,
  ignoreCommandSet: typeof body?.commandForIgnoringBuildStep === 'string' && body.commandForIgnoringBuildStep.trim() !== '',
});
export const pickEnv = body => {
  const list = Array.isArray(body?.envs) ? body.envs : Array.isArray(body) ? body : null;
  if (!list) refuse('hosting-output', 'the hosting settings could not be read');
  return list.map(e => ({ key: String(e.key), targets: [].concat(e.target ?? []).map(String).sort() }));
};
export const pickDeployments = body => {
  const list = Array.isArray(body?.deployments) ? body.deployments : null;
  if (!list) refuse('hosting-output', 'the deployments could not be read');
  return list.map(d => ({ state: String(d.readyState ?? d.state ?? ''), target: d.target ?? null, sha: d.meta?.githubCommitSha ?? null }));
};

export function hostingTransport(project, { token, fetchImpl = globalThis.fetch } = {}) {
  if (!token) refuse('token-missing', 'no hosting token was given for this centre');
  async function request(req) {
    // Security point 6 and invariant 14: the scripts never write to the hosting.
    if (req.method !== 'GET') refuse('hosting-write', 'the hosting transport sends read requests only');
    let res;
    try { res = await fetchImpl(`${HOSTING_API}${req.path}`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }); } catch { refuse('hosting-unreachable', 'the hosting could not be reached'); }
    if (!res.ok) refuse('hosting-status', `the hosting answered ${res.status}`);
    return res.json();
  }
  return Object.freeze({
    kind: 'hosting', project,
    request,
    async listProjects() { const b = await request(hostingRequests.listProjects()); return (Array.isArray(b?.projects) ? b.projects : []).map(p => String(p.name)); },
    async project() { return pickHostingProject(await request(hostingRequests.project(project))); },
    async envNames() { return pickEnv(await request(hostingRequests.env(project))); },
    async deployments(projectId, target) { return pickDeployments(await request(hostingRequests.deployments(projectId, target))); },
  });
}
// The hosting token of a centre comes from the environment: CENTRES_HOSTING_TOKEN_<KEY>.
export const hostingTokenName = key => `CENTRES_HOSTING_TOKEN_${String(key).toUpperCase()}`;

// ── Web: anonymous reads of a centre's address ────────────────────────────────
export function webTransport(url, { fetchImpl = globalThis.fetch } = {}) {
  const base = new URL(url);
  if (base.protocol !== 'https:') refuse('web-form', 'a centre address is https');
  return Object.freeze({
    kind: 'web',
    async get(path) {
      let res;
      try { res = await fetchImpl(new URL(path, base).toString(), { method: 'GET', redirect: 'manual', headers: { Accept: 'text/html,application/json' } }); } catch { refuse('web-unreachable', `${path} could not be reached`); }
      const headers = {};
      for (const name of ['location', 'content-type', 'strict-transport-security', 'x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy', 'set-cookie']) {
        const v = res.headers.get(name);
        if (v !== null) headers[name] = v;
      }
      const text = (await res.text()).slice(0, 200000);
      return { status: res.status, headers, text };
    },
  });
}

export const gitHead = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
