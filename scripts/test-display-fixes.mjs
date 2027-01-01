// Rehearsal findings 7, 8, 10 and 11 (display fixes, client only).
//   7  menu headings that no longer fit once a module is off (Sidebar.jsx)
//   8  activity log in plain French (src/lib/ui/activityLog.mjs, activity-log page)
//  10  the course dates hint with the real dates (courseDatesHint)
//  11  a neutral tab icon served without the middleware (src/app/favicon.ico)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(root + path, 'utf8');
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };

// ── 8 · activity log ─────────────────────────────────────────────────────────
{
  const L = await import('../src/lib/ui/activityLog.mjs');
  eq([...L.ACTIONS], ['INSERT', 'UPDATE', 'DELETE'], 'the three stored actions');
  eq(L.ACTIONS.map(L.actionLabel), ['Création', 'Modification', 'Suppression'], 'actions in French');
  eq(L.actionLabel('MERGE'), 'MERGE', 'an unknown action is shown as stored');
  // The action filter sends exactly what list_activity_log accepts (124/125).
  const rpc = read('supabase/migrations/125_audit_follow_ups.sql');
  ok(/coalesce\(p_action, ''\) not in \('', 'INSERT', 'UPDATE', 'DELETE'\)/.test(rpc), 'the RPC still accepts the three stored actions');

  // Every table name the migrations write into activity_log has a French label.
  const sql = readdirSync(root + 'supabase/migrations').filter((f) => f.endsWith('.sql')).map((f) => read('supabase/migrations/' + f)).join('\n');
  const written = new Set();
  for (const m of sql.matchAll(/create trigger log_activity_t\s+after insert or update or delete on public\.([a-z_]+)/g)) written.add(m[1]);
  for (const m of read('supabase/migrations/012_activity_log.sql').match(/foreach t in array array\[([\s\S]*?)\]/)[1].matchAll(/'([a-z_]+)'/g)) written.add(m[1]);
  for (const m of sql.matchAll(/(?:portal_security|lists_security)\.log\('[A-Z]+',\s*'([a-z_]+)'/g)) written.add(m[1]);
  for (const m of sql.matchAll(/insert into public\.activity_log[^;]*?values\s*\([^;]*?'(?:INSERT|UPDATE|DELETE)'[^,]*,\s*'([a-z_]+)'/g)) written.add(m[1]);
  for (const t of ['age_bands', 'receipt_settings', 'center_modules', 'centre_identity', 'pending_roles', 'family_links', 'students']) ok(written.has(t), 'scan found ' + t);
  // Retired features (144/145): no label (the retirement ratchet), still shown readable.
  const RETIRED = new Set(['payroll', 'leave_requests', 'learning_assessments']);
  for (const t of written) ok(RETIRED.has(t) ? L.tableLabel(t) === t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ') : L.hasFrenchLabel('table', t), 'label for ' + t);
  eq(L.tableLabel('age_bands'), 'Tranches d’âge', 'age_bands');
  eq(L.tableLabel('receipt_settings'), 'Réglages des reçus', 'receipt_settings');
  // No French name: readable, never hidden.
  eq(L.tableLabel('some_new_table_v2'), 'Some new table v2', 'unknown table made readable');
  eq(L.fieldLabel('some_new_column'), 'Some new column', 'unknown field made readable');
  eq(L.fieldLabel(''), '—', 'an empty name still shows a mark');
  eq(L.tableLabel('__proto__'), 'Proto', 'no prototype lookup');
  eq(L.changedColumnsText(['statut_paiement', 'montant_paye', 'x_y']), 'Statut du paiement, Montant payé, X y', 'changed columns in order');
  eq(L.changedColumnsText([]), '—', 'no changed column');
  eq(L.changedColumnsText(null), '—', 'null changed columns');
  // The filter keeps every stored value as its value.
  const options = L.tableOptions(['students', 'zz_new', 'age_bands', 42]);
  eq(options.map((o) => o.value).sort(), ['age_bands', 'students', 'zz_new'], 'values unchanged');
  eq(options.find((o) => o.value === 'zz_new').label, 'Zz new', 'unknown option readable');
  // Snapshots keep every key; values are never dropped.
  const rows = L.snapshotRows({ statut_paiement: '<redacted>', enabled: true, kind: 'module_switch', n: 3, nested: { a: 1 }, empty: null });
  eq(rows.map((r) => r.key), ['statut_paiement', 'enabled', 'kind', 'n', 'nested', 'empty'], 'every key kept');
  eq(rows.map((r) => r.value), ['masqué', 'oui', 'module_switch', '3', '{"a":1}', '—'], 'values shown');
  eq(rows[0].label, 'Statut du paiement', 'field label');
  eq(L.snapshotRows(null), null, 'no snapshot');
  eq(L.snapshotRows([1, 2]), [{ key: '', label: 'Valeur', value: '[1,2]' }], 'a non-object snapshot is still shown');
  eq(L.snapshotRows({}), [], 'empty snapshot');

  const page = read('src/app/(admin)/activity-log/page.jsx');
  ok(page.includes('p_table: table, p_action: action'), 'the query arguments are unchanged');
  ok(page.includes('<option key={t.value} value={t.value}>{t.label}</option>'), 'table filter: stored value, French label');
  ok(page.includes('<option key={a} value={a}>{actionLabel(a)}</option>'), 'action filter: stored value, French label');
  ok(!/>\{r\.action\}<|>\{r\.target_table\}<|r\.changed_columns\.join\(', '\)\s*:\s*'—'/.test(page), 'no raw name shown as the cell text');
  ok(page.includes('title={hasFrenchLabel(\'table\', r.target_table) ? r.target_table : undefined}'), 'the stored table name stays on hover');
  ok(!page.includes('JSON.stringify(value, null, 2)'), 'snapshots are listed field by field');
}

// ── 10 · course dates hint ───────────────────────────────────────────────────
{
  const { courseDatesHint, courseWindow } = await import('../src/lib/academic/courseClose.mjs');
  const guard = read('supabase/migrations/128_course_dates_close.sql');
  ok(/not between make_date\(v_first, 6, 1\) and make_date\(v_first \+ 1, 8, 31\)/.test(guard), 'database window: 1 June of the first year to 31 August of the second');
  eq(courseWindow('2026/2027'), { from: '2026-06-01', to: '2027-08-31' }, 'client window equals the database');
  const req = courseDatesHint({ required: true, schoolYear: '2026/2027' });
  ok(req.includes('entre le 1er juin 2026 et le 31 août 2027') && req.includes('2026/2027') && req.startsWith('Obligatoires'), 'required, with the real dates');
  ok(req.includes('« à clôturer »'), 'required keeps the close note');
  const opt = courseDatesHint({ required: false, schoolYear: ' 2027/2028 ' });
  ok(opt.startsWith('Facultatives') && opt.includes('entre le 1er juin 2027 et le 31 août 2028') && opt.includes('« Clôturer l’année »'), 'optional, with the real dates');
  for (const year of ['', '2026', '2026/2028', null, undefined, '2026-2027']) {
    const h = courseDatesHint({ required: true, schoolYear: year });
    ok(h.includes('entre le 1er juin de la première année et le 31 août de la seconde') && !/\d{4}/.test(h), 'unknown year: the rule in words, no invented date (' + year + ')');
  }
  ok(!read('src/app/(admin)/groups/page.jsx').includes('Entre le 1er juin et le 31 août de l’année scolaire du groupe'), 'old hint gone');
  ok(read('src/app/(admin)/groups/page.jsx').includes('courseDatesHint({ required: courseDatesRequired(form.session_type, lists), schoolYear: form.school_year })'), 'the form uses the hint with its school year');
}

// ── 11 · tab icon ────────────────────────────────────────────────────────────
{
  const icon = readFileSync(root + 'src/app/favicon.ico');
  eq([...icon.subarray(0, 4)], [0, 0, 1, 0], 'an ICO file at the App Router icon place');
  ok(icon.readUInt16LE(4) >= 2, 'several sizes');
  ok(!/english|hills|\bEH\b/i.test(icon.toString('latin1')), 'no centre name inside the file');
  // Served without the middleware (its matcher excludes exactly /favicon.ico; test-middleware-security pins it).
  ok(read('src/middleware.js').includes('favicon\\\\.ico$'), 'the middleware matcher leaves /favicon.ico alone');
  ok(/"img-src 'self'/.test(read('next.config.mjs')), 'the content security policy admits same-origin images');
  ok(read('src/app/layout.jsx').includes("title: 'Administration'"), 'the first title is unchanged (pinned by the identity tests)');
}

// ── 7 · menu ─────────────────────────────────────────────────────────────────
{
  const { MODULE_KEYS, ALL_ON } = await import('../src/lib/modules.mjs');
  const icons = read('src/components/layout/Sidebar.jsx').match(/import\s*\{([^}]+)\}\s*from\s*'lucide-react'/)[1].split(',').map((n) => n.trim()).filter(Boolean);
  const fixture = { name: 'fixture', setup(b) {
    b.onResolve({ filter: /^(next\/link|next\/navigation|@\/context\/AuthContext|lucide-react)$/ }, (a) => ({ path: a.path, namespace: 'fx' }));
    b.onLoad({ filter: /.*/, namespace: 'fx' }, (a) => ({ loader: 'js', resolveDir: root, contents: a.path === 'lucide-react'
      ? icons.map((n) => `export const ${n} = () => null;`).join('\n')
      : a.path === 'next/link' ? "import React from 'react'; export default function Link({ href, children, ...p }) { return React.createElement('a', { href, ...p }, children); }"
      : a.path === 'next/navigation' ? 'export const usePathname = () => globalThis.__nav.path; export const useSearchParams = () => new URLSearchParams(globalThis.__nav.search); export const useRouter = () => ({ push() {}, replace() {} });'
      : 'export const useAuth = () => ({ role: globalThis.__nav.role, modules: globalThis.__nav.modules });' }));
  } };
  const out = await build({ stdin: { contents: "export { default as Sidebar } from './src/components/layout/Sidebar.jsx';", resolveDir: root, sourcefile: 'menu.jsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', jsx: 'automatic', alias: { '@': root + 'src' }, plugins: [fixture] });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, mod, mod.exports);
  const { Sidebar } = mod.exports;
  // The <nav> only, rendered at a path that opens no group: top-level items in order.
  const top = (role, modules, path = '/dashboard', search = '') => {
    globalThis.__nav = { path, search, role, modules };
    const nav = renderToStaticMarkup(React.createElement(Sidebar)).match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
    return [...nav.matchAll(/<button[^>]*>[\s\S]*?<\/span>|<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0].startsWith('<button')
      ? 'heading:' + m[0].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim()
      : 'entry:' + m[0].replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").trim() + '=' + m[0].match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&'));
  };
  const off = (...keys) => ({ ...ALL_ON, ...Object.fromEntries(keys.map((k) => [k, false])) });
  const allOff = Object.fromEntries(MODULE_KEYS.map((k) => [k, false]));

  for (const role of ['director', 'admin']) {
    const on = top(role, ALL_ON);
    ok(on.includes('heading:Admissions') && on.includes('heading:Communication') && on.includes('heading:CRM'), role + ': all on keeps the headings');
    ok(!on.some((x) => /Calendrier des tests|=\/activity-log$/.test(x)), role + ': all on has no flattened entry');

    const noCrm = top(role, off('crm'));
    ok(!noCrm.includes('heading:Admissions') && !noCrm.includes('heading:CRM'), role + ': crm off drops « Admissions »');
    const i = noCrm.indexOf('entry:Tests de niveau=/placement-tests');
    ok(i === 0 && noCrm[i + 1] === 'entry:Calendrier des tests=/placement-tests?view=calendar', role + ': crm off shows the two test pages as direct entries, first');
    ok(noCrm.includes('heading:Communication'), role + ': crm off leaves Communication');
    // Everything else is the same list in the same order.
    eq(noCrm.filter((x) => !/placement-tests/.test(x)), on.filter((x) => !['heading:CRM', 'heading:Admissions'].includes(x) && !/=\/crm\//.test(x)), role + ': crm off changes nothing else');

    const noMsg = top(role, off('messages'));
    ok(!noMsg.includes('heading:Communication') && noMsg.includes('entry:Journal d\'activité=/activity-log'), role + ': messages off shows the activity log as a direct entry');
    eq(noMsg.indexOf('entry:Journal d\'activité=/activity-log'), on.indexOf('heading:Communication'), role + ': at the heading’s place');
    ok(noMsg.includes('heading:Admissions'), role + ': messages off leaves Admissions');

    const both = top(role, allOff);
    ok(both.includes('entry:Tests de niveau=/placement-tests') && both.includes('entry:Journal d\'activité=/activity-log') && !both.includes('heading:Admissions') && !both.includes('heading:Communication'), role + ': all off');
    // Active state still follows the query (calendar vs list) as a direct entry.
    globalThis.__nav = { path: '/placement-tests', search: 'view=calendar', role, modules: allOff };
    const html = renderToStaticMarkup(React.createElement(Sidebar));
    ok(/<a href="\/placement-tests\?view=calendar" aria-current="page"/.test(html) && !/<a href="\/placement-tests" aria-current="page"/.test(html), role + ': calendar entry active on the calendar view');
  }
  // Reception: no activity log (ADMIN only), so with messages off nothing of Communication remains.
  const rOn = top('receptionist', ALL_ON), rMsg = top('receptionist', off('messages')), rCrm = top('receptionist', off('crm'));
  ok(rOn.includes('heading:Communication') && rOn.includes('heading:Admissions'), 'receptionist: all on');
  ok(!rMsg.includes('heading:Communication') && !rMsg.some((x) => x.includes('/activity-log')), 'receptionist: messages off, no Communication and no activity log');
  ok(rCrm.includes('entry:Tests de niveau=/placement-tests') && rCrm.includes('entry:Calendrier des tests=/placement-tests?view=calendar'), 'receptionist: crm off, direct test entries');
  // Other roles never see these entries, whatever the switches.
  for (const role of ['teacher', 'parent', 'student', '']) {
    for (const modules of [ALL_ON, off('crm'), off('messages'), allOff]) {
      ok(!top(role, modules).some((x) => /placement-tests|activity-log|Admissions|Communication/.test(x)), (role || 'none') + ': never offered');
    }
  }
}

console.log(`Display fixes (findings 7, 8, 10, 11): ${checks} checks passed`);
