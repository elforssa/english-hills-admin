// Receipt template (plan RTP-r1, prerequisite 4): recordings of today's receipt outputs, made
// from the base commit's own code, never from a hand-made copy. The test
// (scripts/test-receipt-template.mjs, scripts/test-receipt-email-function.mjs) runs the same
// harness against the new code with the seed identity and settings and compares.
//
//   node scripts/record-receipt-template-baseline.mjs [--ref <commit>]   (default: the base below)
//
// It extracts src/ and supabase/functions/sendReceiptEmail/ of that commit (git archive) under
// node_modules/.cache/, then records, for each synthetic shape (no personal data):
//   - the PDF (single receipt) with and without the logo: the bytes' sha256 and length with the
//     creation time and file identifier fixed (jsPDF 4.2.1 writes both into every file), the
//     drawing calls, and the file name given to save();
//   - a bulk PDF of three receipts and its file name (the receipts list's code path);
//   - the receipt page's markup (React server rendering, effects not run, the four state values
//     injected in the page's own order);
//   - the e-mail: the base function's index.ts run on Node 22 (type stripping) with recorders for
//     Deno.env, Deno.serve, the REST calls and the provider package: subject, HTML, recipients,
//     sender and idempotency key. Node is not Deno: toLocaleString('fr-MA') may differ between
//     them (review note 3); the Production proof of the e-mail is step R6.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire, register } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const BASE_REF = 'b1028afadb564490869beb3a0300a02d3d169519';
export const FIXTURE = join(ROOT, 'scripts/fixtures/receipt-template-baseline.json');
// jsPDF writes the creation date with the machine's UTC offset. The recordings were made at +01
// (Africa/Casablanca on 1 January); a fixed +01 zone makes every run, CI's UTC runners included,
// write the same bytes without depending on the machine or its time-zone data.
process.env.TZ = 'Etc/GMT-1';
export const CREATION_DATE = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));
export const FILE_ID = '00000000000000000000000000000000';
export const BULK_DATE = '2026-12-18T10:00:00.000Z';
const require = createRequire(import.meta.url);
// Loaded before any browser global is installed: the node build picks its globals at load.
const { jsPDF: NodeJsPDF } = require('jspdf/dist/jspdf.node.min.js');
// The real React, reached by path so the « react » stub below does not catch it.
globalThis.__REACT_PATH = require.resolve('react');

// ── Synthetic shapes (contract, prerequisite 4) ──────────────────────────────────
const base = {
  id: '00000000-0000-4000-8000-000000000001', date: '2026-10-05', nom_prenom: 'Apprenant Synthétique',
  telephone: '+212611223344', email: 'famille.synthetique@example.test', session_type: 'Yearly',
  school_year_snapshot: '2026/2027', niveau: 'A2', service_description: 'Yearly · 2026/2027',
  gross_amount_snapshot: 6000, discount_amount_snapshot: 500, net_amount_snapshot: 5500,
  paid_before_snapshot: 1000, montant_paye: 1500.5, balance_after_snapshot: 2999.5,
  mode_paiement: 'Virement', transaction_reference: 'VIR-TEST-0042', statut_paiement: 'Acompte versé',
  receipt_number: 'EH-2026-00471', email_delivery_status: 'pending', voided_at: null, deleted_at: null, legacy: false,
};
export const SHAPES = {
  full: { ...base },
  paidInFull: { ...base, id: '00000000-0000-4000-8000-000000000002', receipt_number: 'EH-2026-00472', discount_amount_snapshot: 0,
    net_amount_snapshot: 6000, paid_before_snapshot: 0, montant_paye: 6000, balance_after_snapshot: 0, statut_paiement: 'Soldé',
    transaction_reference: null, mode_paiement: 'Espèces' },
  legacy: { ...base, id: '00000000-0000-4000-8000-000000000003', receipt_number: 'EH-2026-00473', session_type: null,
    service_description: null, school_year_snapshot: null, niveau: null, legacy: true, discount_amount_snapshot: 0,
    net_amount_snapshot: 1200, gross_amount_snapshot: 1200, paid_before_snapshot: 0, montant_paye: 1200, balance_after_snapshot: 0,
    statut_paiement: 'Soldé', transaction_reference: null, mode_paiement: 'Espèces' },
  // The family projection: is_legacy, no contact snapshot (plan PRF-r2 D1).
  family: { id: '00000000-0000-4000-8000-000000000004', receipt_number: 'EH-2026-00474', date: '2026-10-06',
    nom_prenom: 'Apprenant Synthétique', session_type: null, school_year_snapshot: null, niveau: null, service_description: null,
    is_legacy: true, gross_amount_snapshot: 800, discount_amount_snapshot: 0, net_amount_snapshot: 800, paid_before_snapshot: 0,
    montant_paye: 800, balance_after_snapshot: 0, statut_paiement: 'Soldé', mode_paiement: 'Espèces', voided_at: null },
  voided: { ...base, id: '00000000-0000-4000-8000-000000000005', receipt_number: 'EH-2026-00475', voided_at: '2026-10-07T09:00:00Z' },
  sixDigits: { ...base, id: '00000000-0000-4000-8000-000000000006', receipt_number: 'EH-2027-123456', date: '2027-01-04' },
  historical: { ...base, id: '00000000-0000-4000-8000-000000000007', receipt_number: 'EH-HIST-2026-0007', date: '2026-03-02',
    session_type: 'Adults', service_description: 'Adults · 2025/2026', school_year_snapshot: '2025/2026' },
  long: { ...base, id: '00000000-0000-4000-8000-000000000008', receipt_number: 'EH-2026-00476',
    nom_prenom: 'Apprenante Synthétique Avec Un Nom De Famille Composé Très Long Pour Tester Le Retour À La Ligne',
    email: 'une.adresse.electronique.particulierement.longue.pour.le.test@example.test', session_type: 'Other',
    service_description: 'Autre · Préparation intensive à un examen international avec un intitulé volontairement long pour vérifier le retour à la ligne · 2026/2027',
    transaction_reference: 'REFERENCE-DE-TRANSACTION-SYNTHETIQUE-TRES-LONGUE-0000000000000000000042' },
};
export const BULK = ['full', 'voided', 'historical'];
// The e-mail: the first four shapes, each as it is and without a school year, level and discount.
// The family projection is not a receipts row; its e-mail shape is the receipts row of a legacy
// receipt without a programme, with an address (the function only sends to an address).
export const EMAIL_SHAPES = Object.fromEntries(['full', 'paidInFull', 'legacy', 'family'].flatMap((key) => {
  const row = key === 'family' ? { ...SHAPES.legacy, ...SHAPES.family, email: 'famille.synthetique@example.test', email_delivery_status: 'pending', deleted_at: null } : SHAPES[key];
  const bare = { ...row, school_year_snapshot: null, niveau: null, discount_amount_snapshot: 0 };
  return [[key, row], [`${key}Bare`, bare]];
}));
export const FUNCTION_ENV = Object.freeze({ SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
  FUNCTION_AUTH_TOKEN: 'function-secret-test', RESEND_API_KEY: 're_test_key', RESEND_FROM_ADDRESS: 'Reçus <recus@example.test>' });

// ── Base tree ─────────────────────────────────────────────────────────────────────
export function extractTree(ref) {
  const sha = execFileSync('git', ['rev-parse', `${ref}^{commit}`], { cwd: ROOT, encoding: 'utf8' }).trim();
  const dir = join(ROOT, 'node_modules/.cache/receipt-template-baseline', sha);
  if (!existsSync(join(dir, 'src/lib/receiptPdf.js'))) {
    mkdirSync(dir, { recursive: true });
    const tar = execFileSync('git', ['archive', sha, 'src', 'supabase/functions/sendReceiptEmail', 'public/eh-logo.png'], { cwd: ROOT, maxBuffer: 1 << 28 });
    execFileSync('tar', ['-x', '-C', dir], { input: tar });
  }
  return { sha, dir };
}

// The seed logo: a copy of the old public/eh-logo.png kept as a test fixture (plan RTP-r1 D8).
export const logoBytes = () => readFileSync(join(ROOT, 'scripts/fixtures/eh-logo.png'));
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// The seed lists every bundled screen reads through its lists provider (plan EDL-r2).
export const SEED_LISTS = (await import('../src/lib/lists/centreLists.mjs')).listsFromAnswer(JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/english-hills-lists.json'), 'utf8')));
globalThis.__centreLists = SEED_LISTS;

// ── Bundling with stubs ────────────────────────────────────────────────────────
const STUBS = {
  sonner: 'export const toast = { error: (...a) => (globalThis.__toasts ||= []).push(["error", ...a]), success: (...a) => (globalThis.__toasts ||= []).push(["success", ...a]) };',
  jspdf: 'const P = require("jspdf/dist/jspdf.node.min.js"); export default globalThis.__RecordingPDF || P.jsPDF;',
  'next/navigation': 'export const useParams = () => ({ id: "00000000-0000-4000-8000-000000000001" }); export const useRouter = () => ({ push() {}, replace() {} });',
  'next/image': 'const { createElement } = require(globalThis.__REACT_PATH); export default function Image({ priority, ...props }) { return createElement("img", { ...props, "data-next-image": "" }); }',
  'next/link': 'const { createElement } = require(globalThis.__REACT_PATH); export default function Link({ href, children, ...props }) { return createElement("a", { href, ...props }, children); }',
  '@/components/ContextLink': 'const { createElement } = require(globalThis.__REACT_PATH); export default function ContextLink({ href, children, ...props }) { return createElement("a", { href, ...props }, children); }',
  // Every icon as an <svg data-icon=…>, by name (the names come from the package itself).
  'lucide-react': `const { createElement } = require(globalThis.__REACT_PATH); const icon = (name) => () => createElement('svg', { 'data-icon': name });\n${Object.keys(await import('lucide-react')).filter((n) => /^[A-Z][A-Za-z0-9]*$/.test(n)).map((n) => `export const ${n} = icon('${n}');`).join('\n')}`,
  '@/lib/supabase': 'export const getBrowserClient = () => globalThis.__supabase;',
  '@/context/AuthContext': 'export const useAuth = () => ({ role: globalThis.__role || "director" });',
  '@/lib/query-client': 'export const queryClientInstance = { invalidateQueries() {} };',
  '@/lib/cacheInvalidation.mjs': 'export const invalidateAfterFinance = () => {};',
  '@/lib/centre/CentreProvider': 'export const useCentre = () => globalThis.__centre; export const useSetCentre = () => () => {};',
  // The centre's lists (plan EDL-r2): the seed lists, set below (scripts/fixtures/english-hills-lists.json).
  '@/lib/lists/CentreListsProvider': 'export const useCentreLists = () => globalThis.__centreLists; export const useRefreshCentreLists = () => () => {};',
  '@tanstack/react-query': 'export const useQuery = (options) => (globalThis.__useQuery ? globalThis.__useQuery(options) : { data: undefined, isLoading: true }); export const useQueryClient = () => ({ invalidateQueries() {}, setQueryData() {} });',
  // Effects never run in server rendering; useState takes the page's state values in its own order.
  react: 'const R = require(globalThis.__REACT_PATH); module.exports = { ...R, useEffect() {}, useLayoutEffect() {}, useState(init) { const q = globalThis.__stateQueue; return [q && q.length ? q.shift() : (typeof init === "function" ? init() : init), () => {}]; } };',
};
function stubPlugin() {
  const filter = new RegExp(`^(${Object.keys(STUBS).map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')})$`);
  return { name: 'receipt-template-stubs', setup(b) {
    b.onResolve({ filter }, (args) => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js', resolveDir: ROOT }));
  } };
}
/** Bundles an entry file of the tree at `dir` (alias @ → dir/src) and returns its exports, freshly evaluated. */
export async function loadBundle(dir, entry) {
  const out = await build({ entryPoints: [join(dir, entry)], bundle: true, write: false, format: 'cjs', platform: 'node',
    packages: 'external', jsx: 'automatic', loader: { '.js': 'jsx' }, alias: { '@': join(dir, 'src') }, plugins: [stubPlugin()], logLevel: 'silent' });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}

// ── PDF recording ──────────────────────────────────────────────────────────────
const round = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const LOGGED = ['text', 'addImage', 'rect', 'line', 'roundedRect', 'addPage', 'setPage', 'setFont', 'setFontSize', 'setTextColor', 'setFillColor', 'setDrawColor', 'setLineWidth'];
/** Installs globalThis.__RecordingPDF: jsPDF with a fixed creation time and file id, a call log and a recorded save(). */
export function installRecordingPDF() {
  const jsPDF = NodeJsPDF;
  const saved = [];
  globalThis.__RecordingPDF = function RecordingPDF(options) {
    const doc = new jsPDF(options);
    doc.setCreationDate(CREATION_DATE); doc.setFileId(FILE_ID);
    doc.__calls = [];
    for (const name of LOGGED) {
      const original = doc[name].bind(doc);
      doc[name] = (...args) => { doc.__calls.push([name, ...args.map((a) => (name === 'addImage' && typeof a === 'string' && a.startsWith('data:') ? `<${sha256(a)}>` : Array.isArray(a) ? a.map(round) : round(a)))]); return original(...args); };
    }
    doc.save = (fileName) => { saved.push({ fileName, ...pdfDigest(doc) }); };
    return doc;
  };
  return saved;
}
export function pdfDigest(doc) {
  const bytes = Buffer.from(doc.output(), 'latin1');
  return { sha256: sha256(bytes), length: bytes.length, calls: doc.__calls };
}
/** fetch and FileReader as a browser has them, serving the logo from `logoPaths` (404 otherwise). */
export function installBrowserGlobals({ logoPaths = [] } = {}) {
  const logo = logoBytes();
  globalThis.__fetches = [];
  globalThis.fetch = async (url) => {
    globalThis.__fetches.push(String(url));
    return logoPaths.includes(String(url)) ? new Response(logo, { headers: { 'content-type': 'image/png' } }) : new Response('not found', { status: 404 });
  };
  globalThis.FileReader = class { readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onload?.(); }, (e) => this.onerror?.(e)); } };
  globalThis.window = { open: () => null, addEventListener() {} };
  globalThis.__toasts = [];
}

async function recordBasePdfs(dir) {
  const out = {};
  for (const withLogo of [true, false]) {
    for (const [key, receipt] of Object.entries(SHAPES)) {
      installBrowserGlobals({ logoPaths: withLogo ? ['/eh-logo.png'] : [] });
      const saved = installRecordingPDF();
      const lib = await loadBundle(dir, 'src/lib/receiptPdf.js');
      await lib.downloadReceiptPDF(receipt);
      assert.equal(saved.length, 1);
      (out[key] ||= {})[withLogo ? 'withLogo' : 'withoutLogo'] = saved[0];
    }
  }
  return out;
}

/** The receipts list's bulk path, driven through the page's own downloadSelected (base). */
async function recordBaseBulk(dir) {
  const out = {};
  for (const withLogo of [true, false]) {
    installBrowserGlobals({ logoPaths: withLogo ? ['/eh-logo.png'] : [] });
    const saved = installRecordingPDF();
    const lib = await loadBundle(dir, 'src/lib/receiptPdf.js');
    // The page's own loop, as written at the base (receipts/page.jsx, downloadSelected).
    const page = readFileSync(join(dir, 'src/app/(admin)/receipts/page.jsx'), 'utf8');
    assert.match(page, /rows\.forEach\(\(receipt, index\) => \{ if \(index\) doc\.addPage\(RECEIPT_PAPER_FORMAT, 'portrait'\); buildReceiptPDF\(doc, receipt, \{ logoData \}\); \}\);/);
    assert.match(page, /doc\.save\(`recus-english-hills-\$\{new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\}\.pdf`\);/);
    const jsPDF = await lib.loadJsPDF(); const logoData = await lib.loadReceiptLogo();
    const doc = new jsPDF({ unit: 'mm', format: 'a5' });
    BULK.map((k) => SHAPES[k]).forEach((receipt, index) => { if (index) doc.addPage('a5', 'portrait'); lib.buildReceiptPDF(doc, receipt, { logoData }); });
    doc.save(`recus-english-hills-${BULK_DATE.slice(0, 10)}.pdf`);
    out[withLogo ? 'withLogo' : 'withoutLogo'] = saved[0];
  }
  return out;
}

// ── Page markup ────────────────────────────────────────────────────────────────
export async function renderPage(dir, receipt, { centre, settingsQuery, role = 'director' } = {}) {
  const { renderToStaticMarkup } = require('react-dom/server');
  const React = require('react');
  const mod = await loadBundle(dir, 'src/app/(admin)/receipts/[id]/print/page.jsx');
  globalThis.__role = role; globalThis.__centre = centre; globalThis.__useQuery = settingsQuery ? () => settingsQuery : undefined;
  // The page's state, in its order: receipt, loadError, retryingEmail, discountReason.
  globalThis.__stateQueue = [receipt, '', false, ''];
  const html = renderToStaticMarkup(React.createElement(mod.default));
  globalThis.__stateQueue = null;
  return html;
}

// ── E-mail: the function run with recorders ──────────────────────────────────────
let hooked = false;
function hookProvider() {
  if (hooked) return; hooked = true;
  const provider = 'export class Resend { constructor(key) { this.key = key; } get emails() { return { send: (message, options) => globalThis.__resendSend(message, options, this.key) }; } }';
  const hooks = `export async function resolve(specifier, context, next) {
    if (specifier === 'npm:resend@4.0.0') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(provider)}), shortCircuit: true };
    return next(specifier, context);
  }`;
  register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);
}
let loads = 0;
// Node refuses to strip types under node_modules: a base tree's function is run from a copy.
const copies = new Map();
function outsideNodeModules(dir) {
  if (!dir.includes('/node_modules/')) return dir;
  if (!copies.has(dir)) { const copy = mkdtempSync(join(tmpdir(), 'receipt-fn-')); cpSync(dir, copy, { recursive: true }); copies.set(dir, copy); }
  return copies.get(dir);
}
/**
 * Runs the function folder's index.ts for one receipt. `rest(url, init)` answers the REST calls
 * other than the receipt lookup and status update (the new function's two reads); `env` is
 * Deno.env. → { status, body, sent: [{ message, options, key }], patches: [body], rest: [url] }
 */
export async function runFunction(functionDir, receipt, { env = FUNCTION_ENV, rest = null, provider = null } = {}) {
  hookProvider();
  functionDir = outsideNodeModules(functionDir);
  const record = { sent: [], patches: [], rest: [] };
  globalThis.__resendSend = async (message, options, key) => {
    record.sent.push({ message, options, key });
    return provider ? provider(message) : { data: { id: 'provider-message-1' }, error: null };
  };
  let handler = null;
  globalThis.Deno = { env: { get: (name) => env[name] }, serve: (h) => { handler = h; } };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); record.rest.push(`${init.method || 'GET'} ${u.replace(env.SUPABASE_URL, '')}`);
    if (u.startsWith(`${env.SUPABASE_URL}/rest/v1/receipts?`) && (init.method || 'GET') === 'GET') return Response.json([receipt]);
    if (u.startsWith(`${env.SUPABASE_URL}/rest/v1/receipts?`) && init.method === 'PATCH') { record.patches.push(JSON.parse(init.body)); return Response.json([{ id: receipt.id }]); }
    if (rest) return rest(u, init);
    return new Response('unexpected', { status: 500 });
  };
  await import(`${pathToFileURL(join(functionDir, 'index.ts')).href}?load=${loads += 1}`);
  assert.equal(typeof handler, 'function', 'the function registers a handler with Deno.serve');
  const response = await handler(new Request('http://function.test/', { method: 'POST',
    headers: { Authorization: `Bearer ${env.FUNCTION_AUTH_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ record: { id: receipt.id } }) }));
  record.status = response.status; record.body = await response.json();
  return record;
}
/** The parts of a send the invariants compare. */
export const sendShape = (record) => record.sent.map(({ message, options }) => ({ from: message.from, to: message.to, subject: message.subject, html: message.html, idempotencyKey: options?.idempotencyKey }));

async function recordBaseEmails(dir) {
  const fnDir = join(dir, 'supabase/functions/sendReceiptEmail');
  const out = {};
  for (const [key, receipt] of Object.entries(EMAIL_SHAPES)) {
    const record = await runFunction(fnDir, receipt);
    assert.equal(record.status, 200, `${key}: sent`);
    out[key] = { sends: sendShape(record), patches: record.patches };
  }
  const fallback = await runFunction(fnDir, EMAIL_SHAPES.full, { env: { ...FUNCTION_ENV, RESEND_FROM_ADDRESS: undefined } });
  out.fullFallbackSender = { sends: sendShape(fallback), patches: fallback.patches };
  return out;
}

// ── Main ──────────────────────────────────────────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const refIndex = process.argv.indexOf('--ref');
  const { sha, dir } = extractTree(refIndex > 0 ? process.argv[refIndex + 1] : BASE_REF);
  const pdf = await recordBasePdfs(dir);
  const bulk = await recordBaseBulk(dir);
  const page = {};
  for (const [key, receipt] of Object.entries(SHAPES)) page[key] = await renderPage(dir, receipt);
  const email = await recordBaseEmails(dir);
  const fixture = {
    source: `recorded from ${sha} by scripts/record-receipt-template-baseline.mjs (jsPDF ${require('jspdf/package.json').version}, Node ${process.version})`,
    creationDate: CREATION_DATE.toISOString(), fileId: FILE_ID, logoSha256: sha256(logoBytes()),
    pdf, bulk, page, email,
  };
  writeFileSync(FIXTURE, `${JSON.stringify(fixture, null, 1)}\n`);
  console.log(`wrote ${FIXTURE} from ${sha}: ${Object.keys(pdf).length} PDF shapes × 2, bulk × 2, ${Object.keys(page).length} pages, ${Object.keys(email).length} e-mails`);
}
