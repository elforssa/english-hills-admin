// REL-9 (plan SCG-r1): a failed Auth or profile read is a connection problem, never
// "signed out" or "pending". Runs the unmodified middleware body with its Supabase
// client replaced, as scripts/test-middleware-security.mjs does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest, NextResponse } from 'next/server.js';
import * as roleAccess from '../src/lib/roleAccess.mjs';
import * as modulesLib from '../src/lib/modules.mjs';

const app = 'http://127.0.0.1:3241';
const raw = readFileSync(new URL('../src/middleware.js', import.meta.url), 'utf8');
// The middleware's named imports from its two libraries, injected by name (plan MSW-r2 adds modules.mjs).
const injected = [...raw.matchAll(/^import \{([^}]+)\} from '\.\/lib\/(roleAccess|modules)\.mjs';$/gm)]
  .flatMap(([, names, lib]) => names.split(',').map(n => n.trim()).filter(Boolean).map(n => [n, (lib === 'roleAccess' ? roleAccess : modulesLib)[n]]));
const source = raw
  .replace(/^import .*;\n/gm, '').replace('export async function middleware', 'async function middleware')
  .replace('export const config', 'const config');
const cookie = { name: 'session.0', value: 'renewed', options: { path: '/', httpOnly: true } };
let checks = 0;

const ALL_ON_ROWS = modulesLib.MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: true }));
const ALL_OFF_ROWS = modulesLib.MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: false }));
// switches: rows | 'error' (a failed read) | 'refused' (42501, as for a pending caller) | 'throw'.
function run({ user = { id: 'fixture-user' }, userError = null, profile = { role: 'director' }, profileError = null, switches = ALL_ON_ROWS }) {
  const fake = (_url, _key, options) => ({
    auth: { getUser: async () => { options.cookies.setAll([cookie]); return { data: { user }, error: userError }; } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile, error: profileError }) }) }) }),
    rpc: async (name) => {
      assert.equal(name, 'get_module_switches');
      if (switches === 'throw') throw new Error('fetch failed');
      if (switches === 'error') return { data: null, error: { message: 'TypeError: fetch failed', code: '' } };
      if (switches === 'refused') return { data: null, error: { message: 'Forbidden', code: '42501' } };
      return { data: switches, error: null };
    },
  });
  const middleware = new Function('createServerClient', 'NextResponse', ...injected.map(([n]) => n), `${source}\nreturn middleware;`)(fake, NextResponse,
    ...injected.map(([, v]) => v));
  return path => middleware(new NextRequest(app + path));
}

async function expectUnavailable(response, label) {
  assert.equal(response.status, 503, `${label}: 503`);
  assert.equal(response.headers.get('location'), null, `${label}: no redirect`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('retry-after'), '5');
  assert.match(response.headers.get('content-type'), /^text\/html/);
  const body = await response.text();
  assert.match(body, /Connexion impossible/);
  assert.doesNotMatch(body, /en attente/i, `${label}: never the pending message`);
  assert.equal(response.cookies.get(cookie.name)?.value, cookie.value, `${label}: refreshed cookie kept`);
  checks += 1;
}

const PROTECTED = ['/dashboard', '/students', '/teacher-portal', '/crm/leads', '/parent-portal'];
const network = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 });
const gateway = Object.assign(new Error('Bad gateway'), { name: 'AuthUnknownError', status: 502 });
const unknown = Object.assign(new Error('Unexpected'), { name: 'AuthUnknownError' });
const limited = Object.assign(new Error('Too many requests'), { name: 'AuthApiError', status: 429 });
const refused = Object.assign(new Error('invalid JWT'), { name: 'AuthApiError', status: 401 });
const missing = Object.assign(new Error('Auth session missing!'), { name: 'AuthSessionMissingError', status: 400 });
const postgrest = { message: 'TypeError: fetch failed', code: '', details: '', hint: '' };

for (const path of PROTECTED) {
  // A failed profile read: 503, never /unauthorized.
  await expectUnavailable(await run({ profile: null, profileError: postgrest })(path), `profile error ${path}`);
  await expectUnavailable(await run({ profile: null, profileError: { message: 'timeout', code: '57014' } })(path), `profile timeout ${path}`);
  // Auth could not answer: 503, never /login.
  for (const error of [network, gateway, unknown, limited]) {
    await expectUnavailable(await run({ user: null, userError: error })(path), `${error.name} ${path}`);
  }
  // Auth answered: no session → /login; a profile with no row → pending (/unauthorized), as before.
  for (const error of [refused, missing, null]) {
    const r = await run({ user: null, userError: error })(path);
    assert.equal(r.status, 307); assert.equal(new URL(r.headers.get('location')).pathname, '/login'); checks += 1;
  }
  const pending = await run({ profile: null })(path);
  assert.equal(pending.status, 307); assert.equal(new URL(pending.headers.get('location')).pathname, '/unauthorized'); checks += 1;
  const director = await run({})(path);
  assert.equal(director.status, 200); checks += 1;
}
// Public pages and API routes are unchanged by a failure: they pass through.
for (const path of ['/login', '/login/callback', '/unauthorized', '/api/admin/invite', '/auth/confirm']) {
  for (const options of [{ user: null, userError: network }, { profile: null, profileError: postgrest }]) {
    const r = await run(options)(path);
    assert.equal(r.status, 200, `${path} passes through`); assert.equal(r.headers.get('location'), null); checks += 1;
  }
}
// Module switches (plan MSW-r2, review I1): a pending or profile-less account goes to
// /unauthorized whatever the switches are and whether or not their read succeeds; never 503.
for (const path of [...PROTECTED, '/crm/today', '/certificates', '/']) {
  for (const profile of [null, { role: 'pending' }]) {
    for (const switches of [ALL_ON_ROWS, ALL_OFF_ROWS, 'error', 'refused', 'throw']) {
      const r = await run({ profile, switches })(path);
      assert.equal(r.status, 307, `${JSON.stringify(profile)} ${switches} ${path}`);
      assert.equal(new URL(r.headers.get('location')).pathname, '/unauthorized'); checks += 1;
    }
  }
}
// A failed or refused switch read for a real role: 503, no protected page rendered.
for (const role of ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student']) {
  for (const switches of ['error', 'refused', 'throw']) {
    for (const path of PROTECTED) await expectUnavailable(await run({ profile: { role }, switches })(path), `${role} switches ${switches} ${path}`);
  }
}
// A failed profile read: 503 whatever the switch read returned.
for (const switches of [ALL_ON_ROWS, ALL_OFF_ROWS, 'error', 'refused']) {
  await expectUnavailable(await run({ profile: null, profileError: postgrest, switches })('/dashboard'), `profile error, switches ${switches}`);
}
console.log(`PASS middleware connection failures answer 503 with retry, never pending or sign-out (${checks} checks)`);
