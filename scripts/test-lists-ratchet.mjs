// Editable lists (plan EDL-r2, « The ratchet »): English Hills' programme codes, level names, age
// bands (codes and names) and terms are written nowhere in src/ or supabase/functions/; they live in the
// database lists and, for the tests, in scripts/fixtures/english-hills-lists.json. The four system
// lines of the code (Other, Legacy, Online, Online One-to-One) are not English Hills' values.
// Pinned allow-list:
//   - src/lib/statusColors.js — the colour table (a colour per programme code; plan D-colours);
//   - src/app/(admin)/helpdesk/** — the help guide (examples only);
//   - the online module (src/app/(admin)/online/**, src/app/api/online/**, src/components/online/**, src/lib/online/**).
// Final state since PR 3: src/app/(admin)/settings/page.jsx left the allow-list with the « Terme
// actuel » tab (D9) and the « Programmes & services » block (D10); it is scanned like every file.
//   node scripts/test-lists-ratchet.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SEED = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/english-hills-lists.json'), 'utf8'));
const SYSTEM = ['Other', 'Legacy', 'Online', 'Online One-to-One'];
const ALLOW = [
  /^src\/lib\/statusColors\.js$/,
  /^src\/app\/\(admin\)\/helpdesk\//,
  /^src\/app\/\(admin\)\/online\//, /^src\/app\/api\/online\//, /^src\/components\/online\//, /^src\/lib\/online\//,
];
// Common words that are also a value (the CEFR levels are shared by every centre's catalogue and by
// placement tests; an exact « A1 » in code is a CEFR reference, not English Hills' list).
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const programmes = SEED.programmes.filter((p) => !SYSTEM.includes(p.code));
const values = [
  ...programmes.map((p) => ['programme code', p.code]),
  ...[...new Set(SEED.programmes.flatMap((p) => p.levels || []))].filter((l) => !CEFR.includes(l)).map((l) => ['level', l]),
  ...SEED.age_bands.flatMap((b) => [['age band', b.code], ['age band name', b.label]]),
  ...SEED.terms.map((t) => ['term', t.name]),
];
// A value counts when it is a whole string literal (quotes or backticks), or a JSX text equal to it.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = values.map(([kind, value]) => [kind, value, new RegExp(`(['"\`])${escape(value)}\\1`)]);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== 'node_modules') yield* files(path); }
    else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) yield path;
  }
}
const found = [];
let scanned = 0;
for (const top of ['src', 'supabase/functions']) {
  for (const path of files(join(ROOT, top))) {
    const rel = relative(ROOT, path).split('\\').join('/');
    if (ALLOW.some((re) => re.test(rel))) continue;
    scanned += 1;
    const lines = readFileSync(path, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // comments explain the history; they are not values
      for (const [kind, value, re] of patterns) if (re.test(line)) found.push(`${rel}:${i + 1} ${kind} « ${value} »`);
    });
  }
}
if (found.length) console.error(found.join('\n'));
assert.deepEqual(found, [], 'no English Hills list value outside the allow-list');
// The allow-list stays pinned: six entries, each still needed; settings/page.jsx is scanned (not allowed).
assert.equal(ALLOW.length, 6, 'the allow-list holds the colour table, the help guide and the four online paths only');
assert.ok(!ALLOW.some((re) => re.test('src/app/(admin)/settings/page.jsx')), 'settings/page.jsx is no longer allowed (PR 3)');
const settings = readFileSync(join(ROOT, 'src/app/(admin)/settings/page.jsx'), 'utf8');
assert.ok(!SEED.terms.some((t) => settings.includes(t.name)) && !settings.includes('PROGRAMS_DEFAULT'), 'settings/page.jsx types no term and no « Programmes & services » list');
assert.ok(readFileSync(join(ROOT, 'src/lib/statusColors.js'), 'utf8').includes(`'${programmes[0].code}'`), 'the colour table');
console.log(`PASS lists ratchet: ${scanned} files of src/ and supabase/functions/ carry none of English Hills' ${values.length} list values (allow-list pinned: colours, help guide, online module)`);
