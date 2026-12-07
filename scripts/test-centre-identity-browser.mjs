// Centre identity browser walk-through (plan BRC-r3 PR 1), local stack only. Requires the built
// app (npm run build && npm run start) at CENTRE_APP_URL (default http://localhost:3101) on this
// checkout's stack (HILLS_LOCAL_STACK, supabase/config.toml). Synthetic data only.
// Checks in Chromium:
//  - the pages before sign-in show the seeded record: name, short name in the title, contacts,
//    address, the logo served by /api/branding/logo/<digest>;
//  - the logo route answers 404 (no-store) for any other digest and sends nosniff;
//  - the director changes the name, the short name, the tagline and the logo in Paramètres;
//    the sign-in page, its title and the menu show the change at the next load;
//  - SVG, oversized and renamed-text files are refused, in the card and by the route;
//  - an administrator sees the card read-only and the save and logo routes refuse him (403);
//  - a failed read shows the neutral fallback and is not kept: the next load after the
//    privilege comes back shows the record again.
// Restores the record and the logo it found, and removes its users.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { assertLocalStack } from './lib/local-stack.mjs';

const stack = assertLocalStack({});
const api = `http://127.0.0.1:${stack.apiPort}`;
const app = (process.env.CENTRE_APP_URL || 'http://localhost:3101').replace(/\/$/, '');
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
}));
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, api, 'the app must run on this checkout\'s local stack');
setTimeout(() => { console.error('FAIL centre identity browser check stalled'); process.exit(1); }, 8 * 60_000).unref();
const sql = input => {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input, encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' } });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};
const q = v => `'${String(v).replaceAll("'", "''")}'`;
const run = 'centre-ui-' + randomUUID().slice(0, 8), password = randomBytes(18).toString('base64url');
const users = {};
let browser, director;

function png(width, height) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]); const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height, randomBytes(1)[0] | 1); // a different picture each run
  for (let y = 0; y < height; y++) raw[y * (width * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function createUser(key, role) {
  const email = `${run}-${key}@example.invalid`;
  const response = await fetch(api + '/auth/v1/admin/users', { method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }) });
  assert.equal(response.status, 200, 'local Auth user');
  const id = (await response.json()).id;
  sql(`update public.profiles set role=${q(role)}, full_name=${q(`Synthetic ${key}`)} where id=${q(id)}`);
  users[key] = { id, email };
}
async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 },
    // The app's CSP names the default local API port only; a private stack on other ports needs the bypass.
    bypassCSP: stack.apiPort !== '54321' });
  await context.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  return { context, page };
}
async function signIn(key) {
  const { context, page } = await newPage();
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(app + '/login'); await page.waitForLoadState('networkidle');
    await page.getByLabel('Adresse email', { exact: true }).fill(users[key].email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    try { await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 15000 }); return { context, page }; } catch { /* cold build */ }
  }
  throw new Error('Login failed for ' + key);
}
const post = (page, path, data, method = 'POST') => page.request.fetch(app + path, { method, data,
  headers: { 'Content-Type': 'application/json', Origin: app } });
const record = () => JSON.parse(sql(`select row_to_json(i) from public.centre_identity i`));
const logoVersion = () => sql(`select updated_at from public.centre_logo`);
const logoSha = () => sql(`select coalesce((select sha256 from public.centre_logo), '')`);

const saved = { identity: record(), logo: sql(`select coalesce((select encode(bytes,'hex')||':'||mime||':'||width||':'||height from public.centre_logo), '')`) };
try {
  browser = await chromium.launch();
  const seed = saved.identity, seedLogo = logoSha();
  assert.match(seedLogo, /^[0-9a-f]{64}$/, 'the record has a logo');

  // ── 1. Pages before sign-in show the record ──
  const anon = await newPage();
  await anon.page.goto(app + '/login');
  assert.equal(await anon.page.title(), `${seed.short_name} — Admin`);
  const loginText = await anon.page.locator('body').innerText();
  assert.ok(loginText.includes(seed.tagline), 'tagline on the sign-in page');
  assert.equal(await anon.page.locator(`img[src="/api/branding/logo/${seedLogo}"]`).count() > 0, true, 'logo from the record');
  await anon.page.goto(app + '/privacy');
  const privacy = await anon.page.locator('body').innerText();
  for (const v of [seed.name, seed.email, seed.address.split('\n')[0], seed.city]) assert.ok(privacy.includes(v), `privacy shows « ${v} »`);
  await anon.page.goto(app + '/inscription');
  const inscription = await anon.page.locator('body').innerText();
  assert.ok(inscription.includes(seed.short_name), 'inscription names the centre');
  console.log('PASS pages before sign-in show the seeded record, title and logo');

  // ── 2. The logo route ──
  let r = await anon.page.request.get(`${app}/api/branding/logo/${seedLogo}`);
  assert.equal(r.status(), 200);
  assert.equal(r.headers()['content-type'], 'image/png');
  assert.equal(r.headers()['x-content-type-options'], 'nosniff');
  assert.match(r.headers()['cache-control'] || '', /immutable/);
  assert.equal(createHash('sha256').update(await r.body()).digest('hex'), seedLogo);
  for (const other of ['0'.repeat(64), 'not-a-digest', seedLogo.toUpperCase()]) {
    r = await anon.page.request.get(`${app}/api/branding/logo/${other}`);
    assert.equal(r.status(), 404, `404 for ${other.slice(0, 12)}`);
    assert.match(r.headers()['cache-control'] || '', /no-store/);
  }
  r = await post(anon.page, '/api/admin/centre-identity', { values: { name: 'X' }, expectedUpdatedAt: seed.updated_at });
  assert.ok([401, 403].includes(r.status()), 'anonymous save refused');
  console.log('PASS logo route: current digest only, nosniff, immutable; 404 no-store otherwise; anonymous save refused');

  await createUser('director', 'director');
  await createUser('admin', 'admin');

  // ── 3. The director changes the record ──
  const dir = await signIn('director');
  director = dir;
  await dir.page.goto(app + '/settings');
  const card = dir.page.getByTestId('centre-identity-card');
  await card.getByRole('button', { name: 'Modifier' }).click();
  await card.locator('#centre-name').fill(`Centre ${run}`);
  await card.locator('#centre-short_name').fill(`Short ${run.slice(-8)}`);
  await card.locator('#centre-tagline').fill(`Tagline ${run}`);
  await card.locator('#centre-website').fill('http://insecure.example');
  await card.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await card.getByText('Le lien doit commencer par https://').waitFor();
  await card.locator('#centre-website').fill('https://centre.example');
  await card.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await dir.page.getByText('Informations du centre mises à jour').waitFor();
  assert.equal(record().name, `Centre ${run}`);
  assert.equal(sql(`select count(*) from public.activity_log where actor_id=${q(users.director.id)}`), '1', 'one journal row');

  // Logo: refused files in the card, then a new PNG.
  const input = card.getByTestId('logo-input');
  await input.setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await dir.page.getByText('Seules les images PNG et JPEG sont acceptées.').first().waitFor();
  await input.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('renamed text file') });
  await dir.page.getByText('Seules les images PNG et JPEG sont acceptées.').first().waitFor();
  await input.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(600_000, 1) });
  await dir.page.getByText('Image trop lourde (500 Ko au plus).').first().waitFor();
  const newLogo = png(160, 90);
  const newSha = createHash('sha256').update(newLogo).digest('hex');
  await input.setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: newLogo });
  await card.getByRole('button', { name: 'Enregistrer le logo' }).click();
  await dir.page.getByText('Logo enregistré').waitFor();
  assert.equal(logoSha(), newSha);
  // The route refuses the same bad files on its own.
  const version = logoVersion();
  for (const [bytes, status] of [[Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 415], [Buffer.from('renamed text'), 415], [Buffer.alloc(600_000, 1), 413]]) {
    r = await post(dir.page, '/api/admin/centre-identity/logo', { data: bytes.toString('base64'), expectedUpdatedAt: version });
    assert.equal(r.status(), status, `route refuses with ${status}`);
  }
  r = await dir.page.request.post(app + '/api/admin/centre-identity', { data: { values: { name: 'X' }, expectedUpdatedAt: version },
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } });
  assert.equal(r.status(), 403, 'cross-origin save refused');
  assert.equal(logoSha(), newSha, 'refused uploads changed nothing');
  console.log('PASS director saves name, short name, tagline and logo; SVG, renamed text and oversized refused by the card and the route; cross-origin refused');

  // The change shows at the next load.
  await anon.page.goto(app + '/login');
  assert.equal(await anon.page.title(), `Short ${run.slice(-8)} — Admin`);
  assert.ok((await anon.page.locator('body').innerText()).includes(`Tagline ${run}`));
  assert.ok(await anon.page.locator(`img[src="/api/branding/logo/${newSha}"]`).count() > 0, 'new logo on the sign-in page');
  r = await anon.page.request.get(`${app}/api/branding/logo/${seedLogo}`);
  assert.equal(r.status(), 404, 'the previous digest is no longer served');
  await dir.page.goto(app + '/');
  await dir.page.locator(`img[src="/api/branding/logo/${newSha}"]`).first().waitFor({ timeout: 20000 }); // the menu logo
  await dir.page.locator('a[href="https://centre.example"]').first().waitFor({ state: 'attached', timeout: 20000 }); // the menu site link
  console.log('PASS the sign-in page, its title and the menu show the change at the next load; the old logo digest answers 404');

  // ── 4. An administrator cannot save ──
  const adm = await signIn('admin');
  await adm.page.goto(app + '/settings');
  const admCard = adm.page.getByTestId('centre-identity-card');
  await admCard.waitFor();
  assert.equal(await admCard.getByRole('button', { name: 'Modifier' }).count(), 0);
  assert.equal(await admCard.getByTestId('logo-input').count(), 0);
  r = await post(adm.page, '/api/admin/centre-identity', { values: { name: 'X' }, expectedUpdatedAt: record().updated_at });
  assert.equal(r.status(), 403);
  r = await post(adm.page, '/api/admin/centre-identity/logo', { data: newLogo.toString('base64'), expectedUpdatedAt: logoVersion() });
  assert.equal(r.status(), 403);
  r = await post(adm.page, '/api/admin/centre-identity/logo', { expectedUpdatedAt: logoVersion() }, 'DELETE');
  assert.equal(r.status(), 403);
  assert.equal(record().name, `Centre ${run}`);
  console.log('PASS an administrator sees the card read-only; save, upload and removal answer 403');

  // ── 5. A failed read is not kept ──
  sql(`revoke execute on function public.get_centre_identity() from service_role`);
  try {
    r = await post(dir.page, '/api/admin/centre-identity', { values: { tagline: `Second ${run}` }, expectedUpdatedAt: record().updated_at });
    assert.equal(r.status(), 200, 'the save itself works (the refresh drops the cached record)');
    await anon.page.goto(app + '/login');
    assert.equal(await anon.page.title(), 'Espace en ligne — Admin', 'the fallback while the read fails');
    assert.ok(!(await anon.page.locator('body').innerText()).includes(`Centre ${run}`));
  } finally { sql(`grant execute on function public.get_centre_identity() to service_role`); }
  await anon.page.goto(app + '/login');
  assert.equal(await anon.page.title(), `Short ${run.slice(-8)} — Admin`, 'the next load reads the record again');
  assert.ok((await anon.page.locator('body').innerText()).includes(`Second ${run}`));
  console.log('PASS a failed read shows the neutral fallback and is not cached');
  console.log('PASS centre identity browser');
} finally {
  const s = saved.identity;
  const cols = ['name', 'short_name', 'tagline', 'email', 'phone1', 'phone2', 'whatsapp', 'address', 'city', 'hours_text', 'website', 'facebook', 'instagram', 'staff_email_domain'];
  const [hex, mime, width, height] = saved.logo.split(':');
  // The app keeps the record for up to five minutes. Restoring through the routes drops that
  // copy (a save with no change is refused by design, so only what differs is sent); the exact
  // row, timestamps included, is then put back by SQL.
  if (director) {
    const now = record();
    const values = Object.fromEntries(cols.filter(c => c !== 'staff_email_domain' && now[c] !== s[c]).map(c => [c, s[c]]));
    if (Object.keys(values).length) {
      const r = await post(director.page, '/api/admin/centre-identity', { values, expectedUpdatedAt: now.updated_at });
      assert.equal(r.status(), 200, 'record restored through the route');
    }
    if (hex && logoSha() !== createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex')) {
      const r = await post(director.page, '/api/admin/centre-identity/logo', { data: Buffer.from(hex, 'hex').toString('base64'), expectedUpdatedAt: logoVersion() });
      assert.equal(r.status(), 200, 'logo restored through the route');
    }
  }
  await browser?.close();
  sql(`begin;
    update public.centre_identity set ${cols.map(c => `${c}=${q(s[c])}`).join(', ')}, updated_at=${q(s.updated_at)}, updated_by=${s.updated_by ? q(s.updated_by) : 'null'};
    delete from public.centre_logo;
    ${hex ? `insert into public.centre_logo(singleton, bytes, mime, width, height) values (true, decode(${q(hex)},'hex'), ${q(mime)}, ${width}, ${height});` : ''}
    commit;`);
  const ids = Object.values(users).map(u => q(u.id)).join(',');
  if (ids) sql(`begin; delete from public.activity_log where actor_id in (${ids});
    alter table public.profiles disable trigger role_security_guard; delete from auth.users where id in (${ids});
    update role_security.director_guard set director_count=(select count(*) from profiles where role='director');
    alter table public.profiles enable trigger role_security_guard; commit;`);
}
