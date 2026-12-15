// Build with the database unreachable (plan BRC-r4, acceptance 6 and invariant 9): `next build`
// runs with the Supabase URL pointing at a local listener that counts connections. The build
// must succeed and open no connection; its page table must equal the rendering rule's census
// (scripts/fixtures/rendering-rule.json: 43 prebuilt, the 13 per-request pages); no file under
// the prerendered output (HTML and page data) may hold a centre's name, a contact, a logo
// address or the neutral fallback: it holds only what is the same for every centre.
// Usage: node scripts/test-centre-identity-build.mjs   (runs `next build` in the repository)
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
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

const fixture = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/rendering-rule.json'), 'utf8'));
const appPaths = JSON.parse(readFileSync(join(ROOT, '.next/server/app-paths-manifest.json'), 'utf8'));
const prerendered = Object.keys(JSON.parse(readFileSync(join(ROOT, '.next/prerender-manifest.json'), 'utf8')).routes);
const clean = k => '/' + k.replace(/\/page$/, '').split('/').filter(seg => seg && !/^\(.*\)$/.test(seg)).join('/');
const pages = [...new Set(Object.keys(appPaths).filter(k => k.endsWith('/page')).map(clean))].sort();
const perRequest = pages.filter(p => !prerendered.includes(p));
assert.deepEqual(perRequest, [...fixture.perRequest].sort(), 'per-request pages equal the census');
assert.equal(pages.length - perRequest.length, fixture.prebuiltCount, 'prebuilt pages equal the census');
for (const page of ['/login', '/auth/confirm', '/inscription-compte', '/inscription', '/privacy', '/unauthorized', '/', '/settings', '/dashboard']) {
  assert.ok(prerendered.includes(page), `${page} is prebuilt`);
}
console.log(`PASS page table equals the census: ${pages.length - perRequest.length} prebuilt, ${perRequest.length} per request`);

const app = join(ROOT, '.next/server/app');
const files = [];
(function walk(dir) { for (const e of readdirSync(dir)) { const p = join(dir, e); if (statSync(p).isDirectory()) walk(p); else files.push(p); } })(app);
const rendered = files.filter(f => /\.(html|rsc|body|meta)$/.test(f));
assert.ok(rendered.length > 40, 'prerendered output present');
// The seeded record's own values (not generic words such as the country code or the city's
// time zone, which the help guide uses for every centre), the fallback and the logo address.
const MARKERS = ['English Hills', 'english-hills', 'Espace en ligne', '64 23 90 91', '664239091', 'Almaz', 'Hills Business Center', 'Learn Today', '/api/branding/logo/', 'eh-logo.png'];
for (const f of rendered) {
  const text = readFileSync(f, 'utf8');
  for (const m of MARKERS) assert.ok(!text.includes(m), `${f.slice(app.length)} holds « ${m} » at build time`);
}
for (const [file, title] of [['login.html', 'Administration'], ['auth/confirm.html', 'Confirmation'], ['privacy.html', 'Politique de confidentialité'], ['inscription.html', 'Inscriptions au centre']]) {
  assert.match(readFileSync(join(app, file), 'utf8'), new RegExp(`<title>${title}</title>`), `${file}: the neutral title`);
}
console.log(`PASS no prerendered file holds a centre's name, a contact, a logo address or the fallback (${rendered.length} files); neutral titles`);
console.log('PASS centre identity build');
