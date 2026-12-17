// Sender rules of /api/email/send (plan PRF-r2 D7, Q5 = A). Pure, so the
// fixed-sender and no-Reply-To rules are unit-tested (scripts/test-portal-readiness-unit.mjs).
import { sanitizeDisplayName } from './displayName.mjs';

// The verified address inside RESEND_FROM_ADDRESS ("Name <address>" or a bare address).
export function senderAddress(fromSetting) {
  if (!fromSetting) return null;
  return (fromSetting.match(/<([^>]+)>/) || [null, fromSetting])[1].trim();
}

// Staff: their sanitised profile name, replies to the office mailbox, never to a person.
export function staffEmailOptions({ profileName, sender, office, html = false }) {
  const options = {};
  if (html) options.html = true;
  if (office) options.replyTo = office;
  const name = sanitizeDisplayName(profileName);
  if (name && sender) options.from = `${name} <${sender}>`;
  return options;
}

// Portal notice: the centre's short name as sender (plan BRC-r4 PR 2, group F; from the
// identity record, never typed here), no Reply-To, the sender named by the message's
// server-set from_name; the caller's `to` never matters. Without a short name nothing is
// made (invariant 11): the route refuses the e-mail when the identity read fails.
export function portalNoticeEmail({ fromName, subject, body, sender, shortName }) {
  const centre = sanitizeDisplayName(shortName);
  if (!centre) throw new Error('portalNoticeEmail: the centre identity is required');
  const from = sanitizeDisplayName(fromName) || centre;
  return {
    subject: `Nouveau message ${centre} : ${subject}`,
    body: `Bonjour,\n\n${from} vous a envoyé un message via votre espace ${centre} :\n\n${body}\n\nConnectez-vous à votre espace pour répondre.`,
    options: sender ? { from: `${centre} <${sender}>` } : {},
  };
}
