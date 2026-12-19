// Identity ratchet (plan BRC-r3 « Test strategy », turned on by BRC-r4 PR 2; extended by RTP-r1).
// Fails when the centre's name, its domain, an address fragment, its tagline, its phone, the logo
// file name or a typed receipt number prefix (« EH- » and a year) appears in application code under
// src/ or in the Supabase functions under supabase/functions/, outside an explicit allow-list:
//   - the help guide's example « (de la forme EH-2026-…) », which stays English Hills' (D8 of 3(b));
//   - the CRM constant and the CRM runbook link (group L: English Hills only);
//   - the internal names of group M (storage key, placeholder origins, import namespace).
// The middleware matcher's exemption of public/eh-logo.png left with the file (plan RTP-r1 D8).
// Each allowed line is pinned by file and exact count, so the list cannot widen silently.
// Comments are not scanned: they show nothing to anyone.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const MARKERS = [
  /english[\s_-]?hills/i, /englishhills/i, // name, domain, social handles
  /almaz/i, /hills business center/i, /b[âa]timent b\b/i, /bureau 6\b/i, // address fragments
  /learn today/i, /lead tomorrow/i, // tagline
  /64[\s.-]?23[\s.-]?90[\s.-]?91/, /664239091/, // public phone
  /eh-logo/i, // logo file
  /\bEH-(?:\d{4}|[A-Z])/, // a typed receipt number prefix and its year or a letter block (plan RTP-r1: the prefix is a setting)
  /(['"`])EH\1/, // a string holding only English Hills' prefix, e.g. a fallback « || 'EH' » (review note 2 of RTP-r1 PR 1)
];

// file → { pattern of the allowed line: exact number of such lines }
export const ALLOW = {
  'src/app/(admin)/helpdesk/GuideContent.jsx': { '(de la forme EH-2026-…)': 1 },
  'src/lib/crm/lifecycle/adapter.mjs': { "lead_event_source: 'English Hills CRM'": 2 },
  'src/components/crm/LeadIntakePanel.jsx': { 'github.com/elforssa/english-hills-admin/blob/main/docs/crm-operations-runbook.md': 1 },
  'src/lib/studentImport.mjs': { "IMPORT_NAMESPACE = 'english-hills/student-import/v1'": 1 },
  'src/lib/navigation.mjs': { "ORIGIN = 'https://english-hills.local'": 1 },
  'src/lib/roleAccess.mjs': { "'https://english-hills.local'": 2 },
  'src/lib/receiptDraftKey.mjs': { "'english-hills:pending-payment'": 1 },
};

const CODE = /\.(m?js|jsx|ts|tsx|css|json|html)$/;
function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (CODE.test(name)) yield path;
  }
}

/** The file's text with comments blanked (line count kept), strings and JSX text untouched. */
export function withoutComments(text) {
  let out = ''; let i = 0; let quote = null;
  while (i < text.length) {
    const c = text[i]; const n = text[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i += 1; continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i += 1; continue; }
    if (c === '/' && n === '/' && !/[:\\]$/.test(out) && !/https?:$/.test(out)) {
      while (i < text.length && text[i] !== '\n') i += 1; continue;
    }
    if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2); const chunk = text.slice(i, end < 0 ? text.length : end + 2);
      out += chunk.replace(/[^\n]/g, ' '); i += chunk.length; continue;
    }
    out += c; i += 1;
  }
  return out;
}

export const ROOTS = ['src', 'supabase/functions'];
export function scan(srcRoots = ROOTS.map(dir => join(root, dir))) {
  const hits = [];
  for (const path of [].concat(srcRoots).flatMap(dir => [...walk(dir)])) {
    const file = relative(root, path);
    const lines = withoutComments(readFileSync(path, 'utf8')).split('\n');
    lines.forEach((line, index) => { if (MARKERS.some(m => m.test(line))) hits.push({ file, line: index + 1, text: line.trim() }); });
  }
  return hits;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // The comment stripper keeps strings and URLs.
  { const kept = withoutComments("const a = 'x // y'; // gone\nconst u = 'https://a.example'; /* gone\nalso */ b");
    assert.ok(kept.includes("'x // y'") && kept.includes("'https://a.example'") && kept.endsWith(' b') && !kept.includes('gone') && kept.split('\n').length === 3); }
  assert.equal(withoutComments('{/* gone */}<p>kept</p>'), '{          }<p>kept</p>');

  const hits = scan();
  const unexpected = []; const counts = {};
  for (const hit of hits) {
    const allowed = Object.keys(ALLOW[hit.file] || {}).find(pattern => hit.text.includes(pattern));
    if (!allowed) { unexpected.push(hit); continue; }
    counts[`${hit.file}\u0000${allowed}`] = (counts[`${hit.file}\u0000${allowed}`] || 0) + 1;
  }
  assert.deepEqual(unexpected, [], `the centre's identity is typed in code:\n${unexpected.map(h => `  ${h.file}:${h.line}  ${h.text.slice(0, 160)}`).join('\n')}`);
  for (const [file, patterns] of Object.entries(ALLOW)) {
    for (const [pattern, count] of Object.entries(patterns)) {
      assert.equal(counts[`${file}\u0000${pattern}`] || 0, count, `allow-list entry no longer exact: ${file} « ${pattern} » (update the list when the line leaves)`);
    }
  }
  // Out of scope and untouched: no online file holds an identity value (plan inventory group I).
  assert.ok(!hits.some(h => /^src\/(components|lib|app\/\(admin\)|app\/api)\/online\//.test(h.file)), 'online files hold no identity value');

  // The ratchet itself catches each marker.
  for (const sample of ['English Hills', 'english-hills.com', 'Almaz 2', 'Hills Business Center', 'Bâtiment B', 'Bureau 6', 'Learn Today', '+212 6 64 23 90 91', '/eh-logo.png', 'EH-2026-00471', 'EH-2027-123456', 'EH-AAAA-00001', 'EH-HIST-2026-0001', "|| 'EH'", '"EH"', '`EH`']) {
    assert.ok(MARKERS.some(m => m.test(sample)), `marker for « ${sample} »`);
  }
  // A prefix that merely starts with EH, or EH inside a word, is not English Hills' typed prefix.
  for (const sample of ["'EHX'", 'EHA-2026', 'THE-AAAA', "prefixFormatHint('')"]) assert.ok(!MARKERS.some(m => m.test(sample)), `no marker for « ${sample} »`);
  // The receipt surfaces hold no identity value any more (plan RTP-r1), the e-mail function included.
  for (const file of ['src/lib/receiptPdf.js', 'src/lib/receiptTemplate.mjs', 'src/app/(admin)/receipts/page.jsx', 'src/app/(admin)/receipts/[id]/print/page.jsx',
    'supabase/functions/sendReceiptEmail/index.ts', 'supabase/functions/sendReceiptEmail/receiptTemplate.mjs']) {
    assert.ok(!hits.some(h => h.file === file), `${file} holds no identity value`);
  }
  assert.ok([...walk(join(root, 'supabase/functions'))].some(path => path.endsWith('sendReceiptEmail/index.ts')), 'the functions are scanned');
  assert.equal(scan([join(root, 'supabase/functions')]).length, 0, 'no function holds an identity value');
  console.log(`PASS identity ratchet: ${hits.length} allowed lines in ${Object.keys(ALLOW).length} files, no other identity value under src/ or supabase/functions/`);
}
