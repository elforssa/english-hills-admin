// Formule/Premium retirement absence guard (plan premium-retirement.md, Release A),
// extended to payroll, leave requests and learning-style assessments (plan
// unused-features-removal.md UFR-r1, Release A). Scans every application source file,
// the receipt PDF/e-mail builders and the Edge Functions. Dependency-free; run by `npm test`.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceExtensions = /\.(?:js|jsx|mjs|cjs|ts|tsx|css|json|html)$/;

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : sourceExtensions.test(name) ? [path] : [];
  });
}

const scanned = [...files(join(root, 'src')), ...files(join(root, 'supabase/functions'))];
for (const required of ['src/lib/receiptPdf.js', 'src/lib/receiptPresentation.js', 'supabase/functions/sendReceiptEmail/index.ts']) {
  assert(scanned.includes(join(root, required)), `guard must scan ${required}`);
}

// Each rule is a retired concept. "Formulaire" (a form) is not a formule.
// `Standard` has no remaining legitimate use in these files: every former
// occurrence was a formule option, default, badge, export value or fallback.
// Any future occurrence must be reviewed and added here with its reason.
const rules = [
  ['Premium (any case, including premium_ and /premium-sessions)', /premium/i],
  ['Formule as a word', /\bformules?\b/i],
  ['plan_type / planType', /\bplan_type\b|\bplanType\b/],
  ['Standard as a formule value', /\bStandard\b/],
];
// UFR-r1 Release A: payroll, leave requests and learning-style assessments. The tables
// stay until Release B (migration 144); no application code may name them.
const ufrRules = [
  ['payroll', /payroll/i],
  ['leave_request / LeaveRequest / leave-requests', /leave_requests?|LeaveRequests?|leave-requests/],
  ['learning_assessment / LearningAssessment / learning-assessments', /learning_assessments?|LearningAssessments?|learning-assessments/],
  ['« Paie & RH »', /Paie (?:&|&amp;) RH/],
  ['« Congés & absences »', /Congés (?:&|&amp;) absences/],
  ["« Profils d'apprentissage » / learning-style tab", /(?:Profils?|Styles?) d['’]apprentissage/i],
];
rules.push(...ufrRules);

// Line-precise exceptions: [relative path, rule label, exact line pattern, reason].
// Each must match at least once, so a stale exception fails the guard.
// TeacherForm.jsx (pay fields, owner decision), sentry-scrub.js (pay keys in its redaction
// list) and the online page (« Base de la paie manuelle ») are kept on purpose and match no rule.
const allowed = [
  ['src/lib/roleAccess.mjs', 'payroll', /^  canManagePayroll: \{ sql: 'manage_payroll', roles: management \},$/,
    'capability kept in both lists until Release B removes it with the SQL row (ADR-018 parity)'],
  ['src/lib/roleAccess.mjs', 'leave_request / LeaveRequest / leave-requests', /^  canViewLeaveRequests: \{ sql: 'view_leave_requests', roles: operations \},$/,
    'capability kept in both lists until Release B removes it with the SQL row (ADR-018 parity)'],
  ['src/lib/roleAccess.mjs', 'leave_request / LeaveRequest / leave-requests', /^  canDecideLeaveRequests: \{ sql: 'decide_leave_requests', roles: management \},$/,
    'capability kept in both lists until Release B removes it with the SQL row (ADR-018 parity)'],
];
const used = new Set();

const violations = [];
for (const path of scanned) {
  const name = relative(root, path);
  readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
    for (const [label, pattern] of rules) {
      if (!pattern.test(line)) continue;
      const exception = allowed.findIndex(([file, rule, exact]) => file === name && rule === label && exact.test(line));
      if (exception >= 0) used.add(exception);
      else violations.push(`${name}:${index + 1}: ${label}: ${line.trim().slice(0, 120)}`);
    }
  });
}
assert.deepEqual(violations, [], `Retired Formule/Premium, payroll, leave or learning-style references remain:\n${violations.join('\n')}`);
assert.deepEqual(allowed.map((_, i) => used.has(i)), allowed.map(() => true), 'every exception is still needed');

// The modules themselves are gone.
for (const removed of ['src/app/(admin)/premium-sessions', 'src/components/premium',
  'src/app/(admin)/payroll', 'src/app/(admin)/leave-requests', 'src/app/(admin)/learning-assessments',
  'src/app/api/admin/payroll', 'src/lib/payroll']) {
  assert(!existsSync(join(root, removed)), `${removed} must be deleted`);
}

// The removed route is in no allowlist: restricted roles fall back to their home.
const { receptionistCanAccess, loginDestination } = await import('../src/lib/roleAccess.mjs');
const { safeReturnTo } = await import('../src/lib/navigation.mjs');
const retiredRoute = ['', 'premium-sessions'].join('/');
assert.equal(receptionistCanAccess(retiredRoute), false);
assert.equal(loginDestination('receptionist', retiredRoute), '/crm/leads');
assert.notEqual(safeReturnTo(retiredRoute), retiredRoute);
// UFR-r1: the three removed pages are in no allowlist and are no return screen.
for (const route of ['/payroll', '/leave-requests', '/learning-assessments']) {
  assert.equal(receptionistCanAccess(route), false, route);
  assert.equal(loginDestination('receptionist', route), '/crm/leads', route);
  assert.notEqual(safeReturnTo(route), route, route);
}
// UFR-r1 Release A keeps the three capabilities in JavaScript (Release B removes them with SQL).
const { CAPABILITIES } = await import('../src/lib/roleAccess.mjs');
assert.deepEqual(['canManagePayroll', 'canViewLeaveRequests', 'canDecideLeaveRequests'].map(c => CAPABILITIES[c]?.sql),
  ['manage_payroll', 'view_leave_requests', 'decide_leave_requests']);

// Notification rows of the retired type (kept until Release B) show the generic label, never raw type text.
const read = path => readFileSync(join(root, path), 'utf8');
assert.match(read('src/app/(admin)/notifications/page.jsx'), /\{TYPE_LABELS\[n\.type\] \|\| TYPE_LABELS\.general\}/);
for (const portal of ['teacher-portal', 'parent-portal', 'student-portal']) {
  const source = read(`src/app/(admin)/${portal}/page.jsx`);
  assert.match(source, /\{NOTIF_TYPE_LABELS\[n\.type\] \|\| NOTIF_TYPE_LABELS\.general\}/, `${portal} notification fallback`);
  assert.doesNotMatch(source, /NOTIF_TYPE_LABELS\[n\.type\] \|\| n\.type/, `${portal} must not print raw type text`);
}

console.log(`PASS Formule/Premium, payroll, leave and learning-style absence guard over ${scanned.length} source files; retired routes unreachable for restricted roles`);
