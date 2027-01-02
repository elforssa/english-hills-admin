// Invitations waiting for a first sign-in (walk-through finding 16, 2026-12-28). Display only:
// Settings › Utilisateurs and › Inviter read public.pending_roles with the signed-in person's own
// session, under the existing rule (admin and director may read it, migration 041 as amended by
// 124). Nothing here writes, sends or decides who may do what (the database decides; the cancel
// helpers at the end only hide what it would refuse). Pure: the node tests run it.
import { formatCentre } from './centreClock.mjs';

export const ROLE_LABELS = Object.freeze({
  director: 'Directeur', admin: 'Admin', receptionist: 'Accueil', teacher: 'Enseignant', parent: 'Parent', student: 'Apprenant',
});
export const PENDING_ACCOUNT_LABEL = 'En attente d’activation';
export const INVITATION_STATUS_LABELS = Object.freeze({ waiting: 'En attente', expired: 'Expirée' });
export const INVITATIONS_UNAVAILABLE = 'Liste des invitations indisponible. Actualisez la page pour réessayer.';

const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();

/** A role's French name; an unknown value reads « Rôle inconnu », never the raw text. */
export function roleLabel(role) {
  return ROLE_LABELS[role] || 'Rôle inconnu';
}

/** 'expired' once expires_at has passed, else 'waiting' (no expiry = waiting). */
export function invitationState(row, now = new Date()) {
  const expires = row?.expires_at ? new Date(row.expires_at) : null;
  return expires && Number.isFinite(expires.getTime()) && expires.getTime() <= now.getTime() ? 'expired' : 'waiting';
}

/** The invitation queued for a profile: same target account, else same e-mail (trimmed, case ignored). */
export function invitationForUser(user, rows) {
  if (!user || !Array.isArray(rows)) return null;
  const email = normalizeEmail(user.email);
  return rows.find((row) => row?.target_user_id && row.target_user_id === user.id)
    || (email ? rows.find((row) => normalizeEmail(row?.email) === email) : null)
    || null;
}

/** The line under a pending account in Utilisateurs: the invited role and the invitation's state. */
export function pendingAccountDetail(user, rows, now = new Date()) {
  const invitation = invitationForUser(user, rows);
  if (!invitation) return 'Aucune invitation en attente pour cette adresse';
  const role = `Invité comme ${roleLabel(invitation.role)}`;
  return invitationState(invitation, now) === 'expired' ? `${role} · invitation expirée : renvoyez-la depuis « Inviter »` : role;
}

/** Waiting invitations first, newest first within each state. */
export function sortInvitations(rows, now = new Date()) {
  const time = (row) => new Date(row?.created_at || 0).getTime() || 0;
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    const order = Number(invitationState(a, now) === 'expired') - Number(invitationState(b, now) === 'expired');
    return order || time(b) - time(a);
  });
}

/** 'JJ/MM/AAAA' of a stored instant, or '' when it cannot be read. */
export function invitationDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return '';
  return formatCentre(date, 'fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ── Cancelling an invitation (plan GCI-r1, migration 153) ────────────────────────────────────
// Display only: the database decides (cancel_invitation, cancel_family_invitation,
// remove_pending_account); these helpers only hide what it would refuse. Who may send may cancel (D6):
// the director any invitation, the admin a parent, learner or teacher invitation.
const ADMIN_CANCELLABLE = Object.freeze(['parent', 'student', 'teacher']);

/** True when this role may cancel this invitation line, judged on the line's role. */
export function canCancelInvitation(actorRole, row) {
  if (!row?.role) return false;
  return actorRole === 'director' || (actorRole === 'admin' && ADMIN_CANCELLABLE.includes(row.role));
}

/**
 * The action offered on an account « En attente d’activation » in Utilisateurs: 'cancel' its invitation
 * (when this role may), 'remove' the account when no invitation is left (D7: director and admin), or null.
 */
export function pendingAccountAction(actorRole, user, rows) {
  if (user?.role !== 'pending' || !['director', 'admin'].includes(actorRole)) return null;
  const invitation = invitationForUser(user, rows);
  if (invitation) return canCancelInvitation(actorRole, invitation) ? { kind: 'cancel', invitation } : null;
  return { kind: 'remove' };
}

export const CANCEL_INVITATION_LABEL = 'Annuler l’invitation';
export const REMOVE_PENDING_ACCOUNT_LABEL = 'Supprimer ce compte';

/** The confirmation before a cancellation names the address (plan GCI-r1, UI impact). */
export function cancelInvitationConfirm(email) {
  return `Annuler l’invitation de ${String(email ?? '').trim()} ? Le lien déjà envoyé ne fonctionnera plus.`;
}

/** The confirmation before removing a waiting account with no invitation left. */
export function removePendingAccountConfirm(email) {
  return `Supprimer le compte en attente d’activation de ${String(email ?? '').trim()} ? Pour lui donner accès, il faudra l’inviter à nouveau.`;
}

/** The message after a cancellation (accueil receives { cancelled } only). */
export function cancelInvitationDone(result) {
  return result?.accountRemoved ? 'Invitation annulée. Le lien déjà envoyé ne fonctionne plus.' : 'Invitation annulée.';
}

/** The message after removing a waiting account: removed, or kept because data refers to it. */
export function removePendingAccountDone(result) {
  return result?.removed
    ? 'Compte en attente supprimé.'
    : 'Ce compte n’a pas pu être supprimé : des données y sont rattachées. Contactez le support.';
}

// Auth refuses to invite an address it already knows (an account left without a profile, pull request
// #140). The invitation route then answers this sentence instead of « Envoi non confirmé ».
export const ADDRESS_KNOWN_TO_AUTH = 'Un compte existe déjà pour cette adresse. Contactez le support.';

/** True for Auth's « this address is already registered » refusal of an invitation. */
export function isAddressKnownToAuth(error) {
  if (!error) return false;
  return ['email_exists', 'user_already_exists'].includes(error.code)
    || /already (been )?registered|already exists/i.test(String(error.message || ''));
}
