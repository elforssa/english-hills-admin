// Transports (plan NCS-r3, release tools; WORKFLOWS « Guarded release wrapper »; security points 4 and 6).
//
//  * Database. A local stack: psql on the stack's own [db] port, after the local stack guard. A hosted
//    project: `supabase db query --linked --project-ref <ref> -f <file>`, the transport of every release
//    since migration 117, run from an empty folder so that no linked state of a checkout is read, with
//    the pinned CLI and the Supabase token from the environment (never on the command line). Reads run
//    in a read-only transaction; a wrapper file holds its own transaction.
//  * Platform (Supabase's interface): reads of the project list, the receipt function's version and the
//    four Auth templates; one write, the function's deployment (U9), through the pinned CLI.
//  * Hosting (Vercel): READS ONLY. The request function refuses any method but GET (security point 6:
//    the hosting offers no read-only token, so the limit is the scripts' own).
//  * Web: anonymous GETs of a centre's public address.
// No transport prints, logs or returns a token or a secret value: responses are cut down to the fields
// the scripts compare (names, versions, states, fingerprints) as soon as they arrive.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refuse, REPO_ROOT } from './register.mjs';
import { assertPinnedCli, parseTarget, resolveLocal } from './target.mjs';

function withPrivateFile(text, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'centres-'));
  try {
    const file = join(dir, 'q.sql');
    writeFileSync(file, text, { mode: 0o600 });
    return fn(file, dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// The rows a hosted `db query` prints. The shape is not proven on a hosted project yet (first use: gate
// G2); anything but a list of rows is refused, so a change of shape stops instead of being misread.
export function parseRemoteRows(stdout) {
  let parsed;
  try { parsed = JSON.parse(String(stdout).trim()); } catch { refuse('transport-output', 'the hosted query output is not JSON'); }
  const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rows) ? parsed.rows : null;
  if (!rows) refuse('transport-output', 'the hosted query output holds no list of rows');
  return rows;
}
const lastValue = rows => {
  const row = rows.at(-1);
  if (row === undefined) return '';
  const value = Array.isArray(row) ? row[0] : Object.values(row)[0];
  return value === null || value === undefined ? '' : String(value);
};

// ── Database ──────────────────────────────────────────────────────────────────
export function databaseTransport(ref, { env = process.env, inspect, cli } = {}) {
  const target = parseTarget(ref);
  if (target.kind === 'local') {
    const stack = resolveLocal(target, { env, inspect });
    const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
    const penv = { ...env, PGPASSWORD: 'postgres', PGOPTIONS: '' };
    const psql = (args, file) => spawnSync('psql', [...base, ...args, '-f', file], { encoding: 'utf8', env: penv, maxBuffer: 64 * 1024 * 1024, timeout: 600000 });
    return Object.freeze({
      kind: 'local', label: target.label, port: stack.dbPort,
      read(sql) {
        return withPrivateFile(sql, file => {
          const r = psql(['-1'], file);
          if (r.status !== 0) refuse('read-failed', `a read on ${target.label} failed: ${String(r.stderr).split('\n').find(l => /ERROR/.test(l)) || 'psql error'}`);
          return String(r.stdout).trim().split('\n').at(-1) ?? '';
        });
      },
      run(text) {
        return withPrivateFile(text, file => {
          const r = psql([], file);
          return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr) };
        });
      },
    });
  }
  const run = cli || ((args, options) => spawnSync('supabase', args, options));
  const call = file => {
    assertPinnedCli();
    const empty = mkdtempSync(join(tmpdir(), 'centres-nolink-'));
    try {
      return run(['db', 'query', '--linked', '--project-ref', target.ref, '--workdir', empty, '--output-format', 'json', '-f', file],
        { encoding: 'utf8', env: { ...env, SUPABASE_TELEMETRY_DISABLED: '1' }, cwd: empty, maxBuffer: 64 * 1024 * 1024, timeout: 600000 });
    } finally { rmSync(empty, { recursive: true, force: true }); }
  };
  if (!env.SUPABASE_ACCESS_TOKEN) refuse('token-missing', 'SUPABASE_ACCESS_TOKEN is not set for the hosted project');
  return Object.freeze({
    kind: 'remote', label: target.label, ref: target.ref,
    read(sql) {
      return withPrivateFile(sql, file => {
        const r = call(file);
        if (r.status !== 0) refuse('read-failed', `a read on ${target.label} failed`);
        return lastValue(parseRemoteRows(r.stdout)).trim();
      });
    },
    run(text) {
      return withPrivateFile(text, file => {
        const r = call(file);
        return { status: r.status, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') };
      });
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
    // The one platform write of this pull request (U9). Sent only after the target check of update.mjs.
    async deployFunction(slug) {
      assertPinnedCli();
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
