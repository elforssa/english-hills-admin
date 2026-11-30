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
