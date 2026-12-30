// Invitations waiting for a first sign-in (walk-through finding 16, 2026-12-28). Display only:
// Settings › Utilisateurs and › Inviter read public.pending_roles with the signed-in person's own
// session, under the existing rule (admin and director may read it, migration 041 as amended by
// 124). Nothing here writes, sends or decides who may do what. Pure: the node tests run it.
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
