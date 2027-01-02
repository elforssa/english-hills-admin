// A new client's first days (walk-through of 2026-12-28, findings 16, 18, 20, 21, 17, 19 and 9).
//   node scripts/test-client-first-days.mjs
// Pure rules plus source checks of the screens; the middleware runs unmodified with its Auth
// dependency replaced, as in scripts/test-middleware-security.mjs. Invented names only; no
// database, no network.
import { shellDrift } from './lib/online-room-harness.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest, NextResponse } from 'next/server.js';
import * as roleAccessLib from '../src/lib/roleAccess.mjs';
import * as modulesLib from '../src/lib/modules.mjs';
import { INVITATION_STATUS_LABELS, PENDING_ACCOUNT_LABEL, invitationDate, invitationForUser, invitationState, pendingAccountDetail, roleLabel, sortInvitations } from '../src/lib/invitations.mjs';
import { IMPORT_COLUMNS, importBandText, importHeaderField, importSampleCsv, importStatusValue } from '../src/lib/studentImport.mjs';
import { importedStudentStatus } from '../src/lib/enrollmentWorkflow.mjs';
import { CREATED_LEARNER_KEY, createdLearnerText, rememberCreatedLearner, takeCreatedLearner } from '../src/lib/createdLearner.mjs';
import { overpaymentWarning } from '../src/lib/receiptOverpayment.mjs';
import { roomLabel, sortByHoraire } from '../src/lib/academic/timetable.mjs';
import { listsFromAnswer } from '../src/lib/lists/centreLists.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = new Date('2026-12-30T10:00:00Z');

// ── 1. Invitations (finding 16) ───────────────────────────────────────────────────
{
  assert.equal(PENDING_ACCOUNT_LABEL, 'En attente d’activation');
  assert.equal(roleLabel('teacher'), 'Enseignant');
  assert.equal(roleLabel('receptionist'), 'Accueil');
  assert.equal(roleLabel('<b>x</b>'), 'Rôle inconnu', 'an unknown value is never shown as written');
  const rows = [
    { id: 'a', email: 'Prof.Invente@example.invalid ', role: 'teacher', created_at: '2026-12-29T09:00:00Z', expires_at: '2027-01-05T09:00:00Z', target_user_id: null },
    { id: 'b', email: 'parent.invente@example.invalid', role: 'parent', created_at: '2026-12-01T09:00:00Z', expires_at: '2026-12-08T09:00:00Z', target_user_id: 'u-parent' },
    { id: 'c', email: 'accueil.invente@example.invalid', role: 'receptionist', created_at: '2026-12-30T08:00:00Z', expires_at: null, target_user_id: null },
  ];
  assert.equal(invitationState(rows[0], NOW), 'waiting');
  assert.equal(invitationState(rows[1], NOW), 'expired');
  assert.equal(invitationState(rows[2], NOW), 'waiting', 'no expiry: waiting');
  assert.deepEqual(INVITATION_STATUS_LABELS, { waiting: 'En attente', expired: 'Expirée' });
  assert.equal(invitationForUser({ id: 'u-x', email: 'prof.invente@example.invalid' }, rows)?.id, 'a', 'e-mail matched trimmed, case ignored');
  assert.equal(invitationForUser({ id: 'u-parent', email: 'autre@example.invalid' }, rows)?.id, 'b', 'target account first');
  assert.equal(invitationForUser({ id: 'u-y', email: '' }, rows), null);
  assert.equal(pendingAccountDetail({ id: 'u-x', email: 'prof.invente@example.invalid' }, rows, NOW), 'Invité comme Enseignant');
  assert.equal(pendingAccountDetail({ id: 'u-parent', email: 'p@example.invalid' }, rows, NOW), 'Invité comme Parent · invitation expirée : renvoyez-la depuis « Inviter »');
  assert.equal(pendingAccountDetail({ id: 'u-z', email: 'z@example.invalid' }, rows, NOW), 'Aucune invitation en attente pour cette adresse');
  assert.deepEqual(sortInvitations(rows, NOW).map(r => r.id), ['c', 'a', 'b'], 'waiting first, newest first; expired last');
  assert.equal(invitationDate('2026-12-29T23:30:00Z'), '29/12/2026', 'centre clock (UTC+0)');
  assert.equal(invitationDate('not a date'), '');

  const page = read('src/app/(admin)/settings/page.jsx');
  assert.match(page, /entities\.PendingRole\.listAll\('-created_at'\)/, 'the waiting invitations are read with the caller’s own session');
  assert.doesNotMatch(page, /PendingRole\.(create|update|delete|upsert)|from\('pending_roles'\)\.(insert|update|delete|upsert)/, 'nothing written to the queue');
  assert.doesNotMatch(page, /supabase-admin|getServiceRoleClient/, 'no privileged client on the page');
  assert.doesNotMatch(page, /Invitations envoyées cette session/, 'the list is no longer only this session’s');
  assert.match(page, /Invitations en attente/);
  assert.match(page, /if \(role === 'pending'\) return PENDING_ACCOUNT_LABEL;/, 'a pending account reads in French');
  assert.match(page, /usePendingInvitations\(isAdmin\)/, 'read only where the tab is already shown (admin and director)');
  // GCI-r1 (migration 153) adds the reviewed command: « Annuler » is now present (plan-listed change).
  assert.match(page, /canCancelInvitation\(currentUser\?\.role, inv\)/, '« Annuler » on each line this role may cancel');
  assert.match(page, />\s*Annuler\s*</, '« Annuler » present in « Invitations en attente »');
  // The route and every database rule are untouched by this change.
  assert.doesNotMatch(read('src/app/api/admin/invite/route.js'), /pending_roles/);
  console.log('PASS invitations: French status, invited role, waiting list read under the existing rule, « Annuler » present');
}

// ── 2. Student import (finding 18) ────────────────────────────────────────────────
{
  // Every header accepted before is still accepted (files already prepared keep working).
  const before = { nom: 'full_name', name: 'full_name', fullname: 'full_name', nomprenom: 'full_name', email: 'email', parentemail: 'parent_email',
    emailparent: 'parent_email', telephone: 'telephone', phone: 'telephone', tel: 'telephone', datenaissance: 'date_naissance', birthdate: 'date_naissance',
    niveau: 'niveau_cefr', level: 'niveau_cefr', cefr: 'niveau_cefr', niveaucefr: 'niveau_cefr', categorie: 'age_category', category: 'age_category',
    agecategorie: 'age_category', agecategory: 'age_category', session: 'session_type', sessiontype: 'session_type', statut: 'status', status: 'status', notes: 'notes' };
  for (const [header, field] of Object.entries(before)) assert.equal(importHeaderField(header), field, `old header ${header}`);
  for (const header of ['full_name', 'Nom', 'NIVEAU_CEFR', 'age_category', 'Date naissance', 'parent_email']) assert.ok(importHeaderField(header), header);
  // Every header the screen names is accepted, for its own field.
  for (const column of IMPORT_COLUMNS) for (const header of column.headers) assert.equal(importHeaderField(header), column.field, `${column.label}: ${header}`);
  assert.equal(importHeaderField('Catégorie d’âge'), 'age_category');
  assert.equal(importHeaderField('Programme'), 'session_type');
  assert.equal(importHeaderField('colonne inconnue'), undefined);
  assert.deepEqual(IMPORT_COLUMNS.filter(c => c.required).map(c => c.label), ['Nom complet']);
  for (const column of IMPORT_COLUMNS) assert.doesNotMatch(column.label, /_/, `${column.label}: a readable name, not a field name`);

  // Statuses: the stored value or its French name; what a learner really gets is unchanged.
  const STATUSES = ['Prospect', 'Enrolled', 'Trial', 'Inactive', 'Alumni'];
  const cases = [['Sans inscription', 'Prospect'], ['inscrit', 'Enrolled'], ['ESSAI (DOSSIER)', STATUSES[2]], ['Inactif', 'Inactive'], ['ancien apprenant', 'Alumni'],
    ['Prospect', 'Prospect'], ['enrolled', 'Enrolled'], ['', ''], ['Autre chose', 'Autre chose']];
  for (const [text, stored] of cases) assert.equal(importStatusValue(text, STATUSES), stored, `status « ${text} »`);
  for (const [text] of cases.filter(([, s]) => STATUSES.includes(s))) {
    const viaCode = importedStudentStatus(importStatusValue(text, STATUSES));
    assert.ok(['Prospect', 'Inactive', 'Alumni'].includes(viaCode), `${text}: never imported as Inscrit or Essai`);
  }
  assert.equal(importedStudentStatus(importStatusValue('Inscrit', STATUSES)), importedStudentStatus('Enrolled'), 'a French name lands as its code would');

  // An age band whose code is its name is written once.
  const lists = listsFromAnswer({
    programmes: [{ code: 'Kids', label: 'Kids', audience: 'enfants', active: true, enrollable: true, crm_selectable: true, sort_order: 10, is_default: true, levels: [{ level: 'K1', active: true, sort_order: 10 }] }],
    age_bands: [{ code: 'Petits (4-10)', label: 'Petits (4-10)', min_age: 4, max_age: 10, is_child: true, active: true, sort_order: 10 },
      { code: 'Adults (18+)', label: 'Adultes (18 ans et plus)', min_age: 18, max_age: 120, is_child: false, active: true, sort_order: 20 }],
    terms: [], history_levels: [],
  });
  assert.equal(importBandText('Petits (4-10)', lists), 'Petits (4-10)');
  assert.equal(importBandText('Adults (18+)', lists), 'Adults (18+) (Adultes (18 ans et plus))');
  // The example file is unchanged (recorded in scripts/fixtures/lists-baseline.json); the screen explains it.
  assert.match(importSampleCsv(lists), /,Enrolled\n/);
  const page = read('src/app/(admin)/students/import/page.jsx');
  assert.match(page, /const STATUSES = \['Prospect','Enrolled','Trial','Inactive','Alumni'\];/, 'the accepted statuses are unchanged');
  assert.match(page, /data\.status = importedStudentStatus\(requested\);/, 'the status really given is still decided by importedStudentStatus');
  assert.match(page, /importStatusValue\(row\.status, STATUSES\)/);
  assert.match(page, /importBandText\(code, lists\)/);
  assert.doesNotMatch(page, /`\$\{c\} \(\$\{ageCategoryLabel\(c, lists\)\}\)`/, 'no « code (name) » when both are the same');
  assert.match(page, /data-testid="import-sample-note"/, 'the example’s statuses are explained next to it');
  assert.match(page, /Statut inconnu : voir les statuts acceptés/);
  console.log('PASS import: French column names and statuses, old headers kept, band written once, example explained, status given unchanged');
}

// ── 3. A learner just added (finding 20) ──────────────────────────────────────────
{
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
  const id = '0f0e0d0c-0b0a-4909-8807-060504030201';
  const s = store();
  rememberCreatedLearner(s, { id, name: 'Apprenant Inventé', placed: false }, 1000);
  assert.ok(s.m.has(CREATED_LEARNER_KEY));
  assert.deepEqual(takeCreatedLearner(s, 2000), { id, name: 'Apprenant Inventé', placed: false });
  assert.equal(takeCreatedLearner(s, 2000), null, 'read once');
  rememberCreatedLearner(s, { id, name: 'X', placed: true }, 0);
  assert.equal(takeCreatedLearner(s, 11 * 60 * 1000), null, 'an old note is dropped');
  rememberCreatedLearner(s, { id: 'pas-un-id', name: 'X' }, 0);
  assert.equal(s.m.has(CREATED_LEARNER_KEY), false, 'no note without a learner id');
  s.setItem(CREATED_LEARNER_KEY, '{not json'); assert.equal(takeCreatedLearner(s), null);
  s.setItem(CREATED_LEARNER_KEY, JSON.stringify({ id: 'javascript:alert(1)', at: Date.now() })); assert.equal(takeCreatedLearner(s), null, 'only a learner id makes a link');
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.doesNotThrow(() => rememberCreatedLearner(throwing, { id, name: 'X' }));
  assert.equal(takeCreatedLearner(throwing), null);
  assert.match(createdLearnerText({ placed: false }), /n’apparaît pas dans « Dossiers actifs »/);
  assert.match(createdLearnerText({ placed: false }), /« Sans inscription »/);
  assert.match(createdLearnerText({ placed: true }), /figure dans « Dossiers actifs »/);

  const form = read('src/components/students/StudentForm.jsx');
  assert.match(form, /rememberCreatedLearner\([^)]*window\.sessionStorage,\s*\{ id: studentId, name: payload\.full_name, placed: Boolean\(chosenGroup && canPlaceAtCreation\) \}\);\n\s*router\.push\('\/students'\);/,
    'the management path still returns to the list, after leaving the note');
  const list = read('src/app/(admin)/students/page.jsx');
  assert.match(list, /takeCreatedLearner\(window\.sessionStorage\)/);
  assert.match(list, /href=\{`\/students\/\$\{created\.id\}`\}/, 'a link to the new learner’s file');
  assert.match(list, /setFilterStatus\('Prospect'\)/, 'one click shows the « Sans inscription » files');
  assert.match(list, /<strong>\{created\.name\}<\/strong>/, 'the name is shown as text');
  console.log('PASS new learner: the list says where the learner is, with a link; the form still returns to the list');
}

// ── 4. A payment above what is due (finding 21) ───────────────────────────────────
{
  const fmt = v => String(v);
  assert.equal(overpaymentWarning({ net: 1000, paidBefore: 0, payment: 1000 }, fmt), null, 'exactly the balance: no warning');
  assert.equal(overpaymentWarning({ net: 1000, paidBefore: 400, payment: 500 }, fmt), null);
  assert.equal(overpaymentWarning({ net: 1000, paidBefore: 400, payment: 700 }, fmt),
    'Le montant payé dépasse le solde dû de 600 MAD (100 MAD de trop). Ramenez-le à 600 MAD au plus : l’enregistrement sera refusé sinon.');
  assert.ok(overpaymentWarning({ net: 0, paidBefore: 0, payment: 1 }, fmt));
  assert.equal(overpaymentWarning({ net: 1000, paidBefore: 0, payment: Number.NaN }, fmt), null);
  // The same condition as the refusal on save, for every pair in a small grid.
  for (const net of [0, 500, 1000]) for (const paidBefore of [0, 200, 500]) for (const payment of [0, 299, 300, 301, 500, 1200]) {
    assert.equal(Boolean(overpaymentWarning({ net, paidBefore, payment }, fmt)), payment > net - paidBefore, `${net}/${paidBefore}/${payment}`);
  }
  const form = read('src/components/receipts/ReceiptForm.jsx');
  assert.match(form, /if \(todayPayment > net - paidBefore\) return toast\.error\(`Le paiement dépasse le solde de \$\{money\(net - paidBefore\)\} MAD\.`\);/, 'the refusal on save is unchanged');
  assert.match(form, /const balanceAfter = Math\.max\(0, net - paidBefore - todayPayment\);/, 'the calculation is unchanged');
  assert.match(form, /overpaymentWarning\(\{ net, paidBefore, payment: todayPayment \}, money\)/);
  const submitBody = form.slice(form.indexOf('const submit = async'), form.indexOf('return <form'));
  assert.ok(submitBody.length > 1000 && !/overpayment/.test(submitBody), 'the save path never reads the warning');
  console.log('PASS overpayment: a warning before saving, under the same condition; calculation and refusal unchanged');
}

// ── 5. Pages of modules that are off (finding 17) ─────────────────────────────────
{
  const { MODULE_OFF_QUERY, MODULE_OFF_MESSAGE, isModuleOffQuery, MODULE_KEYS } = modulesLib;
  assert.equal(MODULE_OFF_QUERY, '?module=inactif');
  assert.equal(isModuleOffQuery('?module=inactif'), true);
  for (const other of ['', '?module=inactif&x=<script>', '?module=crm', '?module=inactif ', '?Module=inactif', '?espace=inactif']) assert.equal(isModuleOffQuery(other), false, other);
  assert.match(MODULE_OFF_MESSAGE, /n’est pas activé pour le centre/);

  const raw = read('src/middleware.js');
  const injected = [...raw.matchAll(/^import \{([^}]+)\} from '\.\/lib\/(roleAccess|modules)\.mjs';$/gm)]
    .flatMap(([, names, lib]) => names.split(',').map(n => n.trim()).filter(Boolean).map(n => [n, (lib === 'roleAccess' ? roleAccessLib : modulesLib)[n]]));
  const source = raw.replace(/^import .*;\n/gm, '').replace('export async function middleware', 'async function middleware').replace('export const config', 'const config');
  const ALL_ON = MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: true }));
  const off = key => ALL_ON.map(r => (r.module_key === key ? { ...r, enabled: false } : r));
  const run = (role, rows) => {
    const fake = () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'fixture-user' } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) }),
      rpc: async () => ({ data: rows, error: null }),
    });
    const mw = new Function('createServerClient', 'NextResponse', ...injected.map(([n]) => n), source + '\nreturn middleware;')(fake, NextResponse, ...injected.map(([, v]) => v));
    return path => mw(new NextRequest('http://127.0.0.1:3999' + path));
  };
  const cases = [['admin', 'crm', '/crm', '/dashboard'], ['director', 'crm', '/crm/leads?q=<b>x</b>', '/dashboard'], ['admin', 'messages', '/communications', '/dashboard'],
    ['director', 'messages', '/notifications', '/dashboard'], ['receptionist', 'messages', '/communications', '/crm/leads']];
  for (const [role, key, path, home] of cases) {
    const r = await run(role, off(key))(path);
    assert.equal(r.status, 307, `${role} ${path}`);
    const loc = new URL(r.headers.get('location'));
    assert.equal(loc.pathname, home, `${role} ${path}: same home as before`);
    assert.equal(loc.search, MODULE_OFF_QUERY, `${role} ${path}: only the fixed marker, never the old query`);
  }
  // Every other redirect keeps an empty query (role rules, director-only pages) or its own marker.
  const notMine = await run('admin', ALL_ON)('/crm/analytics');
  assert.equal(new URL(notMine.headers.get('location')).search, '', 'a director-only page: no module marker');
  const reception = await run('receptionist', ALL_ON)('/finance');
  assert.equal(new URL(reception.headers.get('location')).search, '', 'a page closed by the role rules: no module marker');
  const closedRole = await run('teacher', off('teacher_portal'))('/teacher-portal');
  assert.equal(new URL(closedRole.headers.get('location')).search, '?espace=inactif', 'the « not activated » space is unchanged');
  assert.equal((await run('admin', ALL_ON)('/crm')).status, 200, 'module on: unchanged');

  const notice = read('src/components/layout/ModuleOffNotice.jsx');
  assert.match(notice, /isModuleOffQuery\(window\.location\.search\)/);
  assert.match(notice, /toast\.info\(MODULE_OFF_MESSAGE, \{ id: MODULE_OFF_TOAST_ID,/, 'a fixed sentence, shown once');
  assert.equal((notice.match(/toast\./g) || []).length, 1, 'one toast, nothing else from the address');
  assert.doesNotMatch(notice, /toast\.[a-z]+\([^)]*(search|location\.(href|hash))/, 'nothing from the address is displayed');
  assert.match(notice, /return null;/, 'no box in the page');
  assert.match(notice, /history\.replaceState\(window\.history\.state, '', window\.location\.pathname\)/, 'the marker is removed');
  // The admin layout and the boxes around the online room stay as they are (room harness).
  assert.doesNotMatch(read('src/app/(admin)/layout.jsx'), /ModuleOffNotice/);
  assert.match(read('src/app/providers.jsx'), /<Toaster[\s\S]*\/>\s*\{\/\*[^*]*\*\/\}\s*<ModuleOffNotice \/>/, 'mounted after the Toaster');
  assert.deepEqual(shellDrift(), [], 'the room harness still copies the app\'s boxes');
  const guard = read('src/components/ProtectedRoute.jsx');
  assert.doesNotMatch(guard, /MODULE_OFF|module=inactif/, 'the client guard is unchanged');
  console.log('PASS modules off: same home, a fixed marker on the middleware redirect only, a fixed French message, nothing echoed');
}

// ── 6. Timetable and the learner's file (findings 19 and 9) ───────────────────────
{
  assert.equal(roomLabel('Verte'), 'Salle Verte');
  assert.equal(roomLabel('Salle Verte'), 'Salle Verte');
  assert.equal(roomLabel('  salle   B2 '), 'salle B2');
  assert.equal(roomLabel('SALLE'), 'SALLE');
  assert.equal(roomLabel('Salles communes'), 'Salle Salles communes', 'only the word « Salle » itself');
  assert.equal(roomLabel('Salon'), 'Salle Salon');
  assert.equal(roomLabel(''), '');
  assert.equal(roomLabel(null), '');
  const day = [
    { name: 'Soir', horaire: '18h30 – 20h' }, { name: 'Sans heure', horaire: '' }, { name: 'Matin B', horaire: '9h – 10h30' },
    { name: 'Matin A', horaire: '9h – 10h30' }, { name: 'Midi', horaire: '12:00 à 13:00' }, { name: 'Libre', horaire: 'le soir' }, { name: 'Tôt', horaire: '9h – 10h' },
  ];
  assert.deepEqual(sortByHoraire(day).map(g => g.name), ['Tôt', 'Matin A', 'Matin B', 'Midi', 'Soir', 'Libre', 'Sans heure']);
  assert.deepEqual(day.map(g => g.name)[0], 'Soir', 'the input is not reordered in place');
  const timetable = read('src/app/(admin)/timetable/page.jsx');
  assert.doesNotMatch(timetable, />Salle \{g\.salle\}</, 'no « Salle » before a room name that already has it');
  assert.match(timetable, /sortByHoraire\(filtered\.filter/);
  const own = read('src/lib/academic/timetable.mjs');
  assert.match(own, /import \{ parseHoraire \} from '\.\/scheduleConflicts\.mjs';/, 'the hours parser of PR #280, not a second one');
  assert.doesNotMatch(own, /new RegExp|\\d\{1,2\}/, 'no second hours parser');

  const file = read('src/app/(admin)/students/[id]/page.jsx');
  assert.match(file, /\['Email parent', student\.parent_email\]/, 'the parent’s e-mail is shown');
  assert.match(file, /entities\.Student\.filter\(\{ id \}\)/, 'from the same row read as before (no new read)');
  // The page itself is reached by the same roles as before (canManageStudents).
  assert.match(read('src/lib/roleAccess.mjs'), /\[new RegExp\(`\^\/students\/\$\{UUID\}\(\?:\/edit\)\?\$`, 'i'\), 'canManageStudents'\]/);
  console.log('PASS timetable and learner file: room written once, classes in time order, parent e-mail shown to the same readers');
}

console.log('PASS client first days');
