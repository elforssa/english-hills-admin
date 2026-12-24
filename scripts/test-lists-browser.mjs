// Editable lists, the director's cards (plan EDL-r2, PR 3; test strategy « test-lists-browser »), local
// stack only. Requires the built app (npm run build && npm run start) at CENTRE_APP_URL (default
// http://localhost:3101) on this checkout's stack (HILLS_LOCAL_STACK, supabase/config.toml), at
// migration 149. Synthetic data only. Checks in Chromium:
//  - Paramètres as director: « Catalogue », « Tranches d’âge » and « Termes »; in each list the director
//    adds, renames, orders (up and down), retires and restores an item, and deletes it while unused;
//    a programme's levels the same (add, rename, order, retire, restore, delete);
//  - the refusals, each with its French sentence: an item in use (counts), the default programme and
//    the term « en cours » (never retired), a system line (the server's sentence through the card's
//    mapper; the card offers no such action), « none » as a programme name (refused before any call),
//    and two directors choosing the default programme at the same moment (23505, the lists re-read);
//  - a changed list reaches an open form without a reload (client navigation): a new term in the
//    portfolio form, a new level in the group form;
//  - D9/D10/D11: no « Terme actuel » tab, no « Programmes & services » block, a new portfolio or
//    certificate proposes the current school year;
//  - admin, reception and the teacher see none of the three cards;
//  - a phone width (375 px): the cards fit without sideways scrolling and a rename works;
//  - labels and keyboard: every field and button of the cards has a name; a panel opens and a
//    rename saves with the keyboard alone.
// Restores what it changed (the default programme, the order of « Autre programme ») and removes its
// items, users and rows.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { assertLocalStack } from './lib/local-stack.mjs';
import { centreSchoolYear } from '../src/lib/centreClock.mjs';
import { CONCURRENT_CHOICE_MESSAGE, RESERVED_PROGRAMME_NAME, listErrorMessage } from '../src/components/settings/listCards.mjs';

const stack = assertLocalStack({});
const api = `http://127.0.0.1:${stack.apiPort}`;
const app = (process.env.CENTRE_APP_URL || 'http://localhost:3101').replace(/\/$/, '');
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
}));
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, api, 'the app must run on this checkout\'s local stack');
setTimeout(() => { console.error('FAIL lists cards browser check stalled'); process.exit(1); }, 12 * 60_000).unref();
const psqlArgs = ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const pgEnv = { ...process.env, PGPASSWORD: 'postgres' };
const sql = input => {
  const r = spawnSync('psql', psqlArgs, { input, encoding: 'utf8', env: pgEnv });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};
const q = v => `'${String(v).replaceAll("'", "''")}'`;
const tag = randomUUID().slice(0, 6);
const run = 'edl-cards-' + tag, password = randomBytes(18).toString('base64url');
// Synthetic names (codes are a new item's first name: 2–40 characters, no « · »).
const P = `Prog ${tag}`, P2 = `Programme ${tag}`, B = `Bande ${tag}`, B2 = `Tranche ${tag}`, T = `Terme ${tag}`, T2 = `Période ${tag}`;
const L1 = `Niv1 ${tag}`, L2 = `Niv2 ${tag}`, L1b = `Niveau1 ${tag}`;
const users = {};
let browser, groupId = null;
const pass = msg => console.log('PASS', msg);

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
async function signIn(key, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, bypassCSP: stack.apiPort !== '54321' });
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
// A signed-in PostgREST call as a user (the server's own refusal, for the mapper).
async function rpcAs(key, name, args) {
  const token = await (await fetch(`${api}/auth/v1/token?grant_type=password`, { method: 'POST',
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: users[key].email, password }) })).json();
  const res = await fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST',
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args) });
  return { status: res.status, body: await res.json() };
}
const tab = (page, name) => page.getByRole('button', { name, exact: true });
const alertIn = (scope, text) => scope.getByRole('alert').filter({ hasText: text }).first();
const order = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.map(n => n.dataset.testid));
// Client navigation through the sidebar (a section opens first when folded): no page load.
async function navTo(page, section, label) {
  const link = page.getByRole('link', { name: label, exact: true }).first();
  if (!(await link.isVisible().catch(() => false))) await page.getByRole('button', { name: section }).first().click();
  await link.click();
}
// The default programme and the term « en cours » are unique by an index checked row by row: unmark, then mark.
const markDefault = code => `begin; update public.programmes set is_default=false where is_default and code<>${q(code)}; update public.programmes set is_default=true where code=${q(code)} and not is_default; commit;`;
const markCurrent = name => `begin; update public.terms set is_current=false where is_current and name<>${q(name)}; update public.terms set is_current=true where name=${q(name)} and not is_current; commit;`;
const programmeVersion = code => Number(sql(`select version from public.programmes where code=${q(code)}`));

const savedDefault = sql(`select code from public.programmes where is_default`);
const savedOtherOrder = sql(`select sort_order from public.programmes where code='Other'`);
const savedCurrentTerm = sql(`select name from public.terms where is_current`);
try {
  browser = await chromium.launch();
  for (const [key, role] of [['director', 'director'], ['director2', 'director'], ['admin', 'admin'], ['reception', 'receptionist'], ['teacher', 'teacher']]) await createUser(key, role);

  const { context, page } = await signIn('director');
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(app + '/settings');
  await tab(page, 'Informations').waitFor();

  // ── D9 / D10 ────────────────────────────────────────────────────────────────
  assert.equal(await tab(page, 'Terme actuel').count(), 0, 'D9: no « Terme actuel » tab');
  assert.equal(await page.getByText('Programmes & services').count(), 0, 'D10: no « Programmes & services » block');
  for (const name of ['Catalogue', 'Tranches d’âge', 'Termes']) assert.equal(await tab(page, name).count(), 1, `director tab ${name}`);
  pass('D9/D10: « Terme actuel » and « Programmes & services » are gone; the director has « Catalogue », « Tranches d’âge », « Termes »');

  // ── Catalogue: a programme ──────────────────────────────────────────────────
  await tab(page, 'Catalogue').click();
  const card = page.getByTestId('catalogue-card');
  await card.getByRole('heading', { name: 'Catalogue des programmes' }).waitFor();
  assert.equal(await card.getByTestId('catalogue-Legacy').count(), 0, 'the history line is not shown');
  assert.equal(await card.getByTestId('catalogue-Online').getByRole('button', { name: /Modifier/ }).count(), 0, 'an online line offers no « Modifier »');
  await card.getByTestId('catalogue-Online').getByText('seuls le prix et « Proposé aux prospects » se modifient').waitFor();

  // « none » is refused before any call.
  await card.getByRole('button', { name: 'Ajouter un programme' }).click();
  const add = card.getByTestId('add-programme');
  let calls = 0;
  const countAdd = req => { if (req.url().includes('/rpc/catalogue_add_programme')) calls += 1; };
  page.on('request', countAdd);
  await add.getByLabel('Nom').fill(' None ');
  await add.getByLabel('Public').selectOption('adultes');
  await add.getByRole('button', { name: 'Ajouter le programme' }).click();
  await alertIn(add, RESERVED_PROGRAMME_NAME).waitFor();
  assert.equal(calls, 0, '« none » sends nothing');
  assert.equal(sql(`select count(*) from public.programmes where lower(code)='none'`), '0');
  pass('refusal: « none » as a programme name, French sentence, no call');

  await add.getByLabel('Nom').fill(P);
  await add.getByRole('button', { name: 'Ajouter le programme' }).click();
  const row = card.getByTestId(`catalogue-${P}`);
  await row.waitFor();
  page.off('request', countAdd);
  assert.equal(calls, 1);
  assert.equal(sql(`select audience||'|'||active||'|'||dates_required||'|'||individual from public.programmes where code=${q(P)}`), 'adultes|true|false|false');
  pass('programme added (adultes)');

  // Rename; then « none » refused on a rename too.
  await row.getByRole('button', { name: `Modifier ${P}` }).click();
  const panel = card.getByTestId(`programme-panel-${P}`);
  await panel.getByLabel(`Nouveau nom de ${P}`).fill('none');
  await panel.getByRole('button', { name: 'Renommer' }).first().click();
  await alertIn(panel, RESERVED_PROGRAMME_NAME).waitFor();
  await panel.getByLabel(`Nouveau nom de ${P}`).fill(P2);
  await panel.getByRole('button', { name: 'Renommer' }).first().click();
  await row.getByText(P2, { exact: true }).first().waitFor();
  assert.equal(sql(`select label_fr from public.programmes where code=${q(P)}`), P2, 'the name changes, the code stays');
  pass('programme renamed (code unchanged); « none » refused on a rename');

  // Order: up (above « Autre programme »), then down again.
  const rows = `[data-testid="catalogue-card"] > div > [data-testid^="catalogue-"]`;
  await panel.getByRole('button', { name: `Monter ${P2}` }).click();
  await page.waitForFunction(([sel, a, b]) => { const ids = [...document.querySelectorAll(sel)].map(n => n.dataset.testid); return ids.indexOf(a) >= 0 && ids.indexOf(a) < ids.indexOf(b); }, [rows, `catalogue-${P}`, 'catalogue-Other']);
  await panel.getByRole('button', { name: `Descendre ${P2}` }).click();
  await page.waitForFunction(([sel, a, b]) => { const ids = [...document.querySelectorAll(sel)].map(n => n.dataset.testid); return ids.indexOf(a) > ids.indexOf(b); }, [rows, `catalogue-${P}`, 'catalogue-Other']);
  const ids = await order(page, rows);
  assert.ok(ids.indexOf(`catalogue-${P}`) > ids.indexOf('catalogue-Other'));
  pass('programme ordered up and down');

  // Levels: add two, rename one, order, retire, restore, delete.
  await panel.getByLabel(`Nouveau niveau de ${P2}`).fill(L1);
  await panel.getByRole('button', { name: 'Ajouter le niveau' }).click();
  await panel.getByTestId(`level-${P}-${L1}`).waitFor();
  await panel.getByLabel(`Nouveau niveau de ${P2}`).fill(L2);
  await panel.getByRole('button', { name: 'Ajouter le niveau' }).click();
  await panel.getByTestId(`level-${P}-${L2}`).waitFor();
  assert.equal(sql(`select string_agg(level||':'||coalesce(min_age::text,'-'), ',' order by sort_order) from public.programme_levels where programme_code=${q(P)}`), `${L1}:18,${L2}:18`, 'adult levels start at 18');
  await panel.getByLabel(`Nouveau nom de ${L1}`).fill(L1b);
  await panel.getByTestId(`level-rename-${P}-${L1}`).getByRole('button', { name: 'Renommer' }).click();
  await panel.getByTestId(`level-${P}-${L1b}`).waitFor();
  await panel.getByRole('button', { name: `Monter ${L2}` }).click();
  await page.waitForFunction(([p, a, b]) => { const ids = [...document.querySelectorAll(`[data-testid^="level-${p}-"]`)].map(n => n.dataset.testid); return ids.indexOf(`level-${p}-${a}`) < ids.indexOf(`level-${p}-${b}`); }, [P, L2, L1b]);
  await panel.getByTestId(`level-${P}-${L2}`).getByRole('button', { name: `Retirer ${L2}` }).click();
  await panel.getByTestId(`level-${P}-${L2}`).getByRole('button', { name: `Rétablir ${L2}` }).waitFor();
  assert.equal(sql(`select active from public.programme_levels where programme_code=${q(P)} and level=${q(L2)}`), 'f');
  pass('level added, renamed, ordered and retired');

  // A changed list reaches an open form without a reload: the group form offers the new programme
  // and its offered level only (client navigation keeps the provider; no page load).
  let loads = 0;
  page.on('load', () => { loads += 1; });
  await navTo(page, 'Académique', 'Groupes & niveaux');
  await page.waitForURL(u => u.pathname === '/groups');
  await page.getByRole('button', { name: 'Nouveau groupe' }).click();
  await page.getByLabel('Session *').selectOption(P);
  const levelOptions = await page.getByLabel('Niveau', { exact: true }).locator('option').allTextContents();
  assert.deepEqual(levelOptions, [L1b], 'the new programme\'s offered level, the retired one absent');
  assert.ok((await page.getByLabel('Session *').locator('option').allTextContents()).includes(P2), 'the programme by its new name');
  assert.equal(loads, 0, 'no page load');
  pass('a changed list reaches the group form without a reload (new programme, renamed, its offered level only)');
  await page.keyboard.press('Escape');
  await navTo(page, 'Paramètres', 'Paramètres');
  await page.waitForURL(u => u.pathname === '/settings');
  await tab(page, 'Catalogue').click();
  await row.getByRole('button', { name: `Modifier ${P2}` }).click();
  await panel.getByTestId(`level-${P}-${L2}`).getByRole('button', { name: `Rétablir ${L2}` }).click();
  await panel.getByTestId(`level-${P}-${L2}`).getByRole('button', { name: `Retirer ${L2}` }).waitFor();
  await panel.getByTestId(`level-${P}-${L2}`).getByRole('button', { name: `Supprimer ${L2}` }).click();
  await panel.getByTestId(`level-${P}-${L2}`).waitFor({ state: 'detached' });
  assert.equal(sql(`select count(*) from public.levels where name=${q(L2)}`), '0', 'an unused level name leaves the list');
  pass('level restored and deleted');

  // In use: a group of this programme at its level. The card (read before) still offers « Supprimer »:
  // the server refuses it with the counts, in French. The rules then lock.
  await page.waitForLoadState('networkidle');
  groupId = randomUUID();
  sql(`insert into public.groups(id,name,session_type,niveau,annee) values(${q(groupId)},${q(run + ' group')},${q(P)},${q(L1b)},'2026-2027')`);
  await panel.getByTestId(`level-${P}-${L1b}`).getByRole('button', { name: `Supprimer ${L1b}` }).click();
  await alertIn(panel, 'Ce niveau est utilisé ; retirez-le au lieu de le supprimer. (1 groupe)').waitFor();
  await panel.getByText('Utilisé : 1 groupe.').waitFor();
  assert.equal(await panel.getByTestId(`level-${P}-${L1b}`).getByRole('button', { name: `Supprimer ${L1b}` }).count(), 0, 're-read: no delete offered');
  assert.ok(await panel.locator('fieldset').evaluate(f => f.disabled), 'rules locked once used');
  pass('refusal: a level in use, French sentence with its counts; the card re-reads and locks the rules');

  // Retire and restore the programme (it stays used: « Toujours utilisé »).
  await panel.getByRole('button', { name: 'Retirer ce programme' }).click();
  await row.waitFor({ state: 'detached' });
  const retired = card.getByTestId('catalogue-retired');
  await retired.locator('summary').click();
  await retired.getByTestId(`catalogue-retired-${P}`).getByText('Toujours utilisé : 1 groupe').waitFor();
  assert.equal(await retired.getByRole('button', { name: `Supprimer ${P2}` }).count(), 0, 'a used programme cannot be deleted');
  await retired.getByRole('button', { name: `Rétablir ${P2}` }).click();
  await row.waitFor();
  pass('programme retired (listed under « Retirés », still used) and restored');

  // The default programme is never retired: the card offers no such action, and when the default
  // moves under an open card the server's sentence is shown.
  sql(markDefault(P));
  if (!(await panel.isVisible())) await row.getByRole('button', { name: `Modifier ${P2}` }).click();
  await panel.getByRole('button', { name: 'Retirer ce programme' }).click();
  await alertIn(panel, 'Le programme par défaut ne se retire pas').waitFor();
  sql(markDefault(savedDefault));
  pass('refusal: the default programme is never retired (French sentence)');

  // Two directors choose the default programme at the same moment: the second meets the unique index
  // (23505); the card says so in French and re-reads the lists.
  await page.reload(); await tab(page, 'Catalogue').click();
  await row.getByRole('button', { name: `Modifier ${P2}` }).click();
  const other = spawn('psql', psqlArgs, { env: pgEnv, stdio: ['pipe', 'ignore', 'pipe'] });
  other.stdin.write(`begin; update public.programmes set is_default=false where is_default; update public.programmes set is_default=true where code='Adults';\nselect pg_sleep(0);\n`);
  await new Promise(r => setTimeout(r, 800));
  await panel.getByRole('button', { name: 'Choisir comme programme par défaut' }).click();
  await new Promise(r => setTimeout(r, 1500));
  other.stdin.end('commit;\n');
  await new Promise(r => other.on('close', r));
  await alertIn(panel, CONCURRENT_CHOICE_MESSAGE).waitFor();
  assert.equal(sql(`select code from public.programmes where is_default`), 'Adults', 'the first choice stands');
  await card.getByTestId('catalogue-Adults').getByText('Par défaut').waitFor();
  sql(markDefault(savedDefault));
  pass('refusal: two directors choosing the default at once — French sentence (23505), lists re-read');

  // A system line: the card offers no such change; the server's refusal reads in French through the card.
  const system = await rpcAs('director', 'catalogue_delete_programme', { p_code: 'Other', p_expected_version: programmeVersion('Other') });
  assert.equal(system.status, 400);
  assert.equal(listErrorMessage(system.body), 'Une ligne du système ou le programme par défaut ne se supprime pas.');
  const online = await rpcAs('director', 'catalogue_save_programme', { p_code: 'Online', p_expected_version: programmeVersion('Online'), p_changes: { label: 'x' } });
  assert.equal(listErrorMessage(online.body), 'Cette ligne du système ne se modifie pas ainsi.');
  await page.reload(); await tab(page, 'Catalogue').click();
  await card.getByTestId('catalogue-Other').getByRole('button', { name: /Modifier/ }).click();
  const otherPanel = card.getByTestId('programme-panel-Other');
  assert.equal(await otherPanel.getByRole('button', { name: /Supprimer ce programme|Choisir comme programme par défaut/ }).count(), 0, 'no delete or default for the free line');
  assert.equal(await otherPanel.getByRole('group', { name: 'Public et règles' }).count(), 0, 'no rules for the free line');
  await card.getByTestId('catalogue-Other').getByRole('button', { name: /Modifier/ }).click();
  pass('refusal: system lines — not offered by the card; the server\'s sentences read in French');

  // Clean the programme: free the group, then delete from « Retirés ».
  sql(`delete from public.groups where id=${q(groupId)}`); groupId = null;
  await page.reload(); await tab(page, 'Catalogue').click();
  await row.getByRole('button', { name: `Modifier ${P2}` }).click();
  await panel.getByRole('button', { name: 'Supprimer ce programme' }).click();
  await row.waitFor({ state: 'detached' });
  assert.equal(sql(`select count(*) from public.programmes where code=${q(P)}`), '0');
  pass('unused programme deleted');

  // ── Tranches d'âge ──────────────────────────────────────────────────────────
  await tab(page, 'Tranches d’âge').click();
  const bands = page.getByTestId('age-bands-card');
  await bands.getByRole('heading', { name: 'Tranches d’âge' }).waitFor();
  await bands.getByRole('button', { name: 'Ajouter une tranche d’âge' }).click();
  const addBand = bands.getByTestId('add-age-band');
  await addBand.getByLabel('Nom').fill(B);
  await addBand.getByLabel('De').fill('30');
  await addBand.getByLabel('à').fill('40');
  await addBand.getByRole('button', { name: 'Ajouter la tranche' }).click();
  const bandRow = bands.getByTestId(`age-band-${B}`);
  await bandRow.getByText('30–40 ans').waitFor();
  await bandRow.getByRole('button', { name: `Modifier ${B}` }).click();
  await bands.getByTestId(`age-band-panel-${B}`).getByLabel(`Nouveau nom de ${B}`).fill(B2);
  await bands.getByTestId(`age-band-panel-${B}`).getByRole('button', { name: 'Renommer' }).click();
  await bandRow.getByText(B2, { exact: true }).first().waitFor();
  await bandRow.getByRole('button', { name: `Monter ${B2}` }).click();
  await page.waitForFunction(([a, b]) => { const ids = [...document.querySelectorAll('[data-testid^="age-band-"]')].map(n => n.dataset.testid); return ids.indexOf(a) < ids.indexOf(b); }, [`age-band-${B}`, 'age-band-Corporate']);
  await bandRow.getByRole('button', { name: `Descendre ${B2}` }).click();
  await page.waitForFunction(([a, b]) => { const ids = [...document.querySelectorAll('[data-testid^="age-band-"]')].map(n => n.dataset.testid); return ids.indexOf(a) > ids.indexOf(b); }, [`age-band-${B}`, 'age-band-Corporate']);
  // In use: a learner carries it (written after the card read): the ages lock, delete is refused.
  await page.waitForLoadState('networkidle');
  const learner = sql(`insert into public.students(full_name,status,session_type,age_category) values(${q(run + ' learner')},'Prospect',${q(savedDefault)},${q(B)}) returning id`).split('\n').pop();
  await bands.getByTestId(`age-band-panel-${B}`).getByRole('button', { name: 'Supprimer cette tranche' }).click();
  await alertIn(bands, 'Cette tranche d’âge est utilisé ; retirez-le au lieu de le supprimer. (1 apprenant)').waitFor();
  sql(`delete from public.students where id=${q(learner)}`);
  await page.reload(); await tab(page, 'Tranches d’âge').click();
  await bandRow.getByRole('button', { name: `Modifier ${B2}` }).click();
  await bands.getByTestId(`age-band-panel-${B}`).getByRole('button', { name: 'Retirer cette tranche' }).click();
  await bandRow.waitFor({ state: 'detached' });
  await bands.getByTestId('age-bands-retired').locator('summary').click();
  await bands.getByRole('button', { name: `Rétablir ${B2}` }).click();
  await bandRow.waitFor();
  if (!(await bands.getByTestId(`age-band-panel-${B}`).isVisible())) await bandRow.getByRole('button', { name: `Modifier ${B2}` }).click();
  await bands.getByTestId(`age-band-panel-${B}`).getByRole('button', { name: 'Supprimer cette tranche' }).click();
  await bandRow.waitFor({ state: 'detached' });
  assert.equal(sql(`select count(*) from public.age_bands where code=${q(B)}`), '0');
  pass('age band added, renamed, ordered up and down, refused in use (French, counts), retired, restored, deleted');

  // ── Termes ──────────────────────────────────────────────────────────────────
  await tab(page, 'Termes').click();
  const terms = page.getByTestId('terms-card');
  await terms.getByRole('heading', { name: 'Termes' }).waitFor();
  const current = terms.getByTestId(`term-${savedCurrentTerm}`);
  await current.getByText('En cours').waitFor();
  assert.equal(await current.getByRole('button', { name: new RegExp(`^(Retirer|Supprimer) ${savedCurrentTerm}`) }).count(), 0, 'the term « en cours » offers no retire or delete');
  await terms.getByLabel('Nouveau terme').fill(T);
  await terms.getByRole('button', { name: 'Ajouter le terme' }).click();
  const termRow = terms.getByTestId(`term-${T}`);
  await termRow.waitFor();
  await termRow.getByLabel(`Nouveau nom de ${T}`).fill(T2);
  await termRow.getByRole('button', { name: 'Renommer' }).click();
  const termRow2 = terms.getByTestId(`term-${T2}`);
  await termRow2.waitFor();
  await termRow2.getByRole('button', { name: `Monter ${T2}` }).click();
  const termIds = () => order(page, '[data-testid="terms-card"] [data-testid^="term-"]');
  await page.waitForFunction(t => { const ids = [...document.querySelectorAll('[data-testid="terms-card"] [data-testid^="term-"]')].map(n => n.dataset.testid); return ids.indexOf(t) === ids.length - 2; }, `term-${T2}`);
  await termRow2.getByRole('button', { name: `Descendre ${T2}` }).click();
  await page.waitForFunction(t => { const ids = [...document.querySelectorAll('[data-testid="terms-card"] [data-testid^="term-"]')].map(n => n.dataset.testid); return ids.indexOf(t) === ids.length - 1; }, `term-${T2}`);
  assert.equal((await termIds()).at(-1), `term-${T2}`);
  // The term « en cours » moved under the open card: retiring it is refused in French.
  sql(markCurrent(T2));
  await termRow2.getByRole('button', { name: `Retirer ${T2}` }).click();
  await alertIn(termRow2, 'Le terme en cours ne se retire pas').waitFor();
  sql(markCurrent(savedCurrentTerm));
  await page.reload(); await tab(page, 'Termes').click();
  await termRow2.getByRole('button', { name: `Retirer ${T2}` }).click();
  await termRow2.waitFor({ state: 'detached' });
  await terms.getByTestId('terms-retired').locator('summary').click();
  await terms.getByRole('button', { name: `Rétablir ${T2}` }).click();
  await termRow2.waitFor();
  pass('term added, renamed, ordered up and down, retired and restored; the term « en cours » is never retired (French)');

  // A changed list reaches an open form without a reload: the portfolio form offers the new term;
  // D11: it proposes the current school year.
  loads = 0;
  await navTo(page, 'Portfolios & Certifs', 'Portfolios numériques');
  await page.waitForURL(u => u.pathname === '/portfolios');
  await page.getByRole('button', { name: 'Ajouter un projet' }).click();
  const dialog = page.getByRole('dialog');
  const termSelect = dialog.locator('select').filter({ has: page.locator('option', { hasText: T2 }) });
  assert.equal(await termSelect.count(), 1, 'the new term in the portfolio form');
  assert.equal(await termSelect.inputValue(), savedCurrentTerm, 'the form opens on the term « en cours »');
  const year = centreSchoolYear().replace('/', '-');
  assert.equal(await dialog.locator(`input[value="${year}"]`).count(), 1, `D11: the current school year ${year}`);
  assert.equal(loads, 0, 'no page load');
  await page.keyboard.press('Escape');
  await page.goto(app + '/certificates');
  await page.getByRole('button', { name: 'Nouveau certificat' }).click();
  assert.equal(await page.getByRole('dialog').locator(`input[value="${year}"]`).count(), 1, 'D11: the certificate form proposes the current school year');
  await page.keyboard.press('Escape');
  pass(`a changed list reaches the portfolio form without a reload; D11: portfolio and certificate propose ${year}`);

  // In use: a group with the term (after the card read) — delete refused with counts.
  await page.goto(app + '/settings'); await tab(page, 'Termes').click();
  await termRow2.getByRole('button', { name: `Supprimer ${T2}` }).waitFor();
  await page.waitForLoadState('networkidle'); // the card's reads are done before the row is written
  groupId = randomUUID();
  sql(`insert into public.groups(id,name,session_type,niveau,terme,annee) values(${q(groupId)},${q(run + ' term group')},${q(savedDefault)},(select level from public.programme_levels where programme_code=${q(savedDefault)} order by sort_order limit 1),${q(T2)},'2026-2027')`);
  await termRow2.getByRole('button', { name: `Supprimer ${T2}` }).click();
  await alertIn(termRow2, 'Ce terme est utilisé ; retirez-le au lieu de le supprimer. (1 groupe)').waitFor();
  sql(`delete from public.groups where id=${q(groupId)}`); groupId = null;
  await page.reload(); await tab(page, 'Termes').click();
  await termRow2.getByRole('button', { name: `Supprimer ${T2}` }).click();
  await termRow2.waitFor({ state: 'detached' });
  pass('refusal: a term in use (French, counts); deleted once unused');

  // ── Labels and keyboard ─────────────────────────────────────────────────────
  for (const name of ['Catalogue', 'Tranches d’âge', 'Termes']) {
    await tab(page, name).click();
    const scope = page.locator('[data-testid$="-card"]').filter({ has: page.locator('h2') }).first();
    await scope.waitFor();
    // Open every panel of the card so its fields are checked too (first one is enough for structure).
    const modify = scope.getByRole('button', { name: /^Modifier/ }).first();
    if (await modify.count()) await modify.click();
    const unnamed = await scope.evaluate(root => [...root.querySelectorAll('input, select, button, summary')].filter(el => {
      if (el.type === 'hidden') return false;
      const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      const label = el.labels && [...el.labels].some(l => l.textContent.trim());
      const text = el.textContent.trim();
      return !(aria || label || (['BUTTON', 'SUMMARY'].includes(el.tagName) && text));
    }).map(el => el.outerHTML.slice(0, 80)));
    assert.deepEqual(unnamed, [], `${name}: every field and button has a name`);
  }
  await tab(page, 'Catalogue').click();
  const kbRow = card.getByTestId('catalogue-Other');
  await kbRow.getByRole('button', { name: /Modifier/ }).focus();
  await page.keyboard.press('Enter');
  const kbPanel = card.getByTestId('programme-panel-Other');
  await kbPanel.waitFor();
  const otherName = sql(`select label_fr from public.programmes where code='Other'`);
  await kbPanel.getByLabel(`Nouveau nom de ${otherName}`).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(`${otherName} ${tag}`);
  await page.keyboard.press('Enter');
  await kbRow.getByText(`${otherName} ${tag}`, { exact: true }).first().waitFor();
  await kbPanel.getByLabel(`Nouveau nom de ${otherName} ${tag}`).fill(otherName);
  await kbPanel.getByLabel(`Nouveau nom de ${otherName} ${tag}`).press('Enter');
  await kbRow.getByText(otherName, { exact: true }).first().waitFor();
  assert.equal(sql(`select label_fr from public.programmes where code='Other'`), otherName);
  pass('labels: every field and button of the three cards has a name; keyboard: a panel opens and a rename saves (Enter)');
  assert.deepEqual(errors, [], 'no page error');
  await context.close();

  // ── A phone width ───────────────────────────────────────────────────────────
  const phone = await signIn('director2', { width: 375, height: 812 });
  await phone.page.goto(app + '/settings');
  for (const name of ['Catalogue', 'Tranches d’âge', 'Termes']) {
    await tab(phone.page, name).click();
    await phone.page.locator('[data-testid$="-card"] h2').first().waitFor();
    const modify = phone.page.getByRole('button', { name: /^Modifier/ }).first();
    if (await modify.count()) await modify.click();
    const overflow = await phone.page.evaluate(() => {
      const card = document.querySelector('[data-testid="catalogue-card"], [data-testid="age-bands-card"], [data-testid="terms-card"]');
      const r = card.getBoundingClientRect();
      return { right: Math.round(r.right), width: window.innerWidth, scroll: card.scrollWidth - card.clientWidth };
    });
    assert.ok(overflow.right <= overflow.width && overflow.scroll <= 1, `${name} fits a 375 px screen: ${JSON.stringify(overflow)}`);
  }
  await phone.page.getByTestId('terms-card').getByLabel('Nouveau terme').fill(T);
  await phone.page.getByTestId('terms-card').getByRole('button', { name: 'Ajouter le terme' }).click();
  const phoneRow = phone.page.getByTestId(`term-${T}`);
  await phoneRow.getByLabel(`Nouveau nom de ${T}`).fill(T2);
  await phoneRow.getByRole('button', { name: 'Renommer' }).click();
  await phone.page.getByTestId(`term-${T2}`).getByRole('button', { name: `Supprimer ${T2}` }).click();
  await phone.page.getByTestId(`term-${T2}`).waitFor({ state: 'detached' });
  await phone.context.close();
  pass('phone (375 px): the three cards fit without sideways scrolling; a term added, renamed and deleted');

  // ── Other staff see none of the cards ───────────────────────────────────────
  for (const key of ['admin', 'teacher', 'reception']) {
    const s = await signIn(key);
    await s.page.goto(app + '/settings');
    await s.page.waitForLoadState('networkidle');
    for (const name of ['Catalogue', 'Tranches d’âge', 'Termes', 'Terme actuel']) assert.equal(await tab(s.page, name).count(), 0, `${key}: no « ${name} » tab`);
    for (const id of ['catalogue-card', 'age-bands-card', 'terms-card']) assert.equal(await s.page.getByTestId(id).count(), 0, `${key}: no ${id}`);
    await s.context.close();
  }
  const refused = await rpcAs('admin', 'catalogue_add_term', { p_data: { name: T } });
  assert.equal(refused.body.code, '42501', 'admin cannot call a director command');
  pass('admin, teacher and reception see none of the three cards; the commands refuse them (42501)');
  console.log('PASS lists cards browser (EDL-r2 PR 3)');
} finally {
  if (browser) await browser.close().catch(() => {});
  try {
    if (groupId) sql(`delete from public.groups where id=${q(groupId)}`);
    sql(`delete from public.students where full_name like ${q(run + '%')};
      ${markDefault(savedDefault)}
      update public.programmes set sort_order = ${savedOtherOrder} where code = 'Other' and sort_order <> ${savedOtherOrder};
      ${markCurrent(savedCurrentTerm)}
      delete from public.programme_levels where programme_code like ${q('Prog ' + tag)};
      delete from public.programmes where code like ${q('Prog ' + tag)};
      delete from public.levels where name like ${q('%' + tag)};
      delete from public.age_bands where code like ${q('%' + tag)};
      delete from public.terms where name like ${q('%' + tag)};`);
    for (const { id } of Object.values(users)) {
      await fetch(`${api}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY } });
    }
  } catch (e) { console.error('cleanup:', e.message); }
}
