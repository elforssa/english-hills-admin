// Receipt template browser walk-through (plan RTP-r1 PR 1, test strategy), local stack only.
// Requires the built app (npm run build && npm run start) at CENTRE_APP_URL (default
// http://localhost:3101) on this checkout's stack (HILLS_LOCAL_STACK, supabase/config.toml).
// Synthetic data only. Checks in Chromium:
//  - Paramètres › « Reçus »: the director sees the prefix, its form or the lock sentence, and the
//    two lines; he changes a line and the receipt page shows it; a stale version reloads with the
//    conflict message; an administrator sees the card read-only;
//  - the receipt page: the identity's logo, the two lines, the national-form phone; « PDF A5 »
//    downloads recu-<slug>-<number>.pdf;
//  - receipt settings loading (read held back) or unreadable (read refused): no receipt sheet at
//    all, on screen or in print, the French message in its place (review note 1 of PR 1), and
//    « PDF A5 » toasts the French message and builds nothing;
//  - review note 4: one PDF download from a family portal (the parent's « Paiements »).
// Restores the settings row it found and removes its users, learner and receipt.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { IDENTITY_LOADING_MESSAGE, IDENTITY_UNAVAILABLE_MESSAGE } from '../src/lib/centre/documents.mjs';
import { PREFIX_LOCKED_MESSAGE } from '../src/lib/receiptSettings.mjs';
import { receiptSlug } from '../src/lib/receiptTemplate.mjs';
import { assertLocalStack } from './lib/local-stack.mjs';

const stack = assertLocalStack({});
const api = `http://127.0.0.1:${stack.apiPort}`;
const app = (process.env.CENTRE_APP_URL || 'http://localhost:3101').replace(/\/$/, '');
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
}));
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, api, 'the app must run on this checkout\'s local stack');
setTimeout(() => { console.error('FAIL receipt template browser check stalled'); process.exit(1); }, 8 * 60_000).unref();
const sql = input => {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input, encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' } });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};
const q = v => `'${String(v).replaceAll("'", "''")}'`;
const run = 'rtp-ui-' + randomUUID().slice(0, 8), password = randomBytes(18).toString('base64url');
const users = {};
let browser, student;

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
async function signIn(key) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true,
    // The app's CSP names the default local API port only; a private stack on other ports needs the bypass.
    bypassCSP: stack.apiPort !== '54321' });
  await context.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(app + '/login'); await page.waitForLoadState('networkidle');
    await page.getByLabel('Adresse email', { exact: true }).fill(users[key].email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    try { await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 15000 }); return { context, page }; } catch { /* cold build */ }
  }
  throw new Error('Login failed for ' + key);
}
const settingsRow = () => JSON.parse(sql(`select row_to_json(s) from public.receipt_settings s`));
const download = async (page, click) => { const [file] = await Promise.all([page.waitForEvent('download'), click()]); return file.suggestedFilename(); };
const toast = page => page.locator('[data-sonner-toast]');

const saved = settingsRow();
try {
  browser = await chromium.launch();
  const identity = JSON.parse(sql(`select json_build_object('short_name', i.short_name, 'sha', l.sha256) from public.centre_identity i left join public.centre_logo l on true`));
  await createUser('director', 'director');
  await createUser('admin', 'admin');
  await createUser('parent', 'parent');

  // A learner with a parent account and one receipt (the e-mail trigger off: nothing is sent).
  student = randomUUID();
  sql(`insert into public.students(id,full_name,status,telephone,parent_email) values(${q(student)},${q(`${run} learner`)},'Enrolled','+212611223344',${q(users.parent.email)});
    insert into public.family_links(student_id,relation,profile_id,invite_email,status,activated_at) values (${q(student)},'parent',${q(users.parent.id)},${q(users.parent.email)},'active',now());`);
  const receiptId = JSON.parse(sql(`begin; alter table public.receipts disable trigger on_receipt_created;
    select set_config('request.jwt.claim.sub',${q(users.director.id)},true); set local role authenticated;
    select public.create_charge_payment(jsonb_build_object('student_id',${q(student)},'session_type','Other','service_detail','Synthetic template check','school_year','2026/2027','gross_amount',100,'payment_amount',40,'payment_date',current_date,'payment_method','Espèces','idempotency_key',${q(randomUUID())}));
    reset role; alter table public.receipts enable trigger on_receipt_created; commit;`).split('\n').at(-1)).receipt_id;
  sql(`update public.receipts set telephone='+212611223344' where id=${q(receiptId)}`);
  const number = sql(`select receipt_number from public.receipts where id=${q(receiptId)}`);
  assert.match(number, new RegExp(`^${saved.number_prefix}-\\d{4}-\\d+$`), 'the receipt carries the settings\' prefix');
  const pdfName = new RegExp(`^recu-${receiptSlug(identity.short_name)}-${number}\\.pdf$`);

  // ── 1. Paramètres › « Reçus » for the director ──────────────────────────────
  const director = await signIn('director');
  const { page } = director;
  await page.goto(app + '/settings');
  const card = page.getByTestId('receipt-settings-card');
  await card.waitFor();
  assert.equal(await card.locator('#receipt-number_prefix').inputValue(), saved.number_prefix);
  assert.equal(await card.locator('#receipt-header_line1').inputValue(), saved.header_line1);
  assert.equal(await card.locator('#receipt-header_line2').inputValue(), saved.header_line2);
  assert.equal(await card.getByTestId('prefix-locked').innerText(), PREFIX_LOCKED_MESSAGE, 'a receipt exists: the lock sentence');
  await card.getByRole('button', { name: 'Modifier' }).click();
  assert.ok(await card.locator('#receipt-number_prefix').isDisabled(), 'the locked prefix cannot be typed');
  const line1 = `Ligne ${run}`;
  await card.locator('#receipt-header_line1').fill(line1);
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Réglages des reçus mis à jour').waitFor();
  assert.equal(settingsRow().header_line1, line1, 'saved');
  assert.equal(settingsRow().number_prefix, saved.number_prefix, 'the prefix is unchanged');
  // A stale version (another tab saved first): the conflict message, the form reloaded.
  await card.getByRole('button', { name: 'Modifier' }).click();
  sql(`update public.receipt_settings set header_line2=${q(`Autre ${run}`)}, updated_at=now()`);
  await card.locator('#receipt-header_line1').fill(`${line1} bis`);
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Cette fiche a été modifiée entre-temps', { exact: false }).waitFor();
  await page.waitForFunction(v => document.querySelector('#receipt-header_line2')?.value === v, `Autre ${run}`);
  assert.equal(settingsRow().header_line1, line1, 'the stale save changed nothing');
  console.log('PASS « Reçus » card: values, lock sentence, disabled prefix, line saved, stale version reloads');

  // ── 2. The receipt page and its PDF ──────────────────────────────────────────
  await page.goto(app + `/receipts/${receiptId}/print`);
  const receiptLogo = page.locator('#main-content img[data-centre-logo="own"]'); // the menu has its own
  await receiptLogo.waitFor();
  assert.equal(await receiptLogo.getAttribute('src'), `/api/branding/logo/${identity.sha}`, 'the identity\'s logo');
  const body = await page.locator('#main-content').innerText();
  for (const v of [line1, `Autre ${run}`, number, '06 11 22 33 44']) assert.ok(body.includes(v), `receipt page shows « ${v} »`);
  assert.ok(!body.includes('+212611223344'), 'the phone in national form (D5)');
  assert.ok(!(await page.content()).includes('/eh-logo.png'), 'no fixed logo file');
  assert.match(await download(page, () => page.getByRole('button', { name: 'PDF A5', exact: true }).click()), pdfName, 'PDF file name from the identity');
  console.log('PASS receipt page: identity logo, settings lines, national phone; PDF A5 downloads ' + pdfName.source);

  // ── 3. Settings loading or unreadable: no receipt sheet, nothing built ───────
  for (const [state, message, handler] of [
    ['loading', IDENTITY_LOADING_MESSAGE, () => new Promise(() => {})],
    ['unavailable', IDENTITY_UNAVAILABLE_MESSAGE, route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"held"}' })],
  ]) {
    const { context, page: held } = await signIn('director');
    await held.route('**/rest/v1/rpc/get_receipt_settings*', handler);
    let downloads = 0; held.on('download', () => { downloads += 1; });
    await held.goto(app + `/receipts/${receiptId}/print`);
    await held.getByRole('button', { name: 'PDF A5', exact: true }).waitFor();
    // Review note 1: the page shows the PDF button's French message instead of the receipt sheet
    // (the unreadable state appears once the query gives up after its retries).
    const refusal = held.getByTestId('receipt-refusal');
    await refusal.filter({ hasText: message }).waitFor({ timeout: 20000 });
    for (const media of ['screen', 'print']) {
      await held.emulateMedia({ media });
      assert.ok(await refusal.isVisible(), `${state} (${media}): the French message is visible`);
      assert.equal(await held.locator('#main-content article').count(), 0, `${state} (${media}): no receipt sheet`);
      assert.equal(await held.locator('#main-content img[data-centre-logo]').count(), 0, `${state} (${media}): no logo on the receipt`);
      const text = await held.locator('#main-content').innerText();
      assert.ok(!text.includes(line1) && !text.includes(number), `${state} (${media}): no settings line, no receipt drawn`);
    }
    await held.emulateMedia({ media: 'screen' });
    await held.getByRole('button', { name: 'PDF A5', exact: true }).click();
    await toast(held).filter({ hasText: message }).first().waitFor({ timeout: 20000 });
    await held.waitForTimeout(800);
    assert.equal(downloads, 0, `${state}: no PDF`);
    await context.close();
  }
  console.log('PASS settings loading or unreadable: no receipt sheet on screen or in print, the French message instead, PDF A5 refused, no PDF');

  // ── 4. An administrator: the card read-only ─────────────────────────────────
  const admin = await signIn('admin');
  await admin.page.goto(app + '/settings');
  const adminCard = admin.page.getByTestId('receipt-settings-card');
  await adminCard.waitFor();
  assert.equal(await adminCard.getByRole('button', { name: 'Modifier' }).count(), 0, 'no edit for an administrator');
  assert.equal(await adminCard.locator('#receipt-header_line1').getAttribute('readonly'), '', 'read-only');
  await admin.context.close();
  console.log('PASS administrator sees the « Reçus » card read-only');

  // ── 5. Review note 4: one PDF download from a family portal ──────────────────
  const parent = await signIn('parent');
  await parent.page.waitForURL(app + '/parent-portal');
  await parent.page.getByRole('tab', { name: /^Paiements/ }).click();
  const listButton = parent.page.getByRole('button', { name: `Télécharger le reçu ${number}`, exact: true });
  await listButton.waitFor();
  assert.match(await download(parent.page, () => listButton.click()), pdfName, 'parent portal PDF');
  await parent.context.close();
  console.log('PASS parent portal: the receipt PDF downloads with the identity\'s file name');
  await director.context.close();
  console.log('PASS receipt template browser (RTP-r1)');
} finally {
  await browser?.close();
  // The settings row as found (only the lines can differ: the guard keeps the prefix).
  sql(`update public.receipt_settings set header_line1=${q(saved.header_line1)}, header_line2=${q(saved.header_line2)}, updated_at=${q(saved.updated_at)}, updated_by=${saved.updated_by ? q(saved.updated_by) : 'null'}`);
  const ids = Object.values(users).map(u => q(u.id)).join(',') || 'null';
  if (student) {
    // Receipts are never hard-deleted outside this sanctioned local clean-up (Batch E, P2.3a).
    sql(`begin;
    set local english_hills.receipt_test_cleanup = 'on';
    create temporary table rtp_cleanup on commit drop as select id from public.receipts where student_id=${q(student)};
    delete from public.financial_events where actor_id in (${ids});
    delete from public.financial_requests where actor_id in (${ids});
    delete from public.receipts where student_id=${q(student)};
    delete from public.charges where student_id=${q(student)};
    delete from public.family_links where student_id=${q(student)};
    delete from public.students where id=${q(student)};
    delete from public.activity_log where target_id in (select id from rtp_cleanup) or target_id=${q(student)};
    commit;`);
  }
  sql(`begin; delete from public.activity_log where actor_id in (${ids}); delete from public.rate_limits where user_id in (${ids});
    alter table public.profiles disable trigger role_security_guard; delete from auth.users where id in (${ids});
    update role_security.director_guard set director_count=(select count(*) from profiles where role='director');
    alter table public.profiles enable trigger role_security_guard; commit;`);
}
