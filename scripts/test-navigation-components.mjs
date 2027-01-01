import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { safeReturnTo } from '../src/lib/navigation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
// Icons are irrelevant to menu entries: stub exactly the names the sidebar imports from lucide-react.
const sidebarIcons = readFileSync(root + 'src/components/layout/Sidebar.jsx', 'utf8')
  .match(/import\s*\{([^}]+)\}\s*from\s*'lucide-react'/)[1].split(',').map(name => name.trim()).filter(Boolean);
assert(sidebarIcons.includes('LifeBuoy'), 'sidebar icon list not found');
const fixturePlugin = { name: 'navigation-context-fixture', setup(b) {
    b.onResolve({ filter: /^(next\/link|next\/navigation|@\/context\/AuthContext|lucide-react)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
      contents: args.path === 'lucide-react'
        ? sidebarIcons.map(name => `export const ${name} = () => null;`).join('\n')
        : args.path === 'next/link'
        ? "import React from 'react'; export default function Link({ href, children, ...props }) { return React.createElement('a', { href, ...props }, children); }"
        : args.path === 'next/navigation'
          ? 'export const usePathname = () => globalThis.__navFixture.path; export const useSearchParams = () => new URLSearchParams(globalThis.__navFixture.search); export const useRouter = () => ({ push() {}, replace() {} });'
          : 'export const useAuth = () => ({ role: globalThis.__navFixture.role, modules: globalThis.__navFixture.modules });',
      loader: 'js', resolveDir: root,
    }));
  } };
const fixtureBuild = contents => build({
  stdin: { contents, resolveDir: root, sourcefile: 'navigation-fixture.jsx' },
  bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', jsx: 'automatic',
  alias: { '@': root + 'src' },
  plugins: [fixturePlugin],
});
const bundle = await fixtureBuild("export { default as PersonLink } from './src/components/PersonLink.jsx'; export { default as ContextLink } from './src/components/ContextLink.jsx';");
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { PersonLink, ContextLink } = module.exports;
const id = '00000000-0000-4000-8000-000000000001';
const receiptId = '00000000-0000-4000-8000-000000000002';
function href(Component, props, path, search = '', role = 'admin') {
  globalThis.__navFixture = { path, search, role };
  const html = renderToStaticMarkup(React.createElement(Component, props, 'Record'));
  return html.match(/href="([^"]+)"/)?.[1].replaceAll('&amp;', '&') || null;
}
const list = '/students?status=all_shown&payment=due&page=3&q=Amal';
const profile = href(PersonLink, { id }, '/students', 'status=all_shown&payment=due&page=3&q=Amal');
assert.equal(new URL(profile, 'https://english-hills.local').searchParams.get('returnTo'), list);
const receipt = href(ContextLink, { href: `/receipts/${receiptId}/print` }, `/students/${id}`, new URL(profile, 'https://english-hills.local').searchParams.toString());
assert.equal(new URL(receipt, 'https://english-hills.local').searchParams.get('returnTo'), profile);
assert.equal(safeReturnTo(new URL(receipt, 'https://english-hills.local').searchParams.get('returnTo')), profile);
const finance = href(PersonLink, { id }, '/finance', 'view=unpaid');
assert.equal(new URL(finance, 'https://english-hills.local').searchParams.get('returnTo'), '/finance?view=unpaid');
for (const source of ['/attendance?group=morning', '/assessments?term=Sept%E2%80%93D%C3%A9c', '/activity-log?q=receipt']) {
  const url = new URL(source, 'https://english-hills.local');
  const destination = href(PersonLink, { id }, url.pathname, url.search.slice(1));
  assert.equal(new URL(destination, 'https://english-hills.local').searchParams.get('returnTo'), source);
}
// Plan UFR-r1 Release A: the payroll page is gone; a teacher link keeps the teacher list as its return.
const teacher = href(PersonLink, { kind: 'teacher', id }, '/teachers', 'q=Karim');
assert.equal(new URL(teacher, 'https://english-hills.local').searchParams.get('returnTo'), '/teachers?q=Karim');
const group = href(ContextLink, { href: `/groups/${id}` }, '/timetable', 'term=Et%C3%A9');
assert.equal(new URL(group, 'https://english-hills.local').searchParams.get('returnTo'), '/timetable?term=Et%C3%A9');
const filteredGroup = href(ContextLink, { href: `/groups/${id}` }, '/groups', 'session=Yearly&level=A1&term=Et%C3%A9');
assert.equal(new URL(filteredGroup, 'https://english-hills.local').searchParams.get('returnTo'), '/groups?session=Yearly&level=A1&term=Et%C3%A9');
assert.equal(href(PersonLink, { id }, '/groups', '', 'teacher'), null);
assert.ok(href(PersonLink, { id }, '/groups', '', 'receptionist')?.startsWith(`/students/${id}`));
assert.ok(href(PersonLink, { kind: 'teacher', id }, '/groups', '', 'receptionist')?.startsWith(`/teachers/${id}`));
console.log('Navigation component context and role regressions passed');

// The "Aide" entry (reception guide) is offered to operations roles only; no other role's menu changes.
const sidebarBundle = await fixtureBuild("export { default as Sidebar } from './src/components/layout/Sidebar.jsx';");
const sidebarModule = { exports: {} };
new Function('require', 'module', 'exports', sidebarBundle.outputFiles[0].text)(require, sidebarModule, sidebarModule.exports);
const { Sidebar } = sidebarModule.exports;
function menu(role) {
  globalThis.__navFixture = { path: '/crm/leads', search: '', role };
  return renderToStaticMarkup(React.createElement(Sidebar));
}
for (const role of ['director', 'admin', 'receptionist']) {
  const html = menu(role);
  assert.ok(html.includes('href="/helpdesk"') && html.includes('>Aide<'), `${role} should see the Aide entry`);
}
for (const role of ['teacher', 'parent', 'student', '']) assert.equal(menu(role).includes('/helpdesk'), false, `${role || 'unknown'} must not see the Aide entry`);
console.log('Sidebar Aide entry: operations roles only');

// Module switches (plan MSW-r2, layer 2). « Today » is the same sidebar built with the module
// check replaced by a no-op (isPathClosed always false): all on must equal it exactly.
{
  const { MODULES, MODULE_KEYS, ALL_ON, moduleForPath, modulesForPath } = await import('../src/lib/modules.mjs');
  const todayPlugin = { name: 'modules-noop', setup(b) {
    b.onResolve({ filter: /^@\/lib\/modules\.mjs$/ }, () => ({ path: 'modules-noop', namespace: 'noop' }));
    b.onLoad({ filter: /.*/, namespace: 'noop' }, () => ({ contents: 'export const isPathClosed = () => false; export const isModuleOn = () => true;', loader: 'js' }));
  } };
  const todayBuild = await build({
    stdin: { contents: "export { default as Sidebar } from './src/components/layout/Sidebar.jsx';", resolveDir: root, sourcefile: 'today.jsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', jsx: 'automatic',
    alias: { '@': root + 'src' }, plugins: [todayPlugin, fixturePlugin],
  });
  const todayModule = { exports: {} };
  new Function('require', 'module', 'exports', todayBuild.outputFiles[0].text)(require, todayModule, todayModule.exports);
  // One render per group's active path, so every collapsed group is opened once.
  const OPEN = ['/dashboard', '/crm/leads', '/placement-tests', '/students', '/groups', '/receipts', '/teachers', '/portfolios', '/notifications', '/activity-log', '/parent-portal', '/teacher-portal', '/student-portal', '/certificates', '/communications', '/dismissal'];
  const render = (Component, role, modules) => OPEN.map(path => { globalThis.__navFixture = { path, search: '', role, modules }; return renderToStaticMarkup(React.createElement(Component)); }).join('\n');
  const hrefs = html => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
  let n = 0;
  for (const role of ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student']) {
    const today = render(todayModule.exports.Sidebar, role, ALL_ON);
    assert.equal(render(Sidebar, role, ALL_ON), today, role + ': all on equals today'); n++;
    const allOff = hrefs(render(Sidebar, role, Object.fromEntries(MODULE_KEYS.map(k => [k, false]))));
    for (const h of hrefs(today)) assert.equal(allOff.includes(h), moduleForPath(h.split('?')[0]) === null, role + ' all off ' + h);
    for (const key of MODULE_KEYS) {
      const one = hrefs(render(Sidebar, role, { ...ALL_ON, [key]: false }));
      // A path may have two owners (CRF-r2: /teacher-portal/online is teacher accounts' and online's): any owner off hides it.
      for (const h of hrefs(today)) assert.equal(one.includes(h), !modulesForPath(h.split('?')[0]).includes(key), role + ' off:' + key + ' ' + h);
      n++;
    }
    if (role === 'director' || role === 'admin') {
      const html = render(Sidebar, role, Object.fromEntries(MODULE_KEYS.map(k => [k, false])));
      assert.ok(!html.includes('Portfolios &amp; Certifs'), 'an emptied group is not drawn');
      // Open the Communication group (its active child) to see what it keeps.
      globalThis.__navFixture = { path: '/activity-log', search: '', role, modules: Object.fromEntries(MODULE_KEYS.map(k => [k, false])) };
      const comm = renderToStaticMarkup(React.createElement(Sidebar));
      // Finding 7 (owner « Allow both », 2027-01-01): with messages off the activity log is a direct entry, no « Communication » heading.
      assert.ok(!comm.includes('Communication') && comm.includes('href="/activity-log"') && comm.includes('Journal d&#x27;activité') && !comm.includes('href="/communications"'), 'the activity log is a direct entry');
      // With the CRM off the placement tests are direct entries, no « Admissions » heading.
      assert.ok(!html.includes('Admissions') && html.includes('href="/placement-tests"') && html.includes('>Tests de niveau<') && html.includes('href="/settings"') && html.includes('Finance') && html.includes('href="/dashboard"'), 'the core stays');
      n++;
    }
  }
  // CRF-r2: with « Cours en ligne » off, no role's menu offers it; today's menu offers it to every role.
  for (const role of ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student']) {
    assert.ok(render(Sidebar, role, ALL_ON).includes('Cours en ligne'), role + ': all on offers Cours en ligne');
    const offline = render(Sidebar, role, { ...ALL_ON, online: false });
    assert.ok(!offline.includes('Cours en ligne') && !hrefs(offline).some(h => /^\/(online|(teacher|parent|student)-portal\/online)(\/|$)/.test(h)), role + ': online off hides every online entry');
    n++;
  }
  assert.ok(MODULES.length === 9);
  console.log('Sidebar module switches: all on equals today; all off and each single switch hide only that module (' + n + ' checks)');
}
