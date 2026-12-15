// Rendering rule R1–R4 (plan BRC-r4, « The rendering rule and its test »; ADR-022), on a
// production build, for every route rather than a list of known pages. No database and no
// network: the build runs against an in-memory fake Auth/PostgREST, as the middleware suite.
//   1. Census: from the build's own manifests, the per-request pages equal the fixture's list
//      exactly, every other page is prebuilt, and every page the middleware treats as public
//      (read from src/middleware.js) is prebuilt.
//   2. Probe: every page (ids filled with a made-up id) and every GET route handler, asked
//      signed out and with each role of the harness, with one made-up value under each of the
//      fixture's parameter names: the value is in no body and no header, except the pinned
//      exceptions, each with its exact expected answer.
//   3. Source: no layout file and no page under a public path imports the server reader,
//      next/headers or connection; the server reader is imported only under src/app/api/.
// Usage: node scripts/test-rendering-rule.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { MODULE_KEYS } from '../src/lib/modules.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const base = 'http://127.0.0.1:55432';
const app = 'http://127.0.0.1:3242';
const key = 'rendering-rule-local-test';
const verifyToken = 'rule-verify-' + randomBytes(12).toString('hex');
const fixture = JSON.parse(readFileSync(new URL('scripts/fixtures/rendering-rule.json', root), 'utf8'));
const env = {
  PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SUPABASE_URL: base, NEXT_PUBLIC_SUPABASE_ANON_KEY: key, SUPABASE_SERVICE_ROLE_KEY: key,
  DISABLE_EXTERNAL_EMAIL: 'true', NEXT_PUBLIC_SENTRY_DSN: '', SENTRY_DSN: '', SENTRY_AUTH_TOKEN: '',
  RESEND_API_KEY: '', TURNSTILE_SECRET_KEY: '', CRM_META_VERIFY_TOKEN: verifyToken,
};
let checks = 0;
setTimeout(() => { console.error('FAIL rendering rule check stalled'); process.exit(1); }, 25 * 60_000).unref();

// ── 3. Source (no build needed) ──────────────────────────────────────────────────────────
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
    if (e.isDirectory()) walk(p); else if (/\.(jsx?|mjs|tsx?)$/.test(e.name)) files.push(p);
  }
})(new URL('src/', root));
const rel = u => u.pathname.slice(new URL('src/', root).pathname.length - 4);
const middlewareSource = readFileSync(new URL('src/middleware.js', root), 'utf8');
const publicSet = [...middlewareSource.match(/const PUBLIC_PATHS = new Set\(\[([\s\S]*?)\]\);/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
assert.ok(publicSet.includes('/auth/confirm') && publicSet.includes('/login'), 'public paths read from the middleware');
assert.match(middlewareSource, /pathname\.startsWith\('\/login\/'\)/, 'the /login/ prefix rule');
const isPublic = path => publicSet.includes(path) || path.startsWith('/login/');
const routeOf = file => '/' + rel(file).replace(/^src\/app\//, '').replace(/\/?(page|layout|route)\.(jsx?|tsx?)$/, '')
  .split('/').filter(s => s && !/^\(.*\)$/.test(s)).join('/');
const READER = /from ['"]@\/lib\/centre\/server['"]|from ['"]next\/headers['"]|\bconnection\b[^;]*from ['"]next\/server['"]/;
for (const file of files) {
  const path = rel(file), text = readFileSync(file, 'utf8');
  const isLayout = /^src\/app\/.*layout\.(jsx?|tsx?)$/.test(path);
  const isPublicPage = /^src\/app\/.*page\.(jsx?|tsx?)$/.test(path) && isPublic(routeOf(file).replace(/^\/$/, '/'));
  if (isLayout || isPublicPage) { assert.doesNotMatch(text, READER, `${path} must not read the request or the database (R4)`); checks++; }
  if (/@\/lib\/centre\/server/.test(text)) { assert.match(path, /^src\/app\/api\//, `${path}: the server reader is imported by route handlers only (R4)`); checks++; }
}
console.log(`PASS source: no layout and no public page reads the request or the database; the server reader only under src/app/api/ (${checks} checks)`);

// ── Build against the fake services ──────────────────────────────────────────────────────
{
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', c => { output += c; }); child.stderr.on('data', c => { output += c; });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, 'build failed:\n' + output.slice(-4000));
}

// ── 1. Census ────────────────────────────────────────────────────────────────────────────
const appPaths = JSON.parse(readFileSync(new URL('.next/server/app-paths-manifest.json', root), 'utf8'));
const prerendered = Object.keys(JSON.parse(readFileSync(new URL('.next/prerender-manifest.json', root), 'utf8')).routes);
const clean = k => k.replace(/\/(page|route)$/, '').split('/').filter(s => s && !/^\(.*\)$/.test(s)).join('/');
const pages = [...new Set(Object.keys(appPaths).filter(k => k.endsWith('/page')).map(k => '/' + clean(k)))].sort();
const handlers = [...new Set(Object.keys(appPaths).filter(k => k.endsWith('/route')).map(k => '/' + clean(k)))].sort();
const perRequest = pages.filter(p => !prerendered.includes(p));
assert.deepEqual(perRequest, [...fixture.perRequest].sort(), 'the per-request pages equal the fixture (R3)');
assert.equal(pages.length - perRequest.length, fixture.prebuiltCount, 'the prebuilt pages count equals the fixture census');
for (const page of pages.filter(isPublic)) { assert.ok(prerendered.includes(page), `${page} is public and must be prebuilt (R1)`); checks++; }
console.log(`PASS census: ${pages.length - perRequest.length} prebuilt, ${perRequest.length} per request (the fixture's list); public pages prebuilt: ${pages.filter(isPublic).join(', ')}`);

// ── The fake Auth / PostgREST ────────────────────────────────────────────────────────────
const roles = ['anonymous', 'missing', 'pending', 'teacher', 'parent', 'student', 'admin', 'director', 'receptionist'];
const REAL_ROLES = ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'];
const users = Object.fromEntries(roles.filter(r => r !== 'anonymous').map(role => [role, {
  id: randomUUID(), email: role + '@rule.example.invalid', role: 'authenticated', aud: 'authenticated',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString() }]));
const encode = x => Buffer.from(JSON.stringify(x)).toString('base64url');
const session = role => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: users[role].id, role: 'authenticated', aud: 'authenticated', exp, test_role: role }) + '.sig',
    refresh_token: 'refresh-' + role, expires_in: 3600, expires_at: exp, token_type: 'bearer', user: users[role] };
};
const IDENTITY_ROW = { name: 'Synthetic Centre', short_name: 'Synthetic', tagline: '', email: 'office@centre.example', phone1: '', phone2: '',
  whatsapp: '', address: '', city: '', hours_text: '', website: '', facebook: '', instagram: '', updated_at: new Date().toISOString() };
const stub = createServer(async (req, res) => {
  const url = new URL(req.url, base);
  let body = ''; for await (const c of req) body += c;
  let data = {}; try { data = JSON.parse(body || '{}'); } catch { /* ignored */ }
  let role; try { role = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1], 'base64url')).test_role; } catch { /* service key or none */ }
  const service = (req.headers.authorization || '') === 'Bearer ' + key;
  const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/auth/v1/user') return send(users[role] ? 200 : 401, users[role] || { message: 'No user' });
  if (url.pathname === '/auth/v1/token') {
    const selected = String(data.refresh_token || '').replace('refresh-', '');
    if (users[selected]) return send(200, session(selected));
    if (data.auth_code === 'rule-parent-code') return send(200, session('parent'));
    return send(400, { message: 'Invalid fixture token' });
  }
  if (url.pathname === '/rest/v1/profiles') {
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const selected = Object.keys(users).find(r => users[r].id === id);
    const profile = selected && selected !== 'missing' ? { id, role: selected, email: users[selected].email } : null;
    return send(200, req.headers.accept?.includes('application/vnd.pgrst.object') ? profile : profile ? [profile] : []);
  }
  if (url.pathname === '/rest/v1/rpc/apply_pending_role') return send(200, null);
  if (url.pathname === '/rest/v1/rpc/get_module_switches') return REAL_ROLES.includes(role) || service
    ? send(200, MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: true }))) : send(403, { code: '42501', message: 'Forbidden' });
  if (url.pathname === '/rest/v1/rpc/get_centre_identity' && service) return send(200, [IDENTITY_ROW]);
  // Anything else (a route's own data): an empty refusal; the probe looks only at the answer.
  return send(403, { code: '42501', message: 'Forbidden' });
});

let server;
try {
  stub.listen(55432, '127.0.0.1'); await once(stub, 'listening');
  server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3242'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; server.stdout.on('data', d => { output += d; }); server.stderr.on('data', d => { output += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(app + '/login')).ok) break; } catch { /* starting */ }
    if (i > 200 || server.exitCode !== null) throw Error('server failed to start: ' + output.slice(-1500));
    await new Promise(r => setTimeout(r, 100));
  }
  const cookies = {};
  for (const role of roles) {
    if (role === 'anonymous') { cookies[role] = ''; continue; }
    const jar = new Map();
    const client = createServerClient(base, key, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: cs => cs.forEach(c => jar.set(c.name, c.value)) } });
    assert.equal((await client.auth.setSession(session(role))).error, null);
    cookies[role] = [...jar].map(([k, v]) => k + '=' + v).join('; ');
  }
  const ID = '00000000-0000-4000-8000-00000000c147', DIGEST = '0'.repeat(64);
  const fill = p => p.replaceAll('[id]', ID).replaceAll('[digest]', DIGEST);
  const marker = () => 'zqRULE' + randomBytes(9).toString('hex');
  const leaks = (response, text, value) => {
    const found = [];
    if (text.includes(value)) found.push('body');
    for (const [name, v] of response.headers) if (v.includes(value)) found.push('header ' + name);
    return found;
  };

  // ── 2. Probe ───────────────────────────────────────────────────────────────────────────
  const table = {};
  let probes = 0;
  for (const target of [...pages, ...handlers]) {
    if (target === fixture.exceptions.metaWebhook || target === fixture.exceptions.loginCallback) continue; // pinned below
    for (const role of roles) {
      const value = marker();
      const query = fixture.parameterNames.map(n => `${encodeURIComponent(n)}=${value}`).join('&');
      const response = await fetch(`${app}${fill(target)}?${query}`, { headers: { Cookie: cookies[role] }, redirect: 'manual' });
      const text = await response.text();
      const found = leaks(response, text, value);
      const allowed = role !== 'anonymous' && fixture.perRequest.includes(target);
      if (!allowed) assert.deepEqual(found, [], `${role} ${target} (${response.status}) repeats its query: ${found.join(', ')}`);
      if (role === 'anonymous') table[target] = `${response.status}, ${found.length ? 'found' : '0'}`;
      probes++;
    }
  }
  console.log(`PASS probe: ${pages.length} pages and ${handlers.length - 2} route handlers × ${roles.length} roles (${probes} requests); no answer repeats its query outside the fixture's signed-in pages`);

  // The Meta webhook's subscription check: three pinned cases.
  {
    const w = fixture.exceptions.metaWebhook;
    let value = marker();
    let r = await fetch(`${app}${w}?hub.mode=subscribe&hub.verify_token=wrong-${value}&hub.challenge=${value}`, { redirect: 'manual' });
    let text = await r.text();
    assert.equal(r.status, 403); assert.deepEqual(leaks(r, text, value), [], 'wrong token: value absent');
    value = marker();
    r = await fetch(`${app}${w}?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=${value}`, { redirect: 'manual' });
    text = await r.text();
    assert.equal(r.status, 200); assert.equal(text, value, 'correct token: the body is exactly the value');
    assert.match(r.headers.get('content-type'), /^text\/plain/); assert.equal(r.headers.get('cache-control'), 'no-store');
    value = marker();
    r = await fetch(`${app}${w}?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=${value}.x`, { redirect: 'manual' });
    text = await r.text();
    assert.equal(r.status, 400); assert.deepEqual(leaks(r, text, value), [], 'invalid character: value absent');
    checks += 3;
    console.log('PASS pinned exception: Meta webhook (wrong token 403, correct token echoes exactly the value as text/plain no-store, invalid character 400)');
  }
  // The sign-in callback's destination: three pinned cases.
  {
    const c = fixture.exceptions.loginCallback;
    const verifier = 'sb-127-auth-token-code-verifier=base64-' + Buffer.from(JSON.stringify('rule-verifier')).toString('base64url');
    let value = marker();
    let r = await fetch(`${app}${c}?code=made-up-${value}&next=/parent-portal?${value}`, { headers: { Cookie: verifier }, redirect: 'manual' });
    let text = await r.text();
    assert.equal(r.status, 307); assert.equal(new URL(r.headers.get('location')).pathname, '/login');
    assert.equal(new URL(r.headers.get('location')).search, '?error=callback_failed');
    assert.deepEqual(leaks(r, text, value), [], 'made-up code: value absent');
    r = await fetch(`${app}${c}?code=rule-parent-code&next=/parent-portal/online`, { headers: { Cookie: verifier }, redirect: 'manual' });
    await r.text();
    // The application's own origin (Next reports the loopback host as localhost) followed by exactly the next value.
    assert.equal(r.status, 307);
    assert.match(r.headers.get('location'), /^http:\/\/(localhost|127\.0\.0\.1):3242\/parent-portal\/online$/, 'Location is exactly the origin and the next value');
    // « May not open » is loginDestination's refusal: a director-only path for a parent.
    for (const next of [`//evil.example/${value = marker()}`, `/crm/analytics?${value}`]) {
      r = await fetch(`${app}${c}?code=rule-parent-code&next=${encodeURIComponent(next)}`, { headers: { Cookie: verifier }, redirect: 'manual' });
      text = await r.text();
      assert.equal(r.status, 307); assert.equal(new URL(r.headers.get('location')).pathname, '/parent-portal', `${next}: the role's home`);
      assert.deepEqual(leaks(r, text, value), [], `${next}: value absent`);
    }
    checks += 4;
    console.log('PASS pinned exception: sign-in callback (made-up code → /login?error=callback_failed; accepted next → exactly origin + next; foreign or forbidden next → home, value absent)');
  }
  console.log('Anonymous probe table: ' + JSON.stringify(Object.fromEntries(Object.entries(table).filter(([k]) => isPublic(k) || k.startsWith('/api/branding')))));
  console.log(`PASS rendering rule R1–R4 (${checks} checks, ${probes} probe requests)`);
} finally {
  server?.kill();
  stub.close();
}
