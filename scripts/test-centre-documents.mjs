// Plan BRC-r4 PR 2 (groups C, E, F; invariants 1, 2 and 11). With the seed identity every
// printed document and e-mail equals the baseline (main at 865846e) character for character;
// with another identity none of English Hills' values remains; with an identity that is not
// loaded nothing is printed or made. No database, no network.
//
// The printed-document baseline (scripts/fixtures/centre-documents-baseline.json) is the text
// of the baseline components rendered with the same synthetic data. It was written once with
//   BASELINE_DIR=<dir holding the 865846e ReportCardPrint.jsx and CertificatePrintView.jsx> \
//     node scripts/test-centre-documents.mjs
// and is not rewritten by a normal run.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  IDENTITY_LOADING_MESSAGE, IDENTITY_UNAVAILABLE_MESSAGE, certificateEmail, dismissalEmail, documentIdentity, identityRefusal,
  placementResultEmail, printedIdentity, resultSaveWaits, staffMessageEmail,
} from '../src/lib/centre/documents.mjs';
import { FALLBACK_IDENTITY, LOADING_IDENTITY } from '../src/lib/centre/identity.mjs';
import { portalNoticeEmail } from '../src/lib/emailSender.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const LOGO_SHA = createHash('sha256').update(readFileSync(root + 'scripts/fixtures/eh-logo.png')).digest('hex');
const seedFields = JSON.parse(readFileSync(root + 'scripts/fixtures/centre-identity-seed.json', 'utf8'));
const SEED = Object.freeze({ ...seedFields, available: true, status: 'loaded', updated_at: null,
  logo: { sha256: LOGO_SHA, mime: 'image/png', width: 677, height: 369, has_alpha: true, updated_at: null } });
const OTHER = Object.freeze({ ...SEED, name: 'Centre Atlas des Langues', short_name: 'Atlas', tagline: 'Autre devise',
  email: 'bonjour@atlas.example', address: '12 rue des Orangers\nÉtage 3', city: 'Rabat', website: 'https://atlas.example',
  logo: { ...SEED.logo, sha256: 'a'.repeat(64), has_alpha: false } });
const EH = /english|hills|almaz|bâtiment b|bureau 6|casablanca|learn today|eh-logo/i;

// ── E-mails written in the browser (group E): the baseline's literal texts ──────────
// Each expected value is the baseline file's template with the same inputs, copied verbatim.
{
  const c = certificateEmail(SEED, { level: 'A2', studentName: 'Sara Test', term: 'Sept–Déc', year: '2025-2026' });
  assert.equal(c.subject, '[English Hills] Certificat A2 — Sara Test');
  assert.equal(c.body,
    `Bonjour,\n\n` +
    `Nous avons le plaisir de vous informer que le certificat de niveau A2 ` +
    `de Sara Test a été émis (Terme : Sept–Déc, Année : 2025-2026).\n\n` +
    `Vous pourrez récupérer une copie imprimée auprès du secrétariat.\n\n` +
    `— English Hills Language Center\nAlmaz 2, Hills Business Center, Bâtiment B, Bureau 6, Casablanca`);

  const d = dismissalEmail(SEED, { studentName: 'Adam Test', time: '17:05', adultName: 'Mme Test', relation: 'Mère', staffName: 'Accueil Test' });
  assert.equal(d.subject, '[English Hills] Sortie confirmée — Adam Test');
  assert.equal(d.body,
    `Bonjour,\n\n` +
    `Nous vous confirmons que Adam Test a été récupéré(e) ` +
    `à 17:05 par ` +
    `Mme Test (Mère).\n\n` +
    `Responsable English Hills : Accueil Test\n\n` +
    `Si cette information vous semble incorrecte, contactez le centre immédiatement.\n\n` +
    `— English Hills Language Center`);

  for (const name of ['Famille Test', '', undefined]) {
    const m = staffMessageEmail(SEED, { subject: 'Rappel', recipientName: name, message: 'Texte du message' });
    assert.equal(m.subject, '[English Hills] Rappel');
    assert.equal(m.body, `Bonjour ${name || ''},\n\nTexte du message\n\n—\nEnglish Hills Language Center`);
  }

  for (const [score, notes] of [[null, ''], [14, ''], [0, 'Bonne oreille'], [undefined, null]]) {
    const after = { student_name: 'Lina Test', niveau_recommande: 'B1', score, notes };
    const p = placementResultEmail(SEED, { studentName: after.student_name, level: after.niveau_recommande, score: after.score, notes: after.notes });
    // PlacementTestModal (baseline)
    assert.equal(p.subject, '[English Hills] Résultat de test de niveau');
    assert.equal(p.body,
      `Bonjour,\n\n` +
      `Le test de niveau de ${after.student_name || ''} est disponible.\n\n` +
      `Niveau recommandé : ${after.niveau_recommande || '—'}\n` +
      (after.score != null ? `Score : ${after.score}\n` : '') +
      (after.notes ? `\nNotes de l'examinateur :\n${after.notes}\n` : '') +
      `\nVous serez contacté(e) pour la suite (affectation à un groupe).\n\n` +
      `— English Hills Language Center`);
    // StudentTestDialog (baseline): the same text, written on fewer lines.
    assert.equal(p.body, `Bonjour,\n\nLe test de niveau de ${after.student_name || ''} est disponible.\n\n`
      + `Niveau recommandé : ${after.niveau_recommande || '—'}\n` + (after.score != null ? `Score : ${after.score}\n` : '')
      + (after.notes ? `\nNotes de l'examinateur :\n${after.notes}\n` : '')
      + `\nVous serez contacté(e) pour la suite (affectation à un groupe).\n\n— English Hills Language Center`);
  }
  const empty = placementResultEmail(SEED, { studentName: '', level: '', score: null, notes: '' });
  assert.match(empty.body, /^Bonjour,\n\nLe test de niveau de  est disponible\.\n\nNiveau recommandé : —\n/);
  console.log('PASS group E: the six browser-written e-mails equal the baseline with the seed');
}

// ── E-mails written on the server (group F) ─────────────────────────────────────
{
  const n = portalNoticeEmail({ fromName: 'Parent de Sara', subject: 'Absence', body: 'Texte', sender: 'notify@example.test', shortName: SEED.short_name });
  assert.deepEqual(n, {
    subject: 'Nouveau message English Hills : Absence',
    body: 'Bonjour,\n\nParent de Sara vous a envoyé un message via votre espace English Hills :\n\nTexte\n\nConnectez-vous à votre espace pour répondre.',
    options: { from: 'English Hills <notify@example.test>' },
  }, 'portal notice with the seed = baseline');
  const unnamed = portalNoticeEmail({ fromName: '', subject: 's', body: 'b', sender: null, shortName: SEED.short_name });
  assert.match(unnamed.body, /^Bonjour,\n\nEnglish Hills vous a envoyé/);
  assert.deepEqual(unnamed.options, {}, 'no sending setting: the deployment default sender');
  const other = portalNoticeEmail({ fromName: '', subject: 's', body: 'b', sender: 'n@example.test', shortName: OTHER.short_name });
  assert.ok(!EH.test(JSON.stringify(other)), 'portal notice: another identity, no English Hills value');
  assert.equal(other.options.from, 'Atlas <n@example.test>');
  assert.equal(portalNoticeEmail({ fromName: '', subject: 's', body: 'b', sender: 'n@x.test', shortName: 'A"<b>\r\nBcc: x' }).options.from,
    'AbBcc: x <n@x.test>', 'the short name is sanitised as a display name');
  for (const shortName of [undefined, '', '  ', '<>']) assert.throws(() => portalNoticeEmail({ fromName: 'x', subject: 's', body: 'b', sender: 'n@x.test', shortName }), /identity is required/);

  const email = readFileSync(root + 'src/lib/email.js', 'utf8');
  assert.ok(email.includes("|| 'Espace en ligne <onboarding@resend.dev>'"), 'fallback sender: neutral name');
  const route = readFileSync(root + 'src/app/api/email/send/route.js', 'utf8');
  assert.ok(!/app_config|center_info/.test(route), 'the route no longer reads the old card');
  assert.match(route, /import \{ readCentreIdentityCached \} from '@\/lib\/centre\/server';/);
  const staff = route.slice(route.indexOf('if (staff) {\n    // Fixed message'), route.indexOf('} else {\n    const parsed = PortalNoticeSchema'));
  assert.ok(staff.indexOf("rpc('can_message_recipient'") < staff.indexOf('await centreIdentity()'), 'staff: identity read after the recipient checks');
  assert.match(staff, /if \(!identity\) return NextResponse\.json\(\{ error: IDENTITY_UNAVAILABLE \}, \{ status: 503 \}\);\n    options = staffEmailOptions\(\{ profileName: callerProfile\.full_name, sender, office: officeAddress\(identity\), html \}\);/);
  const portal = route.slice(route.indexOf('const parsed = PortalNoticeSchema.safeParse'));
  assert.ok(portal.indexOf('await centreIdentity()') < portal.indexOf(".update({ notified_at: new Date()"), 'portal: identity read before the message is claimed');
  assert.match(portal, /if \(!identity\) return NextResponse\.json\(\{ error: IDENTITY_UNAVAILABLE \}, \{ status: 503 \}\);/);
  assert.match(portal, /shortName: identity\.short_name \}\)\);/);
  assert.match(route, /async function centreIdentity\(\) \{\n  try \{\n    return await readCentreIdentityCached\(\);\n  \} catch \(error\) \{[\s\S]*?return null;\n  \}\n\}/);
  console.log('PASS group F: portal notice = baseline with the seed; neutral fallback sender; failed read refuses before sending or claiming');
}

// ── Invariant 11: nothing made from an identity that is not loaded ──────────────
{
  assert.equal(documentIdentity(SEED), SEED);
  for (const id of [LOADING_IDENTITY, FALLBACK_IDENTITY, null, undefined, { ...SEED, status: 'unavailable' }, { ...SEED, available: false }, { ...SEED, short_name: '' }]) {
    assert.equal(documentIdentity(id), null);
    assert.equal(printedIdentity(id), null);
    for (const make of [
      () => certificateEmail(id, { level: 'A1', studentName: 'x', term: 't', year: 'y' }),
      () => dismissalEmail(id, { studentName: 'x', time: 't', adultName: 'a', relation: 'r', staffName: 's' }),
      () => staffMessageEmail(id, { subject: 's', recipientName: 'n', message: 'm' }),
      () => placementResultEmail(id, { studentName: 'x', level: 'A1' }),
    ]) assert.throws(make, /Informations du centre/);
  }
  assert.equal(identityRefusal(LOADING_IDENTITY), IDENTITY_LOADING_MESSAGE);
  assert.equal(identityRefusal(FALLBACK_IDENTITY), IDENTITY_UNAVAILABLE_MESSAGE);
  assert.equal(identityRefusal(SEED), null);
  console.log('PASS invariant 11: loading and unavailable identities make no document and no e-mail');
}

// ── Printed documents (group C): rendered text against the baseline ──────────────
const stubs = { name: 'documents-fixture', setup(b) {
  b.onResolve({ filter: /^(lucide-react|sonner|@\/lib\/centre\/CentreProvider)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
    contents: args.path === 'lucide-react' ? 'export const Printer = () => null; export const X = () => null;'
      : args.path === 'sonner' ? 'export const toast = { error() {}, success() {} };'
      : 'export const useCentre = () => globalThis.__centre;',
    loader: 'js', resolveDir: root,
  }));
} };
async function load(entry) {
  const out = await build({ stdin: { contents: entry, resolveDir: root, sourcefile: 'documents-fixture.jsx' }, bundle: true, write: false,
    format: 'cjs', platform: 'node', packages: 'external', jsx: 'automatic', loader: { '.js': 'jsx' }, alias: { '@': root + 'src' }, plugins: [stubs] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}
const CERT = { student_name: 'Sara Test', niveau_complete: 'A2', terme: 'Sept–Déc', annee: '2025-2026', directeur: 'Direction English Hills', date_emission: '2026-06-30' };
const REPORT = { student: { full_name: 'Sara Test' }, groupName: 'A2 — Samedi',
  assessment: { terme: 'Sept–Déc', annee: '2025-2026', niveau_actuel: 'A2', niveau_cible: 'B1', note_oral: 15, note_ecrit: 12, note_devoirs: 17, note_finale: 14.6, commentaire: 'Très bon trimestre' } };
const decode = (text) => text.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** The visible text nodes and every picture (alt, src) of a rendered document, in order. */
function visible(html) {
  const out = [];
  const body = html.replace(/<style>[\s\S]*?<\/style>/g, '');
  for (const m of body.matchAll(/<img\b[^>]*>|>([^<]+)</g)) {
    if (m[0].startsWith('<img')) out.push(`[img alt=${decode(m[0].match(/alt="([^"]*)"/)?.[1] ?? '')} src=${decode(m[0].match(/src="([^"]*)"/)?.[1] ?? '')}]`);
    else if (m[1].trim()) out.push(decode(m[1]).trim());
  }
  return out.map(line => line.replace(/\d{2}\/\d{2}\/\d{4}/g, '<date>'));
}
const render = (Component, props) => visible(renderToStaticMarkup(React.createElement(Component, props)));
const fixturePath = root + 'scripts/fixtures/centre-documents-baseline.json';

if (process.env.BASELINE_DIR) {
  const dir = process.env.BASELINE_DIR.replace(/\/$/, '');
  const base = await load(`export { default as Cert } from '${dir}/CertificatePrintView.jsx'; export { default as Report } from '${dir}/ReportCardPrint.jsx';`);
  const baseline = {
    source: 'main at 865846e: CertificatePrintView of src/app/(admin)/certificates/page.jsx and src/components/ReportCardPrint.jsx',
    certificate: render(base.Cert, { cert: CERT }),
    reportCard: render(base.Report, { ...REPORT, onClose() {} }),
  };
  writeFileSync(fixturePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`wrote ${fixturePath}`);
  process.exit(0);
}

{
  const baseline = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const now = await load("export { default as Cert } from './src/components/CertificatePrintView.jsx'; export { ReportCardView } from './src/components/ReportCardPrint.jsx';");
  // The one accepted difference of mechanism: the same picture is served from the logo route
  // by its digest (equal to the old public/eh-logo.png, now scripts/fixtures/eh-logo.png), instead of the file.
  const sameLogo = (lines) => lines.map(line => line.replace(`src=/api/branding/logo/${LOGO_SHA}]`, 'src=/eh-logo.png]'));
  assert.deepEqual(sameLogo(render(now.Cert, { cert: CERT, identity: SEED })), baseline.certificate, 'certificate with the seed = baseline');
  assert.deepEqual(sameLogo(render(now.ReportCardView, { ...REPORT, identity: SEED, onClose() {} })), baseline.reportCard, 'report card with the seed = baseline');
  assert.ok(baseline.certificate.includes('[img alt=English Hills src=/eh-logo.png]') && baseline.reportCard.includes('English Hills Language Center'));

  const otherCert = render(now.Cert, { cert: { ...CERT, directeur: printedIdentity(OTHER).signatory }, identity: OTHER });
  const otherReport = render(now.ReportCardView, { ...REPORT, identity: OTHER, onClose() {} });
  for (const lines of [otherCert, otherReport]) {
    assert.ok(!EH.test(lines.join('\n')), `another identity: no English Hills value in ${lines.join(' | ')}`);
    assert.ok(lines.includes('Centre Atlas des Langues') || lines.includes('· Centre Atlas des Langues'));
    assert.ok(lines.includes('12 rue des Orangers, Étage 3, Rabat') && lines.includes('bonjour@atlas.example'));
    assert.ok(lines.includes(`[img alt=Atlas src=/api/branding/logo/${'a'.repeat(64)}]`));
  }
  assert.ok(otherReport.includes('Direction Atlas') && otherCert.includes('Direction — Centre Atlas des Langues'));

  for (const [id, message] of [[LOADING_IDENTITY, IDENTITY_LOADING_MESSAGE], [FALLBACK_IDENTITY, IDENTITY_UNAVAILABLE_MESSAGE]]) {
    for (const lines of [render(now.Cert, { cert: CERT, identity: id }), render(now.ReportCardView, { ...REPORT, identity: id, onClose() {} })]) {
      assert.ok(lines.includes(message), 'the refusal is shown');
      assert.ok(!lines.some(line => /Sara Test|BULLETIN|Certificate of Achievement|\[img/.test(line)), `no document while ${id.status}: ${lines.join(' | ')}`);
    }
    const html = renderToStaticMarkup(React.createElement(now.Cert, { cert: CERT, identity: id }));
    assert.match(html, /<button[^>]*disabled=""/, `print disabled while ${id.status}`);
  }
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(now.Cert, { cert: CERT, identity: SEED })), /<button[^>]*disabled=""/);
  console.log('PASS group C: certificate and report card equal the baseline with the seed, follow another identity, refuse when not loaded');
}

// ── Browser callers use the builders and the gate ────────────────────────────────
{
  const src = (path) => readFileSync(root + path, 'utf8');
  const callers = {
    'src/app/(admin)/certificates/page.jsx': ['certificateEmail(identity', 'identityRefusal(identity)', 'if (refusal) { toast.error(refusal); return; }'],
    'src/app/(admin)/dismissal/page.jsx': ['dismissalEmail(identity', 'identityRefusal(identity)', 'if (recipients.length > 0 && refusal) toast.error(refusal);', "identity.status === 'loading'"],
    'src/app/(admin)/notifications/page.jsx': ['staffMessageEmail(identity', 'if (refusal) { toast.error(refusal); return; }', 'Boolean(refusal)'],
    'src/app/(admin)/communications/page.jsx': ['staffMessageEmail(identity', 'if (refusal) { toast.error(refusal); return; }', 'Boolean(refusal)'],
    'src/components/placement/PlacementTestModal.jsx': ['placementResultEmail(identity', 'if (refusal) { toast.error(refusal); return false; }'],
    'src/components/placement/StudentTestDialog.jsx': ['placementResultEmail(identity', 'if (refusal) { toast.error(refusal); return false; }'],
    'src/components/ReportCardPrint.jsx': ['identityRefusal(identity)', 'disabled={Boolean(refusal)}'],
    'src/components/CertificatePrintView.jsx': ['identityRefusal(identity)', 'disabled={Boolean(refusal)}'],
  };
  for (const [path, needles] of Object.entries(callers)) {
    const text = src(path);
    for (const needle of needles) assert.ok(text.includes(needle), `${path}: ${needle}`);
    assert.ok(!EH.test(text.replace(/\/\/.*$/gm, '')), `${path}: no English Hills value in code`);
    const sends = text.match(/integrations\.Core\.SendEmail\(\{[\s\S]*?\}\)/g) || [];
    for (const call of sends) assert.match(call, /\.\.\.(certificateEmail|dismissalEmail|staffMessageEmail|placementResultEmail)\(identity/, `${path}: every e-mail is built from the identity`);
  }
  // Each gate sits before the send in its handler.
  const comm = src('src/app/(admin)/communications/page.jsx');
  assert.ok(comm.indexOf('if (refusal) { toast.error(refusal); return; }') < comm.indexOf('entities.Message.create'), 'communications: refused before the message row');
  const cert = src('src/app/(admin)/certificates/page.jsx');
  assert.ok(cert.indexOf('if (refusal) { toast.error(refusal); return; }') < cert.indexOf('entities.Certificate.create'), 'certificates: refused before the record');
  assert.match(cert, /directeur: signatory,/, 'the default signatory comes from the identity');
  console.log('PASS the six browser callers build every e-mail from the identity behind the gate');
}

// ── Group B: dashboard and admissions header ──────────────────────────────────────
{
  const dash = readFileSync(root + 'src/app/(admin)/dashboard/page.jsx', 'utf8');
  assert.match(dash, /data-centre-state=\{centre\.status\}>\{addressLine\(centre\)\}<\/p>/);
  const cal = readFileSync(root + 'src/components/placement/AdmissionsCalendar.jsx', 'utf8');
  assert.ok(cal.includes(">Admissions{centre.short_name ? ` · ${centre.short_name}` : ''}</p>"));
  const { addressLine } = await import('../src/lib/centre/identity.mjs');
  assert.equal(addressLine(SEED), 'Almaz 2, Hills Business Center, Bâtiment B, Bureau 6, Casablanca', 'dashboard line with the seed = baseline');
  assert.equal(`Admissions · ${SEED.short_name}`, 'Admissions · English Hills', 'admissions header with the seed = baseline');
  assert.equal(addressLine(LOADING_IDENTITY), '', 'loading: the place is empty');
  console.log('PASS group B: dashboard address line and admissions header equal the baseline with the seed');
}

// ── Review note 1 (round 1): a level test's result save waits while the identity loads ──
{
  assert.equal(resultSaveWaits(true, LOADING_IDENTITY), true, 'result save disabled while loading');
  assert.equal(resultSaveWaits(true, SEED), false, 'result save enabled once loaded');
  assert.equal(resultSaveWaits(true, FALLBACK_IDENTITY), false, 'unavailable: the save proceeds, the e-mail is refused at send');
  assert.equal(resultSaveWaits(false, LOADING_IDENTITY), false, 'a save without a result does not wait');
  const modal = readFileSync(root + 'src/components/placement/PlacementTestModal.jsx', 'utf8');
  assert.ok(modal.includes('const resultWaits = resultSaveWaits(resultStatus, identity);'));
  assert.ok(modal.includes('disabled={saving || needsLeadVersion || resultWaits}') && modal.includes('if (locked.current || resultWaits) return;'));
  const dialog = readFileSync(root + 'src/components/placement/StudentTestDialog.jsx', 'utf8');
  assert.ok(dialog.includes("const resultWaits = resultSaveWaits(mode === 'result', identity);"));
  assert.ok(dialog.includes('disabled={busy || resultWaits}') && dialog.includes('if (resultWaits) return;'));
  for (const text of [modal, dialog]) assert.ok(text.includes('if (refusal) { toast.error(refusal); return false; }'), 'the unavailable refusal is kept');
  console.log('PASS level-test result saves wait while the identity loads, and are enabled once loaded');
}
