'use client';

import { toast } from 'sonner';
import { money, receiptAmounts, receiptNumberLabel, receiptStatus } from './receiptFinance.js';
import { RECEIPT_PAPER_FORMAT, receiptPhone, receiptSchoolYear, receiptServiceDescription } from './receiptPresentation.js';
import { listsRefusal, programmeName } from './lists/centreLists.mjs';
import { retryingImport } from './retryingImport.mjs';
import { RECEIPT_WORDING, bulkFileName, fitText, receiptFileName } from './receiptTemplate.mjs';
import { IDENTITY_UNAVAILABLE_MESSAGE } from './centre/documents.mjs';
import { brandingFrom, receiptRefusal } from './receiptSettings.mjs';

const BLUE = [30, 77, 139];
const RED = [185, 28, 46];
const INK = [28, 36, 50];
const MUTED = [100, 116, 139];

// jsPDF (with html2canvas/canvg) is about 100 kB gzipped. Load it when a PDF is
// generated instead of with every page that offers a receipt download. A chunk that still
// fails after the retries is reported in French, never with webpack's message or chunk URL.
export const RECEIPT_PDF_ERROR = 'Impossible de préparer le PDF. Vérifiez la connexion et réessayez.';
const jsPDFModule = retryingImport(() => import('jspdf'));
export async function loadJsPDF() {
  try {
    return (await jsPDFModule.load()).default;
  } catch (cause) {
    throw new Error(RECEIPT_PDF_ERROR, { cause });
  }
}
// One toast however many clicks failed: sonner replaces a toast that has the same id. A refusal
// because the centre's identity or the receipt settings are not loaded shows its own French
// message (plan RTP-r1, invariant 6); every other failure the one PDF message.
const REFUSALS = new Set();
export const showReceiptPdfError = (error) => toast.error(REFUSALS.has(error?.message) ? error.message : RECEIPT_PDF_ERROR, { id: 'receipt-pdf-error' });

// The centre's logo, from the identity's own logo address, kept per digest for the session.
const logoPromises = new Map();
export async function loadReceiptLogo(branding) {
  const logo = branding?.logo;
  if (!logo) return null;
  if (!logoPromises.has(logo.sha256)) {
    logoPromises.set(logo.sha256, fetch(logo.url).then(async (response) => {
      if (!response.ok) throw new Error('Logo unavailable');
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }).catch(() => null));
  }
  return logoPromises.get(logo.sha256);
}

// Width of a text in mm at a size, in the current font (no drawing, nothing recorded).
const measurer = (doc) => (value, size) => (doc.getStringUnitWidth(String(value)) * size) / doc.internal.scaleFactor;
// Sets a fitted size only when it differs from the size just set (English Hills' texts fit: no extra call).
const fitted = (doc, value, size, maxWidth, floor) => {
  const fit = fitText(value, { maxWidth, size, floor, measure: measurer(doc) });
  if (fit.size !== size) doc.setFontSize(fit.size);
  return fit.text;
};

/** Draws one receipt. `branding` is the template's receiptBranding(); without it nothing is drawn. */
/** `lists`: the centre's lists, for the programme's name (src/lib/lists/centreLists.mjs). */
export function buildReceiptPDF(doc, receipt, { logoData = null, branding = null, lists } = {}) {
  if (!branding) throw new Error(IDENTITY_UNAVAILABLE_MESSAGE);
  const W = RECEIPT_WORDING.pdf;
  const amounts = receiptAmounts(receipt);
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = width - (margin * 2);
  const firstPage = doc.getNumberOfPages();
  let y = 8;

  // Client receipts never paginate. Fit the variable detail rows into one A5.
  const details = [receipt.nom_prenom, receiptPhone(receipt), receipt.email,
    programmeName(lists, receipt.session_type), receiptSchoolYear(receipt), receipt.niveau,
    receiptServiceDescription(receipt, lists), receipt.mode_paiement, receipt.transaction_reference].filter(Boolean);
  let detailFontSize = 8.5;
  const detailHeight = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(detailFontSize);
    return details.reduce((total, value) => total + Math.max(4.8, doc.splitTextToSize(String(value), contentWidth - 39).length * detailFontSize * 0.49), 0);
  };
  while (detailHeight() > 65 && detailFontSize > 4) detailFontSize -= 0.25;
  const sectionTitle = (title) => {
    y += 1;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...BLUE);
    doc.text(title.toUpperCase(), margin, y);
    doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.25); doc.line(margin, y + 2.3, width - margin, y + 2.3);
    y += 6;
  };
  const detailRow = (label, value) => {
    if (value === null || value === undefined || String(value).trim() === '') return;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(detailFontSize);
    const lines = doc.splitTextToSize(String(value), contentWidth - 39);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED); doc.text(`${label}`, margin, y);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK); doc.text(lines, margin + 39, y);
    y += Math.max(4.8, lines.length * detailFontSize * 0.49);
  };
  const amountRow = (label, value, { emphasis = false, balance = false } = {}) => {
    if (emphasis || balance) {
      doc.setFillColor(...(balance && amounts.balance > 0 ? [255, 241, 242] : emphasis ? [239, 246, 255] : [236, 253, 245]));
      doc.roundedRect(margin, y - 4.5, contentWidth, 6, 1.2, 1.2, 'F');
    }
    doc.setFontSize(emphasis || balance ? 9.2 : 8.5);
    doc.setFont('helvetica', emphasis || balance ? 'bold' : 'normal');
    doc.setTextColor(...(balance && amounts.balance > 0 ? RED : emphasis ? BLUE : INK));
    doc.text(label, margin + 2, y);
    doc.setFont('helvetica', 'bold'); doc.text(value, width - margin - 2, y, { align: 'right' });
    y += 6.5;
  };

  doc.setFillColor(...BLUE); doc.rect(0, 0, width * 0.72, 3, 'F');
  doc.setFillColor(...RED); doc.rect(width * 0.72, 0, width * 0.28, 3, 'F');
  // A logo is drawn only from the identity's own logo (loadReceiptLogo(branding)).
  if (!branding.logo) logoData = null;
  const logoWidth = logoData ? branding.logo.width : 0;
  if (logoData) {
    try { doc.addImage(logoData, branding.logo.format, margin, y, branding.logo.width, branding.logo.height, undefined, 'FAST'); } catch { /* text fallback below */ }
  }
  // The tagline on the right of the title row, then the title (no logo) in what is left of the row.
  const taglineWidth = (value) => (doc.getStringUnitWidth(value) * 8) / doc.internal.scaleFactor;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...BLUE);
  const taglineRoom = Math.min(contentWidth / 2, contentWidth - logoWidth - 4);
  const taglineDrawn = Math.min(taglineWidth(branding.pdfTagline), taglineRoom);
  if (!logoData) doc.text(fitted(doc, branding.pdfTitle, 13, contentWidth - taglineDrawn - 4, 9), margin, y + 5);
  const headerX = logoData ? margin + logoWidth + 4 : margin;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
  if (branding.pdfHeaderLine) doc.text(fitted(doc, branding.pdfHeaderLine, 7.5, width - margin - headerX, 5.5), headerX, y + 11);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...RED);
  if (branding.pdfTagline) doc.text(fitted(doc, branding.pdfTagline, 8, taglineRoom, 5.5), width - margin, y + 5, { align: 'right' });
  y += 18;
  doc.setDrawColor(...BLUE); doc.setLineWidth(0.7); doc.line(margin, y, width - margin, y); y += 7;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...INK);
  doc.text(W.title, margin, y);
  y += 5;
  doc.setFontSize(9); doc.setTextColor(...BLUE); doc.text(receiptNumberLabel(receipt), margin, y); y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`${W.datePrefix}${receipt.date || ''}`, margin, y);
  doc.text(`${W.statusPrefix}${receiptStatus(receipt)}`, width - margin, y, { align: 'right' }); y += 4;
  sectionTitle(W.learner);
  detailRow(W.name, receipt.nom_prenom);
  detailRow(W.phone, receiptPhone(receipt));
  detailRow(W.email, receipt.email);

  sectionTitle(W.sessionSection);
  // The family projection carries is_legacy and no contact snapshot (plan PRF-r2 D1).
  const legacy = receipt.legacy || receipt.is_legacy;
  detailRow('Session', programmeName(lists, receipt.session_type) || (legacy ? W.legacySession : ''));
  detailRow('Année scolaire', receiptSchoolYear(receipt));
  detailRow('Niveau', receipt.niveau);
  detailRow('Service', receiptServiceDescription(receipt, lists) || (legacy ? W.legacyService : ''));

  sectionTitle(W.payment);
  amountRow(W.gross, `${money(amounts.gross)} MAD`);
  if (amounts.discount > 0) amountRow('Remise', `${W.discountSign}${money(amounts.discount)} MAD`);
  amountRow('Prix net', `${money(amounts.net)} MAD`);
  amountRow(W.paidBefore, `${money(amounts.paidBefore)} MAD`);
  amountRow('Montant payé aujourd’hui', `${money(amounts.payment)} MAD`, { emphasis: true });
  amountRow('Solde restant', `${money(amounts.balance)} MAD`, { balance: true });
  detailRow(W.method, receipt.mode_paiement);
  detailRow(W.reference, receipt.transaction_reference);

  y += 4;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
  doc.text(W.signature, margin, y);
  doc.text(W.stamp, width - margin, y, { align: 'right' });
  doc.setDrawColor(148, 163, 184); doc.setLineWidth(0.25);
  doc.line(margin, y + 15, margin + 48, y + 15); doc.line(width - margin - 48, y + 15, width - margin, y + 15);

  const lastPage = doc.getNumberOfPages();
  for (let page = firstPage; page <= lastPage; page += 1) {
    doc.setPage(page);
    doc.setFillColor(...BLUE); doc.rect(0, height - 10, width * 0.72, 10, 'F');
    doc.setFillColor(...RED); doc.rect(width * 0.72, height - 10, width * 0.28, 10, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(255, 255, 255);
    doc.text(fitted(doc, branding.footer, 7, width * 0.72 - margin - 2, 5), margin, height - 4);
  }
  doc.setPage(lastPage);
  return lastPage;
}

async function newReceiptDoc(branding, options = { unit: 'mm', format: RECEIPT_PAPER_FORMAT, orientation: 'portrait' }) {
  const [jsPDF, logoData] = await Promise.all([loadJsPDF(), loadReceiptLogo(branding)]);
  return { doc: new jsPDF(options), logoData };
}

export async function downloadReceiptPDF(receipt, branding, lists) {
  if (!branding) throw new Error(IDENTITY_UNAVAILABLE_MESSAGE);
  const { doc, logoData } = await newReceiptDoc(branding);
  buildReceiptPDF(doc, receipt, { logoData, branding, lists });
  doc.save(receiptFileName(branding, receipt));
}

// Open the exact A5 download in the browser's native PDF viewer. PDF viewers
// isolate their frames, so calling frame.contentWindow.print() is not portable.
export async function printReceiptPDF(receipt, branding, lists) {
  if (!branding) throw new Error(IDENTITY_UNAVAILABLE_MESSAGE);
  const preview = window.open('about:blank', '_blank');
  if (!preview) throw new Error('Autorisez l’ouverture du PDF ou utilisez le bouton PDF A5.');
  preview.opener = null;
  try {
    const { doc, logoData } = await newReceiptDoc(branding);
    buildReceiptPDF(doc, receipt, { logoData, branding, lists });
    const url = URL.createObjectURL(doc.output('blob'));
    preview.location.replace(url);
    window.addEventListener('pagehide', () => URL.revokeObjectURL(url), { once: true });
  } catch (error) {
    preview.close();
    throw error;
  }
}

/** Several receipts in one file, one A5 page each (the receipts list's selection). */
export async function downloadReceiptsPDF(rows, branding, isoDate = new Date().toISOString().slice(0, 10), lists) {
  if (!branding) throw new Error(IDENTITY_UNAVAILABLE_MESSAGE);
  const { doc, logoData } = await newReceiptDoc(branding, { unit: 'mm', format: RECEIPT_PAPER_FORMAT });
  rows.forEach((receipt, index) => { if (index) doc.addPage(RECEIPT_PAPER_FORMAT, 'portrait'); buildReceiptPDF(doc, receipt, { logoData, branding, lists }); });
  doc.save(bulkFileName(branding, isoDate));
}

/**
 * The PDF actions of a page, bound to the centre's identity (useCentre()) and the receipt
 * settings' query: while either is loading or unreadable they build nothing and reject with the
 * French message, before any window is opened (invariant 6; showReceiptPdfError shows it). The
 * centre's lists (`lists`, for the programme's name) are a third condition (plan EDL-r2, invariant 11).
 */
export function receiptPdfActions(identity, settingsQuery, lists) {
  const refusal = receiptRefusal(identity, settingsQuery) || listsRefusal(lists);
  const branding = refusal ? null : brandingFrom(identity, settingsQuery);
  const refuse = () => { const message = refusal || IDENTITY_UNAVAILABLE_MESSAGE; REFUSALS.add(message); return Promise.reject(new Error(message)); };
  return {
    refusal,
    branding,
    downloadReceiptPDF: (receipt) => (branding ? downloadReceiptPDF(receipt, branding, lists) : refuse()),
    printReceiptPDF: (receipt) => (branding ? printReceiptPDF(receipt, branding, lists) : refuse()),
    downloadReceiptsPDF: (rows) => (branding ? downloadReceiptsPDF(rows, branding, undefined, lists) : refuse()),
  };
}
