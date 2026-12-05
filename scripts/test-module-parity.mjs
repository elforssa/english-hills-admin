// Module switches (plan MSW-r2): the registry (src/lib/modules.mjs) and the seed and check
// of migration 146 name the same eight keys; plus the registry unit rules (path matching,
// effective state, homes, sign-in destination). No database.
//   node scripts/test-module-parity.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODULES, MODULE_KEYS, ALL_ON, effectiveModules, isModuleOn, moduleForPath, moduleForRole, isRoleClosed, isPathClosed } from '../src/lib/modules.mjs';
import { ROLE_HOME, homeFor, loginDestination } from '../src/lib/roleAccess.mjs';

let checks = 0;
const sql = readFileSync(new URL('../supabase/migrations/146_module_switches.sql', import.meta.url), 'utf8');
const checkList = [...sql.match(/module_key in\s*\(([^)]*)\)/)[1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
const seed = [...sql.match(/insert into public\.center_modules[^;]*;/)[0].matchAll(/\('([a-z_]+)', true, true\)/g)].map(m => m[1]);
assert.deepEqual([...checkList].sort(), [...MODULE_KEYS].sort(), 'the 146 check lists the registry keys');
assert.deepEqual([...seed].sort(), [...MODULE_KEYS].sort(), 'the 146 seed (D7 = A: all on) lists the registry keys');
assert.equal(MODULE_KEYS.length, 8); assert.equal(new Set(MODULE_KEYS).size, 8);
assert.deepEqual(MODULE_KEYS, ['crm', 'dismissal', 'teacher_portal', 'family_portal', 'messages', 'assessments', 'certificates', 'portfolios']);
assert.ok(!MODULE_KEYS.includes('online'), 'D8 = A: no online switch');
for (const m of MODULES) assert.ok(m.label && m.description && m.routes.length, m.key);
checks += 7;

// Effective state: available AND enabled; missing row, unknown key, bad input → off.
const row = (module_key, available, enabled) => ({ module_key, available, enabled });
assert.deepEqual(effectiveModules(MODULE_KEYS.map(k => row(k, true, true))), ALL_ON);
const mixed = effectiveModules([row('crm', true, false), row('dismissal', false, true), row('certificates', true, true), row('unknown', true, true), null, row('messages', 'true', true)]);
assert.equal(mixed.crm, false); assert.equal(mixed.dismissal, false); assert.equal(mixed.certificates, true);
assert.equal(mixed.messages, false, 'only a real boolean true counts'); assert.equal(mixed.portfolios, false, 'missing row → off');
assert.ok(!('unknown' in mixed));
for (const bad of [null, undefined, {}, 'x']) assert.deepEqual(Object.values(effectiveModules(bad)), MODULE_KEYS.map(() => false));
assert.equal(isModuleOn(ALL_ON, 'online'), false, 'unknown key → off');
assert.equal(isModuleOn(null, 'crm'), false); assert.equal(isModuleOn(undefined, 'crm'), false);
checks += 13;

// Path ownership: prefixes, look-alikes, trailing slash, encoded or malformed paths.
const owned = { '/crm/leads': 'crm', '/crm': 'crm', '/crm/analytics/x': 'crm', '/crm/': 'crm', '/dismissal': 'dismissal',
  '/teacher-portal': 'teacher_portal', '/teacher-portal/online': 'teacher_portal', '/parent-portal/online': 'family_portal',
  '/student-portal': 'family_portal', '/communications': 'messages', '/notifications': 'messages', '/assessments': 'assessments',
  '/certificates': 'certificates', '/portfolios': 'portfolios' };
for (const [path, key] of Object.entries(owned)) { assert.equal(moduleForPath(path), key, path); checks++; }
for (const path of ['/crmx', '/crm-leads', '/dismissals', '/portfoliosx', '/certificates-x', '/%63rm/leads', '/CRM/leads', '/', '/dashboard',
  '/students', '/placement-tests', '/settings', '/online', '/online/room/x', '/activity-log', '/helpdesk', 'crm', '', null, undefined, 42]) {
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
console.log(`PASS module registry, 146 parity and destination rules (${checks} checks)`);
