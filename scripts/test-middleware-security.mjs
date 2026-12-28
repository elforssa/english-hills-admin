// Standalone local regression: node scripts/test-middleware-security.mjs
// Builds a real production Next server against an in-memory fake Auth/PostgREST
// server, then checks HTTP role gates and ProtectedRoute in Chromium. No database,
// production credentials, emails or storage are used.
import assert from 'node:assert/strict';
import { receptionistCanAccess, isDirectorAnalyticsPath, isDirectorLifecyclePath, ROLE_HOME, isOnlineRoomPath, familyCanAccess } from '../src/lib/roleAccess.mjs';
import * as roleAccessLib from '../src/lib/roleAccess.mjs';
import * as modulesLib from '../src/lib/modules.mjs';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { NextRequest, NextResponse } from 'next/server.js';
import { createServerClient } from '@supabase/ssr';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const base = 'http://127.0.0.1:55431';
const app = 'http://127.0.0.1:3241';
const key = 'middleware-local-test';
let checks = 0;
const roles = ['anonymous', 'missing', 'pending', 'unknown', 'teacher', 'parent', 'student', 'admin', 'director', 'receptionist'];
const teacherPaths = ['/teacher-portal', '/attendance', '/assessments', '/portfolios', '/groups', '/timetable', '/dashboard', '/', '/settings'];
// Online learning (plan OL-r4 D13): one exact room form for every operational role, a
// portal online section for parents and students; nothing else is widened.
const onlineRoom = /^\/online\/room\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function expected(role, path) {
  if (role === 'anonymous') return '/login';
  if (['missing', 'pending', 'unknown'].includes(role)) return '/unauthorized';
  if (role === 'admin' && ((path === '/crm/analytics' || path.startsWith('/crm/analytics/')) || isDirectorLifecyclePath(path))) return '/dashboard';
  if (['admin', 'director'].includes(role)) return null;
  if (role === 'receptionist') return receptionistCanAccess(path) ? null : '/crm/leads';
  if (role === 'teacher') return teacherPaths.some(p => path === p || path.startsWith(p + '/')) || onlineRoom.test(path) ? null : '/teacher-portal';
  return path === '/' + role + '-portal' || path === '/' + role + '-portal/online' || path === '/settings' || onlineRoom.test(path) ? null : '/' + role + '-portal';
}
function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory()
    ? pages(new URL(e.name + '/', dir)) : e.name === 'page.jsx' ? [new URL(e.name, dir).pathname] : []);
}
const routes = pages(new URL('src/app/(admin)/', root)).map(p => p.split('/src/app/(admin)')[1].replace('/page.jsx', '').replace('[id]', '00000000-0000-4000-8000-000000000001'));
assert.ok(routes.length >= 36, 'Expected protected admin routes to be present');
const retiredRoutes = ['/premium-sessions', '/enrollments', '/payroll', '/leave-requests', '/learning-assessments'];
for (const retired of retiredRoutes) assert.ok(!routes.includes(retired), retired + ' must have no page');
assert.equal(existsSync(new URL('middleware.js', root)), false);
const mockEnv = {
  PATH: process.env.PATH,
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SUPABASE_URL: base,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  SUPABASE_SERVICE_ROLE_KEY: key,
  DISABLE_EXTERNAL_EMAIL: 'true',
  NEXT_PUBLIC_SENTRY_DSN: '',
  SENTRY_DSN: '',
  SENTRY_AUTH_TOKEN: '',
  RESEND_API_KEY: '',
  TURNSTILE_SECRET_KEY: '',
};
async function buildAgainstMockAuth() {
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
    cwd: root, env: mockEnv, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, 'Mock Auth build failed:\n' + output.slice(-4000));
  console.log('PASS isolated production build against ' + base);
}
await buildAgainstMockAuth();
const manifest = JSON.parse(readFileSync(new URL('.next/server/middleware-manifest.json', root)));
assert.ok(manifest.middleware['/'], 'Production build must contain middleware');
assert.ok(manifest.sortedMiddleware.includes('/'));
for (const path of routes) {
  assert.ok(manifest.middleware['/'].matchers.some(m => new RegExp(m.regexp).test(path)), 'Matcher missing ' + path);
  checks++;
}
console.log('PASS active production middleware manifest; all ' + routes.length + ' route patterns matched');
// Only Vercel's platform prefix is exempt (Speed Insights script/beacon); look-alikes stay gated.
const matched = path => manifest.middleware['/'].matchers.some(m => new RegExp(m.regexp).test(path));
for (const path of ['/_vercel/speed-insights/script.js', '/_vercel/speed-insights/vitals']) {
  assert.equal(matched(path), false, 'Platform path must bypass middleware: ' + path);
  checks++;
}
for (const path of ['/_vercel', '/_vercelx', '/_vercel-admin/dashboard', '/students/_vercel/x', '/dashboard/_vercel/']) {
  assert.equal(matched(path), true, 'Look-alike path must stay behind middleware: ' + path);
  checks++;
}
console.log('PASS middleware exempts only the /_vercel/ platform prefix');
// The Sentry tunnel is anchored and only the real public files skip middleware (plan PRF-r2 D13).
for (const path of ['/monitoring', '/favicon.ico', '/helpdesk/q01-annuaire.jpg']) {
  assert.equal(matched(path), false, 'Public file or tunnel must bypass middleware: ' + path);
  checks++;
}
for (const path of ['/monitoringx', '/monitoring-admin', '/students/abc.png', '/students/00000000-0000-4000-8000-000000000001.png',
  '/dashboard/x.jpg', '/settings.svg', '/helpdesk', '/helpdesk/sub/x.jpg', '/favicon.ico/x', '/x/eh-logo.png',
  // The old fixed logo file is removed (plan RTP-r1 D8): its path is no longer exempt.
  '/eh-logo.png']) {
  assert.equal(matched(path), true, 'Look-alike path must stay behind middleware: ' + path);
  checks++;
}
console.log('PASS middleware exempts only the anchored tunnel and the real public files');

// Online sub-path, look-alike and malformed forms that must stay closed (or open) exactly as expected().
const ROOM = '/online/room/00000000-0000-4000-8000-000000000001';
const onlineDenials = ['/online', '/online/00000000-0000-4000-8000-000000000001', ROOM, '/online/room', '/online/room/not-a-uuid',
  ROOM + '/x', '/online/00000000-0000-4000-8000-000000000001/edit', '/parent-portal/online/x', '/student-portal/online/x',
  '/teacher-portal/online', '/teacher-portal/online/00000000-0000-4000-8000-000000000001', '/online-room', '/onlinex'];
for (const role of ['teacher', 'parent', 'student']) {
  assert.equal(expected(role, '/online'), '/' + role + '-portal'); assert.equal(expected(role, ROOM), null);
  assert.equal(expected(role, '/online/room/not-a-uuid'), '/' + role + '-portal'); checks++;
}
assert.equal(expected('parent', '/student-portal/online'), '/parent-portal'); assert.equal(expected('student', '/parent-portal/online'), '/student-portal');
assert.equal(expected('pending', ROOM), '/unauthorized'); assert.equal(expected('anonymous', ROOM), '/login');
assert.equal(expected('receptionist', ROOM), null); assert.equal(expected('receptionist', '/online/room/x'), '/crm/leads');
checks += 6;

// E-mail link page (plan ELW-r3, section 5): exactly one new public path.
const authLinkPaths = ['/auth/confirm', '/auth', '/auth/confirmx', '/auth/confirm/x', '/AUTH/confirm'];
for (const path of authLinkPaths) { assert.equal(matched(path), true, 'Behind middleware: ' + path); checks++; }

// Execute the unmodified middleware body with only its Auth dependency replaced.
const middlewareRaw = readFileSync(new URL('src/middleware.js', root), 'utf8');
// The middleware's named imports from its two libraries, injected by name (plan MSW-r2 adds modules.mjs).
const injected = [...middlewareRaw.matchAll(/^import \{([^}]+)\} from '\.\/lib\/(roleAccess|modules)\.mjs';$/gm)]
  .flatMap(([, names, lib]) => names.split(',').map(n => n.trim()).filter(Boolean).map(n => [n, (lib === 'roleAccess' ? roleAccessLib : modulesLib)[n]]));
const ALL_ON_ROWS = modulesLib.MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: true }));
const REAL_ROLES = ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'];
const middlewareSource = middlewareRaw
  .replace(/^import .*;\n/gm, '').replace('export async function middleware', 'async function middleware')
  .replace('export const config', 'const config');
for (const role of roles) {
  const cookies = [
    { name: 'session.0', value: 'renewed-part-0', options: { httpOnly: true, sameSite: 'lax', path: '/', secure: true } },
    { name: 'session.1', value: 'renewed-part-1', options: { path: '/', maxAge: 3600 } },
    { name: 'obsolete.2', value: '', options: { path: '/', maxAge: 0 } },
  ];
  const fake = (_url, _key, options) => ({
    auth: { getUser: async () => {
      options.cookies.setAll(cookies.slice(0, 1));
      options.cookies.setAll(cookies.slice(1));
      return { data: { user: role === 'anonymous' ? null : { id: 'fixture-user' } } };
    } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role === 'missing' ? null : { role } }) }) }) }),
    // As the database: real roles read the switches (all on here); others are refused.
    rpc: async () => (REAL_ROLES.includes(role) ? { data: ALL_ON_ROWS, error: null } : { data: null, error: { code: '42501', message: 'Forbidden' } }),
  });
  const middleware = new Function('createServerClient', 'NextResponse', ...injected.map(([n]) => n), middlewareSource + '\nreturn middleware;')(fake, NextResponse, ...injected.map(([, v]) => v));
  for (const path of ['/dashboard', '/teachers', '/login', '/login/callback', '/api/admin/invite', ...onlineDenials, ...authLinkPaths]) {
    const r = await middleware(new NextRequest(app + path));
    for (const cookie of cookies) {
      const actual = r.cookies.get(cookie.name);
      assert.ok(actual); assert.equal(actual.value, cookie.value); assert.equal(actual.path, '/');
      if (cookie.options.httpOnly) assert.equal(actual.httpOnly, true);
      if (cookie.options.secure) assert.equal(actual.secure, true);
      if (cookie.options.maxAge !== undefined) assert.equal(actual.maxAge, cookie.options.maxAge);
    }
    // The e-mail link page (plan ELW-r3): public for every session, never a redirect,
    // with no Referer leaving it; look-alikes stay gated.
    if (path === '/auth/confirm') {
      assert.equal(r.status, 200, role + ' /auth/confirm'); assert.equal(r.headers.get('location'), null);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    } else if (!path.startsWith('/login') && !path.startsWith('/api/')) {
      const target = expected(role, path);
      assert.notEqual(r.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(r.status, target ? 307 : 200);
      if (target) assert.equal(new URL(r.headers.get('location'), app).pathname, target);
    }
    checks++;
  }
}
console.log('PASS refreshed chunk/deletion cookies on redirects and pass-through responses');

// Module switches (plan MSW-r2, layer 3): for each module and each role, every admin route.
// On: exactly expected() (today). Off: the module's paths go to the role's home (home of
// D9 for reception with the CRM off); a closed role goes to « not activated »; public paths
// pass; the module check never opens what the role rules close (invariant 2).
{
  const { ALL_ON, MODULE_KEYS, isPathClosed, isRoleClosed, effectiveModules } = modulesLib;
  const run = (role, rows) => {
    const fake = () => ({
      auth: { getUser: async () => ({ data: { user: role === 'anonymous' ? null : { id: 'fixture-user' } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role === 'missing' ? null : { role } }) }) }) }),
      rpc: async () => (REAL_ROLES.includes(role) ? { data: rows, error: null } : { data: null, error: { code: '42501', message: 'Forbidden' } }),
    });
    const mw = new Function('createServerClient', 'NextResponse', ...injected.map(([n]) => n), middlewareSource + '\nreturn middleware;')(fake, NextResponse, ...injected.map(([, v]) => v));
    return path => mw(new NextRequest(app + path));
  };
  const states = [['all-on', ALL_ON_ROWS], ['all-off', MODULE_KEYS.map(k => ({ module_key: k, available: true, enabled: false }))],
    ...MODULE_KEYS.map(k => ['off:' + k, ALL_ON_ROWS.map(r => (r.module_key === k ? { ...r, enabled: false } : r))]),
    ...MODULE_KEYS.map(k => ['unavailable:' + k, ALL_ON_ROWS.map(r => (r.module_key === k ? { ...r, available: false } : r))]),
    ['missing-rows', []]];
  const paths = [...routes, ...retiredRoutes, '/crm/analytics', '/crm/integrations/lifecycle', ROOM, '/teacher-portal/online', '/parent-portal/online', '/student-portal/online'];
  for (const [label, rows] of states) {
    const modules = effectiveModules(rows);
    for (const role of roles) {
      const go = run(role, rows);
      for (const path of paths) {
        const r = await go(path);
        const today = expected(role, path);
        let target = today;
        if (REAL_ROLES.includes(role)) {
          const home = roleAccessLib.homeFor(role, modules);
          if (isRoleClosed(role, modules)) target = '/unauthorized';
          else if (today === '/crm/leads' && role === 'receptionist') target = home;
          else if (today === '/dashboard' && role === 'admin') target = home;
          else if (!today && isPathClosed(path, modules)) target = home;
        }
        if (label === 'all-on') assert.equal(target, today, 'all on equals today ' + role + ' ' + path);
        assert.equal(r.status, target ? 307 : 200, label + ' ' + role + ' ' + path);
        if (target) {
          const loc = new URL(r.headers.get('location'), app);
          assert.equal(loc.pathname, target, label + ' ' + role + ' ' + path);
          if (REAL_ROLES.includes(role) && isRoleClosed(role, modules)) assert.equal(loc.search, '?espace=inactif');
        }
        // Invariant 2: never open what today closes.
        if (today) assert.notEqual(r.status, 200, 'never widened ' + label + ' ' + role + ' ' + path);
        checks++;
      }
      for (const path of ['/login', '/unauthorized', '/auth/confirm', '/api/admin/invite', '/api/cron/crm-intake']) {
        assert.equal((await go(path)).status, 200, 'public/api ' + label + ' ' + role + ' ' + path); checks++;
      }
    }
  }
  console.log('PASS module switch matrix: ' + states.length + ' switch states × ' + roles.length + ' roles × ' + paths.length + ' paths');

  // « Cours en ligne » (plan CRF-r2), with literal homes rather than the registry: with online off, every
  // online page a role reaches today sends it to its home, a page it is refused today keeps today's
  // answer, and every other page is unchanged; with teacher or family accounts off and online on, the
  // answers of the eight-switch build.
  const HOMES = { director: '/dashboard', admin: '/dashboard', receptionist: '/crm/leads', teacher: '/teacher-portal', parent: '/parent-portal', student: '/student-portal' };
  const ONLINE_PAGES = ['/online', '/online/00000000-0000-4000-8000-000000000001', ROOM, '/teacher-portal/online', '/teacher-portal/online/00000000-0000-4000-8000-000000000001', '/parent-portal/online', '/student-portal/online'];
  const isOnlinePage = path => /^\/(online|(teacher|parent|student)-portal\/online)(\/|$)/.test(path);
  const offline = ALL_ON_ROWS.map(r => (r.module_key === 'online' ? { ...r, enabled: false } : r));
  const notListed = ALL_ON_ROWS.filter(r => r.module_key !== 'online');
  let reached = 0;
  for (const rows of [offline, notListed]) {
    for (const role of REAL_ROLES) {
      const go = run(role, rows);
      for (const path of [...new Set([...ONLINE_PAGES, ...paths])]) {
        const r = await go(path);
        const today = expected(role, path);
        const target = isOnlinePage(path) ? (today ?? HOMES[role]) : today;
        if (isOnlinePage(path) && !today) reached++;
        assert.equal(r.status, target ? 307 : 200, 'online off ' + role + ' ' + path);
        if (target) assert.equal(new URL(r.headers.get('location'), app).pathname, target, 'online off ' + role + ' ' + path);
        checks++;
      }
    }
  }
  assert.ok(reached >= 12, 'every role reaches at least one online page today: ' + reached);
  const without = key => ALL_ON_ROWS.map(r => (r.module_key === key ? { ...r, enabled: false } : r));
  for (const [key, closedRoles, ownPages] of [['teacher_portal', ['teacher'], ['/teacher-portal', '/teacher-portal/online']],
    ['family_portal', ['parent', 'student'], ['/parent-portal', '/parent-portal/online', '/student-portal', '/student-portal/online']]]) {
    for (const role of REAL_ROLES) {
      const go = run(role, without(key));
      for (const path of [...ONLINE_PAGES, '/dashboard', '/groups']) {
        const r = await go(path);
        const today = expected(role, path);
        const target = closedRoles.includes(role) ? '/unauthorized' : ownPages.some(p => path === p || path.startsWith(p + '/')) ? (today ?? HOMES[role]) : today;
        assert.equal(r.status, target ? 307 : 200, key + ' off ' + role + ' ' + path);
        if (target) assert.equal(new URL(r.headers.get('location'), app).pathname, target, key + ' off ' + role + ' ' + path);
        checks++;
      }
    }
  }
  console.log('PASS « Cours en ligne » off (and its row missing): online pages go home for every role, nothing else changes; teacher or family accounts off with online on: as before');
}

const users = Object.fromEntries(roles.filter(r => r !== 'anonymous').map(role => [role, {
  id: randomUUID(), email: role + '@middleware.example.invalid', role: 'authenticated',
  aud: 'authenticated', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {}, created_at: new Date().toISOString(),
}]));
const encode = x => Buffer.from(JSON.stringify(x)).toString('base64url');
function session(role, expired = false) {
  const exp = Math.floor(Date.now() / 1000) + (expired ? -100 : 3600);
  return { access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: users[role].id, role: 'authenticated', aud: 'authenticated', exp, test_role: role }) + '.test-signature',
    refresh_token: 'refresh-' + role, expires_in: expired ? -100 : 3600, expires_at: exp, token_type: 'bearer', user: users[role] };
}
let refreshes = 0;
const unexpected = [];
const stub = createServer(async (req, res) => {
  const url = new URL(req.url, base);
  let body = ''; for await (const c of req) body += c;
  let data = {}; try { data = JSON.parse(body || '{}'); } catch { /* invalid body rejected below */ }
  let role;
  try { role = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1], 'base64url')).test_role; } catch { /* anonymous */ }
  const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/auth/v1/user') return send(users[role] ? 200 : 401, users[role] || { message: 'No user' });
  if (url.pathname === '/auth/v1/token') {
    const selected = String(data.refresh_token || '').replace('refresh-', '');
    if (users[selected]) { refreshes++; return send(200, session(selected)); }
    if (data.auth_code === 'local-callback-code') return send(200, session('parent'));
    if (data.auth_code === 'local-receptionist-code') return send(200, session('receptionist'));
    return send(400, { message: 'Invalid fixture token' });
  }
  if (url.pathname === '/rest/v1/profiles') {
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const selected = Object.keys(users).find(r => users[r].id === id);
    const profile = selected && selected !== 'missing' ? { id, role: selected, email: users[selected].email } : null;
    return send(200, req.headers.accept?.includes('application/vnd.pgrst.object') ? profile : profile ? [profile] : []);
  }
  if (url.pathname === '/rest/v1/rpc/apply_pending_role') return send(200, null);
  // Migration 146: real roles read the switches (all on, D7 = A); pending or no profile is refused.
  if (url.pathname === '/rest/v1/rpc/get_module_switches') return REAL_ROLES.includes(role)
    ? send(200, ALL_ON_ROWS) : send(403, { code: '42501', message: 'Forbidden' });
  if (url.pathname === '/rest/v1/rpc/check_rate_limit') return send(200, true);
  // RPW-r2 item 7: reception passes the invite route's role gate (family invitations only).
  if (url.pathname === '/rest/v1/rpc/consume_rate_limit' && role === 'receptionist') return send(200, true);
  unexpected.push(req.method + ' ' + url.pathname); return send(500, { message: 'Unexpected test request' });
});
let server;
try {
  stub.listen(55431, '127.0.0.1'); await once(stub, 'listening');
  // Explicit allowlist: never inherit cloud URLs, service keys, Sentry or email tokens.
  server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3241'], {
    cwd: root, env: mockEnv, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = ''; server.stdout.on('data', d => { output += d; }); server.stderr.on('data', d => { output += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(app + '/login')).ok) break; } catch { /* starting */ }
    if (i > 100 || server.exitCode !== null) throw Error('Local Next server failed to start: ' + output.slice(-1500));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  async function cookie(role, expired = false) {
    if (role === 'anonymous') return '';
    const jar = new Map();
    const client = createServerClient(base, key, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: cs => cs.forEach(c => jar.set(c.name, c.value)) } });
    assert.equal((await client.auth.setSession(session(role))).error, null);
    if (expired) {
      const name = [...jar.keys()].find(k => k.endsWith('auth-token'));
      assert.ok(name, 'Expected unchunked fixture session');
      jar.set(name, 'base64-' + Buffer.from(JSON.stringify(session(role, true))).toString('base64url'));
    }
    return [...jar].map(([k, v]) => k + '=' + v).join('; ');
  }
  for (const role of roles) {
    const Cookie = await cookie(role);
    for (const path of routes) {
      const r = await fetch(app + path, { headers: { Cookie }, redirect: 'manual' });
      const target = expected(role, path);
      assert.equal(r.status, target ? 307 : 200, role + ' ' + path);
      if (target) { assert.equal(new URL(r.headers.get('location'), app).pathname, target, role + ' ' + path); assert.ok(!(await r.text()).includes('self.__next_f')); }
      else await r.arrayBuffer();
      checks++;
    }
    // Retired routes with no page and no allowlist entry: Premium retirement Release A (the
    // workshop route), Enrollment at payment D6 (the pre-enrollment page) and plan UFR-r1
    // Release A (payroll, leave requests, learning-style assessments). Teachers and
    // receptionists are sent home; admin/director get not-found.
    for (const retired of retiredRoutes) {
      const r = await fetch(app + retired, { headers: { Cookie }, redirect: 'manual' });
      const target = expected(role, retired);
      if (role === 'teacher') assert.equal(target, '/teacher-portal');
      if (role === 'receptionist') assert.equal(target, '/crm/leads');
      assert.equal(r.status, target ? 307 : 404, role + ' ' + retired);
      if (target) assert.equal(new URL(r.headers.get('location'), app).pathname, target, role + ' ' + retired);
      await r.arrayBuffer(); checks++;
    }
    {
      // Enrollment at payment D4: /inscription stays public for every role (static contact page,
      // no form) and the retired registration route answers 410 before any parsing.
      const r = await fetch(app + '/inscription', { headers: { Cookie }, redirect: 'manual' });
      assert.equal(r.status, 200, role + ' /inscription');
      const html = await r.text();
      assert.match(html, /Inscriptions au centre/); assert.doesNotMatch(html, /<form|challenges\.cloudflare\.com/);
      const closed = await fetch(app + '/api/public/inscription', { method: 'POST', redirect: 'manual',
        headers: { Cookie, 'Content-Type': 'application/json' }, body: '{' });
      assert.equal(closed.status, 410, role + ' /api/public/inscription');
      assert.deepEqual(await closed.json(), { error: 'Les inscriptions en ligne sont fermées. Contactez le centre.' });
      checks += 2;
    }
    {
      // Plan ELW-r3: /auth/confirm answers 200 for every session (pending included), with
      // Referrer-Policy: no-referrer on the response; the server never renders the token.
      const token = 'a3f1c9e0b2d84f6a9c1e7b5d3f0a2c4e6b8d0f1a3c5e7b9d1f3a5c7e';
      const r = await fetch(app + '/auth/confirm?token_hash=' + token + '&type=invite', { headers: { Cookie }, redirect: 'manual' });
      assert.equal(r.status, 200, role + ' /auth/confirm');
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', role + ' /auth/confirm referrer');
      const html = await r.text();
      assert.ok(!html.includes(token), 'the token is not rendered by the server');
      assert.match(html, /<meta name="robots" content="noindex, nofollow/); assert.match(html, /<title>Confirmation<\/title>/);
      for (const path of ['/auth', '/auth/confirmx', '/auth/confirm/x']) {
        const gated = await fetch(app + path, { headers: { Cookie }, redirect: 'manual' });
        const target = expected(role, path);
        assert.equal(gated.status, target ? 307 : 404, role + ' ' + path);
        if (target) assert.equal(new URL(gated.headers.get('location'), app).pathname, target, role + ' ' + path);
        assert.notEqual(gated.headers.get('referrer-policy'), 'no-referrer');
        await gated.arrayBuffer(); checks++;
      }
      const login = await fetch(app + '/login', { headers: { Cookie }, redirect: 'manual' });
      assert.equal(login.headers.get('referrer-policy'), 'strict-origin-when-cross-origin'); await login.arrayBuffer();
      checks += 3;
    }
    for (const path of ['/dashboard', '/groups/00000000-0000-4000-8000-000000000001']) {
      for (const extras of [{ RSC: '1' }, { RSC: '1', 'Next-Router-Prefetch': '1', purpose: 'prefetch' }]) {
        const r = await fetch(app + path + '?_rsc=fixture', { headers: { Cookie, ...extras }, redirect: 'manual' });
        const target = expected(role, path);
        assert.equal(r.status, target ? 307 : 200, 'RSC ' + role + ' ' + path);
        if (target) assert.equal(new URL(r.headers.get('location'), app).pathname, target);
        await r.arrayBuffer(); checks++;
      }
    }
    {
      // Plan UFR-r1 Release A: the payroll API route is deleted; no role reaches a handler.
      const r = await fetch(app + '/api/admin/payroll', { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json', Origin: app }, body: '{}', redirect: 'manual' });
      assert.equal(r.status, 404, '/api/admin/payroll ' + role); await r.arrayBuffer(); checks++;
    }
    if (!['admin', 'director'].includes(role)) for (const path of ['/api/admin/invite', '/api/admin/update-role']) {
      // Same-origin browser request (the routes refuse any other Origin, PRF-r2 D10).
      // RPW-r2 item 7: reception reaches the invite route for a family role only; any other role is 403.
      const payload = role === 'receptionist' && path === '/api/admin/invite' ? JSON.stringify({ email: 'rpw-teacher@example.invalid', role: 'teacher' }) : '{}';
      const r = await fetch(app + path, { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json', Origin: app }, body: payload });
      assert.equal(r.status, role === 'anonymous' ? 401 : 403, path + ' ' + role); checks++;
      // A cross-origin request is refused before authentication, for every role.
      const foreign = await fetch(app + path, { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json', Origin: 'https://english-hills.com' }, body: '{}' });
      assert.equal(foreign.status, 403, 'cross-origin ' + path + ' ' + role);
      assert.equal((await foreign.json()).error, 'Requête refusée : origine non autorisée.'); checks++;
    }
  }
  console.log('PASS direct HTTP full role/route matrix, RSC/prefetch, /auth/confirm public with no-referrer, and independent API 401/403 gates');
  const beforeRefresh = refreshes;
  for (const role of ['parent', 'missing', 'admin']) {
    const r = await fetch(app + '/dashboard', { headers: { Cookie: await cookie(role, true) }, redirect: 'manual' });
    assert.equal(r.status, role === 'admin' ? 200 : 307);
    assert.ok(r.headers.getSetCookie().some(c => c.includes('auth-token=')), 'Refreshed cookies lost'); checks++;
  }
  assert.ok(refreshes >= beforeRefresh + 3);
  const callback = await fetch(app + '/login/callback?code=local-callback-code', {
    headers: { Cookie: 'sb-127-auth-token-code-verifier=base64-' + Buffer.from(JSON.stringify('local-verifier')).toString('base64url') }, redirect: 'manual',
  });
  assert.equal(callback.status, 307);
  assert.equal(new URL(callback.headers.get('location')).pathname, '/parent-portal');
  assert.ok(callback.headers.getSetCookie().some(c => c.includes('auth-token=')));
  checks++;
  const receptionistCallback = await fetch(app + '/login/callback?code=local-receptionist-code&next=/finance', {
    headers: { Cookie: 'sb-127-auth-token-code-verifier=base64-' + Buffer.from(JSON.stringify('local-verifier')).toString('base64url') }, redirect: 'manual',
  });
  assert.equal(receptionistCallback.status, 307);
  assert.equal(new URL(receptionistCallback.headers.get('location'), app).pathname, '/crm/leads');
  assert.ok(receptionistCallback.headers.getSetCookie().some(c => c.includes('auth-token=')));
  checks++;
  assert.deepEqual(unexpected, []);
  console.log('PASS HTTP expired-session renewal, refreshed redirect cookies and code-exchange callback');

  const browserBundle = await build({
    entryPoints: [fileURLToPath(new URL('fixtures/protected-route-browser.jsx', import.meta.url))],
    bundle: true, write: false, format: 'iife', platform: 'browser',
    define: { 'process.env.NODE_ENV': '"test"' },
    plugins: [{
      name: 'guard-fixture-hooks',
      setup(bundle) {
        bundle.onResolve({ filter: /^(next\/navigation|@\/context\/AuthContext)$/ }, args => ({ path: args.path, namespace: 'guard-hooks' }));
        bundle.onLoad({ filter: /.*/, namespace: 'guard-hooks' }, args => ({
          contents: args.path === 'next/navigation'
            ? 'export const usePathname = () => window.__guardFixture.pathname; export const useRouter = () => window.__guardFixture.router;'
            : 'export const useAuth = () => window.__guardFixture.actor;',
          loader: 'js',
        }));
      },
    }],
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    await context.route('**/*', r => r.abort());
    const page = await context.newPage();
    await page.setContent('<div id="root"></div>');
    await page.addScriptTag({ content: browserBundle.outputFiles[0].text });
    const results = await page.evaluate(({ roles, routes }) => window.runProtectedRouteCases(roles, routes), { roles, routes: [...routes, ...retiredRoutes] });
    // Module switches (plan MSW-r2): ProtectedRoute applies the same module rule in the browser.
    const { ALL_ON, MODULE_KEYS, isPathClosed, isRoleClosed } = modulesLib;
    const moduleStates = [Object.fromEntries(MODULE_KEYS.map(k => [k, false])), ...MODULE_KEYS.map(k => ({ ...ALL_ON, [k]: false }))];
    const moduleRows = await page.evaluate(({ roles, routes, moduleStates }) => window.runProtectedRouteModuleCases(roles, routes, moduleStates),
      { roles: roles.filter(r => REAL_ROLES.includes(r)), routes, moduleStates });
    let onlineGone = 0;
    for (const row of moduleRows) {
      const today = expected(row.role, row.path);
      const home = roleAccessLib.homeFor(row.role, row.modules);
      let target = today;
      if (isRoleClosed(row.role, row.modules)) target = '/unauthorized?espace=inactif';
      else if (today === '/crm/leads' && row.role === 'receptionist') target = home;
      else if (today === '/dashboard' && row.role === 'admin') target = home;
      else if (!today && isPathClosed(row.path, row.modules)) target = home;
      assert.equal(row.mounts, target ? 0 : 1, JSON.stringify(row)); assert.equal(row.queries, target ? 0 : 1);
      if (target) assert.deepEqual(row.redirects, [target], JSON.stringify(row)); else assert.deepEqual(row.redirects, []);
      // « Cours en ligne » alone off (plan CRF-r2), with literal homes: online pages go home, nothing else changes.
      if (Object.entries(row.modules).every(([k, v]) => v === (k !== 'online'))) {
        const literalHome = { director: '/dashboard', admin: '/dashboard', receptionist: '/crm/leads', teacher: '/teacher-portal', parent: '/parent-portal', student: '/student-portal' }[row.role];
        const onlinePage = /^\/(online|(teacher|parent|student)-portal\/online)(\/|$)/.test(row.path);
        assert.equal(target, onlinePage ? (today ?? literalHome) : today, 'browser, online off ' + JSON.stringify(row));
        if (onlinePage && !today) onlineGone++;
      }
      checks++;
    }
    assert.ok(onlineGone >= 12, 'the browser gate closes the online pages each role reaches today: ' + onlineGone);
    console.log('PASS ProtectedRoute module switches: ' + moduleRows.length + ' browser cases');
    for (const row of results) {
      const target = row.loading ? null : row.explicit ? '/unauthorized' : expected(row.role, row.path);
      if (row.loading) {
        assert.equal(row.mounts, 0); assert.equal(row.effects, 0); assert.equal(row.queries, 0);
        assert.deepEqual(row.redirects, []); checks++; continue;
      }
      assert.equal(row.mounts, target ? 0 : 1, JSON.stringify(row));
      assert.equal(row.effects, target ? 0 : 1); assert.equal(row.queries, target ? 0 : 1);
      if (target) {
        assert.equal(row.redirects.length, 1);
        assert.equal(row.redirects[0].split('?')[0], target);
      } else assert.deepEqual(row.redirects, []);
      checks++;
    }
    console.log('PASS real React DOM: disallowed children never render, mount effects or initiate queries');
  } finally { await browser.close(); }
  console.log('PASS middleware security: ' + checks + ' checks');
} finally {
  if (server && server.exitCode === null) { const stopped = once(server, 'exit'); server.kill('SIGTERM'); await stopped; }
  stub.closeAllConnections(); await new Promise(resolve => stub.close(resolve));
}
