// Module switches (plan MSW-r2; plan CRF-r2): the registry (src/lib/modules.mjs) and the seed and
// check of migration 146, with the ninth name and row of migration 151, name the same nine keys; plus
// the registry unit rules (path matching, a path with two owners, effective state, homes, sign-in
// destination). No database.
//   node scripts/test-module-parity.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODULES, MODULE_KEYS, ALL_ON, effectiveModules, isModuleOn, moduleForPath, modulesForPath, moduleForRole, isRoleClosed, isPathClosed } from '../src/lib/modules.mjs';
import { ROLE_HOME, homeFor, loginDestination } from '../src/lib/roleAccess.mjs';

let checks = 0;
const sql = readFileSync(new URL('../supabase/migrations/146_module_switches.sql', import.meta.url), 'utf8');
const checkList = [...sql.match(/module_key in\s*\(([^)]*)\)/)[1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
const seed = [...sql.match(/insert into public\.center_modules[^;]*;/)[0].matchAll(/\('([a-z_]+)', true, true\)/g)].map(m => m[1]);
const sql151 = readFileSync(new URL('../supabase/migrations/151_online_switch_teacher_email.sql', import.meta.url), 'utf8');
const check151 = [...sql151.match(/add constraint center_modules_module_key_check check \(module_key in\s*\(([^)]*)\)/)[1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
const seed151 = [...sql151.match(/insert into public\.center_modules \(module_key, available, enabled, updated_by\)\s*select '([a-z_]+)'/)].slice(1);
assert.deepEqual([...checkList, 'online'], check151, 'the 151 check is the 146 check with « online » added');
assert.deepEqual([...check151].sort(), [...MODULE_KEYS].sort(), 'the 151 check lists the registry keys');
assert.deepEqual([...seed, ...seed151].sort(), [...MODULE_KEYS].sort(), 'the 146 seed (D7 = A: all on) and the 151 row list the registry keys');
assert.equal(MODULE_KEYS.length, 9); assert.equal(new Set(MODULE_KEYS).size, 9);
assert.deepEqual(MODULE_KEYS, ['crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios', 'online']);
assert.ok(MODULE_KEYS.includes('online'), 'D15 = A of item 4 (replaces D8 = A of item 3(a)): an online switch');
assert.deepEqual(MODULES.at(-1).routes, ['/online', '/teacher-portal/online', '/parent-portal/online', '/student-portal/online']);
assert.deepEqual(MODULES.at(-1).roles, [], 'the online switch has no role of its own');
for (const m of MODULES) assert.ok(m.label && m.description && m.routes.length, m.key);
checks += 10;

// Effective state: available AND enabled; missing row, unknown key, bad input → off.
const row = (module_key, available, enabled) => ({ module_key, available, enabled });
assert.deepEqual(effectiveModules(MODULE_KEYS.map(k => row(k, true, true))), ALL_ON);
const mixed = effectiveModules([row('crm', true, false), row('dismissal', false, true), row('certificates', true, true), row('unknown', true, true), null, row('messages', 'true', true)]);
assert.equal(mixed.crm, false); assert.equal(mixed.dismissal, false); assert.equal(mixed.certificates, true);
assert.equal(mixed.messages, false, 'only a real boolean true counts'); assert.equal(mixed.portfolios, false, 'missing row → off');
assert.ok(!('unknown' in mixed));
for (const bad of [null, undefined, {}, 'x']) assert.deepEqual(Object.values(effectiveModules(bad)), MODULE_KEYS.map(() => false));
assert.equal(isModuleOn(ALL_ON, 'library'), false, 'unknown key → off');
assert.equal(isModuleOn(ALL_ON, 'online'), true, 'online is a registered key');
assert.equal(effectiveModules(MODULE_KEYS.filter(k => k !== 'online').map(k => row(k, true, true))).online, false, 'a database without the ninth row: online off (database first)');
assert.equal(isModuleOn(null, 'crm'), false); assert.equal(isModuleOn(undefined, 'crm'), false);
checks += 13;

// Path ownership: prefixes, look-alikes, trailing slash, encoded or malformed paths.
const owned = { '/crm/leads': 'crm', '/crm': 'crm', '/crm/analytics/x': 'crm', '/crm/': 'crm', '/dismissal': 'dismissal',
  '/teacher-portal': 'teacher_portal', '/teacher-portal/online': 'teacher_portal', '/parent-portal/online': 'family_portal',
  '/student-portal': 'family_portal', '/communications': 'messages', '/notifications': 'messages', '/assessments': 'assessments',
  '/certificates': 'certificates', '/portfolios': 'portfolios', '/online': 'online', '/online/room/x': 'online', '/online/abc': 'online' };
for (const [path, key] of Object.entries(owned)) { assert.equal(moduleForPath(path), key, path); checks++; }
for (const path of ['/crmx', '/crm-leads', '/dismissals', '/portfoliosx', '/certificates-x', '/%63rm/leads', '/CRM/leads', '/', '/dashboard',
  '/students', '/placement-tests', '/settings', '/onlinex', '/online-x', '/activity-log', '/helpdesk', 'crm', '', null, undefined, 42]) {
  assert.equal(moduleForPath(path), null, String(path)); checks++;
}
assert.equal(moduleForRole('teacher'), 'teacher_portal'); assert.equal(moduleForRole('parent'), 'family_portal');
assert.equal(moduleForRole('student'), 'family_portal');
for (const r of ['director', 'admin', 'receptionist', 'pending', null]) assert.equal(moduleForRole(r), null);
const off = key => ({ ...ALL_ON, [key]: false });
assert.equal(isRoleClosed('teacher', off('teacher_portal')), true); assert.equal(isRoleClosed('teacher', ALL_ON), false);
assert.equal(isRoleClosed('parent', off('family_portal')), true); assert.equal(isRoleClosed('student', off('family_portal')), true);
assert.equal(isRoleClosed('director', effectiveModules([])), false, 'core roles are never closed');
assert.equal(isPathClosed('/dashboard', effectiveModules([])), false, 'the core is never closed');
assert.equal(isPathClosed('/certificates', off('certificates')), true);
checks += 15;

// A path with two owners (CRF-r2): closed when either is off; moduleForPath keeps the first owner.
const twoOwners = { '/teacher-portal/online': ['teacher_portal', 'online'], '/teacher-portal/online/x': ['teacher_portal', 'online'],
  '/parent-portal/online': ['family_portal', 'online'], '/student-portal/online': ['family_portal', 'online'] };
for (const [path, keys] of Object.entries(twoOwners)) {
  assert.deepEqual(modulesForPath(path), keys, path);
  for (const k of keys) assert.equal(isPathClosed(path, off(k)), true, `${path} closed when ${k} is off`);
  assert.equal(isPathClosed(path, ALL_ON), false, `${path} open when both are on`);
  checks += 2 + keys.length;
}
for (const path of ['/teacher-portal', '/teacher-portal/onlinex', '/teacher-portal/online-x', '/parent-portal', '/student-portal/onlinex', '/onlinex', '/online-x']) {
  assert.equal(isPathClosed(path, off('online')), false, `${path}: not an online page`); checks++;
}
for (const path of ['/online', '/online/', '/online/abc', '/online/room/abc']) { assert.equal(isPathClosed(path, off('online')), true, path); checks++; }
for (const key of MODULE_KEYS.filter(k => k !== 'online')) {
  assert.equal(isPathClosed('/online', off(key)), false, `/online stays open when ${key} is off`); checks++;
}

// Homes and sign-in destination (D9 = A): equal to today with every switch on.
for (const role of Object.keys(ROLE_HOME)) { assert.equal(homeFor(role, ALL_ON), ROLE_HOME[role]); assert.equal(homeFor(role), ROLE_HOME[role]); checks += 2; }
assert.equal(homeFor('receptionist', off('crm')), '/dashboard');
assert.equal(homeFor('director', off('crm')), '/dashboard'); assert.equal(homeFor('pending', off('crm')), '/unauthorized');
assert.equal(loginDestination('receptionist', null, off('crm')), '/dashboard');
assert.equal(loginDestination('receptionist', '/crm/today', off('crm')), '/dashboard');
assert.equal(loginDestination('receptionist', '/crm/today'), '/crm/today', 'all on: as today');
assert.equal(loginDestination('director', '/certificates', off('certificates')), '/dashboard');
assert.equal(loginDestination('director', '/certificates'), '/certificates');
assert.equal(loginDestination('receptionist', '/students', off('crm')), '/students');
checks += 9;

// loginDestination with online off (CRF-r2, clarification 3): a requested online page answers the role's
// home; with online on, today's answers. roleAccess.mjs is not edited: it follows isPathClosed.
const ROOM = '/online/room/00000000-0000-4000-8000-000000000001';
const requested = { director: ['/online', ROOM], admin: ['/online', ROOM], receptionist: ['/online', ROOM],
  teacher: ['/teacher-portal/online', ROOM], parent: ['/parent-portal/online', ROOM], student: ['/student-portal/online', ROOM] };
for (const [role, paths] of Object.entries(requested)) {
  for (const path of paths) {
    assert.equal(loginDestination(role, path, off('online')), homeFor(role, off('online')), `${role} ${path}, online off: home`);
    assert.equal(loginDestination(role, path, off('online')), ROLE_HOME[role], `${role}: the home is unchanged`);
    assert.equal(loginDestination(role, path, ALL_ON), loginDestination(role, path), `${role} ${path}, online on: as today`);
    checks += 3;
  }
}
assert.equal(loginDestination('receptionist', '/online', ALL_ON), '/online', 'online on: the page is kept');
assert.equal(loginDestination('teacher', '/teacher-portal/online', ALL_ON), '/teacher-portal/online');
checks += 2;
console.log(`PASS module registry, 146 and 151 parity and destination rules (${checks} checks)`);
