#!/usr/bin/env node
// Browser walk-through of a centre set up by `centres new` (plan NCS-r3, « A whole new centre »; PR 3
// acceptance: « the browser walk-through shows no English Hills value »). Local, synthetic, no e-mail.
//
// 1. Sets up a synthetic centre from scripts/centres/schema/sheet.example.json with the scripts
//    themselves, on a private FULL local stack whose supabase/migrations folder is empty: blank reset,
//    build (N2), N3, N4, N7 (the vault address ends in .invalid), the first director's account (N9, made
//    through the local Auth admin interface with a random password: the test must sign in), N10, the
//    readiness proof (N12) and the seal (N13).
// 2. Signs in as that director in Chromium and walks: the dashboard, the learner form (its lists are the
//    sheet's), a new learner, a desk payment that records the enrollment, the receipt page with the
//    number <prefix>-<year>-00001 and its « PDF A5 » download, the settings. No page shows a value of the
//    home centre (its seed identity, its receipt prefix and lines, its lists).
//
// Requires: the app built against that stack (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY of the stack,
// NEXT_PUBLIC_SENTRY_DSN empty) and started at CENTRE_APP_URL; CENTRES_BROWSER_ENV, a private file
// with the stack's `supabase status -o env` output; CENTRES_BROWSER_STACK (the full stack) and
// CENTRES_TEST_REFERENCE (a clean build) both named in HILLS_LOCAL_STACK and found through
// CENTRES_LOCAL_ROOTS. The stack is reset at the start and left as the walk-through ends.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { assertPrivatePath } from './centres/lib/register.mjs';
import { writeState } from './centres/lib/state.mjs';
import { parseTarget, resolveLocal } from './centres/lib/target.mjs';
import { databaseTransport, gitHead } from './centres/lib/transport.mjs';
import { main as newMain } from './centres/new.mjs';
import { observeDatabase, stateRecordFrom } from './centres/status.mjs';
import { build, chain, referenceDigests } from './centres/steps/database.mjs';
import { homeSeed } from './centres/steps/sheet.mjs';
import { resetLocalDatabase } from './lib/local-stack.mjs';

const STACK = process.env.CENTRES_BROWSER_STACK, REFSTACK = process.env.CENTRES_TEST_REFERENCE;
const app = (process.env.CENTRE_APP_URL || '').replace(/\/$/, '');
if (!STACK || !REFSTACK || !app || !process.env.CENTRES_BROWSER_ENV) { console.error('see the header: CENTRES_BROWSER_STACK, CENTRES_TEST_REFERENCE, CENTRE_APP_URL, CENTRES_BROWSER_ENV'); process.exit(2); }
setTimeout(() => { console.error('FAIL centres new browser walk-through stalled'); process.exit(1); }, 15 * 60_000).unref();
const stackEnv = Object.fromEntries(readFileSync(assertPrivatePath(process.env.CENTRES_BROWSER_ENV, 'the stack\'s env file'), 'utf8').split('\n')
  .flatMap(l => { const m = /^([A-Z_]+)="?([^"]*)"?$/.exec(l.trim()); return m ? [[m[1], m[2]]] : []; }));
const SUB = `local:${STACK}`, REF = `local:${REFSTACK}`;
const EXAMPLE = JSON.parse(readFileSync(new URL('./centres/schema/sheet.example.json', import.meta.url), 'utf8'));
const seed = homeSeed();
const COMMIT = gitHead();

// ── 1. The set-up, with the scripts ──────────────────────────────────────────
const PRIV = mkdtempSync(join(tmpdir(), 'centres-browser-')); chmodSync(PRIV, 0o700);
const STATE = join(PRIV, 'state'); mkdirSync(STATE, { mode: 0o700 });
const SHEETDIR = join(PRIV, 'sheet'); mkdirSync(SHEETDIR, { mode: 0o700 });
copyFileSync(new URL('./fixtures/receipt-template-second-logo.jpg', import.meta.url), join(SHEETDIR, 'logo.jpg')); chmodSync(join(SHEETDIR, 'logo.jpg'), 0o600);
writeFileSync(join(SHEETDIR, 'sheet.json'), JSON.stringify(EXAMPLE, null, 2), { mode: 0o600 });
const env = { ...process.env, CENTRES_REGISTER: join(PRIV, 'register.json'), CENTRES_STATE_DIR: STATE };
writeFileSync(env.CENTRES_REGISTER, JSON.stringify({ version: 1, centres: [
  { key: 'home', kind: 'home', state: 'live', supabase_ref: 'local:ncsfleethome', hosting_project: null, url: null, online: true, created: '2024-09-01' },
  { key: 'c03', kind: 'client', state: 'setup', supabase_ref: SUB, hosting_project: null, url: null, online: false, created: '2027-02-01' }] }), { mode: 0o600 });
writeState(STATE, stateRecordFrom({ key: 'home' }, observeDatabase(databaseTransport(REF, { env })), 'baseline', COMMIT));
const db = databaseTransport(SUB, { env });
const root = resolveLocal(parseTarget(SUB), { env }).root;
assert.equal(readdirSync(join(root, 'supabase', 'migrations')).length, 0, 'the stack\'s migrations folder must be empty');
resetLocalDatabase(['--no-seed'], { root, stdio: 'pipe', env: { ...env, HILLS_LOCAL_STACK: STACK, HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' } });
const FILES = chain();
await build({ db, key: 'c03', files: FILES, io: { log: l => console.log(l), ask: async () => 'c03' }, referenceAt: v => referenceDigests(REF, v, { env, databaseTransport }), ceiling: FILES.at(-1).version });
const io = { log: (...a) => console.log(...a), ask: async () => 'c03' };
const step = async command => assert.equal(await newMain([command, 'c03', '--sheet', join(SHEETDIR, 'sheet.json'), '--reference', REF], { env, io, commit: COMMIT }), 0, command);
for (const command of ['open', 'operator', 'function']) await step(command);
const email = ['directeur', `${STACK.toLowerCase()}.invalid`].join(String.fromCharCode(64));
const password = randomBytes(18).toString('base64url');
const created = await fetch(`${stackEnv.API_URL}/auth/v1/admin/users`, { method: 'POST',
  headers: { apikey: stackEnv.SERVICE_ROLE_KEY, Authorization: `Bearer ${stackEnv.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, email_confirm: true }) });
assert.equal(created.status, 200, 'the first director\'s account (local Auth)');
for (const command of ['account', 'handover', 'proof', 'seal']) await step(command);
console.log('PASS set-up: the example sheet\'s centre built, opened, handed over, proven and sealed by the scripts');

// ── 2. The walk-through ──────────────────────────────────────────────────────
const sql = text => db.read(`set transaction read only;\n${text}`);
const forbidden = [
  ...seed.identityValues.map(([, v]) => v),
  seed.receipt.header_line1, seed.receipt.header_line2,
];
const forbiddenPattern = new RegExp(`\\b${seed.receipt.number_prefix}-\\d{4}-\\d+`);
const pagesSeen = [];
function assertNoHomeValue(where, text) {
  const hits = forbidden.filter(v => v && text.includes(v));
  assert.deepEqual(hits, [], `${where} shows a home-centre value`);
  assert.ok(!forbiddenPattern.test(text), `${where} shows a home-centre receipt number`);
  pagesSeen.push(where);
}
const browser = await chromium.launch();
let failed = false;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, acceptDownloads: true });
  // No request leaves the machine.
  await context.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  await page.goto(`${app}/login`);
  await page.waitForFunction(() => Object.keys(document.querySelector('#email') || {}).some(k => k.startsWith('__reactProps')));
  assertNoHomeValue('/login', await page.locator('body').innerText());
  await page.getByLabel('Adresse email', { exact: true }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  await page.waitForLoadState('networkidle');
  const shell = await page.locator('body').innerText();
  assert.ok(shell.includes(EXAMPLE.identity.address), `the dashboard shows the sheet's address (${page.url()})`);
  const logo = page.locator('img[data-centre-logo="own"]').first();
  await logo.waitFor();
  assert.equal(await logo.getAttribute('src'), `/api/branding/logo/${EXAMPLE.logo.sha256}`, 'the menu shows the sheet\'s logo');
  assertNoHomeValue('the dashboard', shell);
  console.log('PASS sign-in: the director lands on the dashboard with the sheet\'s address and logo');

  // Plan CRF-r2: no add-on, so the « online » switch is off: no « Cours en ligne » in the menu, and the
  // page sends the director back to the dashboard.
  assert.equal(sql("select available || ':' || enabled from public.center_modules where module_key = 'online';"), 'false:false', 'the « online » switch is off');
  assert.ok(!(await page.locator('nav').allInnerTexts()).join('\n').includes('Cours en ligne'), 'no « Cours en ligne » in the menu');
  await page.goto(`${app}/online`);
  await page.waitForURL(url => url.pathname === '/dashboard');
  assert.ok(!(await page.locator('body').innerText()).includes('Cours en ligne'), 'nor anywhere on the dashboard');
  console.log('PASS online off: no « Cours en ligne » in the menu; /online returns to the dashboard');

  // The learner form: its lists are the sheet's.
  await page.goto(`${app}/students/new`);
  await page.locator('#session_type option').nth(1).waitFor({ state: 'attached' });
  const options = async sel => (await page.locator(`${sel} option`).allInnerTexts()).map(s => s.trim()).filter(s => s && !/^(Choisir|—|Sélectionner|Non renseigné)/.test(s));
  const sessions = await options('#session_type');
  for (const p of EXAMPLE.programmes) assert.ok(sessions.includes(p.label), `the programme « ${p.label} » is offered`);
  assert.deepEqual(sessions.filter(s => seed.programmes.includes(s) && !EXAMPLE.programmes.some(p => p.label === s)), [], 'no home-centre programme is offered');
  const bands = await options('#age_category');
  assert.deepEqual(bands.filter(b => seed.bands.includes(b)), [], 'no home-centre age band is offered');
  for (const b of EXAMPLE.age_bands) assert.ok(bands.includes(b.label), `the age band « ${b.label} » is offered`);
  assertNoHomeValue('/students/new', await page.locator('body').innerText());
  const learner = `Apprenant Parcours ${randomBytes(3).toString('hex')}`;
  await page.locator('#full_name').fill(learner);
  await page.locator('#session_type').selectOption(EXAMPLE.default_programme);
  await page.locator('#age_category').selectOption({ label: EXAMPLE.age_bands[0].label });
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForURL(url => !url.pathname.endsWith('/students/new'));
  const student = sql(`select id from public.students where full_name = '${learner}';`);
  assert.match(student, /^[0-9a-f-]{36}$/, 'the learner is saved');
  console.log('PASS learner: the form offers the sheet\'s programmes and age bands only; the learner is saved');

  // A desk payment that records the enrollment; the receipt and its PDF.
  await page.goto(`${app}/receipts/new?student_id=${student}`);
  await page.getByText('Apprenant sélectionné', { exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
  const field = label => page.locator('label').filter({ hasText: label }).locator('input, select').first();
  await field('Session *').selectOption(EXAMPLE.default_programme);
  await field('Prix brut convenu *').fill('1000');
  await field('Montant payé aujourd’hui *').fill('300');
  assertNoHomeValue('/receipts/new', await page.locator('body').innerText());
  await page.getByRole('button', { name: 'Enregistrer et générer le reçu', exact: true }).click();
  await page.waitForURL(url => /\/receipts\/[0-9a-f-]{36}\/print$/.test(url.pathname));
  const year = sql("select to_char(public.business_date(clock_timestamp()), 'YYYY');");
  const number = `${EXAMPLE.receipt.number_prefix}-${year}-00001`;
  assert.equal(sql(`select string_agg(receipt_number, ',') from public.receipts where student_id = '${student}';`), number, 'the one receipt in the database');
  await page.locator('#main-content article').first().waitFor();
  await page.waitForLoadState('networkidle');
  const receipt = await page.locator('#main-content').innerText();
  assert.ok(receipt.includes(number), `the receipt page shows ${number} (${receipt.slice(0, 300).replace(/\s+/g, ' ')})`);
  assert.ok(receipt.includes(EXAMPLE.receipt.header_line1), 'the receipt shows the sheet\'s first line');
  assertNoHomeValue('the receipt page', receipt);
  assert.equal(sql(`select count(*) from public.enrollments where student_id = '${student}';`), '1', 'the payment recorded the enrollment');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF A5', exact: true }).click()]);
  assert.ok(download.suggestedFilename().endsWith(`-${number}.pdf`), `the PDF is named after ${number} (${download.suggestedFilename()})`);
  const pdf = readFileSync(await download.path());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', 'a PDF file');
  assert.equal(sql("select count(*) from net.http_request_queue;"), '0', 'no e-mail call (the learner has no address)');
  console.log(`PASS payment: the receipt ${number}, its page and its PDF A5`);

  for (const path of ['/settings', '/students', '/receipts', '/groups', '/placement-tests']) {
    await page.goto(`${app}${path}`);
    await page.waitForLoadState('networkidle');
    assertNoHomeValue(path, await page.locator('body').innerText());
  }
  console.log(`PASS no home-centre value on ${pagesSeen.length} pages (${pagesSeen.join(', ')})`);
} catch (error) {
  failed = true;
  console.log(`FAIL ${error.stack?.split('\n').slice(0, 4).join(' | ')}`);
} finally {
  await browser.close();
  rmSync(PRIV, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
