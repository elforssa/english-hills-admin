// The room page's cards, the screens shown instead of the room (UI/UX audit of
// 2026-11-29, step 2, P1-11). Pure, so the unit checks read the same rules as the page.
//  - One exit: while a card is shown, the page's top « Quitter le cours » is hidden and the
//    card carries its own way out (« Quitter », or « Revenir à mes cours » on a card that
//    returns to the lessons by itself).
//  - A cancelled lesson says so and that the learner is going back; the learner did not
//    leave.
//  - The room not open yet: « Réessayer » waits for the opening time, by the server's clock
//    (the join response's `Date` header; the device's clock without it: step 3).
//  - Not enrolled: one next step, the front desk.
//  - Opening and loading show a spinner.
import { ONLINE_REASON_TEXT } from './reasons.mjs';

export const ROOM_CARD_TEXT = Object.freeze({
  cancelled: 'Ce cours est annulé. Vous allez revenir à vos cours.',
  backToLessons: 'Revenir à mes cours',
  contactDesk: 'Contactez l’accueil.',
  left: 'Vous avez quitté la salle.',
  opening: 'Ouverture de la salle…',
  loading: 'Chargement de la salle…',
  leaveQuestion: 'Vous sortirez de la salle pour tout le cours. Vous pourrez revenir tant que le cours est ouvert.',
});

// The phases in which the room or its opening is on the page; every other phase is a card.
const NOT_A_CARD = new Set(['checking', 'joining', 'in_room']);
export const showsCard = (phase, valid = true) => !valid || !NOT_A_CARD.has(phase);

// The sentence of a refused or left card. `message` is the text the page has for the
// reason (or the room's own error text).
export function cardMessage({ phase, reason, message }) {
  if (phase === 'left' && reason === 'lesson_cancelled') return ROOM_CARD_TEXT.cancelled;
  const text = reason === 'not_eligible' && message === ONLINE_REASON_TEXT.not_eligible ? `${message} ${ROOM_CARD_TEXT.contactDesk}` : message;
  return phase === 'left' ? [ROOM_CARD_TEXT.left, text].filter(Boolean).join(' ') : text;
}

// How long « Réessayer » waits on the « not open yet » card: the milliseconds until the
// opening time, or 0 when it may be pressed now (no time, a time already past, another reason).
// `offset` is the server's clock minus the device's (serverOffset below), so a phone whose
// clock is wrong still waits for the server's opening time (step 3); 0 without a server time.
export function retryWaitMs({ reason, opensAt, offset = 0 }, now = Date.now()) {
  if (reason !== 'window_closed' || !opensAt) return 0;
  const at = new Date(opensAt).getTime();
  const server = now + (Number.isFinite(offset) ? offset : 0);
  return Number.isFinite(at) && at > server ? at - server : 0;
}

// The server's clock minus the device's, from the `Date` header of a response (whole
// seconds) read between `sent` and `received` (device times): the server wrote it somewhere
// in that interval, so its middle is used. 0 without a server time. An offset larger than
// MAX_SERVER_OFFSET_MS either way is not believed (a proxy's stale or wrong header) and the
// device clock is used, as without the header (review note of #247).
export const MAX_SERVER_OFFSET_MS = 12 * 60 * 60 * 1000;
export function serverOffset({ date, sent, received }) {
  if (!Number.isFinite(date) || !Number.isFinite(sent) || !Number.isFinite(received) || received < sent) return 0;
  const offset = Math.round(date + 500 - (sent + received) / 2);
  return Math.abs(offset) > MAX_SERVER_OFFSET_MS ? 0 : offset;
}
