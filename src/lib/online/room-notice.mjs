// The phone room's short-lived lines (UI/UX audit of 2026-11-29, step 1: P0-1, P0-5 and
// the hint part of P1-1). Pure, so the unit checks read the same rules as ZoomRoom.jsx.
//  - The audio hint: shown only while the participant is in the session with the sound
//    off (never on the pre-join screen, never once the sound is on).
//  - The notice: when a screen share by somebody else starts, or a whiteboard opens, a
//    phone held in portrait is told to turn (« Tournez votre téléphone… »); a device that
//    cannot open the whiteboard's canvas is told so (the read-only line, unchanged text).
//    Both in one line, for NOTICE_MS; it goes as soon as what it is about stops.
export const AUDIO_HINT_TEXT = 'Pas de son ? Touchez le casque en bas à gauche.';
export const ROTATE_TEXT = 'Tournez votre téléphone pour voir en grand.';
export const NOTICE_MS = 8000;
// A phone held upright: narrower than Tailwind's `sm` (640 px) and taller than wide.
export const PORTRAIT_PHONE = '(orientation: portrait) and (max-width: 639.98px)';

export const showAudioHint = audio => audio === false;

export function portraitPhone(win = globalThis.window) {
  try { return !!win?.matchMedia?.(PORTRAIT_PHONE)?.matches; } catch { return false; }
}

// What to say when `about` ('board' or 'share') starts; null when there is nothing to say.
export function noticeFor(about, { readOnly = false, portrait = false } = {}) {
  const rotate = portrait === true;
  const boardReadOnly = about === 'board' && readOnly === true;
  if (!rotate && !boardReadOnly) return null;
  return { about, rotate, readOnly: boardReadOnly };
}

// Step 3 of that audit (P1-7, P1-8, P1-4). Three more short lines, from the room's own events:
//  - the connection: shown while the room has lost Zoom (the network, not a move into a
//    group), cleared on reconnection (CONNECTION_LOST_TEXT, not timed);
//  - the groups: « Retour à la salle principale dans 1 min » and « … dans 10 s » once each
//    per group visit, from Zoom's own countdown (the timer correction is not involved);
//  - the chat: a message from the teacher while the chat is closed (no message content).
export const CONNECTION_LOST_TEXT = 'Connexion perdue — reconnexion en cours…';
export const CHAT_NOTICE_TEXT = 'Nouveau message de l’enseignant dans le chat.';
export const GROUP_WARNINGS = Object.freeze([60, 10]);
export const groupReturnText = seconds => `Retour à la salle principale dans ${seconds >= 60 ? `${Math.round(seconds / 60)} min` : `${seconds} s`}`;

// Seconds until everybody is moved back: during the groups' timer, what is left of it plus
// the closing buffer Zoom adds when the timer ends (`waitSeconds`); while the groups close,
// what is left of that buffer. Null when it cannot be told.
export function groupReturnLeft({ countdown, closing = false, waitSeconds = 0 }) {
  const left = typeof countdown === 'number' ? countdown : NaN;
  if (!Number.isFinite(left) || left < 0) return null;
  const buffer = Number(waitSeconds);
  return Math.round(closing ? left : left + (Number.isFinite(buffer) && buffer > 0 ? buffer : 0));
}

// The warning due now, or null; `warned` is the set of warnings already given in this group
// visit. A visit that starts under 10 s gets the 10 s warning only (and not the minute after).
export function groupWarningDue(left, warned) {
  if (!Number.isFinite(left)) return null;
  const due = GROUP_WARNINGS.filter(at => left <= at && !warned.has(at));
  if (!due.length) return null;
  for (const at of GROUP_WARNINGS) if (left <= at) warned.add(at);
  return Math.min(...due);
}
