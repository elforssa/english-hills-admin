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

// Round 4 (P0 item 2, S2): a learner on a device WITH the canvas (a computer) is told how to
// write when the board becomes visible: Zoom's default tool is the selection arrow, and at a
// laptop's board height the pen is folded behind « Tous les outils » (owner, 2026-12-02: Zoom's
// « + » menu has no « Stylo »). Never on a phone (no canvas: the
// read-only line) and never for the presenter.
export const PEN_HINT_TEXT = 'Pour écrire au tableau : touche P, ou « Tous les outils » puis « Stylo ».';

// What to say when `about` ('board' or 'share') starts; null when there is nothing to say.
// `presenting`: this participant presents the board (no pen hint for the teacher).
export function noticeFor(about, { readOnly = false, portrait = false, presenting = false } = {}) {
  const rotate = portrait === true;
  const boardReadOnly = about === 'board' && readOnly === true;
  const pen = about === 'board' && readOnly !== true && presenting !== true;
  if (!rotate && !boardReadOnly && !pen) return null;
  // `pen` only when it is said (the earlier notices keep their exact shape).
  return pen ? { about, rotate, readOnly: boardReadOnly, pen } : { about, rotate, readOnly: boardReadOnly };
}

// Round 4 (P0 item 3, S3b): a teacher reconnection closed the whiteboard for everybody.
// The teacher gets a card that stays until the board is open again or the card is closed;
// a learner gets one line for NOTICE_MS.
export const BOARD_LOST_TEXT = Object.freeze({
  title: 'La connexion a été perdue et Zoom a fermé le tableau blanc. Son contenu ne peut pas être récupéré.',
  reopen: 'Rouvrir le tableau blanc', dismiss: 'Fermer',
});
export const BOARD_CLOSED_TEXT = 'Le tableau blanc a été fermé.';

// Round 4 (P0 item 4, S1): « Voir en grand » on a phone held upright while a share or the
// whiteboard is on screen. The share's box is laid over the room's video area and the picture
// takes the area's full height, keeping its shape; a picture wider than the area is panned
// sideways (a quarter turn would have been bigger still, but Zoom's SDK draws from on-screen
// rectangles and a turned box broke its drawing: ZoomRoom.jsx, BIG_STYLE). `area` is the video
// area ({ width, height }, portrait), `picture` the size the toolkit gave the picture (its shape
// only is used). Returns the picture's size, or null when it cannot be told.
export const BIG_VIEW_TEXT = Object.freeze({ open: 'Voir en grand', close: 'Fermer' });
export function bigViewSize(area, picture) {
  const W = Number(area?.width), H = Number(area?.height), w = Number(picture?.width), h = Number(picture?.height);
  if (![W, H, w, h].every(n => Number.isFinite(n) && n > 0)) return null;
  const scale = H / h;
  return { area: { width: Math.round(W), height: Math.round(H) }, picture: { width: Math.floor(w * scale), height: Math.floor(H) }, pan: w * scale > W + 1 };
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
