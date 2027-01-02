// Cancelling an invitation, client side (plan GCI-r1 PR 2, migration 153). The database decides who
// may cancel; these helpers only hide what it would refuse. Pure checks plus source checks on the
// three screens, the invite route and the journal wording. No database, no browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(root + path, 'utf8');
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (v, m) => { assert.ok(v, m); checks++; };

const I = await import('../src/lib/invitations.mjs');
const ROLES = ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'];

// ── Who is offered « Annuler » (mirrors cancel_invitation: director any role, admin parent/student/teacher)
for (const actor of [...ROLES, null, undefined, 'pending']) {
  for (const role of ROLES) {
    const expected = actor === 'director' || (actor === 'admin' && ['parent', 'student', 'teacher'].includes(role));
    eq(I.canCancelInvitation(actor, { id: 'x', role }), expected, `${actor} may cancel a ${role} invitation: ${expected}`);
  }
}
eq(I.canCancelInvitation('director', null), false, 'no row, no action');
eq(I.canCancelInvitation('director', {}), false, 'a row without a role, no action');

// ── A waiting account in Utilisateurs (D7)
const user = { id: 'u1', email: 'Wait@Example.invalid', role: 'pending' };
const line = (role, extra = {}) => ({ id: 'l1', email: 'wait@example.invalid', role, target_user_id: null, ...extra });
eq(I.pendingAccountAction('director', user, []), { kind: 'remove' }, 'no line left: remove');
eq(I.pendingAccountAction('admin', user, []), { kind: 'remove' }, 'admin removes too (D7)');
eq(I.pendingAccountAction('receptionist', user, []), null, 'accueil never sees Utilisateurs actions');
eq(I.pendingAccountAction('director', { ...user, role: 'parent' }, []), null, 'an account with a role: nothing here');
eq(I.pendingAccountAction('director', user, [line('admin')]), { kind: 'cancel', invitation: line('admin') }, 'director cancels a staff line');
eq(I.pendingAccountAction('admin', user, [line('admin')]), null, 'admin may not cancel a staff line, and may not remove while it exists');
eq(I.pendingAccountAction('admin', user, [line('parent')]), { kind: 'cancel', invitation: line('parent') }, 'admin cancels a parent line');
eq(I.pendingAccountAction('director', user, [line('teacher', { email: 'other@example.invalid', target_user_id: 'u1' })]).kind, 'cancel', 'a line found by its account');

// ── Sentences
eq(I.CANCEL_INVITATION_LABEL, 'Annuler l’invitation');
eq(I.REMOVE_PENDING_ACCOUNT_LABEL, 'Supprimer ce compte');
eq(I.cancelInvitationConfirm(' p@example.invalid '), 'Annuler l’invitation de p@example.invalid ? Le lien déjà envoyé ne fonctionnera plus.', 'the plan’s confirmation, naming the address');
ok(I.removePendingAccountConfirm('p@example.invalid').includes('p@example.invalid'), 'the removal confirmation names the address');
eq(I.cancelInvitationDone({ cancelled: true }), 'Invitation annulée.', 'accueil’s answer');
ok(I.cancelInvitationDone({ cancelled: true, accountRemoved: true }).startsWith('Invitation annulée.'));
eq(I.removePendingAccountDone({ removed: true }), 'Compte en attente supprimé.');
ok(/support/.test(I.removePendingAccountDone({ removed: false })), 'a kept account says why');

// ── Auth's « already registered » refusal (#140)
for (const error of [{ code: 'email_exists' }, { code: 'user_already_exists' }, { message: 'A user with this email address has already been registered' }, { message: 'User already registered' }]) {
  eq(I.isAddressKnownToAuth(error), true, `known address: ${JSON.stringify(error)}`);
}
for (const error of [null, undefined, {}, { code: 'over_email_send_rate_limit', message: 'rate' }, { message: 'timeout' }]) {
  eq(I.isAddressKnownToAuth(error), false, `not a known address: ${JSON.stringify(error)}`);
}
eq(I.ADDRESS_KNOWN_TO_AUTH, 'Un compte existe déjà pour cette adresse. Contactez le support.', 'the plan’s sentence');

// ── portal.js calls the three reviewed commands, by name, with the caller's session
const portal = read('src/lib/portal.js');
ok(/rpc\('cancel_invitation', \{ p_invitation_id: invitationId \}\)/.test(portal), 'cancelInvitation');
ok(/rpc\('cancel_family_invitation', \{ p_link_id: linkId \}\)/.test(portal), 'cancelFamilyInvitation');
ok(/rpc\('remove_pending_account', \{ p_user_id: userId \}\)/.test(portal), 'removePendingAccount');
ok(!/remove_roleless_account/.test(portal), 'the private helper is never called from the client');

// ── Screens
const settings = read('src/app/(admin)/settings/page.jsx');
ok(/canCancelInvitation\(currentUser\?\.role, inv\)/.test(settings), '« Annuler » only on lines this role may cancel');
ok(/pendingAccountAction\(currentUser\?\.role, u, invitations\.rows\)/.test(settings), 'Utilisateurs offers cancel or remove');
ok(/window\.confirm\(cancelInvitationConfirm\(invitation\.email\)\)/.test(settings), 'confirmation before a cancellation');
ok(/window\.confirm\(removePendingAccountConfirm\(user\.email\)\)/.test(settings), 'confirmation before a removal');
ok(!/supabase-admin|getServiceRoleClient|PendingRole\.(create|update|delete|upsert)/.test(settings), 'no privileged client, no direct write to the queue');
const panel = read('src/components/students/FamilyLinksPanel.jsx');
ok(/canInvite && link\.status === 'pending'/.test(panel), '« Annuler l’invitation » on a waiting line, for the roles that may invite a family');
ok(/cancelFamilyInvitation\(link\.id\)/.test(panel) && /window\.confirm\(cancelInvitationConfirm\(link\.account_email\)\)/.test(panel), 'family cancel confirms with the address');

// ── Invite route: the known-address sentence; no new service-key use
const route = read('src/app/api/admin/invite/route.js');
ok(/if \(isAddressKnownToAuth\(inviteError\)\) return NextResponse\.json\(\{ error: ADDRESS_KNOWN_TO_AUTH \}, \{ status: 409 \}\);/.test(route), 'known address answers its own sentence');
eq((route.match(/getServiceRoleClient\(/g) || []).length, 2, 'the same two service-key uses as before (no new one)');
ok(!/auth\.admin\.deleteUser|pending_roles/.test(route), 'the route removes nothing itself');

// ── Journal: « Invitation annulée »
const L = await import('../src/lib/ui/activityLog.mjs');
const cancelled = { action: 'DELETE', target_table: 'pending_roles', changed_columns: ['account', 'cancelled', 'expires_at', 'invited_by', 'links_removed', 'role', 'sent_at', 'student_ids', 'teacher_id'] };
eq(L.rowActionLabel(cancelled), 'Invitation annulée', 'a cancelled invitation');
eq(L.rowActionLabel({ ...cancelled, changed_columns: ['role'] }), 'Suppression', 'another deletion of a line');
eq(L.rowActionLabel({ ...cancelled, target_table: 'profiles' }), 'Suppression', 'a deleted account');
eq(L.rowActionLabel({ action: 'UPDATE', target_table: 'pending_roles', changed_columns: ['cancelled'] }), 'Modification');
eq(L.rowActionLabel(null), '—', 'no row');
for (const key of cancelled.changed_columns) ok(L.hasFrenchLabel('field', key), `journal key ${key} has a French label`);
ok(/\{rowActionLabel\(r\)\}/.test(read('src/app/(admin)/activity-log/page.jsx')), 'the journal page names each line with rowActionLabel');
// The journal keys are exactly those the migration writes.
const migration = read('supabase/migrations/153_cancel_invitation.sql');
for (const key of cancelled.changed_columns) ok(migration.includes(`'${key}'`), `migration 153 writes ${key}`);

console.log(`PASS cancel invitation client (${checks} checks)`);
