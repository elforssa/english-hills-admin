// One receipt template (plan RTP-r1, item 3(c); ADR-023). Everything a receipt says about the
// centre, every label that is not the same in all three outputs, and the e-mail itself, for the
// receipt page, the PDF and the sendReceiptEmail function.
//
// Pure: no import, no network, no React, no Node or Deno API. The e-mail function carries a
// byte-identical copy (supabase/functions/sendReceiptEmail/receiptTemplate.mjs), checked by
// scripts/test-receipt-template.mjs. Edit this file, then copy it there unchanged.
//
// With the starting identity (migration 147) and the starting receipt settings (migration 148)
// every output is character for character today's (the recordings in
// scripts/fixtures/receipt-template-baseline.json); only the named differences of the plan differ.

// ── Labels (D4 = A: each output keeps today's wording) ──────────────────────────
// The labels that read the same on the page, the PDF and the e-mail (« Montant payé
// aujourd’hui », « Solde restant », …) are written where they are drawn as well; `common` holds
// them so that a drift between the two copies fails a test (plan deviation recorded in the
// implementation record, coordinator's choice of 2026-12-18).
export const RECEIPT_WORDING = Object.freeze({
  common: Object.freeze({
    session: 'Session', schoolYear: 'Année scolaire', level: 'Niveau', service: 'Service',
    discount: 'Remise', net: 'Prix net', paidToday: 'Montant payé aujourd’hui', balance: 'Solde restant',
  }),
  // Finding 1: the lines the three outputs word differently, as named entries.
  page: Object.freeze({
    title: 'Reçu de paiement', date: 'Date du paiement', voided: 'Annulé',
    learner: 'Apprenant', sessionSection: 'Session', payment: 'Paiement',
    name: 'Nom', phone: 'Téléphone', email: 'Email',
    gross: 'Prix brut convenu', paidBefore: 'Payé avant ce reçu', discountSign: '−',
    method: 'Mode :', reference: 'Référence :', legacySession: 'Historique',
    signature: 'Signature du responsable', stamp: 'Cachet du centre',
  }),
  pdf: Object.freeze({
    title: 'REÇU DE PAIEMENT', datePrefix: 'Date du paiement : ', statusPrefix: 'Statut : ',
    learner: 'Apprenant', sessionSection: 'Session', payment: 'Paiement',
    name: 'Nom', phone: 'Téléphone', email: 'Email',
    gross: 'Prix brut convenu', paidBefore: 'Payé avant ce reçu', discountSign: '-',
    method: 'Mode de paiement', reference: 'Référence', legacySession: 'Historique', legacyService: 'Reçu historique',
    signature: 'SIGNATURE DU RESPONSABLE', stamp: 'CACHET DU CENTRE',
  }),
  email: Object.freeze({
    heading: 'Confirmation de paiement', greeting: 'Bonjour', intro: 'Nous confirmons la réception de votre paiement.',
    number: 'N° de reçu', date: 'Date', gross: 'Prix brut', paidBefore: 'Déjà payé', discountSign: '−', method: 'Mode',
    legacySession: 'Historique', legacyService: 'Reçu historique', subjectPrefix: 'Confirmation de paiement — Reçu N° ',
  }),
});

// ── The centre's parts ────────────────────────────────────────────────────────

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** The identity when it is loaded (the rule of src/lib/centre/documents.mjs), else null. */
function loadedIdentity(identity) {
  return identity && identity.status === 'loaded' && identity.available === true && text(identity.name) && text(identity.short_name) ? identity : null;
}

/** The receipt settings when usable, else null. */
function usableSettings(settings) {
  return settings && typeof settings.number_prefix === 'string' && typeof settings.header_line1 === 'string'
    && typeof settings.header_line2 === 'string' ? settings : null;
}

/** File-name part from the short name: lower case, accents removed, any other run « - ». */
export function receiptSlug(shortName) {
  return String(shortName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const LOGO_FORMATS = Object.freeze({ 'image/png': 'PNG', 'image/jpeg': 'JPEG' });

/** The logo's size in the PDF: inside the box, proportions kept, rounded to 0.1 mm. */
export function logoBox(width, height, boxWidth = 31, boxHeight = 16.9) {
  const w = Number(width); const h = Number(height);
  if (!(w > 0) || !(h > 0)) return { width: boxWidth, height: boxHeight };
  const scale = Math.min(boxWidth / w, boxHeight / h);
  const round = (v) => Math.round(v * 10) / 10;
  return { width: Math.min(boxWidth, round(w * scale)), height: Math.min(boxHeight, round(h * scale)) };
}

/**
 * The centre's parts of a receipt, from a loaded identity and the receipt settings, or null when
 * either is missing (nothing is then printed or sent: invariant 6).
 */
export function receiptBranding(identity, settings) {
  const id = loadedIdentity(identity);
  const st = usableSettings(settings);
  if (!id || !st) return null;
  const name = text(id.name);
  const shortName = text(id.short_name);
  const tagline = text(id.tagline);
  const city = text(id.city);
  const logo = id.logo && typeof id.logo.sha256 === 'string' && /^[0-9a-f]{64}$/.test(id.logo.sha256) && LOGO_FORMATS[id.logo.mime]
    ? { url: `/api/branding/logo/${id.logo.sha256}`, sha256: id.logo.sha256, format: LOGO_FORMATS[id.logo.mime],
      ...logoBox(id.logo.width, id.logo.height) }
    : null;
  const headerLines = [text(st.header_line1), text(st.header_line2)].filter(Boolean);
  const comma = tagline.indexOf(',');
  return Object.freeze({
    name, shortName, tagline, city, logo,
    numberPrefix: st.number_prefix,
    pdfTitle: shortName.toUpperCase(),
    logoAlt: shortName,
    headerLines,
    pdfHeaderLine: headerLines.join(' · '),
    pdfTagline: tagline.toUpperCase(),
    // On the page the tagline is split at its first comma, the comma and the space after it dropped.
    pageTagline: tagline ? (comma >= 0 ? [tagline.slice(0, comma).trim(), tagline.slice(comma + 1).trim()].filter(Boolean) : [tagline]) : [],
    footer: tagline ? `${name} · ${tagline}` : name,
    emailTitle: name,
    emailClosing: city ? `${name} — ${city}` : name,
    slug: receiptSlug(shortName),
  });
}

/** `recu-<slug>-<number>.pdf` (the date without a number); `recu-<number>.pdf` without a slug. */
export function receiptFileName(branding, receipt) {
  const id = String(receipt?.receipt_number || receipt?.date || '');
  return branding?.slug ? `recu-${branding.slug}-${id}.pdf` : `recu-${id}.pdf`;
}

/** `recus-<slug>-<date>.pdf`; `recus-<date>.pdf` without a slug. */
export function bulkFileName(branding, isoDate) {
  return branding?.slug ? `recus-${branding.slug}-${isoDate}.pdf` : `recus-${isoDate}.pdf`;
}

// ── What the PDF's built-in font prints (D10 = A) ───────────────────────────────
// The Windows Latin-1 set the standard Helvetica encodes: printable ASCII, Latin-1 and the
// Windows-1252 additions. Migration 148's finance_security.receipt_line_ok() checks the same set.
const PRINTABLE = /^[\u0020-\u007E\u00A0-\u00FF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]*$/;
export const RECEIPT_LINE_MAX = 80;

/** Whether the PDF's font can print `value` (an empty text is printable). */
export function pdfPrintable(value) {
  return PRINTABLE.test(String(value ?? ''));
}

// ── Text that does not fit (invariant 12) ───────────────────────────────────────

/**
 * Fits `value` in `maxWidth` mm: same size when it fits; smaller by 0.25 pt steps down to
 * `floor`; then cut with « … ». `measure(text, size)` gives a text's width in mm at a size.
 * → { text, size }.
 */
export function fitText(value, { maxWidth, size, floor, measure }) {
  const full = String(value ?? '');
  if (!full || measure(full, size) <= maxWidth) return { text: full, size };
  let current = size;
  while (current - 0.25 >= floor && measure(full, current) > maxWidth) current -= 0.25;
  if (measure(full, current) <= maxWidth) return { text: full, size: current };
  let cut = full;
  while (cut.length > 0 && measure(`${cut.trimEnd()}…`, current) > maxWidth) cut = cut.slice(0, -1);
  return { text: cut.trimEnd() ? `${cut.trimEnd()}…` : '', size: current };
}

// ── The e-mail (moved verbatim from sendReceiptEmail/index.ts) ─────────────────

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const emailMoney = (value) => Number(value || 0).toLocaleString('fr-MA', { maximumFractionDigits: 2 });

/** The fallback sender when the deployment's sending address is missing (as src/lib/email.js). */
export const RECEIPT_FALLBACK_SENDER = 'Espace en ligne <onboarding@resend.dev>';

/**
 * The receipt e-mail's subject and HTML. `labels` are the function's own catalogue helpers
 * (programmeName, serviceLine) and the receipt's school year.
 */
export function receiptEmail(receipt, branding, { programmeName, serviceLine, schoolYear: schoolYearValue }) {
  if (!branding) throw new Error('Receipt branding is not loaded');
  const W = RECEIPT_WORDING.email; const C = RECEIPT_WORDING.common;
  const session = escapeHtml(programmeName(receipt.session_type) || W.legacySession); const service = escapeHtml(serviceLine(receipt.service_description) || W.legacyService);
  const schoolYear = schoolYearValue ? escapeHtml(schoolYearValue) : '';
  const discount = Number(receipt.discount_amount_snapshot || 0); const balance = Number(receipt.balance_after_snapshot || 0);
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#1a1a2e"><div style="height:5px;background:linear-gradient(90deg,#1E4D8B 72%,#B91C2E 72%)"></div><div style="background:#1E4D8B;padding:24px 32px;color:white"><h1 style="margin:0;font-size:20px">${escapeHtml(branding.emailTitle)}</h1><p>${W.heading}</p></div><div style="border:1px solid #e5e7eb;padding:28px 32px"><p>${W.greeting} <strong>${escapeHtml(receipt.nom_prenom)}</strong>,</p><p>${W.intro}</p><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><td>${W.number}</td><td><strong>${escapeHtml(receipt.receipt_number)}</strong></td></tr><tr><td>${W.date}</td><td>${escapeHtml(receipt.date)}</td></tr><tr><td>${C.session}</td><td>${session}</td></tr>${schoolYear ? `<tr><td>${C.schoolYear}</td><td>${schoolYear}</td></tr>` : ''}<tr><td>${C.service}</td><td>${service}</td></tr>${receipt.niveau ? `<tr><td>${C.level}</td><td>${escapeHtml(receipt.niveau)}</td></tr>` : ''}<tr><td>${W.gross}</td><td>${emailMoney(receipt.gross_amount_snapshot)} MAD</td></tr>${discount > 0 ? `<tr><td>${C.discount}</td><td>${W.discountSign}${emailMoney(discount)} MAD</td></tr>` : ''}<tr><td>${C.net}</td><td><strong>${emailMoney(receipt.net_amount_snapshot)} MAD</strong></td></tr><tr><td>${W.paidBefore}</td><td>${emailMoney(receipt.paid_before_snapshot)} MAD</td></tr><tr><td>${C.paidToday}</td><td style="color:#1E4D8B"><strong>${emailMoney(receipt.montant_paye)} MAD</strong></td></tr><tr><td>${C.balance}</td><td style="color:${balance > 0 ? '#B91C2E' : '#166534'}"><strong>${emailMoney(balance)} MAD</strong></td></tr><tr><td>${W.method}</td><td>${escapeHtml(receipt.mode_paiement)}</td></tr></table><p style="border-top:1px solid #eee;padding-top:16px;color:#777">${escapeHtml(branding.emailClosing)}</p></div></div>`;
  return { subject: `${W.subjectPrefix}${String(receipt.receipt_number || '').replace(/[\r\n]/g, '')}`, html };
}
