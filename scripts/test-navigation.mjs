import assert from 'node:assert/strict';
import { safeReturnTo, recordHref, listHref } from '../src/lib/navigation.mjs';

const collection = listHref('/students', { payment: 'due', status: 'all_shown', page: 3, q: 'Amal' });
assert.equal(collection, '/students?payment=due&status=all_shown&page=3&q=Amal');
assert.equal(safeReturnTo(collection), collection);
assert.equal(safeReturnTo('/receipts?q=Amal&page=3'), '/receipts?q=Amal&page=3');
assert.equal(safeReturnTo('/students/00000000-0000-4000-8000-000000000001'), '/students/00000000-0000-4000-8000-000000000001');
for (const unsafe of ['//other.example', '/settings', '/students/collections?payment=due', 'https://other.example', '/students\\evil', '/students/%5cevil']) {
  assert.equal(safeReturnTo(unsafe), '/students');
}
assert.equal(recordHref('/students/1', collection), `/students/1?returnTo=${encodeURIComponent(collection)}`);
assert.equal(listHref('/receipts', { q: '', page: 1 }), '/receipts');
const studentId = '00000000-0000-4000-8000-000000000001';
const receiptId = '00000000-0000-4000-8000-000000000002';
const originalList = '/students?status=all_shown&payment=due&page=3&q=Amal';
const profile = recordHref(`/students/${studentId}`, originalList);
const receipt = recordHref(`/receipts/${receiptId}/print`, profile);
assert.equal(safeReturnTo(new URL(receipt, 'https://english-hills.local').searchParams.get('returnTo')), profile);
assert.equal(safeReturnTo(new URL(profile, 'https://english-hills.local').searchParams.get('returnTo')), originalList);
for (const path of ['/attendance?term=Sept%E2%80%93D%C3%A9c', '/assessments?q=Amal', '/finance', '/groups?session=Yearly', `/groups/${studentId}?returnTo=%2Ftimetable%3Fterm%3DEt%C3%A9`, '/timetable?term=Et%C3%A9']) {
  assert.equal(safeReturnTo(path), path);
}
// Plan UFR-r1 Release A: the three removed pages are no longer return screens.
for (const removed of ['/payroll', '/leave-requests', '/learning-assessments', '/payroll?year=2026']) {
  assert.equal(safeReturnTo(removed), '/students', removed);
}
for (const unsafe of ['/students/%2e%2e/finance', '/groups/%2fetc', '/student-portal', '/students?returnTo=https%3A%2F%2Fevil.example', `/students/${studentId}?returnTo=%2Fsettings`]) {
  assert.equal(safeReturnTo(unsafe), '/students');
}
console.log('Navigation URL regressions passed');

// Role-aware login defaults cannot reopen an unauthorized receptionist page.
const { ROLE_HOME, loginDestination, receptionistCanAccess, hasCapability } = await import('../src/lib/roleAccess.mjs');
assert.deepEqual(ROLE_HOME, {director:'/dashboard',admin:'/dashboard',receptionist:'/crm/leads',teacher:'/teacher-portal',parent:'/parent-portal',student:'/student-portal'});
assert.equal(loginDestination('receptionist', `/crm/today?lead=${studentId}`), `/crm/today?lead=${studentId}`);
assert.equal(safeReturnTo(`/crm/today?lead=${studentId}`), `/crm/today?lead=${studentId}`);
for (const [role, home] of Object.entries(ROLE_HOME)) assert.equal(loginDestination(role), home);
assert.equal(loginDestination('pending', '/students'), '/unauthorized');
for (const path of ['/crm/today', '/crm/leads', '/students', '/students-directory', '/students/new',
  '/settings', '/placement-tests', '/groups', '/timetable', '/attendance',
  '/assessments', '/receipts', '/receipts/new', '/teachers', '/helpdesk',
  '/students/00000000-0000-0000-0000-000000000001',
  '/students/00000000-0000-0000-0000-000000000001/edit',
  '/groups/00000000-0000-0000-0000-000000000001',
  '/teachers/00000000-0000-0000-0000-000000000001',
  '/teachers/00000000-0000-0000-0000-000000000001/edit',
  '/receipts/00000000-0000-0000-0000-000000000001/print']) {
  assert.equal(receptionistCanAccess(path), true);
  assert.equal(loginDestination('receptionist', path), path);
}
// RPW-r2 stage 3: the dossier and teaching pages she now uses.
for (const path of ['/dismissal', '/portfolios', '/certificates', '/teachers/new']) {
  assert.equal(receptionistCanAccess(path), true, path);
  assert.equal(loginDestination('receptionist', path), path);
}
// RPW-r2 stage 4: communication, dashboard and reports (without finance).
for (const path of ['/communications', '/notifications', '/dashboard', '/reports']) {
  assert.equal(receptionistCanAccess(path), true, path);
  assert.equal(loginDestination('receptionist', path), path);
}
for (const capability of ['canMessageAnyAddress', 'canViewPortalConversations', 'canDeleteCommunications',
  'canViewFinanceCorrections', 'canViewTeacherWorkload', 'canViewFinanceAnalytics']) {
  assert.equal(hasCapability('receptionist', capability), false, capability);
  for (const role of ['director', 'admin']) assert.equal(hasCapability(role, capability), true, capability);
}
for (const path of ['/activity-log', '/finance', '/students/import', '/students/00000000-0000-0000-0000-000000000001/delete',
  '/teachers/00000000-0000-0000-0000-000000000001/payroll', '/payroll',
  // Plan UFR-r1 Release A: removed pages send the receptionist home.
  '/leave-requests', '/learning-assessments',
  '/receipts/deletions', '/receipts/00000000-0000-0000-0000-000000000001/delete',
  '/settings/users', '/settings?tab=users', '/integrations', '/crm/analytics', '/crm/integrations/lifecycle',
  '/students/%2fetc', '/groups/not-a-uuid', '/crm/today/anything', '/crm/leads/anything', '/helpdesk/anything',
  'https://example.invalid/crm/today', 'javascript:alert(1)', '//example.com', '/\\example.com']) {
  assert.equal(loginDestination('receptionist', path), '/crm/leads');
}
for (const role of ['director', 'admin', 'receptionist']) {
  for (const capability of ['canManageStudents','canManageGroups','canManageFinanceOperations','canManageTeacherOperations'])
    assert.equal(hasCapability(role, capability), true);
}
// The reception guide is read-only help for operations staff; family, teacher and unknown roles never reach it.
for (const role of ['director', 'admin', 'receptionist']) assert.equal(hasCapability(role, 'canViewHelp'), true);
for (const role of ['teacher', 'parent', 'student', 'pending', null]) assert.equal(hasCapability(role, 'canViewHelp'), false);
for (const role of ['teacher','parent','student','pending',null]) {
  for (const capability of ['canManageStudents','canManageFinanceOperations','canManageTeacherOperations'])
    assert.equal(hasCapability(role, capability), false);
}
for (const capability of ['canViewFinanceAnalytics','canManageUsers','canManageSystemSettings',
  'canViewTeacherCompensation','canManagePayroll','canManageIntegrations','canCorrectFinance',
  'canImportStudents','canExportStudents','canIssueCertificates','canDecideLeaveRequests','canWriteStudentRecords'])
  assert.equal(hasCapability('receptionist', capability), false);
// RPW-r2 item 2: programme, level and source while the learner is in no group (the admin rule).
assert.equal(hasCapability('receptionist', 'canEditStudentProgramme'), true);
for (const role of ['director', 'admin']) {
  for (const capability of ['canImportStudents', 'canExportStudents', 'canEditStudentProgramme'])
    assert.equal(hasCapability(role, capability), true);
}
assert.equal(hasCapability('director', 'canCorrectFinance'), true);
assert.equal(hasCapability('admin', 'canCorrectFinance'), false);
assert.equal(hasCapability('director', 'unknown'), false);
console.log('PASS receptionist login destinations and exact operational route boundaries');

// Enrollment at payment (D6 « Removed »): the pre-enrollment page is gone with its sidebar entry,
// route policy entry and return-target entry. /enrollments is an unlisted route: the receptionist is
// sent home by the middleware, admin and director reach Next's not-found (no page file, no rule).
{
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  const { RECEPTIONIST_ROUTES } = await import('../src/lib/roleAccess.mjs');
  const src = new URL('../src/', import.meta.url);
  assert.equal(existsSync(new URL('app/(admin)/enrollments', src)), false, 'the /enrollments page is deleted');
  assert.equal(RECEPTIONIST_ROUTES.includes('/enrollments'), false);
  for (const path of ['/enrollments', '/enrollments/', `/enrollments/${studentId}`, '/enrollments?status=Submitted']) {
    assert.equal(receptionistCanAccess(path), false, path);
    assert.equal(loginDestination('receptionist', path), '/crm/leads', path);
  }
  for (const role of ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student', 'pending', null]) {
    assert.equal(hasCapability(role, 'canManageAdmissions'), false, 'the /enrollments-only capability is gone');
  }
  assert.equal(safeReturnTo('/enrollments'), '/students', 'never a return target');
  assert.equal(safeReturnTo('/enrollments?status=Submitted'), '/students');
  const middleware = readFileSync(new URL('middleware.js', src), 'utf8');
  assert.doesNotMatch(middleware, /enrollments/, 'no middleware rule: admin/director fall through to not-found');
  const sidebar = readFileSync(new URL('components/layout/Sidebar.jsx', src), 'utf8');
  assert.doesNotMatch(sidebar, /Formulaire public|href: '\/inscription'/, 'no « Formulaire public » entry');
  // No screen links to the retired page (sidebar, dashboard card and quick action, report action list).
  const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? files(new URL(entry.name + '/', dir)) : /\.(?:jsx?|mjs)$/.test(entry.name) ? [new URL(entry.name, dir)] : []);
  const linking = files(src).filter(file => /['"`]\/enrollments(?:[/?#'"`]|$)/m.test(readFileSync(file, 'utf8')))
    .map(file => file.pathname.split('/src/')[1]);
  assert.deepEqual(linking, [], 'no link to /enrollments remains');
  console.log('PASS /enrollments retired: no page, menu, route, capability or link; unlisted-route behaviour');
}

// Online learning (plan OL-r4 D13): operations run lessons, management sets up courses,
// one exact room form for every operational role, a portal online section for families.
const { isOnlineRoomPath, familyCanAccess } = await import('../src/lib/roleAccess.mjs');
const lessonId = '00000000-0000-4000-8000-000000000501';
for (const role of ['director', 'admin', 'receptionist']) assert.equal(hasCapability(role, 'canManageOnlineLessons'), true);
for (const role of ['director', 'admin']) assert.equal(hasCapability(role, 'canManageOnlineCourses'), true);
for (const role of ['receptionist', 'teacher', 'parent', 'student', 'pending', null]) assert.equal(hasCapability(role, 'canManageOnlineCourses'), false);
for (const role of ['teacher', 'parent', 'student', 'pending', null]) assert.equal(hasCapability(role, 'canManageOnlineLessons'), false);
for (const path of ['/online', `/online/${studentId}`, `/online/room/${lessonId}`]) {
  assert.equal(receptionistCanAccess(path), true, path); assert.equal(loginDestination('receptionist', path), path);
}
for (const path of ['/online/room', '/online/room/not-a-uuid', `/online/room/${lessonId}/x`, `/online/${studentId}/edit`, '/online/new', '/teacher-portal/online', '/parent-portal/online', '/student-portal/online']) {
  assert.equal(receptionistCanAccess(path), false, path); assert.equal(loginDestination('receptionist', path), '/crm/leads');
}
assert.equal(isOnlineRoomPath(`/online/room/${lessonId}`), true);
for (const path of ['/online/room', `/online/room/${lessonId}/`, `/online/room/${lessonId}x`, `//online/room/${lessonId}`, '/online', null]) assert.equal(isOnlineRoomPath(path), false);
assert.equal(familyCanAccess('parent', '/parent-portal/online'), true);
assert.equal(familyCanAccess('student', '/student-portal/online'), true);
assert.equal(familyCanAccess('parent', `/online/room/${lessonId}`), true);
assert.equal(familyCanAccess('student', '/parent-portal/online'), false);
assert.equal(familyCanAccess('parent', '/parent-portal/online/x'), false);
assert.equal(familyCanAccess('teacher', `/online/room/${lessonId}`), false, 'teachers use their own allowlist');
assert.equal(familyCanAccess('pending', `/online/room/${lessonId}`), false);
assert.equal(familyCanAccess(undefined, '/settings'), false);
assert.equal(safeReturnTo('/online'), '/online');
assert.equal(safeReturnTo(`/online/${studentId}?returnTo=%2Fonline`), `/online/${studentId}?returnTo=%2Fonline`);
assert.equal(safeReturnTo(`/online/room/${lessonId}`), '/students', 'the room is never a return target');
console.log('PASS online learning route policy: capabilities, exact room form, family sections');

// E-mail link page (plan ELW-r3): public in the middleware only; never a role home, a
// receptionist route or a default destination.
assert.ok(!Object.values(ROLE_HOME).some(path => path.startsWith('/auth')));
for (const path of ['/auth/confirm', '/auth', '/auth/confirm/x']) assert.equal(receptionistCanAccess(path), false, path);
assert.equal(loginDestination('receptionist', '/auth/confirm?token_hash=x&type=invite'), '/crm/leads');
assert.equal(loginDestination('pending', '/auth/confirm'), '/unauthorized');
for (const role of Object.keys(ROLE_HOME)) assert.equal(loginDestination(role), ROLE_HOME[role]);
console.log('PASS e-mail link page is never a role home nor a receptionist route');

assert.equal(safeReturnTo('/crm/leads?view=mine&layout=list&lead=00000000-0000-0000-0000-000000000001'), '/crm/leads?view=mine&layout=list&lead=00000000-0000-0000-0000-000000000001');
assert.equal(safeReturnTo('/crm/leads/anything'), '/students');
