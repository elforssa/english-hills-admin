// Build with the database unreachable (plan BRC-r3 PR 1, prerequisite 5): `next build` runs
// with the Supabase URL pointing at a local listener that counts connections. The build must
// succeed, open no connection, and leave no prerendered page holding a centre name, a
// contact or the fallback: every page that shows the identity renders per request.
// Usage: node scripts/test-centre-identity-build.mjs   (runs `next build` in the repository)
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
let connections = 0;
const server = createServer(socket => { connections += 1; socket.destroy(); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

try {
  execFileSync('npx', ['next', 'build'], {
    cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], timeout: 900000,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_SENTRY_DSN: '', SENTRY_DSN: '',
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${port}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'build-test-anon',
      SUPABASE_SERVICE_ROLE_KEY: 'build-test-service' },
  });
} finally { server.close(); }
assert.equal(connections, 0, 'the build opened no connection to the database');
console.log('PASS next build succeeded with the database unreachable; 0 connections');

const app = join(ROOT, '.next/server/app');
const files = [];
(function walk(dir) { for (const e of readdirSync(dir)) { const p = join(dir, e); if (statSync(p).isDirectory()) walk(p); else files.push(p); } })(app);
const rendered = files.filter(f => /\.(html|rsc|body)$/.test(f) && !/\/_not-found|\/_global-error/.test(f));
const PAGES = ['login', 'inscription', 'inscription-compte', 'privacy', 'unauthorized', 'auth/confirm', 'index', 'settings', 'portal', 'teacher-portal'];
for (const page of PAGES) {
  assert.ok(!existsSync(join(app, `${page}.html`)), `${page} is not prerendered`);
}
const MARKERS = ['English Hills', 'Espace en ligne', '+212 6 64', 'contact@english-hills.com', 'Almaz 2'];
for (const f of rendered) {
  const text = readFileSync(f, 'utf8');
  for (const m of MARKERS) assert.ok(!text.includes(m), `${f.slice(app.length)} holds « ${m} » at build time`);
}
const manifest = JSON.parse(readFileSync(join(ROOT, '.next/prerender-manifest.json'), 'utf8'));
const prerendered = Object.keys(manifest.routes || {});
console.log(`PASS no prerendered output holds a name, a contact or the fallback (${rendered.length} prerendered files checked; routes: ${prerendered.join(', ') || 'none'})`);
console.log('PASS centre identity build');
