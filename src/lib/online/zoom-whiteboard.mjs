// Whiteboard helpers for the room (plan online-classroom-tools.md, OCT-r3, PR A).
//
// Facts read in the pinned toolkit bundle (@zoom/videosdk-ui-toolkit 2.5.0-1):
//   - `featuresOptions.whiteboard` is read by the bundle but commented out in its
//     typings (undocumented); scripts/test-online-room-unit.mjs fails if an upgrade
//     stops reading it;
//   - the SDK gives a participant the whiteboard canvas only when the account allows it
//     AND the browser is not Android or iOS AND the device has more than two cores;
//     everybody else receives the whiteboard as a share picture;
//   - the toolkit exposes the SDK client as `window.zmClient` (undocumented), and the
//     client answers `getWhiteboardClient().isWhiteboardEnabled()`;
//   - a whiteboard starts and stops through the SDK events `whiteboard-status-change`
//     (own state: 0 closed, 1 pending, 2 in progress) and `peer-whiteboard-state-change`
//     ({ action: 'Start' | 'Stop', userId }).
//   - a participant WITHOUT the canvas (phone, tablet, two cores) gets neither event: the
//     whiteboard reaches it as an ordinary share stream, with the same events and the same
//     participant fields as a screen share (observed with Zoom, 2026-11-15). So the page
//     of whoever presents the whiteboard says so itself, with one fixed marker on the
//     SDK's command channel (owner decision of 2026-11-15, recorded in OWNER_DECISIONS):
//     sent when its whiteboard opens or closes. A participant who arrives later (a late
//     join, a reload, a reconnection) asks with a third fixed marker once it is in the
//     session and its command channel is connected, and the presenter answers; a marker
//     sent the moment somebody joins is lost, because the newcomer's channel is not
//     ready yet (independent review of 2026-11-16). The markers carry nothing else; a
//     receiver believes « open » and « closed » only from the host or a manager, the
//     only roles Zoom lets start a whiteboard.
export const WHITEBOARD_SIGNAL = Object.freeze({ open: 'eh-whiteboard:open', closed: 'eh-whiteboard:closed', ask: 'eh-whiteboard:ask' });

// The whiteboard source of the room path's Content-Security-Policy, repeated here for
// the one refusal that is expected (scripts/test-online-room-unit.mjs fails if this list
// and next.config.mjs differ). Owner decision of 2026-11-29 (D2 amendment): Zoom picks
// the whiteboard host per session, so the source is any Zoom subdomain, under the
// whiteboard path only.
export const WHITEBOARD_SOURCES = Object.freeze(['https://*.zoom.us/web_client_whiteboard/']);
// Is this address under the whiteboard source, the way the browser matches it (CSP 3,
// « Does url match expression in origin with redirect count? »): https, the default
// port, a host that ends in « .zoom.us » (a subdomain: never zoom.us itself, never a
// look-alike such as zoom.us.evil.example), and a path under /web_client_whiteboard/.
// The address is parsed, never searched: a query, a fragment or a user name cannot fake it.
const WHITEBOARD_SOURCE_PARTS = WHITEBOARD_SOURCES.map(source => {
  const [, scheme, hostSuffix, path] = source.match(/^(https:)\/\/\*(\.[a-z0-9.-]+)(\/[a-z0-9_/-]*\/)$/);
  return { scheme, hostSuffix, path };
});
export function underWhiteboardSource(address) {
  let url;
  try { url = new URL(String(address || '')); } catch { return false; }
  return WHITEBOARD_SOURCE_PARTS.some(({ scheme, hostSuffix, path }) => url.protocol === scheme && url.port === ''
    && url.hostname.length > hostSuffix.length && url.hostname.endsWith(hostSuffix) && url.pathname.startsWith(path));
}
// Owner decision of 2026-11-16 (OWNER_DECISIONS, S1/B1): Zoom's whiteboard program probes
// whether it may compile code (`Function("")` inside a try, in the validation library it
// bundles) and carries on without it when the browser refuses. The room does not allow
// eval, so the browser reports exactly one kind of refusal while a whiteboard loads:
// directive script-src, blocked value « eval », raised by a script under the approved
// whiteboard source (any Zoom subdomain since the decision of 2026-11-29, because the
// host changes per session). That one is named; any other refusal is not expected.
export const EXPECTED_CSP_REFUSAL = 'whiteboard-eval-probe';
export function expectedCspRefusal(event) {
  return String(event?.effectiveDirective || event?.violatedDirective || '').trim().split(/\s+/)[0] === 'script-src'
    && String(event?.blockedURI || '') === 'eval' && underWhiteboardSource(event?.sourceFile);
}

export const WHITEBOARD_READ_ONLY_TEXT = 'Le tableau blanc s’affiche en lecture seule sur cet appareil. Pour écrire au tableau, utilisez un ordinateur.';

// Zoom's own device rule, used only when the SDK client is not exposed.
export function whiteboardDeviceRule(nav) {
  const agent = String(nav?.userAgent || '');
  const mobile = /Android|iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && Number(nav?.maxTouchPoints) > 1);
  return !mobile && Number(nav?.hardwareConcurrency) > 2;
}

// Can this participant open the whiteboard canvas? The SDK's answer when the client is
// exposed, Zoom's device rule otherwise. Never keyed on the window width.
export function whiteboardCapability(win) {
  try {
    const client = win?.zmClient;
    const whiteboard = typeof client?.getWhiteboardClient === 'function' ? client.getWhiteboardClient() : null;
    if (typeof whiteboard?.isWhiteboardEnabled === 'function') return { capable: whiteboard.isWhiteboardEnabled() === true, source: 'sdk' };
  } catch { /* client not ready: use the device rule */ }
  return { capable: whiteboardDeviceRule(win?.navigator), source: 'device' };
}

// Zoom's own overlays over a freshly opened whiteboard (round 4, P0 item 1; investigation of
// the 2026-11-30 test, S2 and S5). Zoom's whiteboard program (loaded from Zoom, not part of the
// toolkit bundle) draws in the page itself, inside the toolkit's `#uikit-whiteboard-container`
// (no frame, no shadow root). Read live on 2026-12-02 (development key, French interface):
//   - the template chooser « De quoi avez-vous besoin pour cette réunion ? » is a box whose
//     class contains `_cardInMeeting_`, directly inside one whose class contains
//     `_popupOutlet_`; its title is an `h2` and its header has Zoom's own close button
//     (`button[aria-label="Fermer"]`). It opens for the teacher and for every learner with the
//     canvas, over the tools; closing it is what the real-Zoom script has always done;
//   - the banner « L’enregistrement dans le cloud est désactivé lors de cette réunion. » is a
//     `role="alert"` box inside one whose class contains `_alertOutlet_`, with its text in a
//     box whose class contains `_alertDescription_` and its own close button
//     (`.MuiAlert-action button[aria-label="Fermer"]`). Teacher only.
// The class names carry a build suffix (`_cardInMeeting_zip6e_29`): only their stable stem is
// matched, and the title or text must be exactly Zoom's (whitespace and the no-break space
// before « ? » normalised). Nothing is hidden: the room clicks Zoom's own close button once
// per box, so the whiteboard's state stays Zoom's. Any other popup or alert (Zoom's real
// errors) is left alone.
export const BOARD_CONTAINER = '#uikit-whiteboard-container';
export const BOARD_CHOOSER = Object.freeze({ box: '[class*="_popupOutlet_"] > [class*="_cardInMeeting_"]', title: 'h2',
  text: 'De quoi avez-vous besoin pour cette réunion ?', close: '[class*="_header_"] button[aria-label="Fermer"]' });
export const BOARD_CLOUD_BANNER = Object.freeze({ box: '[class*="_alertOutlet_"] [role="alert"]', title: '[class*="_alertDescription_"]',
  text: 'L’enregistrement dans le cloud est désactivé lors de cette réunion.', close: '.MuiAlert-action button[aria-label="Fermer"]' });
export const BOARD_OVERLAYS = Object.freeze({ chooser: BOARD_CHOOSER, banner: BOARD_CLOUD_BANNER });
// The chat is never looked into (same rule as the room's text watcher).
const OVERLAY_NO_TOUCH = '#uikit-chat-message-list, [id^="uikit-chat-message-"]';
const plain = text => String(text || '').replace(/[\s  ]+/g, ' ').trim();

// Close, in `root`, every overlay of `kinds` not closed before (`done`, a WeakSet of boxes).
// Returns the names of the overlays closed now.
export function closeBoardOverlays(root, { kinds = BOARD_OVERLAYS, done = new WeakSet() } = {}) {
  const closed = [];
  const boards = [...(root?.matches?.(BOARD_CONTAINER) ? [root] : []), ...(root?.querySelectorAll?.(BOARD_CONTAINER) || [])];
  const inside = root?.closest?.(BOARD_CONTAINER);
  if (inside && !boards.includes(inside)) boards.push(inside);
  for (const board of boards) {
    for (const [name, overlay] of Object.entries(kinds)) {
      for (const box of board.querySelectorAll(overlay.box)) {
        // A box already handled is never clicked again, so the watcher's own effect (Zoom
        // removing the box) cannot wake it with something to do.
        if (done.has(box) || box.closest(OVERLAY_NO_TOUCH)) continue;
        if (plain(box.querySelector(overlay.title)?.textContent) !== overlay.text) continue;
        const close = box.querySelector(overlay.close);
        if (!close) continue;
        done.add(box);
        try { close.click(); closed.push(name); } catch { /* Zoom's own button; nothing else to do */ }
      }
    }
  }
  return closed;
}

// Watches the page for those overlays for the whole life of the room; `onClosed(name)` for the
// trace. `banner: false` leaves the cloud-recording banner alone. Returns a function that stops
// watching (the room calls it at teardown).
export function watchBoardOverlays(win, { banner = true, onClosed } = {}) {
  const doc = win?.document;
  const Observer = win?.MutationObserver;
  if (!doc?.body || typeof Observer !== 'function') return () => {};
  const kinds = banner ? BOARD_OVERLAYS : { chooser: BOARD_CHOOSER };
  const done = new WeakSet();
  const look = root => {
    for (const name of closeBoardOverlays(root, { kinds, done })) { try { onClosed?.(name); } catch { /* the trace never breaks the page */ } }
  };
  let queued = false;
  // Zoom builds the chooser in several steps (box, then title, then buttons): one look per
  // frame at the whole page is enough and never misses a step.
  const schedule = () => {
    if (queued) return;
    queued = true;
    const run = () => { queued = false; if (!stopped) look(doc); };
    if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(run); else win.setTimeout(run, 16);
  };
  let stopped = false;
  const observer = new Observer(records => {
    for (const record of records) {
      const target = record.target?.nodeType === 1 ? record.target : record.target?.parentElement;
      if (target?.closest?.(BOARD_CONTAINER) || [...(record.addedNodes || [])].some(node => node.nodeType === 1 && (node.matches?.(BOARD_CONTAINER) || node.querySelector?.(BOARD_CONTAINER)))) { schedule(); return; }
    }
  });
  look(doc);
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  return () => { stopped = true; observer.disconnect(); };
}

// A Content-Security-Policy refusal for the room trace: the directive, the host of the
// refused address (or the scheme for blob:, data: and the like; the keyword for inline
// and eval), the host of the script that asked when the browser names one, and
// `expected=…` for the one named refusal. Never a path, a query or anything else.
const hostOf = uri => {
  if (/^[a-z-]+$/i.test(uri)) return uri.toLowerCase();
  if (!uri.includes(':')) return 'unknown';
  try { const url = new URL(uri); return url.host || url.protocol.replace(':', ''); } catch { return 'unknown'; }
};
export function cspBlockedDetail(event) {
  const directive = String(event?.effectiveDirective || event?.violatedDirective || '').trim().split(/\s+/)[0].replace(/[^a-z-]/gi, '') || 'unknown';
  const host = hostOf(String(event?.blockedURI || ''));
  const source = event?.sourceFile ? hostOf(String(event.sourceFile)) : undefined;
  return { directive, host, source, expected: expectedCspRefusal(event) ? EXPECTED_CSP_REFUSAL : undefined };
}
