// Module switches, server layers 6 and 7 (plan MSW-r2): every module route answers as designed
// with its module on, off, or the switch read failing — and with the module off nothing else
// runs (no RPC, no fetch, no persistence). No database: each route's own source is evaluated
// with its imports injected; the switch read (src/lib/modules-server.js, also evaluated from
// source) goes through a fake service-role client.
//   node scripts/test-module-routes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import * as modules from '../src/lib/modules.mjs';
import * as roleAccess from '../src/lib/roleAccess.mjs';
import * as requestOrigin from '../src/lib/http/requestOrigin.mjs';
import * as protocol from '../src/lib/crm/meta/protocol.mjs';
import * as endpoint from '../src/lib/crm/website/endpoint.mjs';
import * as zod from 'zod';

const SRC = resolve('src');
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; };
const eq = (a, b, label) => { assert.deepEqual(a, b, label); checks++; };

// ── The switch state every fake read answers with ─────────────────────────────
let switches = 'on';           // 'on' | 'off' (the module under test) | 'fail'
let offKey = 'crm';
let touched = [];              // every call that is not the switch read
const rows = () => modules.MODULE_KEYS.map(k => ({ module_key: k, available: true, enabled: !(switches === 'off' && k === offKey) }));
const switchRead = async () => (switches === 'fail' ? { data: null, error: { code: '57014' } } : { data: rows(), error: null });

// A value whose every use is recorded: proof that a route did (or did not) go past its gate.
function tripwire(name) {
  const fn = function () { touched.push(name); return tripwire(name + '()'); };
  return new Proxy(fn, {
    get(_, prop) {
      if (prop === 'then') return undefined;
      if (prop === Symbol.toPrimitive) return () => name;
      touched.push(`${name}.${String(prop)}`);
      return tripwire(`${name}.${String(prop)}`);
    },
    apply() { touched.push(name); return tripwire(name + '()'); },
  });
}
const serviceRole = () => ({ rpc: (n, a) => (n === 'get_module_switches' ? switchRead() : (touched.push(`service.rpc:${n}`), Promise.resolve({ data: null, error: null }))),
  storage: tripwire('service.storage') });
const NextResponse = { json: (body, init) => Response.json(body, init) };

// ── Evaluate a source file with injected imports ─────────────────────────────
function load(file, inject) {
  const path = join(SRC, file);
  let source = readFileSync(path, 'utf8');
  const reexport = /^export \{ ([^}]+) \} from '([^']+)';$/m.exec(source);
  if (reexport) return load(join(dirname(file), reexport[2]).replace(/\\/g, '/') + (reexport[2].endsWith('.js') ? '' : '.js'), inject);
  const names = [], values = [];
  source = source.replace(/^import (.+?);$/gm, (line, spec) => {
    const m = /^(?:(\* as \w+|\{[^}]*\}|\w+) from )?'([^']+)'$/.exec(spec.trim());
    assert.ok(m, `${file}: unexpected import ${line}`);
    const [, what, from] = m;
    if (!what) return '';
    // An import the test does not name is a tripwire: any use of it is recorded.
    const target = inject[from] ?? (what.startsWith('{') ? tripModule(...what.slice(1, -1).split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) : tripwire(from));
    if (what.startsWith('* as ')) { names.push(what.slice(5)); values.push(target); return ''; }
    if (!what.startsWith('{')) { names.push(what); values.push(target.default ?? target); return ''; }
    for (const part of what.slice(1, -1).split(',').map(s => s.trim()).filter(Boolean)) {
      const [orig, alias] = part.split(/\s+as\s+/);
      assert.ok(orig in target, `${file}: ${from} has no export ${orig}`);
      names.push(alias || orig); values.push(target[orig]);
    }
    return '';
  });
  const exported = [...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  source = source.replace(/^export /gm, '');
  // eslint-disable-next-line no-new-func
  return new Function(...names, `${source}\nreturn { ${exported.join(', ')} };`)(...values);
}

const serverOnly = {};
const modulesServer = load('lib/modules-server.js', {
  'server-only': serverOnly, '@/lib/supabase-admin': { getServiceRoleClient: serviceRole }, '@/lib/modules.mjs': modules,
});
const common = {
  'server-only': serverOnly, 'next/server': { NextResponse }, zod,
  '@/lib/modules-server': modulesServer, '@/lib/modules.mjs': modules, '@/lib/roleAccess.mjs': roleAccess,
  '@/lib/http/requestOrigin.mjs': requestOrigin, '@/lib/crm/meta/protocol.mjs': protocol,
  '@/lib/supabase-admin': { getServiceRoleClient: serviceRole },
};
const tripModule = (...exportsList) => Object.fromEntries(exportsList.map(n => [n, tripwire(n)]));
const status = async (response) => ({ status: response.status, body: await response.json().catch(() => null) });
async function each(states, run) { for (const s of states) { switches = s; touched = []; await run(s); } }

// ── modules-server.js itself ──────────────────────────────────────────────────
await each(['on', 'off', 'fail'], async s => {
  eq(await modulesServer.serverModuleOn('crm'), { on: true, off: false, fail: null }[s], `serverModuleOn ${s}`);
  const person = await modulesServer.personGate('crm'), scheduler = await modulesServer.schedulerGate('crm');
  if (s === 'on') { eq(person, null, 'person gate on'); eq(scheduler, null, 'scheduler gate on'); return; }
  eq(await status(person), s === 'off' ? { status: 404, body: { error: 'Module désactivé.' } } : { status: 503, body: { error: 'Service indisponible. Réessayez plus tard.' } }, `person gate ${s}`);
  eq(await status(scheduler), s === 'off' ? { status: 200, body: { skipped: true, reason: 'module_off' } } : { status: 503, body: { error: 'Service indisponible. Réessayez plus tard.' } }, `scheduler gate ${s}`);
  eq(person.headers.get('cache-control'), 'no-store', 'no-store');
});
offKey = 'portfolios'; switches = 'off';
eq(await modulesServer.serverModuleOn('crm'), true, 'another module off leaves the CRM on');
offKey = 'crm';

// ── The three cron routes: quiet skip before any work, bearer included ────────
for (const route of ['cron/crm-intake', 'cron/crm-insights', 'cron/crm-lifecycle']) {
  const handler = load(`app/api/${route}/route.js`, common).GET;
  const req = new Request(`https://admin.example/api/${route}`, { headers: { authorization: 'Bearer anything' } });
  await each(['off', 'fail', 'on'], async s => {
    const response = await handler(req);
    if (s === 'on') { ok(touched.length > 0, `${route} on: the scheduler work runs`); return; }
    eq(touched, [], `${route} ${s}: nothing else ran`);
    eq(await status(response), s === 'off' ? { status: 200, body: { skipped: true, reason: 'module_off' } } : { status: 503, body: { error: 'Service indisponible. Réessayez plus tard.' } }, `${route} ${s}`);
  });
}

// ── internal/crm/meta/process and intake/process: worker → skip, person → 404 ─
process.env.CRM_META_WORKER_TOKEN = 'module-routes-test-worker-token';
for (const route of ['internal/crm/meta/process', 'internal/crm/intake/process']) {
  const { POST } = load(`app/api/${route}/route.js`, {
    ...common, '@/lib/crm/intake/worker.mjs': tripModule('processExternalJobs'), '@/lib/crm/meta/server': tripModule('metaRpc'),
    '@/lib/supabase': { getServerClient: async () => tripwire('session') },
  });
  const worker = () => new Request(`https://admin.example/api/${route}`, { method: 'POST', headers: { authorization: 'Bearer module-routes-test-worker-token' } });
  const person = () => new Request(`https://admin.example/api/${route}`, { method: 'POST', headers: { origin: 'https://admin.example' } });
  await each(['off', 'fail'], async s => {
    eq((await status(await POST(worker()))).status, s === 'off' ? 200 : 503, `${route} worker ${s}`);
    eq((await status(await POST(person()))).status, s === 'off' ? 404 : 503, `${route} person ${s}`);
    eq(touched, [], `${route} ${s}: nothing else ran`);
  });
  await each(['on'], async () => { await POST(person()).catch(() => null); ok(touched.some(t => t.startsWith('session')), `${route} on: the person path continues`); });
}

// ── insights/process and lifecycle/process (GET and POST): person → 404 ───────
for (const route of ['internal/crm/insights/process', 'internal/crm/lifecycle/process']) {
  const handlers = load(`app/api/${route}/route.js`, {
    ...common, '@/lib/supabase': { getServerClient: async () => tripwire('session') }, '@/lib/crm/lifecycle/server': tripModule('lifecycleLiveEnabled'),
  });
  for (const method of ['GET', 'POST'].filter(m => handlers[m])) {
    const req = () => new Request(`https://admin.example/api/${route}`, { method, headers: { origin: 'https://admin.example' } });
    await each(['off', 'fail'], async s => {
      eq((await status(await handlers[method](req()))).status, s === 'off' ? 404 : 503, `${route} ${method} ${s}`);
      eq(touched, [], `${route} ${method} ${s}: nothing else ran`);
    });
    await each(['on'], async () => { await handlers[method](req()).catch(() => null); ok(touched.some(t => t.startsWith('session')), `${route} ${method} on: continues`); });
  }
}

// ── webhooks/meta/leads: CRM off or unreadable → an unconfigured integration ──
process.env.CRM_META_VERIFY_TOKEN = 'module-routes-verify-token';
process.env.CRM_META_APP_SECRET = 'module-routes-app-secret';
{
  const persisted = [];
  const { GET, POST } = load('app/api/webhooks/meta/leads/route.js', { ...common, '@/lib/crm/meta/server': { metaRpc: async (...a) => { persisted.push(a); return { data: null, error: null }; } } });
  const verify = () => new Request('https://admin.example/api/webhooks/meta/leads?hub.mode=subscribe&hub.verify_token=module-routes-verify-token&hub.challenge=42');
  const body = JSON.stringify({ object: 'page', entry: [] });
  const signed = () => new Request('https://admin.example/api/webhooks/meta/leads', { method: 'POST', body,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'module-routes-app-secret').update(body).digest('hex') } });
  await each(['on'], async () => { eq((await GET(verify())).status, 200, 'webhook verify on'); });
  const offGet = {};
  await each(['off', 'fail'], async s => { offGet[s] = (await GET(verify())).status; });
  const unconfigured = (await protocol.webhookGet(verify(), undefined)).status;
  eq(offGet, { off: unconfigured, fail: unconfigured }, 'webhook verify off/fail = unconfigured answer');
  const unconfiguredPost = (await protocol.webhookPost(signed(), { appSecret: undefined, persist: async () => assert.fail('persist') })).status;
  await each(['off', 'fail'], async s => {
    eq((await POST(signed())).status, unconfiguredPost, `webhook POST ${s} = unconfigured answer`);
    eq(persisted, [], `webhook POST ${s}: nothing stored`);
  });
  eq(unconfiguredPost, 503, 'the unconfigured answer is 503 (Meta retries later)');
}

// ── public/crm-inquiry: CRM off or unreadable → « Formulaire indisponible. » ──
{
  const calls = [];
  const fakeService = () => ({ rpc: async (n, a) => {
    if (n === 'get_module_switches') return switchRead();
    calls.push(n);
    if (n === 'crm_get_website_site') return { data: { id: 'site', allowed_origins: ['https://www.example.test'], active: true }, error: null };
    return { data: null, error: null };
  } });
  const { POST, OPTIONS } = load('app/api/public/crm-inquiry/route.js', {
    ...common, '@sentry/nextjs': { captureMessage: () => {} }, '@/lib/supabase-admin': { getServiceRoleClient: fakeService },
    '@/lib/crm/website/endpoint.mjs': endpoint,
    '@/lib/modules-server': load('lib/modules-server.js', { 'server-only': serverOnly, '@/lib/supabase-admin': { getServiceRoleClient: fakeService }, '@/lib/modules.mjs': modules }),
  });
  const noSite = async n => (n === 'crm_get_website_site' ? null : assert.fail('no other rpc'));
  const inquiry = () => new Request('https://admin.example/api/public/crm-inquiry?site=s', { method: 'POST', body: '{}',
    headers: { origin: 'https://www.example.test', 'content-type': 'application/json' } });
  const preflight = () => new Request('https://admin.example/api/public/crm-inquiry?site=s', { method: 'OPTIONS', headers: { origin: 'https://www.example.test' } });
  const expected = { post: await status(await endpoint.inquiryPost(inquiry(), { rpc: noSite, env: {}, captureWarning: () => {} })),
    options: (await endpoint.inquiryOptions(preflight(), noSite)).status };
  await each(['off', 'fail'], async s => {
    calls.length = 0;
    eq(await status(await POST(inquiry())), expected.post, `inquiry POST ${s} = no site`);
    eq((await OPTIONS(preflight())).status, expected.options, `inquiry OPTIONS ${s} = no site`);
    ok(!calls.includes('crm_get_website_site') && !calls.some(n => n !== 'crm_get_website_site'), `inquiry ${s}: no site read, nothing stored`);
  });
}

// ── Layer 7: invite and update-role refuse a role whose module is off ─────────
function sessionClient(role, persisted) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'director@example.invalid' } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role }, error: null }) }) }) }),
    rpc: async (n) => {
      if (n === 'get_module_switches') return switchRead();
      if (n === 'consume_rate_limit') return { data: true, error: null };
      persisted.push(n); return { data: null, error: { code: 'P0001', message: 'stop here' } };
    },
  };
}
for (const route of ['admin/invite', 'admin/update-role']) {
  const persisted = [];
  let callerRole = 'director';
  const { POST } = load(`app/api/${route}/route.js`, {
    ...common, '@/lib/supabase': { getServerClient: async () => sessionClient(callerRole, persisted) },
    '@supabase/supabase-js': { createClient: tripwire('createClient') },
  });
  const post = (role) => new Request(`https://admin.example/api/${route}`, { method: 'POST', headers: { origin: 'https://admin.example', host: 'admin.example', 'content-type': 'application/json' },
    body: JSON.stringify(route === 'admin/invite'
      ? { email: 'new@example.invalid', role, ...(role === 'teacher' ? { teacherId: '7b746000-0000-4000-8000-0000000000aa' } : {}), ...(['parent', 'student'].includes(role) ? { studentIds: ['7b746000-0000-4000-8000-0000000000bb'] } : {}) }
      : { userId: '7b746000-0000-4000-8000-0000000000cc', role }) });
  for (const [role, key] of [['teacher', 'teacher_portal'], ['parent', 'family_portal'], ['student', 'family_portal']]) {
    offKey = key;
    await each(['off', 'fail'], async s => {
      persisted.length = 0;
      const r = await status(await POST(post(role)));
      eq(r.status, s === 'off' ? 403 : 503, `${route} ${role} ${s}`);
      if (s === 'off') eq(r.body?.reason, 'modules.role_off', `${route} ${role} reason`);
      eq(persisted, [], `${route} ${role} ${s}: nothing persisted`);
    });
    await each(['on'], async () => { persisted.length = 0; await POST(post(role)); ok(persisted.length === 1, `${route} ${role} on: goes on to the database`); });
  }
  // A core role is never refused by a switch, whatever the state.
  offKey = 'crm';
  for (const role of ['admin', 'receptionist']) await each(['off', 'fail'], async s => { persisted.length = 0; await POST(post(role)); ok(persisted.length === 1, `${route} ${role} ${s}: not a module role`); });
}
offKey = 'crm';

// ── Storage: purpose portfolio refused while portfolios are off ──────────────
{
  const assetId = '7b746000-0000-4000-8000-0000000000dd';
  let purpose = 'portfolio';
  // Each RPC's real shape: resolve_storage_asset (144) returns {bucket, path} only; get_storage_upload
  // (045) returns the full row. reserve_storage_asset files purpose portfolio in the « portfolios »
  // bucket and every other purpose in « documents » (a legacy file may sit in either).
  let bucket = () => (purpose === 'portfolio' ? 'portfolios' : 'documents');
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    rpc: async name => ({ data: name === 'resolve_storage_asset' ? { bucket: bucket(), path: 'p' }
      : { purpose, bucket: bucket(), path: 'p', version: 1, size: 10 }, error: null }) };
  const { storageRequest } = load('lib/storage-server.js', { ...common, '@/lib/supabase': { getServerClient: async () => client },
    '@/lib/supabase-admin': { getServiceRoleClient: () => ({ storage: tripwire('storage') }) },
    '@/lib/modules-server': load('lib/modules-server.js', { 'server-only': serverOnly, '@/lib/supabase-admin': { getServiceRoleClient: serviceRole }, '@/lib/modules.mjs': modules }) });
  const req = () => new Request('https://admin.example/api/storage/sign', { method: 'POST', body: JSON.stringify({ assetId }) });
  offKey = 'portfolios';
  for (const op of ['sign', 'finalize']) {
    await each(['off', 'fail'], async s => {
      eq(await status(await storageRequest(req(), op)), { status: 403, body: { error: 'Module désactivé.' } }, `storage ${op} portfolio ${s}`);
      eq(touched, [], `storage ${op} ${s}: no file touched`);
    });
    await each(['on'], async () => { await storageRequest(req(), op); ok(touched.some(t => t.startsWith('storage')), `storage ${op} portfolio on: continues`); });
    purpose = 'student_photo';
    await each(['off'], async () => { await storageRequest(req(), op); ok(touched.some(t => t.startsWith('storage')), `storage ${op} other purpose with portfolios off: continues`); });
    // A legacy unclassified file in the « portfolios » bucket closes with the switch (owner, 2026-12-05).
    purpose = 'legacy_unclassified'; bucket = () => 'portfolios';
    await each(['off'], async () => eq(await status(await storageRequest(req(), op)), { status: 403, body: { error: 'Module désactivé.' } }, `storage ${op} legacy file in the portfolios bucket off`));
    bucket = () => (purpose === 'portfolio' ? 'portfolios' : 'documents');
    purpose = 'portfolio';
  }
  offKey = 'crm';
}

console.log(`PASS module routes: gates on, off and unreadable for every module route (${checks} checks)`);
