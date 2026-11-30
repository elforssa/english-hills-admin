'use client';

// The Zoom Video SDK UI Toolkit mounted for one lesson (plan OL-r6 adapter addendum).
// Loaded only on /online/room/<lesson> through a dynamic import, so the toolkit bundle
// never reaches another page. The display name is the platform label from the pass. The
// toolkit's pre-join device screen is shown with the name locked (owner decision of
// 2026-11-14; T-P4 unchanged), so a participant chooses microphone and camera before
// entering instead of arriving with both off. Invitations, recording, phone, captions,
// virtual backgrounds and the toolkit header are switched off for the pilot.
// The whiteboard is on (plan online-classroom-tools.md, D3): the teacher starts and
// exports it, learners on a computer draw but cannot export, and a participant whose
// device cannot open the canvas gets it as a picture, with one line saying so.
// The interface is French: the resource file is in the repository and registered inline,
// so no new host is contacted. Leaving the room, by the toolkit's own button or by the
// lesson ending, is a full document navigation back to the portal, because the room path
// carries its own security headers (A6).
// The room is started once per pass: the effect depends on the embed only, the page's
// callbacks are read through refs, and the lifecycle (serialised teardown, failures,
// page exit, console trace) lives in zoom-room-session.mjs.
// Raise hand (PR D, « Lever la main »): the state goes up to the page (`onHands`), which
// draws RoomHands.jsx in its bar above the room, outside the toolkit: the button for a
// learner, « Mains levées (n) » for the teacher (the pass's host); the page's buttons act
// through `link.current.hands`. Who may lower another's hand is decided from Zoom's list,
// not from this role.
// Phone room (UI/UX audit of 2026-11-29, step 1): « Pas de son ? » only while the
// participant is in the session with the sound off, and one short notice when a share
// or a whiteboard starts (turn the phone; the whiteboard's read-only line), for 8 s
// (room-notice.mjs), again each time the whiteboard becomes visible (owner, 2026-11-30). Laid over the room on a phone, so the room does not move.
// Reliability (plan online-room-reliability.md, reliability PR): `onJoined` when Zoom has
// let the participant in (the page then confirms its pass), `onNewer` when a newer
// device's marker arrives, and `link.current.announceNewer()` for the page to send the
// marker after a confirmation that superseded an older connection. `onLeft` receives
// `{ closed }`: 'removed', 'ended' or null.
// Pre-join and leaving on a phone (UI/UX audit of 2026-11-29, step 2, P0-3 and P0-4):
// below `lg` the device choices are one per row with a French label, the two preview
// buttons are 44 px with a caption, and the toolkit's red leave button of its phone header
// is hidden; the page's bar has « Quitter » and, inside a group, « Revenir à la salle
// principale » (`onGroup`, `link.current.groups.back()`).
import { useEffect, useRef, useState } from 'react';
import '@zoom/videosdk-ui-toolkit/dist/videosdk-ui-toolkit.css';
import { startZoomRoom } from '@/lib/online/zoom-room-session.mjs';
import { preloadZoomMediaChunks } from '@/lib/online/zoom-media-chunks.mjs';
import { WHITEBOARD_READ_ONLY_TEXT } from '@/lib/online/zoom-whiteboard.mjs';
import { AUDIO_HINT_TEXT, ROTATE_TEXT, NOTICE_MS, PORTRAIT_PHONE, showAudioHint, noticeFor, portraitPhone } from '@/lib/online/room-notice.mjs';
import frFR from '@/lib/online/zoom-fr-FR.json';

export const ROOM_LANGUAGE = 'fr-FR';
export const FEATURES = Object.freeze({
  preview: { enable: true, isAllowModifyName: false },
  video: { enable: true },
  audio: { enable: true, backgroundNoiseSuppression: false },
  secondaryAudio: { enable: false },
  share: { enable: true },
  chat: { enable: true, enableEmoji: false },
  users: { enable: true },
  settings: { enable: true },
  recording: { enable: false },
  invite: { enable: false },
  theme: { enable: false, defaultTheme: 'light' },
  viewMode: { enable: true },
  phone: { enable: false },
  feedback: { enable: false },
  troubleshoot: { enable: false },
  caption: { enable: false },
  // Groups (« Groupes », plan online-classroom-tools.md, PR B, D4/D10): only the host or a
  // co-host can create or open them, whatever the page says.
  subsession: { enable: true },
  // Undocumented key (commented out in the toolkit's typings, read by its bundle). These
  // are the teacher's values; a learner gets LEARNER_WHITEBOARD below.
  whiteboard: { enable: true, enableExport: true, enableViewerUserExport: false },
  leave: { enable: true },
  footer: { enable: true },
  // The toolkit header shows the technical session name; learners see the lesson title
  // on the platform page instead.
  header: { enable: false },
  playback: { enable: false },
  virtualBackground: { enable: false },
  screenshot: { video: { enable: false }, share: { enable: false } },
});

// D3: learners draw but do not export. `enableViewerUserExport: false` only removes the
// toolkit's own export button; Zoom's whiteboard program keeps its « Exporter au format
// PNG » link for a viewer unless the viewer's own `enableExport` is false (observed with
// Zoom, 2026-11-15). The role comes from the pass; it decides what the page offers, not
// what Zoom allows: only a host can start or stop a whiteboard, whatever the page says.
export const LEARNER_WHITEBOARD = Object.freeze({ enable: true, enableExport: false, enableViewerUserExport: false });
export const featuresFor = role => (role === 'host' ? FEATURES : Object.freeze({ ...FEATURES, whiteboard: LEARNER_WHITEBOARD }));

// Scoped to the room container:
//  - the toolkit's phone header prints the technical session name; it is not for learners.
//    It is taken out of the header (not only made invisible: its width, with the group's
//    name beside it, pushed the toolkit's red leave button off the header inside a group;
//    review of #210, item 7 and N5). Inside a group the header also prints Zoom's own
//    name for the group, « (Subsession 1) »: the room prints « Groupe 1 » in its place
//    (Zoom's numbered names up to GROUP_LABELS; a group the teacher renamed, or a later
//    one, is « Groupe »);
//  - with nobody else in the gallery the toolkit's pager prints « 1 / -1 »: hide the pager
//    while the « Aucun autre participant » message is shown.
// And one rule on the toolkit's own menu layer, which it draws outside the container:
//  - the toolkit's leave menu (« Quitter le cours », « Revenir à la salle principale »,
//    « Terminer le cours ») hides itself whenever the toolkit draws its button again, and
//    nothing shows it again (read in the bundle: the menu's clean-up sets it hidden on
//    every new render of its parent). While a group timer counts down that is every
//    second, so the menu vanished under the pointer (observed with Zoom, 2026-11-16):
//    once the toolkit has placed the menu, it stays visible until the toolkit removes it.
// Size (the squeezed whiteboard, owner, Production, 2026-11-22). The page gives the room
// a definite height (RoomFrame.jsx: the screen below the title and the hands); the
// toolkit fills it from its app box. Three toolkit boxes size themselves from the whole
// window instead, read in the bundle of 2.5.0-1; inside the room they fill the room:
//  - the phone layout: `height: 100svh; width: 100vw` (its footer fell below the room,
//    and the page was wider than the phone);
//  - the pre-join device screen: as tall as the window, never less, never more. See
//    « Before joining » below;
//  - the whiteboard: `height: 75%` of the video area, the rest for a strip of
//    thumbnails above it that needs about 8.5rem; the whiteboard gets everything above
//    that strip, never less than the toolkit's 75%.
// A phone in landscape (a screen no taller than 32rem, UI/UX audit P0-2): the card is two
// columns, the camera preview on the left and the title, the locked name, the device
// choices and « Rejoindre le cours » on the right, so the button is on the screen.
// Before joining (review of #210, N1 and N2). The toolkit's device screen is a card:
// title, name, camera preview, the three device choices, « Rejoindre le cours ». The
// preview is 16:9 across the card (423 px high in a computer's card; 190 × 253 px on a
// phone), so on a 1280 × 720 or 1366 × 768 window, and on a phone under the audio hint,
// the button was below the room's edge, reached only by a scroll inside the card that
// macOS does not show. Now the screen is exactly the room's height, the card is a
// column no taller than it, and the preview is the one part that gives way: it keeps
// its shape and shrinks (never under PREVIEW_MIN) until the button fits. In a room too
// short even for that, the card still scrolls and the button stays at its bottom edge.
// Nothing is hidden: the locked name and the device choices keep their size.
// The screen and the card are found by what they hold (the title's id), not by the
// toolkit's class names, and every rule is `!important`: the toolkit's own rules have
// the same weight, and the order of the two stylesheets is not the same in the app and
// in the room harness (N1). (Written as class names here, those two would also make
// Tailwind emit them as utilities for the whole app: N6.)
const SCREEN = '[data-testid="zoom-room"] div:has(> div > #uikit-preview-title)';
const CARD = '[data-testid="zoom-room"] div:has(> #uikit-preview-title)';
const PREVIEW = `${CARD} > div:has(video-player-container)`;
const PREVIEW_MIN = '6rem';
const HEADER = '[data-testid="zoom-room"] .uikit-mobile-header';
// Pre-join on a phone (UI/UX audit P0-3, option A, below `lg`): the three device choices
// are one per row, the whole width, 44 px high (16 px text, so Safari does not zoom on
// them), each with its French name inside the box before the device's own name (the
// toolkit's small icon gives way to it) and an arrow at the right; « Tester le
// haut-parleur » and « Tester le micro » stay under their choice on a tall phone. The two
// red buttons over the camera preview are 44 px high with a caption under the icon, « Son »
// and « Caméra ». On a portrait screen under 47.5rem (a phone's browser with its bars, e.g.
// 390 × 664) the two test buttons give way, so the preview stays wide enough for its two
// buttons. Under 37.5rem (375 × 553, 360 × 560, 320 × 568: review of #244, B1) the card's
// spacing is tighter so the preview stays wide enough, and its two buttons drop their
// caption and keep 44 × 44 with the icon. In landscape (the two-column card) the rows are packed tighter, the two test
// buttons and the card's title (« Rejoindre le cours », the button's own words) give way,
// so the three 44 px choices and « Rejoindre le cours » fit at 800 × 360.
// Found by the ids the toolkit gives the choices and the buttons; the choices' own option
// texts are the system's (« Same as System » is put in French by zoom-toolkit-messages.mjs).
const DEVICES = `${CARD} > div:has(#uikit-preview-speaker-select)`;
const DEVICE = name => `${DEVICES} div.relative:has(> #uikit-preview-${name}-select)`;
export const PHONE_WIDTH = '(max-width: 1023.98px)';
export const DEVICE_LABELS = Object.freeze({ speaker: 'Haut-parleur', mic: 'Micro', camera: 'Caméra' });
export const PREVIEW_CAPTIONS = Object.freeze({ mic: 'Son', camera: 'Caméra' });
const PREVIEW_BUTTON = name => `[data-testid="zoom-room"] #uikit-preview-${name}-button`;
const GROUP_NAME = `${HEADER} div[title]:has(> span.truncate)`;
export const GROUP_LABELS = 20;
const ROOM_STYLE = `[data-testid="zoom-room"] div[style*="height: 100svh"] { height: 100% !important; }
[data-testid="zoom-room"] div[style*="width: 100vw"] { width: 100% !important; }
${SCREEN} { height: 100% !important; min-height: 0 !important; max-height: 100% !important; }
${CARD} { display: flex !important; flex-direction: column !important; min-height: 0 !important; max-height: 100% !important; container-type: inline-size; }
${CARD} > * { flex: 0 0 auto !important; }
${PREVIEW} { flex: 0 1 calc(100cqw * 9 / 16) !important; min-height: ${PREVIEW_MIN} !important; align-items: stretch !important; margin-bottom: 1rem !important; }
${PREVIEW}:has(> div[style*="width: 190px"]) { flex-basis: 253px !important; }
${PREVIEW} > div { width: auto !important; height: 100% !important; max-width: 100% !important; margin-bottom: 0 !important; }
${PREVIEW} video-player { width: 100% !important; }
${CARD} > div:has(#uikit-preview-join-button) { position: sticky !important; bottom: 0 !important; z-index: 1 !important; background: inherit !important; }
@media ${PHONE_WIDTH} {
${DEVICES} { flex-direction: column !important; gap: 0.5rem !important; margin-bottom: 1rem !important; }
${DEVICES} > div { width: 100% !important; padding: 0 !important; }
${DEVICES} div.relative > div { display: none !important; }
${DEVICES} select { height: 2.75rem !important; min-height: 2.75rem !important; padding-left: 7rem !important; padding-right: 2.25rem !important; font-size: 1rem !important; }
${DEVICES} div.relative::before { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); z-index: 10; pointer-events: none; font-size: 0.875rem; font-weight: 600; white-space: nowrap; }
${Object.entries(DEVICE_LABELS).map(([name, label]) => `${DEVICE(name)}::before { content: "${label}"; }`).join('\n')}
${DEVICES} div.relative::after { content: "" !important; position: absolute !important; right: 0.875rem !important; top: 50% !important; width: 0.5rem !important; height: 0.5rem !important; border-right: 2px solid currentColor !important; border-bottom: 2px solid currentColor !important; transform: translateY(-70%) rotate(45deg) !important; pointer-events: none !important; opacity: 0.6 !important; }
${Object.keys(PREVIEW_CAPTIONS).map(PREVIEW_BUTTON).join(', ')} { display: inline-flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; gap: 0.125rem !important; min-width: 3.5rem !important; min-height: 2.75rem !important; padding: 0.25rem 0.5rem !important; }
${Object.entries(PREVIEW_CAPTIONS).map(([name, caption]) => `${PREVIEW_BUTTON(name)}::after { content: "${caption}" !important; font-size: 0.6875rem !important; line-height: 1 !important; font-weight: 600 !important; }`).join('\n')}
${HEADER} button.bg-red-500 { display: none !important; }
}
@media ${PHONE_WIDTH} and (orientation: portrait) and (max-height: 47.5rem) {
${DEVICES} button { display: none !important; }
}
@media ${PHONE_WIDTH} and (orientation: portrait) and (max-height: 37.5rem) {
${CARD} { padding-top: 0.5rem !important; padding-bottom: 0.5rem !important; }
${CARD} > * { margin-bottom: 0.5rem !important; }
${CARD} > div:has(#uikit-preview-join-button) { padding: 0.25rem 0 !important; margin-bottom: 0 !important; }
${DEVICES} { gap: 0.25rem !important; margin-bottom: 0.5rem !important; }
${Object.keys(PREVIEW_CAPTIONS).map(PREVIEW_BUTTON).join(', ')} { min-width: 2.75rem !important; padding: 0.25rem !important; }
${Object.keys(PREVIEW_CAPTIONS).map(name => `${PREVIEW_BUTTON(name)}::after`).join(', ')} { content: none !important; }
}
@media (orientation: landscape) and (max-height: 32rem) {
${SCREEN} { align-items: stretch !important; }
${CARD} { display: grid !important; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important; grid-template-rows: minmax(0, 1fr) auto auto auto auto minmax(0, 1fr) !important; column-gap: 1rem !important; height: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0.5rem 1rem !important; }
${CARD} > * { grid-column: 2 !important; margin-bottom: 0.5rem !important; }
${CARD} > #uikit-preview-title { grid-row: 2 !important; font-size: 1.125rem !important; line-height: 1.5rem !important; }
${CARD} > #uikit-preview-title { display: none !important; }
${CARD} > div:has(#uikit-preview-name-input) { grid-row: 3 !important; }
${CARD} > div:has(#uikit-preview-name-input) > div { width: 100% !important; }
${CARD} > div:has(#uikit-preview-speaker-select) { grid-row: 4 !important; }
${CARD} > div:has(#uikit-preview-join-button) { grid-row: 5 !important; padding: 0.25rem 0 !important; margin-bottom: 0 !important; }
${PREVIEW} { grid-column: 1 !important; grid-row: 1 / -1 !important; min-height: 0 !important; margin: 0 !important; align-items: center !important; justify-content: center !important; overflow: hidden !important; }
${DEVICES} { gap: 0.25rem !important; margin-bottom: 0.25rem !important; }
${DEVICES} button { display: none !important; }
}
[data-testid="zoom-room"] #uikit-whiteboard-container[style*="height: 75%"] { height: max(75%, calc(100% - 8.5rem)) !important; }
${HEADER} h1 { display: none !important; }
${GROUP_NAME} { max-width: none !important; font-size: 0 !important; }
${GROUP_NAME} > span { display: none !important; }
${GROUP_NAME}::before { content: "Groupe"; font-size: 1.125rem; font-weight: 600; white-space: nowrap; }
${Array.from({ length: GROUP_LABELS }, (_, i) => `${HEADER} div[title="Subsession ${i + 1}"]:has(> span.truncate)::before { content: "Groupe ${i + 1}"; }`).join('\n')}
[data-testid="zoom-room"] .flex-grow.items-center.justify-between:has(.text-2xl.font-semibold.m-2) > .flex.flex-col.items-center:has(> button.rounded-full) { visibility: hidden !important; }
.zoom-ui-toolkit-root > div[style*="visibility: hidden"][style*="z-index: 1000"]:not([style*="top: 0px"]) { visibility: visible !important; }`;

const loadToolkit = () => import('@zoom/videosdk-ui-toolkit');
// Below `lg` the notice lies over the top of the room, under the page's bar and inside
// the safe area, and lets every tap through; on a computer it is a line above the room.
const NOTICE = 'pointer-events-none z-30 rounded-lg border bg-card p-3 text-sm shadow-md max-lg:fixed max-lg:left-[max(0.5rem,env(safe-area-inset-left))] max-lg:right-[max(0.5rem,env(safe-area-inset-right))] max-lg:top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem)]';

export default function ZoomRoom({ embed, onLeft, onError, onJoined, onNewer, onHands, onGroup, link }) {
  const container = useRef(null);
  const callbacks = useRef({ onLeft, onError, onJoined, onNewer, onHands, onGroup, link });
  const [closing, setClosing] = useState(false);
  const [audio, setAudio] = useState(null);
  const [notice, setNotice] = useState(null);
  const [hands, setHands] = useState(null);
  const [group, setGroup] = useState(null);
  const room = useRef(null);
  const boardOpen = useRef(false);
  useEffect(() => { callbacks.current = { onLeft, onError, onJoined, onNewer, onHands, onGroup, link }; });
  const { token, sessionName, displayName, role } = embed;
  useEffect(() => {
    setClosing(false);
    setAudio(null);
    setNotice(null);
    setHands(null);
    setGroup(null);
    boardOpen.current = false;
    // A share or a whiteboard starting: one notice, for NOTICE_MS; it goes sooner when
    // what it is about stops. The whiteboard's read-only line is that notice, shown each
    // time the room reports the board open again (owner, 2026-11-30: no permanent line).
    // Zoom also reports the open whiteboard as a share: the board's notice (with its
    // read-only line) is not replaced by the share's.
    const tell = (about, active, readOnly) => {
      if (!active) { setNotice(current => (current?.about === about ? null : current)); return; }
      if (about === 'share' && boardOpen.current) return;
      const next = noticeFor(about, { readOnly, portrait: portraitPhone(window) });
      if (next) setNotice({ ...next, at: Date.now() });
    };
    const started = startZoomRoom({
      loadToolkit,
      // The SDK's WebRTC and annotation chunks, loaded as plain scripts (see the module).
      preloadMedia: preloadZoomMediaChunks,
      container: container.current,
      config: { videoSDKJWT: token, sessionName, userName: displayName, featuresOptions: featuresFor(role), leaveOnPageUnload: true },
      language: ROOM_LANGUAGE,
      resources: frFR,
      joinLabel: frFR['preview.join_button'],
      onLeft: detail => callbacks.current.onLeft?.(detail),
      onJoined: () => callbacks.current.onJoined?.(),
      onNewer: () => callbacks.current.onNewer?.(),
      onError: detail => callbacks.current.onError?.(detail),
      // Take the toolkit's own (English) error dialog off the screen while the room closes.
      onClosing: () => setClosing(true),
      onWhiteboard: board => {
        const open = board.open === true;
        if (open === boardOpen.current) return;
        boardOpen.current = open;
        tell('board', open, board.readOnly === true);
      },
      onShare: share => tell('share', share.active === true),
      onAudio: setAudio,
      hands: role === 'host' ? 'teacher' : 'learner',
      onHands: setHands,
      onGroup: setGroup,
    });
    room.current = started;
    const link = callbacks.current.link;
    const handle = { announceNewer: () => started.announceNewer(), hands: started.hands, groups: started.groups };
    if (link) link.current = handle;
    return () => {
      if (room.current === started) room.current = null;
      if (link && link.current === handle) link.current = null;
      started.stop();
    };
  }, [token, sessionName, displayName, role]);
  // The toolkit measures its video area (computer and phone layouts) when the window is
  // resized, and at no other time (read in the bundle of 2.5.0-1). The room's box also
  // changes height when the page changes around it: the hands list grows, the read-only
  // line or a notice appears. Each time, the toolkit is told, as if the window had been
  // resized, so its footer stays inside the room.
  useEffect(() => {
    const box = container.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    let size = null, frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const now = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`;
      const first = size === null;
      if (now === size) return;
      size = now;
      if (first) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
    observer.observe(box);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  // The hands go up to the page's bar; none while the room closes.
  useEffect(() => { callbacks.current.onHands?.(closing ? null : hands); }, [hands, closing]);
  useEffect(() => () => callbacks.current.onHands?.(null), []);
  // So does the group state (the phone bar's « Revenir à la salle principale »).
  useEffect(() => { callbacks.current.onGroup?.(closing ? null : group); }, [group, closing]);
  useEffect(() => () => callbacks.current.onGroup?.(null), []);
  // The notice goes after NOTICE_MS; the « turn your phone » part goes as soon as the
  // phone is turned (the read-only line keeps its time).
  const noticeAt = notice?.at ?? null;
  const turning = notice?.rotate === true;
  useEffect(() => {
    if (noticeAt === null) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [noticeAt]);
  useEffect(() => {
    if (!turning) return undefined;
    let query = null;
    try { query = window.matchMedia(PORTRAIT_PHONE); } catch { return undefined; }
    const onTurn = () => { if (!query.matches) setNotice(current => (current?.readOnly ? { ...current, rotate: false } : null)); };
    query.addEventListener?.('change', onTurn);
    return () => query.removeEventListener?.('change', onTurn);
  }, [turning]);
  return (
    <>
      <style href="online-zoom-room" precedence="default">{ROOM_STYLE}</style>
      {showAudioHint(audio) && !closing && <p className="rounded-lg border bg-card p-2 text-sm sm:hidden" data-testid="room-audio-hint">{AUDIO_HINT_TEXT}</p>}
      {notice && !closing && (
        <p role="status" data-testid="room-notice" className={NOTICE}>
          {notice.rotate && <span data-testid="room-rotate">{ROTATE_TEXT}</span>}{notice.rotate && notice.readOnly && ' '}
          {notice.readOnly && <span data-testid="room-whiteboard-readonly">{WHITEBOARD_READ_ONLY_TEXT}</span>}
        </p>
      )}
      {closing && <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Fermeture de la salle…</p>}
      <div ref={container} data-testid="zoom-room" lang="fr" hidden={closing}
        className="min-h-40 w-full flex-1 overflow-hidden rounded-xl border bg-black lg:min-h-72" />
    </>
  );
}
