// Printed documents and e-mails made from the centre's identity (plan BRC-r4 PR 2: groups
// C, E and F). Pure: no React, no network. With the seed, every text here is character for
// character today's (scripts/test-centre-documents.mjs compares with the baseline).
//
// Invariant 11 (BRC-r4): no printed document and no e-mail is made from an identity that is
// not loaded. documentIdentity() is the one gate the browser callers use before they print
// or send; the server callers refuse on a failed read (src/app/api/email/send/route.js).
import { addressLine } from './identity.mjs';

/** Shown while the identity is still being read (the control waits). */
export const IDENTITY_LOADING_MESSAGE = 'Informations du centre en cours de chargement. Patientez un instant.';
/** Shown when the identity could not be read: nothing is printed or sent. */
export const IDENTITY_UNAVAILABLE_MESSAGE = 'Informations du centre indisponibles : rien n’a été imprimé ni envoyé. Rechargez la page puis réessayez.';

/** → the identity when it is loaded, else null. */
export function documentIdentity(identity) {
  return identity?.status === 'loaded' && identity.available === true && identity.name && identity.short_name ? identity : null;
}

/** → null when printing or sending may proceed, else the French message to show. */
export function identityRefusal(identity) {
  if (documentIdentity(identity)) return null;
  return identity?.status === 'loading' ? IDENTITY_LOADING_MESSAGE : IDENTITY_UNAVAILABLE_MESSAGE;
}

/** A save that sends a one-time e-mail (a level test's result) waits while the identity loads:
 *  otherwise the record would be saved and its e-mail never sent. → true while it must wait. */
export function resultSaveWaits(sendsEmail, identity) {
  return Boolean(sendsEmail) && identity?.status === 'loading';
}

// ── Printed documents (group C) ──────────────────────────────────────────────

/** The lines a certificate and a report card print about the centre. */
export function printedIdentity(identity) {
  const id = documentIdentity(identity);
  if (!id) return null;
  return {
    name: id.name,
    shortName: id.short_name,
    address: addressLine(id),
    email: id.email,
    /** Default signatory of a new certificate (stored with it) and the report card's signature line. */
    signatory: `Direction ${id.short_name}`,
    /** The certificate's line under the signatory. */
    direction: `Direction — ${id.name}`,
  };
}

// ── E-mails written in the browser (group E) ─────────────────────────────────

const subjectOf = (id, rest) => `[${id.short_name}] ${rest}`;
const signatureOf = (id) => `— ${id.name}`;

function loadedOrThrow(identity) {
  const id = documentIdentity(identity);
  if (!id) throw new Error(identityRefusal(identity));
  return id;
}

/** certificates: the family is told a certificate was issued. */
export function certificateEmail(identity, { level, studentName, term, year }) {
  const id = loadedOrThrow(identity);
  return {
    subject: subjectOf(id, `Certificat ${level} — ${studentName}`),
    body:
      `Bonjour,\n\n` +
      `Nous avons le plaisir de vous informer que le certificat de niveau ${level} ` +
      `de ${studentName} a été émis (Terme : ${term}, Année : ${year}).\n\n` +
      `Vous pourrez récupérer une copie imprimée auprès du secrétariat.\n\n` +
      `${signatureOf(id)}\n${addressLine(id)}`,
  };
}

/** dismissal: the parent is told who collected the learner. */
export function dismissalEmail(identity, { studentName, time, adultName, relation, staffName }) {
  const id = loadedOrThrow(identity);
  return {
    subject: subjectOf(id, `Sortie confirmée — ${studentName}`),
    body:
      `Bonjour,\n\n` +
      `Nous vous confirmons que ${studentName} a été récupéré(e) ` +
      `à ${time} par ` +
      `${adultName} (${relation}).\n\n` +
      `Responsable ${id.short_name} : ${staffName}\n\n` +
      `Si cette information vous semble incorrecte, contactez le centre immédiatement.\n\n` +
      `${signatureOf(id)}`,
  };
}

/** notifications and communications: a free message with a greeting and the signature. */
export function staffMessageEmail(identity, { subject, recipientName, message }) {
  const id = loadedOrThrow(identity);
  return {
    subject: subjectOf(id, subject),
    body: `Bonjour ${recipientName || ''},\n\n${message}\n\n—\n${id.name}`,
  };
}

/** PlacementTestModal and StudentTestDialog: the level test's result. */
export function placementResultEmail(identity, { studentName, level, score, notes }) {
  const id = loadedOrThrow(identity);
  return {
    subject: subjectOf(id, 'Résultat de test de niveau'),
    body:
      `Bonjour,\n\n` +
      `Le test de niveau de ${studentName || ''} est disponible.\n\n` +
      `Niveau recommandé : ${level || '—'}\n` +
      (score != null ? `Score : ${score}\n` : '') +
      (notes ? `\nNotes de l'examinateur :\n${notes}\n` : '') +
      `\nVous serez contacté(e) pour la suite (affectation à un groupe).\n\n` +
      `${signatureOf(id)}`,
  };
}
