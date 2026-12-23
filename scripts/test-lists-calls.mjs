// Editable lists (plan EDL-r2, PR 2, review of ff264e3, test gap): every call of a lists-first helper
// passes the centre lists first. test-lists-client rebuilds the recordings by calling the helpers itself,
// so a screen that calls a helper wrongly (programmeName(code) instead of programmeName(lists, code))
// still passes there; this test reads the screens' own calls.
//
// What it scans: every .js/.mjs/.jsx/.ts/.tsx file under src/ and supabase/functions/, parsed with @babel/parser.
// Which helpers: derived from the modules, never typed here. A helper is « lists-first » when a module
// exports a function (declaration, arrow or function expression) whose first parameter is named `lists`;
// src/lib/lists/centreLists.mjs is the source of the plan's helpers, and the wrappers other modules
// export with the same first parameter (programmeLabel(lists, code), courseDatesRequired(lists, code)…)
// are checked the same way.
// How a call is tied to a helper: by import. A local name bound by `import { x as y } from '<module>'`
// (aliases included) or `import * as ns` (ns.x(...)) to a lists-first export, and, inside the module that
// defines it, the helper's own name. So the one-argument programmeName(code) of src/lib/programCatalog.mjs
// (the online pages) and the names injected into src/lib/receiptTemplate.mjs are not lists-first helpers
// by construction: the first exports `programmeName(code)`, the second receives functions as parameters.
// The rule for a call: at least as many arguments as the helper's parameters without a default, and a
// first argument that is the lists: an identifier or member whose last name ends in « lists » (any case),
// or a call of useCentreLists() / listsFromAnswer(). Multi-line calls are one node of the tree.
// A helper named anywhere else than as the callee (passed as a callback, stored, bound, re-exported) is a
// failure too: a callback receives (item, index), not the lists.
// What it cannot see: a helper reached through a dynamic import() or a computed member (ns[name]), and a
// lists value held under another name (such a call fails here and must be renamed, or listed below).
//   node scripts/test-lists-calls.mjs
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOPS = ['src', 'supabase/functions'];
const HOME = 'src/lib/lists/centreLists.mjs';

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== 'node_modules') yield* files(path); }
    else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) yield path;
  }
}
const rel = (path) => relative(ROOT, path).split('\\').join('/');
const parseFile = (path) => parse(readFileSync(path, 'utf8'), { sourceType: 'module', plugins: /\.tsx?$/.test(path) ? ['typescript', ...(path.endsWith('x') ? ['jsx'] : [])] : ['jsx'], errorRecovery: false });

function walk(node, visit, parent = null, key = null) {
  if (!node || typeof node.type !== 'string') return;
  visit(node, parent, key);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments' || k === 'extra') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((child) => walk(child, visit, node, k));
    else if (v && typeof v.type === 'string') walk(v, visit, node, k);
  }
}

// 1. Lists-first exports of every module, derived from its source.
const asts = new Map();
for (const top of TOPS) for (const path of files(join(ROOT, top))) asts.set(rel(path), parseFile(path));
const listsFirst = new Map(); // module -> Map(exported name -> fnInfo)
// Where a function takes the lists: { index, object } — the parameter named `lists`, or a destructured
// options parameter with a `lists` property — and how many parameters come before any default.
function fnInfo(fn) {
  if (!fn || !['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(fn.type)) return null;
  const plain = (p) => (p.type === 'AssignmentPattern' ? p.left : p);
  const index = fn.params.findIndex((p) => {
    const q = plain(p);
    return (q.type === 'Identifier' && q.name === 'lists')
      || (q.type === 'ObjectPattern' && q.properties.some((o) => o.type === 'ObjectProperty' && !o.computed && o.key.name === 'lists'));
  });
  if (index < 0) return null;
  const object = plain(fn.params[index]).type === 'ObjectPattern';
  const required = fn.params.findIndex((p) => p.type === 'AssignmentPattern' || p.type === 'RestElement');
  return { index, object, arity: required < 0 ? fn.params.length : required, first: index === 0 && !object };
}
for (const [file, ast] of asts) {
  const found = new Map();
  for (const node of ast.program.body) {
    if (node.type !== 'ExportNamedDeclaration' || !node.declaration) continue;
    const d = node.declaration;
    if (d.type === 'FunctionDeclaration') { const n = fnInfo(d); if (n) found.set(d.id.name, n); }
    if (d.type === 'VariableDeclaration') for (const v of d.declarations) { const n = fnInfo(v.init); if (n && v.id.type === 'Identifier') found.set(v.id.name, n); }
  }
  if (found.size) listsFirst.set(file, found);
}
function resolveImport(fromFile, source) {
  let base;
  if (source.startsWith('@/')) base = join(ROOT, 'src', source.slice(2));
  else if (source.startsWith('.')) base = resolve(dirname(join(ROOT, fromFile)), source);
  else return null;
  for (const candidate of [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`, join(base, 'index.js')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return rel(candidate);
  }
  return null;
}
// A re-export (export { x } from / export * from) makes the name a helper of the re-exporting module too.
for (let changed = true; changed;) {
  changed = false;
  for (const [file, ast] of asts) {
    for (const node of ast.program.body) {
      if (!['ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) || !node.source) continue;
      const target = resolveImport(file, node.source.value);
      const from = target && listsFirst.get(target);
      if (!from) continue;
      const mine = listsFirst.get(file) || new Map();
      const pairs = node.type === 'ExportAllDeclaration' ? [...from.keys()].map((n) => [n, n])
        : node.specifiers.map((sp) => [sp.local.name ?? sp.local.value, sp.exported.name ?? sp.exported.value]);
      for (const [local, exported] of pairs) if (from.has(local) && !mine.has(exported)) { mine.set(exported, from.get(local)); changed = true; }
      listsFirst.set(file, mine);
    }
  }
}
assert.ok(listsFirst.get(HOME)?.get('programmeName')?.first, 'centreLists.mjs exports programmeName(lists, code)');
assert.ok(!listsFirst.get('src/lib/programCatalog.mjs')?.has('programmeName'), 'programCatalog.mjs programmeName(code) takes no lists');

const isListsArg = (arg) => {
  if (!arg) return false;
  if (arg.type === 'Identifier') return /lists$/i.test(arg.name);
  if (arg.type === 'MemberExpression' && !arg.computed && arg.property.type === 'Identifier') return /lists$/i.test(arg.property.name);
  if (arg.type === 'CallExpression' && arg.callee.type === 'Identifier') return ['useCentreLists', 'listsFromAnswer'].includes(arg.callee.name);
  return false;
};

// 2. Every call site.
const failures = [];
const blind = [];
let calls = 0;
let firstCalls = 0;
const perHelper = new Map();
for (const [file, ast] of asts) {
  const bound = new Map(); // local name -> { module, name, info }
  const namespaces = new Map(); // local ns -> module
  for (const node of ast.program.body) {
    if (node.type !== 'ImportDeclaration') continue;
    const target = resolveImport(file, node.source.value);
    const exports = target && listsFirst.get(target);
    if (!exports) continue;
    for (const sp of node.specifiers) {
      if (sp.type === 'ImportSpecifier') { const name = sp.imported.name ?? sp.imported.value; if (exports.has(name)) bound.set(sp.local.name, { module: target, name, info: exports.get(name) }); }
      else if (sp.type === 'ImportNamespaceSpecifier') namespaces.set(sp.local.name, target);
      else if (sp.type === 'ImportDefaultSpecifier') blind.push(`${file}: default import of ${target}`);
    }
  }
  const own = listsFirst.get(file);
  if (own) for (const [name, info] of own) if (!bound.has(name)) bound.set(name, { module: file, name, info });
  if (!bound.size && !namespaces.size) continue;

  const helperOf = (node) => {
    if (node.type === 'Identifier' && bound.has(node.name)) return bound.get(node.name);
    if (node.type === 'MemberExpression' && node.object.type === 'Identifier' && namespaces.has(node.object.name)) {
      const target = namespaces.get(node.object.name);
      if (node.computed) { blind.push(`${file}:${node.loc.start.line} computed member of ${target}`); return null; }
      const info = listsFirst.get(target).get(node.property.name);
      return info ? { module: target, name: node.property.name, info } : null;
    }
    return null;
  };
  walk(ast.program, (node, parent, key) => {
    if (node.type === 'CallExpression') {
      const helper = helperOf(node.callee);
      if (!helper) return;
      const { info, name } = helper;
      calls += 1;
      if (info.first) firstCalls += 1;
      perHelper.set(name, (perHelper.get(name) || 0) + 1);
      const where = `${file}:${node.loc.start.line} ${name}()`;
      const arg = node.arguments[info.index];
      if (node.arguments.some((a) => a.type === 'SpreadElement')) { blind.push(`${where} called with a spread`); return; }
      if (info.first && node.arguments.length < info.arity) failures.push(`${where} with ${node.arguments.length} argument(s), needs ${info.arity} (lists first)`);
      else if (!info.object && !isListsArg(arg)) failures.push(`${where} argument ${info.index + 1} is not the lists${info.first ? ' (lists first)' : ''}`);
      else if (info.object) {
        if (!arg || arg.type !== 'ObjectExpression') { if (arg) blind.push(`${where} options passed as ${arg.type}`); else failures.push(`${where} without its options (no lists)`); return; }
        const prop = arg.properties.find((o) => o.type === 'ObjectProperty' && !o.computed && (o.key.name ?? o.key.value) === 'lists');
        if (!prop) { if (arg.properties.some((o) => o.type === 'SpreadElement')) blind.push(`${where} options built with a spread`); else failures.push(`${where} options without lists`); }
        else if (!isListsArg(prop.value)) failures.push(`${where} options.lists is not the lists`);
      }
      return;
    }
    if (node.type !== 'Identifier' || !bound.has(node.name)) return;
    // Names that are not uses: the callee itself (handled above), declarations, import/export
    // specifiers, object keys, member properties and parameters.
    if (parent?.type === 'CallExpression' && key === 'callee') return;
    if (['ImportSpecifier', 'ImportDefaultSpecifier', 'ImportNamespaceSpecifier', 'ExportSpecifier'].includes(parent?.type)) return;
    if ((parent?.type === 'FunctionDeclaration' || parent?.type === 'VariableDeclarator') && key === 'id') return;
    if (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
    if ((parent?.type === 'ObjectProperty' || parent?.type === 'ObjectMethod') && key === 'key' && !parent.computed) return;
    if (['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(parent?.type) && key === 'params') return;
    failures.push(`${file}:${node.loc.start.line} ${node.name} used as a value (callback, stored or bound): it would not receive the lists`);
  });
}

console.log(`Helpers that take the lists: ${[...listsFirst].map(([m, h]) => `${m} (${h.size})`).join(', ')}`);
console.log(`Calls checked: ${calls} (${firstCalls} lists-first) in ${asts.size} files; per helper: ${[...perHelper].sort().map(([n, c]) => `${n} ${c}`).join(', ')}`);
if (blind.length) console.log(`Not seen by this scan:\n  ${blind.join('\n  ')}`);
if (failures.length) {
  console.error(`FAIL — ${failures.length} call(s) do not pass the lists:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1; // the label check below still runs and reports
} else {
  assert.ok(firstCalls > 100, `expected the screens' calls to be found (found ${firstCalls})`);
  console.log('PASS — every call of a helper that takes the lists passes them');
}

// 3. The payment form's two programme labels (review of ff264e3, B1), run as the screen writes them:
// the balance card under a selected open balance, and each option of « Inscription à rattacher ». The
// test takes each expression's own source text from ReceiptForm.jsx and runs it with the seed lists.
const FORM = 'src/components/receipts/ReceiptForm.jsx';
const formSource = readFileSync(join(ROOT, FORM), 'utf8');
const SEED = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/english-hills-lists.json'), 'utf8'));
const centre = await import(new URL('../src/lib/lists/centreLists.mjs', import.meta.url));
const seedLists = centre.listsFromAnswer(SEED);
const annual = SEED.programmes.find((p) => p.label === 'Programme annuel');
assert.ok(annual, 'the seed has the annual programme');
const formAst = asts.get(FORM);
const formImports = new Map();
for (const node of formAst.program.body) {
  if (node.type === 'ImportDeclaration' && resolveImport(FORM, node.source.value) === HOME) {
    for (const sp of node.specifiers) if (sp.type === 'ImportSpecifier') formImports.set(sp.local.name, centre[sp.imported.name]);
  }
}
const localName = [...formImports].find(([, fn]) => fn === centre.programmeName)?.[0];
assert.ok(localName, `${FORM} imports programmeName from ${HOME}`);
const labels = [];
walk(formAst.program, (node, parent) => {
  if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || node.callee.name !== localName) return;
  const last = node.arguments[node.arguments.length - 1];
  if (last?.type !== 'MemberExpression' || last.property.name !== 'session_type' || !['selectedCharge', 'row'].includes(last.object.name)) return;
  // The whole label: the call, or « call || fallback » when the screen gives a fallback.
  const whole = parent?.type === 'LogicalExpression' && parent.left === node ? parent : node;
  labels.push({ owner: last.object.name, line: node.loc.start.line, code: formSource.slice(whole.start, whole.end) });
});
assert.deepEqual(labels.map((l) => l.owner).sort(), ['row', 'selectedCharge'], `${FORM}: the balance card and the enrollment option labels are found`);
const sample = { session_type: annual.code };
const wrong = [];
for (const label of labels) {
  // eslint-disable-next-line no-new-func
  const run = new Function(...formImports.keys(), 'lists', label.owner, `return (${label.code});`);
  const shown = run(...formImports.values(), seedLists, sample);
  console.log(`  ${FORM}:${label.line} ${label.code} → « ${shown} »`);
  if (shown !== 'Programme annuel') wrong.push(`${FORM}:${label.line} shows « ${shown} » instead of « Programme annuel »`);
}
assert.deepEqual(wrong, [], 'the payment form names the annual programme');
console.log('PASS — the payment form names the annual programme « Programme annuel » on the balance card and in the enrollment options');
