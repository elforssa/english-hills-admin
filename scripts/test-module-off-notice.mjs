// Walk-through finding 17, in-app moves: a page of a module that is off, reached by a link inside
// the app, says the same fixed sentence as after the middleware's redirect. ModuleOffNotice is
// rendered with stubbed hooks (its effect runs at once) and closedByModule is compared with the
// middleware itself, role by role and page by page, with each module off in turn.
//   node scripts/test-module-off-notice.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { NextRequest, NextResponse } from 'next/server.js';
import * as roleAccessLib from '../src/lib/roleAccess.mjs';
import * as modulesLib from '../src/lib/modules.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(root + path, 'utf8');
const { closedByModule, TEACHER_PAGES, homeFor } = roleAccessLib;
const { MODULES, MODULE_KEYS, MODULE_OFF_QUERY, MODULE_OFF_MESSAGE, ALL_ON } = modulesLib;
const offOnly = key => Object.freeze({ ...ALL_ON, [key]: false });
const ROOM = '/online/room/11111111-1111-4111-8111-111111111111';

// ── 1. The component, with stubbed hooks ──────────────────────────────────────────
const stubs = {
  react: 'export const useEffect = (fn) => { const c = fn(); if (typeof c === "function") globalThis.__notice.cleanups.push(c); };',
  'next/navigation': 'export const usePathname = () => globalThis.__notice.pathname;',
  sonner: 'export const toast = { info: (...args) => globalThis.__notice.toasts.push(args) };',
  '@/context/AuthContext': 'export const useAuth = () => globalThis.__notice.auth;',
};
const stubPlugin = { name: 'notice-stubs', setup(b) {
  b.onResolve({ filter: /^(react|next\/navigation|sonner|@\/context\/AuthContext)$/ }, args => ({ path: args.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'js' }));
} };
const out = await build({
  entryPoints: [root + 'src/components/layout/ModuleOffNotice.jsx'], bundle: true, write: false, format: 'cjs', platform: 'node',
  jsx: 'automatic', alias: { '@': root + 'src' }, plugins: [stubPlugin], logLevel: 'silent',
});
const mod = { exports: {} };
new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, mod, mod.exports);
const ModuleOffNotice = mod.exports.default;

/** Renders the notice once at `path` → { toasts, replaced, rendered }. */
function show({ path, search = '', auth }) {
  const state = { pathname: path, auth, toasts: [], cleanups: [] };
  const replaced = [];
  globalThis.__notice = state;
  globalThis.window = {
    location: { search, pathname: path },
    history: { state: null, replaceState: (...args) => replaced.push(args) },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
  };
  const rendered = ModuleOffNotice();
  return { toasts: state.toasts, replaced, rendered, cleanups: state.cleanups };
}
const signedIn = (role, modules) => ({ user: { id: 'fixture-user' }, role, modules, isLoading: false });

{
  // An in-app move to a page of a module that is off: the same fixed sentence, once, and nothing is drawn.
  const r = show({ path: '/crm/leads', auth: signedIn('admin', offOnly('crm')) });
  assert.equal(r.rendered, null, 'no box in the page');
  assert.equal(r.toasts.length, 1, 'in-app move to a page of a module that is off: the sentence is shown');
  assert.equal(r.toasts[0][0], MODULE_OFF_MESSAGE);
  assert.equal(r.toasts[0][1].id, mod.exports.MODULE_OFF_TOAST_ID, 'one fixed id: shown once');
  assert.deepEqual(r.replaced, [], 'no marker to remove after an in-app move');
  for (const [role, key, path] of [['receptionist', 'messages', '/communications'], ['director', 'crm', '/crm/analytics'],
    ['teacher', 'assessments', '/assessments'], ['teacher', 'online', ROOM], ['admin', 'online', '/online']]) {
    assert.equal(show({ path, auth: signedIn(role, offOnly(key)) }).toasts.length, 1, `${role} ${path} with ${key} off`);
  }
  // Not the case: module on, a page closed by the role rules, a role whose space is off, no session yet.
  for (const [label, path, auth] of [
    ['module on', '/crm/leads', signedIn('admin', ALL_ON)],
    ['a director-only page for an admin', '/crm/analytics', signedIn('admin', offOnly('crm'))],
    ['a page outside the teacher space', '/crm', signedIn('teacher', offOnly('crm'))],
    ['a teacher whose space is off', '/teacher-portal', signedIn('teacher', offOnly('teacher_portal'))],
    ['the home itself', '/dashboard', signedIn('admin', offOnly('crm'))],
    ['the session still loading', '/crm', { user: null, role: null, modules: null, isLoading: true }],
    ['signed out', '/crm', { user: null, role: null, modules: null, isLoading: false }],
  ]) assert.equal(show({ path, auth }).toasts.length, 0, `${label}: no sentence`);
  // The middleware's marker still works as before: sentence shown, marker removed, timer cancelled on unmount.
  const marked = show({ path: '/dashboard', search: MODULE_OFF_QUERY, auth: signedIn('admin', offOnly('crm')) });
  assert.equal(marked.toasts.length, 1);
  assert.deepEqual(marked.replaced, [[null, '', '/dashboard']], 'the marker is removed from the address');
  assert.equal(marked.cleanups.length, 1);
  assert.equal(show({ path: '/dashboard', search: '?module=inactif&x=1', auth: signedIn('admin', ALL_ON) }).toasts.length, 0, 'only the exact marker');
  console.log('PASS module-off notice: an in-app move to a page of a module that is off shows the fixed sentence; the marker path is unchanged');
}

// ── 2. closedByModule is the middleware's marker, case by case ────────────────────
{
  // The three copies of the teacher's pages are the same list.
  const list = (file) => {
    const m = read(file).match(/const TEACHER_ROUTES = \[([\s\S]*?)\];/);
    return [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]);
  };
  assert.deepEqual(list('src/middleware.js'), [...TEACHER_PAGES], 'middleware teacher pages');
  assert.deepEqual(list('src/components/ProtectedRoute.jsx'), [...TEACHER_PAGES], 'ProtectedRoute teacher pages');

  const raw = read('src/middleware.js');
  const injected = [...raw.matchAll(/^import \{([^}]+)\} from '\.\/lib\/(roleAccess|modules)\.mjs';$/gm)]
    .flatMap(([, names, lib]) => names.split(',').map(n => n.trim()).filter(Boolean).map(n => [n, (lib === 'roleAccess' ? roleAccessLib : modulesLib)[n]]));
  const source = raw.replace(/^import .*;\n/gm, '').replace('export async function middleware', 'async function middleware').replace('export const config', 'const config');
  const middlewareFor = (role, rows) => {
    const fake = () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'fixture-user' } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) }),
      rpc: async () => ({ data: rows, error: null }),
    });
    const mw = new Function('createServerClient', 'NextResponse', ...injected.map(([n]) => n), source + '\nreturn middleware;')(fake, NextResponse, ...injected.map(([, v]) => v));
    return path => mw(new NextRequest('http://127.0.0.1:3999' + path));
  };
  const paths = [...new Set([...MODULES.flatMap(m => m.routes), '/crm/leads', '/crm/analytics', '/crm/integrations/lifecycle', '/dashboard',
    '/finance', '/students', '/groups', '/attendance', '/settings', ROOM])];
  let compared = 0;
  for (const role of Object.keys(roleAccessLib.ROLE_HOME)) {
    for (const key of MODULE_KEYS) {
      const modules = offOnly(key);
      const mw = middlewareFor(role, MODULE_KEYS.map(module_key => ({ module_key, available: true, enabled: module_key !== key })));
      for (const path of paths) {
        const r = await mw(path);
        const marked = r.status === 307 && new URL(r.headers.get('location')).search === MODULE_OFF_QUERY;
        assert.equal(closedByModule(role, path, modules), marked, `${role} ${path} with ${key} off: closedByModule follows the middleware`);
        if (marked) assert.equal(new URL(r.headers.get('location')).pathname, homeFor(role, modules));
        compared++;
      }
    }
  }
  console.log(`PASS closedByModule matches the middleware's marker in ${compared} cases (every role, each module off, ${paths.length} pages)`);
}
