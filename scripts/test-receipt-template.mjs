// The one receipt template (plan RTP-r1, test strategy). Compares the new code, run with the
// starting identity (147) and the starting receipt settings (148), with the recordings of the base
// commit (scripts/fixtures/receipt-template-baseline.json, made by
// scripts/record-receipt-template-baseline.mjs): invariants 1 (PDF bytes, bulk PDF, file names,
// page markup with only the named differences), 5, 7 (a synthetic second centre), 9 (the
// function's copy is byte-identical), 12 (text that does not fit); the derivation table, the logo
// box, pdfPrintable, the settings helpers, and the drift check of the labels the PDF writes itself
// (plan deviation, coordinator's choice of 2026-12-18).
//   node scripts/test-receipt-template.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BULK, BULK_DATE, FIXTURE, ROOT, SEED_LISTS, SHAPES, installBrowserGlobals, installRecordingPDF, loadBundle, logoBytes, renderPage, sha256 } from './record-receipt-template-baseline.mjs';
import { RECEIPT_WORDING, bulkFileName, fitText, logoBox, pdfPrintable, receiptBranding, receiptEmail, receiptFileName, receiptSlug } from '../src/lib/receiptTemplate.mjs';
import { PREFIX_PATTERN, PREFIX_PLACEHOLDER, prefixFormatHint, receiptRefusal, settingsChanges, settingsFieldError, settingsFromRows, settingsStatus, unprintableIdentityFields } from '../src/lib/receiptSettings.mjs';
import { IDENTITY_LOADING_MESSAGE, IDENTITY_UNAVAILABLE_MESSAGE } from '../src/lib/centre/documents.mjs';
import { compareReceiptNumbers, receiptNumberSortKey } from '../src/lib/receiptFinance.js';

const require = createRequire(import.meta.url);
const baseline = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const seed = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/centre-identity-seed.json'), 'utf8'));
const LOGO_SHA = sha256(logoBytes());
assert.equal(baseline.logoSha256, LOGO_SHA, 'the recordings were made with the seeded logo');

// ── The starting identity and settings, as the provider and get_receipt_settings() give them ──
export const SEED_IDENTITY = Object.freeze({ available: true, status: 'loaded', ...seed, updated_at: '2026-12-15T11:45:00Z',
  logo: { sha256: LOGO_SHA, mime: 'image/png', width: 677, height: 369, has_alpha: true, updated_at: null } });
export const SEED_SETTINGS = Object.freeze({ number_prefix: 'EH', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca', prefix_locked: true, updated_at: '2026-12-18T00:00:00Z' });
const SEED_LOGO_URL = `/api/branding/logo/${LOGO_SHA}`;
const branding = receiptBranding(SEED_IDENTITY, SEED_SETTINGS);
// The recordings are JSON: an undefined argument is recorded as null.
const asJson = (value) => JSON.parse(JSON.stringify(value));

// ── 1. The derivation table with the seed ──────────────────────────────────────
assert.deepEqual({ ...branding }, {
  name: 'English Hills Language Center', shortName: 'English Hills', tagline: 'Learn Today, Lead Tomorrow', city: 'Casablanca',
  logo: { url: SEED_LOGO_URL, sha256: LOGO_SHA, format: 'PNG', width: 31, height: 16.9 }, numberPrefix: 'EH',
  pdfTitle: 'ENGLISH HILLS', logoAlt: 'English Hills', headerLines: ['Language Center', 'Centre Almaz, Casablanca'],
  pdfHeaderLine: 'Language Center · Centre Almaz, Casablanca', pdfTagline: 'LEARN TODAY, LEAD TOMORROW',
  pageTagline: ['Learn Today', 'Lead Tomorrow'], footer: 'English Hills Language Center · Learn Today, Lead Tomorrow',
  emailTitle: 'English Hills Language Center', emailClosing: 'English Hills Language Center — Casablanca', slug: 'english-hills',
}, 'the seed gives today\'s parts');
assert.equal(receiptFileName(branding, SHAPES.full), 'recu-english-hills-EH-2026-00471.pdf');
assert.equal(receiptFileName(branding, { date: '2026-10-05' }), 'recu-english-hills-2026-10-05.pdf');
assert.equal(bulkFileName(branding, '2026-12-18'), 'recus-english-hills-2026-12-18.pdf');
assert.equal(receiptBranding(null, SEED_SETTINGS), null, 'no identity: no branding');
assert.equal(receiptBranding({ ...SEED_IDENTITY, status: 'loading' }, SEED_SETTINGS), null);
assert.equal(receiptBranding({ ...SEED_IDENTITY, status: 'unavailable', available: false }, SEED_SETTINGS), null);
assert.equal(receiptBranding(SEED_IDENTITY, null), null, 'no settings: no branding');
assert.deepEqual(logoBox(677, 369), { width: 31, height: 16.9 });
assert.deepEqual(logoBox(400, 400), { width: 16.9, height: 16.9 }, 'a square logo: height-bound');
assert.deepEqual(logoBox(2000, 100), { width: 31, height: 1.6 }, 'a wide logo: width-bound, 0.1 mm');
assert.equal(receiptSlug('École Nord-Atlas'), 'ecole-nord-atlas');
assert.equal(receiptSlug('مركز'), '', 'no Latin letter: empty slug');
assert.equal(receiptFileName({ slug: '' }, SHAPES.full), 'recu-EH-2026-00471.pdf');
assert.equal(bulkFileName({ slug: '' }, '2026-12-18'), 'recus-2026-12-18.pdf');
const noTagline = receiptBranding({ ...SEED_IDENTITY, tagline: '', city: '' }, { ...SEED_SETTINGS, header_line1: '', header_line2: 'Seule ligne' });
assert.equal(noTagline.footer, 'English Hills Language Center');
assert.equal(noTagline.emailClosing, 'English Hills Language Center');
assert.deepEqual(noTagline.pageTagline, []);
assert.deepEqual(noTagline.headerLines, ['Seule ligne']);
assert.deepEqual(receiptBranding({ ...SEED_IDENTITY, tagline: 'Sans virgule' }, SEED_SETTINGS).pageTagline, ['Sans virgule']);
console.log('PASS the derivation table with the seed, file names, logo box, slug, missing parts');

// ── 2. pdfPrintable and the settings helpers (the database's rules) ─────────────
for (const ok of ['', 'Language Center', 'Centre Almaz, Casablanca', 'Œuvre — « Été » €', 'Ÿ ‰ ™']) assert.ok(pdfPrintable(ok), ok);
for (const bad of ['مركز', 'Tab\there', 'Line\nbreak', '漢字', 'emoji 🙂', '\u0007']) assert.ok(!pdfPrintable(bad), JSON.stringify(bad));
assert.ok(PREFIX_PATTERN.test('EH') && PREFIX_PATTERN.test('ATL2') && PREFIX_PATTERN.test('ABCDEF'));
for (const bad of ['E', 'eh', '1EH', 'ABCDEFG', 'E-H', 'É1']) assert.equal(PREFIX_PATTERN.test(bad), false, bad);
assert.equal(settingsFieldError('header_line1', 'x'.repeat(80)), null);
assert.match(settingsFieldError('header_line1', 'x'.repeat(81)), /80 caractères/);
assert.match(settingsFieldError('header_line2', 'مركز'), /PDF/);
assert.match(settingsFieldError('number_prefix', 'eh'), /majuscule/);
assert.deepEqual(settingsChanges(SEED_SETTINGS, { number_prefix: 'ATL', header_line1: ' Language Center\t', header_line2: 'Rabat' }),
  { changes: { header_line2: 'Rabat' }, errors: {} }, 'locked prefix ignored, trimmed equal line is no change');
assert.deepEqual(settingsChanges({ ...SEED_SETTINGS, prefix_locked: false }, { number_prefix: 'ATL', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca' }),
  { changes: { number_prefix: 'ATL' }, errors: {} });
assert.deepEqual(settingsFromRows([{ number_prefix: 'EH', header_line1: 'a', header_line2: 'b', prefix_locked: true, updated_at: 't' }]),
  { number_prefix: 'EH', header_line1: 'a', header_line2: 'b', prefix_locked: true, updated_at: 't' });
assert.equal(settingsFromRows([]), null);
assert.deepEqual(unprintableIdentityFields({ ...SEED_IDENTITY, name: 'مركز اللغات', city: 'Casablanca' }), ['nom']);
assert.equal(settingsStatus({ isLoading: true }), 'loading');
assert.equal(settingsStatus({ isError: true }), 'unavailable');
assert.equal(settingsStatus({ data: SEED_SETTINGS }), 'loaded');
assert.equal(receiptRefusal(SEED_IDENTITY, { data: SEED_SETTINGS }), null);
assert.equal(receiptRefusal({ ...SEED_IDENTITY, status: 'loading' }, { data: SEED_SETTINGS }), IDENTITY_LOADING_MESSAGE);
assert.equal(receiptRefusal(SEED_IDENTITY, { isLoading: true }), IDENTITY_LOADING_MESSAGE);
assert.equal(receiptRefusal(SEED_IDENTITY, { isError: true }), IDENTITY_UNAVAILABLE_MESSAGE);
assert.equal(receiptRefusal({ status: 'unavailable', available: false }, { data: SEED_SETTINGS }), IDENTITY_UNAVAILABLE_MESSAGE);
// Review note 2 of PR 1: the card's format hint is the centre's own prefix, or a neutral placeholder.
assert.equal(prefixFormatHint('EH'), 'EH-AAAA-00001');
assert.equal(prefixFormatHint('ATL'), 'ATL-AAAA-00001');
for (const empty of ['', '  ', null, undefined]) assert.equal(prefixFormatHint(empty), `${PREFIX_PLACEHOLDER}-AAAA-00001`, 'an empty prefix shows no centre\'s prefix');
assert.ok(!/EH/.test(prefixFormatHint('')), 'never English Hills\' prefix by default');
console.log('PASS pdfPrintable (the Windows Latin-1 set), prefix form and its hint, line rules, changes, refusals');

// ── 3. The PDF with the seed: byte for byte the recordings (invariant 1) ──────────
async function newPdfs({ identity = SEED_IDENTITY, settings = SEED_SETTINGS, withLogo = true, logoFile = null } = {}) {
  const out = {};
  const b = receiptBranding(identity, settings);
  for (const [key, receipt] of Object.entries(SHAPES)) {
    installBrowserGlobals({ logoPaths: withLogo && b.logo ? [b.logo.url] : [] });
    if (logoFile) { const bytes = logoFile; globalThis.fetch = async (url) => (url === b.logo.url ? new Response(bytes, { headers: { 'content-type': identity.logo.mime } }) : new Response('', { status: 404 })); }
    const saved = installRecordingPDF();
    const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
    await lib.receiptPdfActions(identity, { data: settings }, SEED_LISTS).downloadReceiptPDF(receipt);
    assert.equal(saved.length, 1);
    out[key] = { ...saved[0], calls: asJson(saved[0].calls), fetches: globalThis.__fetches };
  }
  return out;
}
for (const withLogo of [true, false]) {
  const got = await newPdfs({ withLogo });
  for (const key of Object.keys(SHAPES)) {
    const want = baseline.pdf[key][withLogo ? 'withLogo' : 'withoutLogo'];
    assert.equal(got[key].fileName, want.fileName, `${key}: file name`);
    assert.deepEqual(got[key].calls, want.calls, `${key} ${withLogo ? 'with' : 'without'} logo: drawing calls`);
    assert.equal(got[key].sha256, want.sha256, `${key} ${withLogo ? 'with' : 'without'} logo: PDF bytes`);
    assert.equal(got[key].length, want.length);
    assert.deepEqual(got[key].fetches, [SEED_LOGO_URL], `${key}: the logo comes from the identity's logo address`);
  }
  console.log(`PASS PDF ${withLogo ? 'with' : 'without'} the logo: ${Object.keys(SHAPES).length} shapes byte for byte the recordings (bytes, drawing calls, file names)`);
}

// ── 4. The bulk PDF through the receipts list's own path ──────────────────────────
{
  const page = readFileSync(join(ROOT, 'src/app/(admin)/receipts/page.jsx'), 'utf8');
  assert.match(page, /downloadReceiptsPDF\(rows\)/, 'the list builds the selection with the bound bulk action');
  assert.doesNotMatch(page, /recus-english-hills/);
  for (const withLogo of [true, false]) {
    installBrowserGlobals({ logoPaths: withLogo ? [SEED_LOGO_URL] : [] });
    const saved = installRecordingPDF();
    const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
    await lib.downloadReceiptsPDF(BULK.map((k) => SHAPES[k]), branding, BULK_DATE.slice(0, 10), SEED_LISTS);
    const want = baseline.bulk[withLogo ? 'withLogo' : 'withoutLogo'];
    assert.equal(saved[0].fileName, want.fileName);
    assert.deepEqual(asJson(saved[0].calls), want.calls);
    assert.equal(saved[0].sha256, want.sha256, `bulk ${withLogo ? 'with' : 'without'} logo: bytes`);
  }
  console.log('PASS bulk PDF of three receipts with and without the logo: byte for byte, same file name');
}

// ── 5. Refusals before anything is built (invariant 6) ──────────────────────────
{
  installBrowserGlobals({ logoPaths: [SEED_LOGO_URL] });
  const saved = installRecordingPDF();
  let opened = 0; globalThis.window = { open: () => { opened += 1; return null; }, addEventListener() {} };
  const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  const cases = [
    [{ ...SEED_IDENTITY, status: 'loading' }, { data: SEED_SETTINGS }, IDENTITY_LOADING_MESSAGE],
    [SEED_IDENTITY, { isLoading: true }, IDENTITY_LOADING_MESSAGE],
    [{ status: 'unavailable', available: false, name: 'Espace en ligne', short_name: 'Espace en ligne' }, { data: SEED_SETTINGS }, IDENTITY_UNAVAILABLE_MESSAGE],
    [SEED_IDENTITY, { isError: true, error: new Error('x') }, IDENTITY_UNAVAILABLE_MESSAGE],
  ];
  for (const [identity, query, message] of cases) {
    const actions = lib.receiptPdfActions(identity, query, SEED_LISTS);
    for (const action of ['downloadReceiptPDF', 'printReceiptPDF']) {
      await assert.rejects(actions[action](SHAPES.full), { message });
    }
    await assert.rejects(actions.downloadReceiptsPDF([SHAPES.full]), { message });
    globalThis.__toasts = [];
    await actions.downloadReceiptPDF(SHAPES.full).catch(lib.showReceiptPdfError);
    assert.deepEqual(globalThis.__toasts, [['error', message, { id: 'receipt-pdf-error' }]], 'the refusal is shown in French');
  }
  assert.equal(saved.length, 0, 'nothing built'); assert.equal(opened, 0, 'no window opened');
  assert.deepEqual(globalThis.__fetches, [], 'no logo fetched');
  globalThis.__toasts = [];
  lib.showReceiptPdfError(new Error('Loading chunk 7 failed.'));
  assert.deepEqual(globalThis.__toasts, [['error', lib.RECEIPT_PDF_ERROR, { id: 'receipt-pdf-error' }]], 'any other failure keeps the one PDF message');
  assert.throws(() => lib.buildReceiptPDF({}, SHAPES.full, {}), { message: IDENTITY_UNAVAILABLE_MESSAGE }, 'no branding, nothing drawn');
  console.log('PASS refusals: loading or unreadable identity or settings build nothing, open no window, fetch no logo, toast the French message');
}

// ── 6. The receipt page: the recordings, apart from the named differences ────────
const settingsQuery = { data: SEED_SETTINGS, isLoading: false };
// Named differences: the page's logo element (same picture, the identity's logo address) and
// the phone line in the national form (D5 = A).
const LOGO_BEFORE = '<img src="/eh-logo.png" alt="English Hills" width="677" height="369" class="h-16 w-auto object-contain" data-next-image=""/>';
const LOGO_AFTER = `<img src="${SEED_LOGO_URL}" alt="English Hills" data-centre-logo="own" class="h-16 w-auto "/>`;
// React announces the page's image ahead of it: the same element, so the same named difference.
const PRELOAD_BEFORE = '<link rel="preload" as="image" href="/eh-logo.png"/>';
const PRELOAD_AFTER = `<link rel="preload" as="image" href="${SEED_LOGO_URL}"/>`;
const phoneBlock = (value) => `<p class="text-[9px] font-bold uppercase tracking-wide text-slate-400">Téléphone</p><p class="mt-1 break-words text-sm font-bold text-slate-800">${value}</p>`;
for (const [key, receipt] of Object.entries(SHAPES)) {
  const html = await renderPage(ROOT, receipt, { centre: SEED_IDENTITY, settingsQuery });
  let want = baseline.page[key];
  assert.equal(want.split(LOGO_BEFORE).length, 2, `${key}: the recording has the one logo element`);
  want = want.replace(LOGO_BEFORE, LOGO_AFTER).replace(PRELOAD_BEFORE, PRELOAD_AFTER);
  if (receipt.telephone) want = want.replace(phoneBlock(receipt.telephone), phoneBlock('06 11 22 33 44'));
  if (html !== want) { let i = 0; while (html[i] === want[i]) i += 1; console.error(`${key}: first difference at ${i}:\n got  ${html.slice(i - 80, i + 160)}\n want ${want.slice(i - 80, i + 160)}`); }
  assert.equal(html, want, `${key}: page markup equals the recording apart from the named differences`);
}
console.log(`PASS receipt page: ${Object.keys(SHAPES).length} shapes equal the recordings apart from the logo element and the national-form phone (D5)`);
// The page while the identity or the settings load, or cannot be read: no receipt letterhead.
for (const [centre, query, label] of [[{ ...SEED_IDENTITY, status: 'loading' }, settingsQuery, 'identity loading'], [SEED_IDENTITY, { isLoading: true }, 'settings loading'],
  [{ status: 'unavailable', available: false, name: 'Espace en ligne', short_name: 'Espace en ligne', logo: null }, settingsQuery, 'identity unavailable'], [SEED_IDENTITY, { isError: true }, 'settings unavailable']]) {
  const html = await renderPage(ROOT, SHAPES.full, { centre, settingsQuery: query });
  assert.ok(!/English Hills|Language Center|Centre Almaz|Learn Today/.test(html), `${label}: no centre text drawn`);
  // Review note 1 of PR 1: no receipt sheet at all (a browser print cannot produce a receipt
  // without the centre's parts); the PDF button's French message is shown in its place.
  assert.ok(!html.includes('<article') && !html.includes('EH-2026-00471'), `${label}: no receipt sheet, no stored number drawn`);
  const message = label.endsWith('loading') ? IDENTITY_LOADING_MESSAGE : IDENTITY_UNAVAILABLE_MESSAGE;
  assert.ok(html.includes('data-testid="receipt-refusal"') && html.includes(`>${message}</p>`), `${label}: the French message « ${message} »`);
}
console.log('PASS receipt page while the identity or the settings load or cannot be read: no receipt sheet, the French message instead');

// ── 7. A second centre shows only itself (invariant 7), with long values and a JPEG logo ──
{
  const jpeg = readFileSync(join(ROOT, 'scripts/fixtures/receipt-template-second-logo.jpg'));
  const second = { available: true, status: 'loaded', name: 'Institut Synthétique des Langues Atlas Nord et Sud pour Adultes et Enfants de Tous Âges',
    short_name: 'Atlas Synthétique', tagline: 'Apprendre ensemble, réussir demain et toujours avec plaisir dans la bonne humeur', city: 'Rabat',
    email: 'contact@atlas.example', phone1: '', phone2: '', whatsapp: '', address: 'Rue Synthétique 1', hours_text: '', website: '', facebook: '', instagram: '',
    logo: { sha256: sha256(jpeg), mime: 'image/jpeg', width: 400, height: 400, has_alpha: false } };
  const secondSettings = { number_prefix: 'ATL', header_line1: 'Centre de langues Atlas — antenne synthétique de démonstration', header_line2: 'Quartier Synthétique, Rabat', prefix_locked: false };
  const b2 = receiptBranding(second, secondSettings);
  assert.equal(b2.logo.format, 'JPEG'); assert.deepEqual([b2.logo.width, b2.logo.height], [16.9, 16.9]);
  const receipt = { ...SHAPES.full, receipt_number: 'ATL-2026-00001' };
  installBrowserGlobals({}); globalThis.fetch = async (url) => (url === b2.logo.url ? new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } }) : new Response('', { status: 404 }));
  const saved = installRecordingPDF();
  const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  await lib.receiptPdfActions(second, { data: secondSettings }, SEED_LISTS).downloadReceiptPDF(receipt);
  const { fileName } = saved[0]; const calls = asJson(saved[0].calls);
  assert.equal(fileName, 'recu-atlas-synthetique-ATL-2026-00001.pdf');
  const texts = calls.filter((c) => c[0] === 'text').map((c) => (Array.isArray(c[1]) ? c[1].join(' ') : String(c[1])));
  const all = texts.join('\n');
  for (const forbidden of ['English Hills', 'ENGLISH HILLS', 'Language Center', 'Centre Almaz', 'Casablanca', 'LEARN TODAY', 'Learn Today', 'EH-']) assert.ok(!all.includes(forbidden), `second centre PDF: no « ${forbidden} »`);
  const image = calls.find((c) => c[0] === 'addImage');
  assert.deepEqual(image.slice(2), ['JPEG', 10, 8, 16.9, 16.9, null, 'FAST'], 'the JPEG logo in its own proportions');
  // Invariant 12: every centre text inside its box, smaller or cut; nothing overlaps.
  const { jsPDF } = require('jspdf/dist/jspdf.node.min.js');
  const probe = new jsPDF({ unit: 'mm', format: 'a5' });
  const widthOf = (t, size, style) => { probe.setFont('helvetica', style); return (probe.getStringUnitWidth(t) * size) / probe.internal.scaleFactor; };
  let size = null; let style = 'normal'; const drawn = [];
  for (const c of calls) {
    if (c[0] === 'setFontSize') size = c[1];
    if (c[0] === 'setFont') style = c[2];
    if (c[0] === 'text') drawn.push({ text: c[1], x: c[2], y: c[3], align: c[4]?.align, size, style });
  }
  const header = drawn.find((d) => typeof d.text === 'string' && d.text.startsWith('Centre de langues Atlas'));
  const tagline = drawn.find((d) => typeof d.text === 'string' && d.text.startsWith('APPRENDRE ENSEMBLE'));
  const footer = drawn.find((d) => typeof d.text === 'string' && d.text.startsWith('Institut Synthétique'));
  assert.ok(header && tagline && footer, 'the three centre texts are drawn');
  assert.equal(header.x, 10 + 16.9 + 4, 'the lines start 4 mm after the drawn logo');
  assert.ok(header.x + widthOf(header.text, header.size, header.style) <= 138 + 1e-6, 'header line inside the page margin');
  assert.ok(widthOf(tagline.text, tagline.size, tagline.style) <= 64 + 1e-6, 'tagline inside its half-row box');
  assert.ok(138 - widthOf(tagline.text, tagline.size, tagline.style) >= 10 + 16.9 + 4 - 1e-6, 'tagline never over the logo');
  assert.ok(widthOf(footer.text, footer.size, footer.style) <= 148 * 0.72 - 10 - 2 + 1e-6, 'footer inside the blue band');
  assert.ok(footer.text.endsWith('…') && tagline.text.endsWith('…'), 'too long even at the floor size: cut with « … »');
  assert.ok(footer.size >= 5 && tagline.size >= 5.5, 'never below the floor');
  // Without a logo: the title shares the row with the tagline and never overlaps it.
  installBrowserGlobals({});
  const saved2 = installRecordingPDF();
  const lib2 = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  await lib2.downloadReceiptPDF(receipt, receiptBranding({ ...second, short_name: 'Institut Synthétique Très Long Atlas Nord' }, secondSettings), SEED_LISTS);
  let s2 = null; let st2 = 'normal'; const d2 = [];
  for (const c of asJson(saved2[0].calls)) { if (c[0] === 'setFontSize') s2 = c[1]; if (c[0] === 'setFont') st2 = c[2]; if (c[0] === 'text') d2.push({ text: c[1], x: c[2], size: s2, style: st2 }); }
  const title = d2.find((d) => d.text === 'INSTITUT SYNTHÉTIQUE TRÈS LONG ATLAS NORD' || String(d.text).startsWith('INSTITUT SYNTH'));
  const tag2 = d2.find((d) => String(d.text).startsWith('APPRENDRE'));
  assert.ok(10 + widthOf(title.text, title.size, title.style) + 4 <= 138 - widthOf(tag2.text, tag2.size, tag2.style) + 1e-6, 'title and tagline never overlap');
  console.log('PASS second centre: only its own name, lines, tagline, JPEG logo and ATL- number; long texts set smaller then cut inside their boxes, never overlapping');
  // The page and the e-mail of the second centre.
  const html = await renderPage(ROOT, receipt, { centre: second, settingsQuery: { data: secondSettings } });
  for (const forbidden of ['English Hills', 'Language Center', 'Centre Almaz', 'Casablanca', 'Learn Today', 'eh-logo', 'EH-']) assert.ok(!html.includes(forbidden), `second centre page: no « ${forbidden} »`);
  assert.ok(html.includes(b2.logo.url) && html.includes('Quartier Synthétique, Rabat') && html.includes('Apprendre ensemble'));
  const email = receiptEmail(receipt, b2, { programmeName: () => 'Annuel', serviceLine: (v) => v, schoolYear: '2026/2027' });
  for (const forbidden of ['English Hills', 'Casablanca', 'EH-']) assert.ok(!email.html.includes(forbidden) && !email.subject.includes(forbidden), `second centre e-mail: no « ${forbidden} »`);
  assert.ok(email.html.includes('Institut Synthétique des Langues Atlas Nord et Sud pour Adultes et Enfants de Tous Âges — Rabat'));
  console.log('PASS second centre page and e-mail: only its own values');
}

// ── 8. Stored, not recomputed (invariant 5) ───────────────────────────────────────
{
  installBrowserGlobals({ logoPaths: [SEED_LOGO_URL] });
  const saved = installRecordingPDF();
  const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  const other = receiptBranding(SEED_IDENTITY, { ...SEED_SETTINGS, number_prefix: 'ZZ' });
  await lib.downloadReceiptPDF(SHAPES.historical, other, SEED_LISTS);
  assert.ok(saved[0].calls.some((c) => c[0] === 'text' && c[1] === 'EH-HIST-2026-0007'), 'the stored number, whatever the prefix setting');
  assert.ok(!saved[0].calls.some((c) => c[0] === 'text' && String(c[1]).includes('ZZ')), 'the prefix setting never enters a printed number');
  const html = await renderPage(ROOT, SHAPES.sixDigits, { centre: SEED_IDENTITY, settingsQuery: { data: { ...SEED_SETTINGS, number_prefix: 'ZZ' } } });
  assert.ok(html.includes('EH-2027-123456') && !html.includes('ZZ'));
  console.log('PASS stored numbers printed as stored; the prefix setting is never used to build a number');
}

// ── 9. One template: the function's copy is byte-identical (invariant 9) ─────────
assert.equal(readFileSync(join(ROOT, 'supabase/functions/sendReceiptEmail/receiptTemplate.mjs'), 'utf8'),
  readFileSync(join(ROOT, 'src/lib/receiptTemplate.mjs'), 'utf8'), 'the function carries the template byte for byte');
assert.doesNotMatch(readFileSync(join(ROOT, 'src/lib/receiptTemplate.mjs'), 'utf8'), /^\s*import\s/m, 'the template imports nothing');
console.log('PASS the function\'s template is byte-identical to src/lib/receiptTemplate.mjs and imports nothing');

// ── 10. Labels the PDF writes itself stay equal to the wording table (deviation check) ──
{
  const pdfSource = readFileSync(join(ROOT, 'src/lib/receiptPdf.js'), 'utf8');
  const pageSource = readFileSync(join(ROOT, 'src/app/(admin)/receipts/[id]/print/page.jsx'), 'utf8');
  for (const [key, label] of Object.entries(RECEIPT_WORDING.common)) {
    assert.ok(pdfSource.includes(`'${label}'`), `receiptPdf.js writes the common label « ${label} » (${key}) exactly as the wording table`);
  }
  // Every other PDF label comes from the table: no differing label is typed in the PDF builder.
  for (const [key, label] of Object.entries(RECEIPT_WORDING.pdf)) {
    if (Object.values(RECEIPT_WORDING.common).includes(label)) continue;
    if (key === 'legacyService') continue; // also written by receiptServiceDescription (receiptPresentation.js), unchanged
    assert.ok(!pdfSource.includes(`'${label}'`) && !pdfSource.includes(`\`${label}`), `receiptPdf.js takes « ${label} » (${key}) from the wording table`);
  }
  for (const label of ['Prix brut convenu', 'Payé avant ce reçu', 'Mode :', 'Reçu de paiement', 'Cachet du centre']) {
    assert.ok(!pageSource.includes(`>${label}<`) && !pageSource.includes(`"${label}"`), `the page takes « ${label} » from the wording table`);
  }
  console.log(`PASS the ${Object.keys(RECEIPT_WORDING.common).length} labels written in receiptPdf.js equal the wording table; every differing label comes from the table`);
}

// ── 11. Export order with any prefix of the settings' form ───────────────────────
{
  const rows = ['EH-HIST-2026-0002', 'EH-2026-00010', 'EH-2026-00009', 'OTHER', null, 'EH-HIST-2026-0010', 'EH-2027-00011'].map((n) => ({ receipt_number: n }));
  assert.deepEqual(rows.sort(compareReceiptNumbers).map((r) => r.receipt_number),
    ['EH-2026-00009', 'EH-2026-00010', 'EH-2027-00011', 'EH-HIST-2026-0002', 'EH-HIST-2026-0010', 'OTHER', null], 'English Hills\' order unchanged');
  assert.deepEqual(receiptNumberSortKey('ATL2-2026-00042'), [0, 42, 'ATL2-2026-00042']);
  assert.deepEqual(receiptNumberSortKey('ATL-HIST-2026-0003'), [1, 3, 'ATL-HIST-2026-0003']);
  assert.deepEqual(receiptNumberSortKey('eh-2026-1'), [2, 0, 'eh-2026-1']);
  console.log('PASS export order: main series, historical, others, unnumbered, for EH and any prefix of the settings\' form');
}
// fitText unit cases.
{
  const measure = (t, size) => t.length * size * 0.2;
  assert.deepEqual(fitText('abcd', { maxWidth: 100, size: 10, floor: 5, measure }), { text: 'abcd', size: 10 });
  assert.deepEqual(fitText('abcdefghij', { maxWidth: 16, size: 10, floor: 5, measure }), { text: 'abcdefghij', size: 8 });
  const cut = fitText('abcdefghijklmnopqrstuvwxyz', { maxWidth: 10, size: 10, floor: 5, measure });
  assert.equal(cut.size, 5); assert.ok(cut.text.endsWith('…') && measure(cut.text, 5) <= 10);
  console.log('PASS fitText: same size when it fits, smaller down to the floor, then cut with « … »');
}
console.log('PASS receipt template (RTP-r1): English Hills identical to the recordings, a second centre shows only itself');
