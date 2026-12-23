import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import jsPDFPackage from 'jspdf';
import { buildReceiptPDF } from '../src/lib/receiptPdf.js';
import { receiptBranding } from '../src/lib/receiptTemplate.mjs';
import { listsFromAnswer } from '../src/lib/lists/centreLists.mjs';
// The seed lists (plan EDL-r2): the programme name on the receipt comes from the centre's lists.
const LISTS = listsFromAnswer(JSON.parse((await import('node:fs')).readFileSync(new URL('./fixtures/english-hills-lists.json', import.meta.url), 'utf8')));

const { jsPDF } = jsPDFPackage;
const root = resolve(import.meta.dirname, '..');
const outputDir = resolve(root, 'output/pdf');
await mkdir(outputDir, { recursive: true });
const logo = await readFile(resolve(root, 'scripts/fixtures/eh-logo.png'));
const logoData = `data:image/png;base64,${logo.toString('base64')}`;
// The seed identity and the starting receipt settings (plan RTP-r1: buildReceiptPDF takes the branding).
const seedIdentity = JSON.parse(await readFile(new URL('./fixtures/centre-identity-seed.json', import.meta.url), 'utf8'));
const seedLogoSha = (await import('node:crypto')).createHash('sha256').update(logo).digest('hex');
const branding = receiptBranding({ available: true, status: 'loaded', ...seedIdentity, logo: { sha256: seedLogoSha, mime: 'image/png', width: 677, height: 369, has_alpha: true } },
  { number_prefix: 'EH', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca' });
const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });

const receipt = {
  receipt_number: 'EH-TEST-2026-0001',
  date: '2026-09-15',
  nom_prenom: 'Aya El Mansouri-Benabdeljalil - Vérification de nom très long',
  telephone: '06 12 34 56 78',
  email: 'famille.test+recu-long@example.test',
  session_type: 'Yearly',
  school_year_snapshot: '2026/2027',
  niveau: 'Upper-Intermediate B2',
  service_description: 'Yearly · 2026/2027',
  gross_amount_snapshot: 4321.55,
  discount_amount_snapshot: 321.45,
  net_amount_snapshot: 4000.10,
  paid_before_snapshot: 1234.55,
  montant_paye: 1000.25,
  balance_after_snapshot: 1765.30,
  mode_paiement: 'Virement',
  transaction_reference: 'VIR-TEST-REFERENCE-TRES-LONGUE-2026-09-15-0000000001',
  payment_note: 'Note synthétique longue pour vérifier les accents, le retour à la ligne, les limites de page et la lisibilité. Aucun renseignement réel n’est utilisé. '.repeat(8),
  voided_at: '2026-09-15T12:00:00Z',
  void_reason: 'Annulation synthétique pour contrôler la conservation des montants historiques et la visibilité de la mention ANNULÉ.',
  statut_paiement: 'Acompte versé',
};
buildReceiptPDF(doc, receipt, { logoData, branding, lists: LISTS });
assert.equal(doc.getNumberOfPages(), 1, 'Even long internal notes and cancellation reasons must never add a client page');

const outputPath = resolve(outputDir, 'receipt-a5-synthetic-qa.pdf');
doc.save(outputPath);
console.log(outputPath);
