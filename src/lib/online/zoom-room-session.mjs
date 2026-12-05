// Lifecycle of one Zoom room on the page, kept out of React so it can be tested with a
// fake toolkit. Facts about the pinned toolkit (@zoom/videosdk-ui-toolkit 2.5.0-1), read
// in its bundle:
//   - the toolkit is a singleton; `destroy()` leaves the Zoom session and only then frees
//     the client, so a join started before an earlier destroy has finished can register
//     its callbacks on the dying instance and leave a second connection behind;
//   - `joinSession()` rejects 60 s after the call, even while the participant is still on
//     the pre-join device screen, so its timeout is not a failure by itself;
//   - a failed join or a dropped session is announced by the SDK event `connection-change`
//     with `{ state: 'Fail', errorCode, reason }` (other states: Connected, Reconnecting,
//     Closed with a reason); the toolkit then shows its own English dialog;
//   - the SDK leaves on `beforeunload` only (`leaveOnPageUnload`), which phones often skip;
//   - a language is used only if its resources are registered before the room renders.
//   - the SDK's media library loads its lazy chunks from blob: URLs, which the room path's
//     script-src refuses; the room loads them itself first (zoom-media-chunks.mjs).
// So: every start waits for the previous teardown; callbacks go on the new instance;
// a failure or a timed-out join always leaves and destroys before the page offers a
// retry; `pagehide` leaves; and the console gets a dated trace of connection states and
// of participants joining and leaving (display label only: never the token, the session
// name or anything else).
// Whiteboard (plan online-classroom-tools.md, PR A): the room tells the page when a
// whiteboard is open on a device that cannot open the canvas, writes `whiteboard
// available=yes|no` once the participant is in, and writes one `csp blocked` line per
// directive and host the browser refuses on this page (directive and hosts only; the one
// refusal the owner accepted is marked `expected=…`). A device without the canvas gets
// no whiteboard event from Zoom, so the presenter's page sends a fixed marker on the
// command channel, and a participant who arrives or reconnects asks for it (see
// zoom-whiteboard.mjs).
// Groups (PR B): a move into a group or back is `Reconnecting` then `Connected`, with a
// reason the room prints and never interprets: it is not a leave, it does not start the
// join timer and it does not ask for a new pass. Zoom gives every participant a new id
// on each move and rebuilds the mover's list without « removed » events, so the list is
// emptied on every `Reconnecting`. The timer of the toolkit's groups window is corrected
// on its way to Zoom (zoom-groups.mjs); whether that correction is in place is traced
// once, as `groups timer correction=on|off`.
// Toolkit messages (classroom polish): the camera and « start devices » messages of the
// pre-join screen get a French reason in place of « [object Object] », and the toolkit's
// console line with the decoded token payload is dropped (zoom-toolkit-messages.mjs).
// Raise hand (PR D, « Lever la main »): the teacher's page keeps the list of raised
// hands, a learner's page the button; both ride on the command channel with fixed
// markers (zoom-hands.mjs). The room passes it the connection states, the participants
// added and removed, and the markers with the `eh-hand:` prefix; nothing else.
// Reliability (plan online-room-reliability.md, ORR-r2, section 1, reliability PR):
//   - `onJoined` tells the page the participant is inside the session (each `Connected`),
//     so the page confirms its pass (room-pass.mjs) only once Zoom has let it in;
//   - after a confirmation that superseded an older connection, the page calls
//     `announceNewer()`: one fixed marker, `eh-room:newer`, on the command channel (again
//     once when the channel connects, at most once per `boardAnswerMs`); a page that
//     receives it calls `onNewer` and the page checks its pass at once. The marker carries
//     nothing and decides nothing;
//   - the platform never removes a participant (owner decision D15, 2026-11-18): Zoom
//     refuses a removed connection's browser for the rest of the session (code 3009), so a
//     dead device's connection is left for Zoom to drop (about 3 minutes, 181 s measured);
//   - `connection-change` `Closed` with Zoom's reason: 'kicked by host' and 'expeled by
//     host' are reported to the page as `closed: 'removed'`, 'ended by host' as `closed:
//     'ended'`; any other reason or none as before (`onLeft({ closed: null })`);
//   - the token-log wrapper is restored at teardown (zoom-toolkit-messages.mjs).
// Phone room (UI/UX audit of 2026-11-29, step 1): the page is told whether this
// participant's audio is joined (`onAudio(true|false)`), so its « Pas de son ? » hint
// shows only until the sound is on, and when somebody else starts a screen share
// (`onShare({ active })`), so a phone in portrait can be told to turn. The audio state is
// read from the SDK's own `getCurrentUserInfo().audio` at each `Connected` and followed by
// `current-audio-change` (`join` / `leave`; a mute is not a leave); a move into a group or
// back is not reported, the state is read again once connected. A reconnection (a move
// into a group or back, the network) and a close end the share as far as the page knows
// (`onShare({ active: false })`), so the next share Zoom reports gives its notice again.
// Nothing is sent to Zoom.
// Leaving on a phone (UI/UX audit of 2026-11-29, step 2, P0-4): the page is told whether
// this participant is inside a group and may come back (`onGroup({ inGroup, canReturn,
// pending })`), read with zoom-groups.mjs at each `Connected`, when the command channel
// connects, on participant changes and on Zoom's two group events; a move (`Reconnecting`)
// or a close says « not in a group ». `groups.back()` asks Zoom to bring the participant
// back to the main room with the SDK's public `leaveSubsession()`; a refusal is traced
// and the state is read again.
// Polish (UI/UX audit of 2026-11-29, step 3):
//   - « Terminer le cours » asks first (P1-6). A capture listener on the window catches the
//     host's click on the toolkit's `#end-for-all-button` before the toolkit sees it and calls
//     `onEndAsk`; the page asks its French question and calls `end.confirm()`, which opens the
//     toolkit's own leave menu again and clicks that same item once more, let through, so the
//     toolkit's own path runs (its whiteboard export question included); without the item it
//     calls the SDK's public `leave(true)`. `end.available()` says whether Zoom lists this
//     participant as the host (a manager gets the toolkit's « Reprendre le rôle d'animateur »,
//     which is not touched). Nothing here removes a participant (D15);
//   - a lost connection (P1-7): `onConnectionLost(true)` on `Reconnecting` for the network
//     (Zoom's reason `failover`; a move into a group has its own reasons) or the browser's
//     `offline` while in the session, `false` once Zoom reconnects, on `online` when Zoom
//     never reported a reconnection, and at a close or failure. Nothing else changes: the
//     error cards, the watchdog and the pass watcher are as before;
//   - the groups' return (P1-8): Zoom's `subsession-countdown` and `closing-subsession-countdown`
//     give the seconds left; inside a group `onGroupWarning(60 | 10)` once each per visit;
//   - the chat (P1-4): `onChat()` when a message from the host or a manager arrives while
//     the chat panel is closed (only that a message came, never its text).
// Round 4 (P0 of the investigation of the 2026-11-30 test):
//   - Zoom's template chooser (and the teacher's cloud-recording banner) over a whiteboard
//     that opens are closed with Zoom's own close button (zoom-whiteboard.mjs
//     `watchBoardOverlays`), for the room's life; `whiteboard overlay closed=chooser|banner`
//     in the trace;
//   - `onWhiteboard` also says whether this participant presents the board (`presenting`),
//     so a learner with the canvas gets the pen hint and the presenter does not;
//   - a board closed by the teacher's reconnection (S3b): when Zoom reconnects the
//     presenter for the network (`failover`), the room reads the SDK's public
//     `getWhiteboardStatus()` BOARD_CHECK_MS after `Connected`; if the board is not in
//     progress any more the page's state follows without sending any marker (nobody else
//     has the board any more) and `onBoardLost({ presenter: true })` tells the page. Only
//     the presenter at `Reconnecting` is checked (a learner with the canvas also has its
//     own board, which is not the teacher's); a board Zoom reports closed before the check
//     still counts. A learner whose board closes because the presenter is gone, or by
//     Zoom's peer stop without the presenter's `closed` marker within BOARD_CLOSE_GRACE_MS,
//     gets `onBoardLost({ presenter: false })`. A move into a group or the participant's own
//     reconnection never counts: a stop Zoom raises within BOARD_CHECK_MS of a
//     reconnection's `Connected` belongs to that move. No marker is added or changed. `board.reopen()` clicks the toolkit's own whiteboard button
//     (`#uikit-footer-whiteboard`), the toolkit's public path; false when it is not there.

import { whiteboardCapability, cspBlockedDetail, watchBoardOverlays, WHITEBOARD_SIGNAL } from './zoom-whiteboard.mjs';
import { correctGroupTimer, groupState, leaveGroup, groupWaitSeconds, GROUP_EVENTS } from './zoom-groups.mjs';
import { dropToolkitJwtLog, restoreToolkitJwtLog, watchDeviceMessages, watchToolkitTexts } from './zoom-toolkit-messages.mjs';
import { createHands, HAND_PREFIX } from './zoom-hands.mjs';
import { groupReturnLeft, groupWarningDue } from './room-notice.mjs';

export const ROOM_NEWER = 'eh-room:newer';
// Zoom's ClosedReason values (@zoom/videosdk event-callback.d.ts) as the page's words.
export function closedKind(reason) {
  if (reason === 'kicked by host' || reason === 'expeled by host') return 'removed';
  if (reason === 'ended by host') return 'ended';
  return null;
}

let chain = Promise.resolve();

// Resolves once every room started so far has been torn down.
export function roomSettled() {
  return chain;
}

const TOOLKIT_JOIN_TIMEOUT = /Timed out waiting for session to join/i;
const WAITING_SENDERS = 64;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
// A return asked for and not followed by Zoom's move within this time is offered again.
const GROUP_RETURN_WAIT_MS = 15000;
// The toolkit's laptop leave menu (2.5.0-1): its toggle and the host's « Terminer le cours ».
export const END_FOR_ALL = '#end-for-all-button';
export const LEAVE_TOGGLE = '#leave-button';
export const CHAT_INPUT = '#uikit-chat-message-input';
const END_ITEM_WAIT_MS = 1500;
// Round 4, S3b: when the presenter's board is read again after a network reconnection, and
// how long a learner waits for the presenter's `closed` marker after Zoom's peer stop.
export const BOARD_CHECK_MS = 4000;
export const BOARD_CLOSE_GRACE_MS = 3000;
// The toolkit's own whiteboard button in its footer (2.5.0-1): opens the board for the host.
export const BOARD_BUTTON = '#uikit-footer-whiteboard';
// Zoom's whiteboard status (@zoom/videosdk whiteboard.d.ts): 0 closed, 1 pending, 2 in progress.
const BOARD_CLOSED = 0;
// Zoom's ReconnectReason for a network failover (@zoom/videosdk common.d.ts).
export const NETWORK_RECONNECT = 'failover';
const capped = (promise, ms) => Promise.race([Promise.resolve(promise).catch(() => {}), delay(ms)]);

export function roomLog(event, detail) {
  const fields = Object.entries(detail || {}).filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${String(value).slice(0, 80)}`).join(' ');
  console.info(`[online room] ${new Date().toISOString()} ${event}${fields ? ' ' + fields : ''}`);
}

export function startZoomRoom({ loadToolkit, preloadMedia, container, config, language, resources, joinLabel, joinTimeoutMs = 60000,
  boardAnswerMs = 2000, hands: handRole, onHands, onLeft, onError, onClosing, onWhiteboard, onJoined, onNewer, onAudio, onShare,
  onGroup, onEndAsk, onConnectionLost, onGroupWarning, onChat, onBoardLost, boardOverlays = true, boardBanner = true, boardCheckMs = BOARD_CHECK_MS, boardGraceMs = BOARD_CLOSE_GRACE_MS, log = roomLog, win = globalThis.window }) {
  const s = { stopped: false, silent: false, ended: false, joined: false, attempting: false, toolkit: null, watchdog: null,
    teardown: null, settle: null, people: new Map(), groupsTraced: false, stopCameraWatch: null,
    board: { own: false, peer: false, told: null, waiting: new Set(), presenting: false, open: false, readOnly: false, shownPresenting: false, traced: false, answered: -Infinity, answer: null,
      cut: false, check: null, closedMarkerAt: -Infinity, grace: null, movedAt: -Infinity }, stopOverlays: null,
    blocked: new Set(), hands: null, closed: null, jwt: false,
    newer: { afterChannel: false, sent: -Infinity, timer: null }, audio: null, moving: false, sharing: false,
    group: { inGroup: false, canReturn: false, pending: false, timer: null }, stopTexts: null,
    lost: { network: false, offline: false, told: false }, warned: new Set(), endPass: false, ending: false };
  // Raise hand: 'teacher' for the host's page, 'learner' for everybody else; off without a role.
  if (handRole === 'teacher' || handRole === 'learner')
    s.hands = createHands({ teacher: handRole === 'teacher', win, log, onChange: state => { if (!s.silent && !s.stopped) onHands?.(state); } });
  const preview = config?.featuresOptions?.preview?.enable === true;
  const stopCameraWatch = () => { if (s.stopCameraWatch) { s.stopCameraWatch(); s.stopCameraWatch = null; } };
  const stopWatchdog = () => { if (s.watchdog) { clearTimeout(s.watchdog); s.watchdog = null; } };
  const settled = () => { s.attempting = false; stopWatchdog(); s.settle?.(); };
  const previewShown = () => !!joinLabel && [...(container?.querySelectorAll?.('button') || [])].some(button => button.textContent.trim() === joinLabel);

  // The participant's own audio: joined or not, told to the page once per change.
  const audio = joined => {
    if (joined === s.audio) return;
    s.audio = joined;
    log('audio', { joined: joined ? 'yes' : 'no' });
    if (!s.silent && !s.stopped) { try { onAudio?.(joined); } catch { /* the page's own business */ } }
  };
  // At the first `Connected` the SDK may not have filled `audio` in yet: nobody has joined
  // audio before the toolkit's question, so an unknown state then counts as « no audio ».
  // Later reads (`user-updated`, a reconnection) report only a state the SDK gives.
  const readAudio = ({ first = false } = {}) => {
    if (s.moving) return;
    let info = null;
    try { info = win?.zmClient?.getCurrentUserInfo?.() || null; } catch { /* client gone */ }
    if (info && typeof info.audio === 'string') audio(info.audio !== '');
    else if (first && s.audio === null) audio(false);
  };
  const onAudioChange = payload => {
    if (s.moving) return;
    if (payload?.action === 'join') audio(true);
    else if (payload?.action === 'leave') audio(false);
  };
  // Somebody else's screen share starting or stopping (a teacher's tab, a learner's screen).
  const selfId = () => { try { return win?.zmClient?.getCurrentUserInfo?.()?.userId ?? null; } catch { return null; } };
  const share = active => {
    if (active === s.sharing) return;
    s.sharing = active;
    if (!s.silent && !s.stopped) { try { onShare?.({ active }); } catch { /* the page's own business */ } }
  };
  const onActiveShare = payload => share(payload?.state === 'Active' && String(payload?.userId) !== String(selfId()));
  // In a group or not, and whether Zoom would take a return now: told to the page once
  // per change. A return in flight (`pending`) lasts until Zoom moves the participant
  // (`Reconnecting`), refuses, or GROUP_RETURN_WAIT_MS passes.
  const stopGroupWait = () => { if (s.group.timer) { clearTimeout(s.group.timer); s.group.timer = null; } };
  const setGroup = next => {
    const now = { inGroup: next.inGroup === true, canReturn: next.inGroup === true && next.canReturn === true, pending: next.inGroup === true && next.pending === true };
    if (!now.pending) stopGroupWait();
    if (now.inGroup === s.group.inGroup && now.canReturn === s.group.canReturn && now.pending === s.group.pending) return;
    Object.assign(s.group, now);
    log('group', { in: now.inGroup ? 'yes' : 'no', back: now.inGroup ? (now.canReturn ? 'yes' : 'no') : undefined, pending: now.pending ? 'yes' : undefined });
    if (!s.silent && !s.stopped) { try { onGroup?.({ ...now }); } catch { /* the page's own business */ } }
  };
  const readGroup = () => { if (s.moving || s.stopped || !s.joined) return; setGroup({ ...groupState(win), pending: s.group.pending }); };
  const backToMain = () => {
    if (s.stopped || s.moving || !s.group.inGroup || !s.group.canReturn || s.group.pending) return false;
    setGroup({ ...s.group, pending: true });
    log('group return', { state: 'asked' });
    s.group.timer = setTimeout(() => { s.group.timer = null; setGroup({ ...groupState(win), pending: false }); }, GROUP_RETURN_WAIT_MS);
    leaveGroup(win).then(result => {
      if (result.ok || s.stopped) return;
      log('group return', { state: 'refused', code: result.code });
      setGroup({ ...groupState(win), pending: false });
    });
    return true;
  };
  // The connection: lost while Zoom reconnects for the network or the browser is offline.
  const lost = change => {
    Object.assign(s.lost, change);
    const now = s.lost.network || s.lost.offline;
    if (now === s.lost.told) return;
    s.lost.told = now;
    log('connection lost', { lost: now ? 'yes' : 'no' });
    if (!s.silent && !s.stopped) { try { onConnectionLost?.(now); } catch { /* the page's own business */ } }
  };
  const onOffline = () => { if (s.joined && !s.stopped) lost({ offline: true }); };
  const onOnline = () => lost({ offline: false });
  // The groups' return: a warning at 60 s and 10 s, once each per group visit.
  const groupCountdown = (payload, closing) => {
    if (!s.group.inGroup || s.silent || s.stopped) return;
    const due = groupWarningDue(groupReturnLeft({ countdown: payload?.countdown, closing, waitSeconds: groupWaitSeconds(win) }), s.warned);
    if (!due) return;
    log('group return warning', { seconds: due });
    try { onGroupWarning?.(due); } catch { /* the page's own business */ }
  };
  const onGroupCountdown = payload => groupCountdown(payload, false);
  const onGroupClosingCountdown = payload => groupCountdown(payload, true);
  // The chat: a message from the host or a manager while the chat panel is closed.
  const chatOpen = () => !!win?.document?.querySelector?.(CHAT_INPUT);
  const onChatMessage = payload => {
    if (s.silent || s.stopped) return;
    const from = payload?.sender?.userId;
    if (from === undefined || String(from) === String(selfId()) || trusted(from) !== true || chatOpen()) return;
    log('chat message', { from: 'teacher' });
    try { onChat?.(); } catch { /* the page's own business */ }
  };
  // « Terminer le cours »: the host's click on the toolkit's item is held for the page's question.
  const isHost = () => { try { return win?.zmClient?.getCurrentUserInfo?.()?.isHost === true; } catch { return false; } };
  const onEndClick = event => {
    const item = event.target?.closest?.(END_FOR_ALL);
    if (!item || s.endPass) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    log('end for all', { state: 'asked' });
    if (!s.silent && !s.stopped) { try { onEndAsk?.(); } catch { /* the page's own business */ } }
  };
  const shown = element => !!element && element.isConnected && element.getClientRects?.().length > 0;
  const passEnd = item => { s.endPass = true; try { item.click(); } finally { s.endPass = false; } };
  const endForAll = async () => {
    if (s.stopped || s.ending || !s.joined) return false;
    s.ending = true;
    log('end for all', { state: 'confirmed' });
    try {
      let item = win?.document?.querySelector?.(END_FOR_ALL);
      if (!shown(item)) {
        const toggle = [...(win?.document?.querySelectorAll?.(LEAVE_TOGGLE) || [])].find(shown);
        if (toggle) {
          toggle.click();
          for (const until = Date.now() + END_ITEM_WAIT_MS; !shown(item) && Date.now() < until;) { await delay(50); item = win.document.querySelector(END_FOR_ALL); }
        }
      }
      if (shown(item)) { passEnd(item); return true; }
      await win?.zmClient?.leave?.(true);
      return true;
    } catch (error) {
      log('end for all', { state: 'failed', code: error?.errorCode ?? error?.type });
      return false;
    } finally { s.ending = false; }
  };
  // A join is in flight from the click on the pre-join button (or from the start, without
  // the pre-join screen) until Zoom answers; our own timer replaces the toolkit's.
  const beginAttempt = () => {
    if (s.attempting || s.joined || s.stopped) return;
    s.attempting = true;
    log('join attempt');
    s.watchdog = setTimeout(() => { s.watchdog = null; s.attempting = false; fail({ code: 'join_timeout' }); }, joinTimeoutMs);
  };
  const onClick = event => {
    const button = event.target?.closest?.('button');
    if (button && button.textContent.trim() === joinLabel) beginAttempt();
  };

  const onConnection = payload => {
    const state = payload?.state;
    log('connection', { state, code: payload?.errorCode, reason: payload?.reason });
    if (state === 'Connected') {
      const moved = s.moving;
      s.joined = true; s.moving = false; settled();
      lost({ network: false, offline: false });
      readAudio({ first: true });
      if (!s.board.traced) { s.board.traced = true; const { capable, source } = whiteboardCapability(win); log('whiteboard available', { available: capable ? 'yes' : 'no', source }); }
      stopCameraWatch();
      const corrected = correctGroupTimer(win, seconds => log('groups open', { timer: seconds ? `${seconds}s` : 'off' }));
      if (!s.groupsTraced) { s.groupsTraced = true; log('groups timer', { correction: corrected ? 'on' : 'off' }); }
      askBoard();
      if (moved) s.board.movedAt = Date.now();
      if (s.board.cut) checkBoardAfterCut();
      s.hands?.connected();
      readGroup();
      if (!s.silent && !s.stopped) { try { onJoined?.(); } catch { /* the page's own business */ } }
    }
    // A reconnection: a move into a group or back, or the network. Whatever the reason
    // says, the participant list starts again (Zoom rebuilds it with new ids), and what
    // the presenter's page said may be stale: forget it, and ask again once connected.
    // A share seen before the move is forgotten too (#242 review, note 2): the share Zoom
    // reports after it, in the group or back in the main room, is a new one with its notice.
    else if (state === 'Reconnecting') { if (payload?.reason === NETWORK_RECONNECT) { lost({ network: true }); if (s.board.presenting) s.board.cut = true; } stopBoardCheck(); stopGrace(); s.warned.clear(); s.moving = true; s.people.clear(); log('room move', { reason: payload?.reason }); s.board.waiting.clear(); board({ told: null }); share(false); s.hands?.reconnecting(); setGroup({ inGroup: false }); }
    else if (state === 'Fail') { settled(); lost({ network: false, offline: false }); fail({ code: payload?.errorCode, reason: payload?.reason }); }
    else if (state === 'Closed') {
      settled(); lost({ network: false, offline: false }); s.board.cut = false; stopBoardCheck(); stopGrace(); s.board.waiting.clear(); stopAnswer(); board({ own: false, peer: false, told: null, presenting: false }); share(false); s.hands?.closed(); setGroup({ inGroup: false });
      // Closed by the host: the page shows its own text instead of the toolkit's dialog.
      s.closed = closedKind(payload?.reason);
      if (s.closed) left();
    }
  };
  // A whiteboard is open when this participant presents one, when Zoom says somebody
  // else does (devices with the canvas), or when the presenter's page said so (devices
  // without it). Each time one becomes open on a device that cannot open the canvas (it
  // opens; a late join, a reload or a reconnection gets the presenter's answer; a return
  // from a group), the page shows its read-only notice for NOTICE_MS (owner, 2026-11-30):
  // a reconnection closes it here first (`told: null`), so the answer opens it again.
  function board(change) {
    Object.assign(s.board, change);
    const open = s.board.own || s.board.peer || s.board.told !== null;
    const readOnly = open && !whiteboardCapability(win).capable;
    const presenting = open && s.board.presenting;
    if (open === s.board.open && readOnly === s.board.readOnly && presenting === s.board.shownPresenting) return;
    const wasOpen = s.board.open;
    s.board.open = open; s.board.readOnly = readOnly; s.board.shownPresenting = presenting;
    log('whiteboard', { open: open ? 'yes' : 'no', readonly: readOnly ? 'yes' : undefined, presenting: presenting ? 'yes' : undefined });
    if (open) stopGrace();
    // `presenting` only when true: a viewer's report keeps its earlier shape.
    if (!s.silent && !s.stopped) onWhiteboard?.(presenting ? { open, readOnly, presenting } : { open, readOnly });
    return wasOpen && !open;
  }
  // S3b, the presenter: the board is read again once Zoom has reconnected this page for the
  // network. Not in progress any more: the page's state follows without a marker, and the
  // page is told it was lost. `cut` is only set for the presenter at `Reconnecting`, so a
  // board Zoom already reported closed (status 0 before the check) still gets the card.
  function stopBoardCheck() { if (s.board.check) { clearTimeout(s.board.check); s.board.check = null; } }
  function checkBoardAfterCut() {
    stopBoardCheck();
    s.board.check = setTimeout(() => {
      s.board.check = null;
      if (s.stopped || s.moving || !s.board.cut) return;
      s.board.cut = false;
      let status = null;
      try { status = win?.zmClient?.getWhiteboardClient?.()?.getWhiteboardStatus?.(); } catch { /* client gone */ }
      log('whiteboard after reconnection', { status: status ?? 'unknown' });
      // Only a board Zoom reports closed counts (pending may be the teacher reopening it);
      // a board still in progress gets the answers held back meanwhile.
      if (status !== BOARD_CLOSED) { answerBoard(); return; }
      // Closed: nobody else has it any more (their boards closed with this page's old
      // identity), so the page's state follows without a marker.
      s.board.presenting = false; stopAnswer(); board({ own: false });
      boardLost(true);
    }, boardCheckMs);
  }
  function boardLost(presenter) {
    log('whiteboard lost', { by: presenter ? 'reconnection' : 'presenter gone' });
    if (!s.silent && !s.stopped) { try { onBoardLost?.({ presenter }); } catch { /* the page's own business */ } }
  }
  // S3b, a learner: the board closed under Zoom's peer stop or with its presenter gone. The
  // presenter's own `closed` marker (shortly before or after) means the teacher closed it.
  function stopGrace() { if (s.board.grace) { clearTimeout(s.board.grace); s.board.grace = null; } }
  // A stop Zoom raises (peer or own status) just after a reconnection's `Connected` belongs to
  // that move (a group's, or the learner's own network one), never to the teacher.
  function viewerClosed({ zoom = false } = {}) {
    if (s.board.presenting || s.moving || !s.joined || s.stopped) return;
    if (zoom && Date.now() - s.board.movedAt < boardCheckMs) return;
    const at = Date.now();
    stopGrace();
    s.board.grace = setTimeout(() => {
      s.board.grace = null;
      if (s.stopped || s.moving || s.board.open || s.board.closedMarkerAt >= at - boardGraceMs) return;
      boardLost(false);
    }, boardGraceMs);
  }
  // « Rouvrir le tableau blanc »: the toolkit's own button, as if the teacher had clicked it.
  const reopenBoard = () => {
    if (s.stopped || !s.joined || s.board.open) return false;
    const item = win?.document?.querySelector?.(BOARD_BUTTON);
    const target = item?.matches?.('button') ? item : (item?.querySelector?.('button') || item);
    if (!target || target.disabled || target.getAttribute?.('aria-disabled') === 'true') { log('whiteboard reopen', { state: 'unavailable' }); return false; }
    log('whiteboard reopen', { state: 'asked' });
    try { target.click(); return true; } catch { return false; }
  };
  // The presenter's marker for the participants Zoom tells nothing (fixed text only).
  const tellBoard = text => {
    try { Promise.resolve(win?.zmClient?.getCommandClient?.()?.send?.(text)).catch(() => {}); } catch { /* no command channel */ }
  };
  // A participant who is in the session asks whether a whiteboard is open: at the join,
  // after a reconnection, and when its command channel connects (whichever comes last is
  // the one that gets through). The presenter does not ask.
  const askBoard = () => { if (s.joined && !s.board.presenting) tellBoard(WHITEBOARD_SIGNAL.ask); };
  // The presenter's answer to a question or to an arrival: at most one « open » per
  // `boardAnswerMs`. A burst (a class coming back from its groups, each participant
  // asking and appearing again) gets one answer at once and one more when the interval
  // is over, which reaches those whose channel was not ready for the first.
  const stopAnswer = () => { if (s.board.answer) { clearTimeout(s.board.answer); s.board.answer = null; } };
  const sendAnswer = () => { s.board.answer = null; if (!s.board.presenting || s.board.cut || s.stopped) return; s.board.answered = Date.now(); tellBoard(WHITEBOARD_SIGNAL.open); };
  // While the presenter's board is in doubt after a network reconnection (`cut`, round 4) the
  // page does not answer, nor does an answer already waiting on its timer: Zoom may have
  // closed it, and « open » would be false. The check answers once the board is confirmed.
  const answerBoard = () => {
    if (!s.board.presenting || s.board.answer || s.board.cut) return;
    const wait = s.board.answered + boardAnswerMs - Date.now();
    if (wait <= 0) sendAnswer(); else s.board.answer = setTimeout(sendAnswer, wait);
  };
  // The newer-device marker: at most once per `boardAnswerMs`, and once more when the
  // command channel connects after it was asked for (a marker sent before is lost).
  const stopNewer = () => { if (s.newer.timer) { clearTimeout(s.newer.timer); s.newer.timer = null; } };
  const sendNewer = () => {
    s.newer.timer = null;
    if (s.stopped) return;
    s.newer.sent = Date.now();
    log('newer connection', { marker: 'sent' });
    tellBoard(ROOM_NEWER);
  };
  const queueNewer = () => {
    if (s.newer.timer) return;
    const wait = s.newer.sent + boardAnswerMs - Date.now();
    if (wait <= 0) sendNewer(); else s.newer.timer = setTimeout(sendNewer, wait);
  };
  const announceNewer = () => {
    if (s.stopped) return false;
    s.newer.afterChannel = true;
    queueNewer();
    return true;
  };
  const onCommandStatus = status => {
    if (status !== 'Connected') return;
    askBoard(); s.hands?.commandReady(); readGroup();
    if (s.newer.afterChannel) { s.newer.afterChannel = false; queueNewer(); }
  };
  // Zoom raises the status change for a viewer too, after `peer … Start`: only the
  // participant whose own whiteboard opened without a peer presenting is the presenter.
  // Who presents is decided before the state is told to the page (round 4: the page's pen
  // hint is for viewers only); the markers sent are as before.
  const onBoardStatus = status => {
    const own = Number(status) > 0;
    if (own === s.board.own) return;
    const starts = own && !s.board.peer, stops = !own && s.board.presenting;
    if (starts) s.board.presenting = true; else if (stops) s.board.presenting = false;
    const closedHere = board({ own });
    if (starts) { stopAnswer(); s.board.answered = Date.now(); tellBoard(WHITEBOARD_SIGNAL.open); }
    else if (stops) { stopAnswer(); tellBoard(WHITEBOARD_SIGNAL.closed); }
    // A viewer's board that closes here (Zoom's own stop after the presenter is gone).
    else if (closedHere) viewerClosed({ zoom: true });
  };
  const onBoardPeer = payload => { if (payload?.action === 'Start') board({ peer: true }); else if (payload?.action === 'Stop' && board({ peer: false })) viewerClosed({ zoom: true }); };
  // « open » and « closed » are believed only from the host or a manager, as Zoom lists
  // them. A marker can arrive before its sender is in this participant's list (just
  // after a join): it waits for the sender to appear. Each sender waits on its own, so
  // an early marker from a learner cannot take the place of the host's (at most
  // WAITING_SENDERS of them; Zoom sets the sender id, so a participant holds one place).
  const trusted = senderId => {
    let users = null;
    try { users = win?.zmClient?.getAllUser?.() || null; } catch { /* client gone */ }
    const sender = users?.find(user => String(user.userId) === String(senderId));
    return sender ? !!(sender.isHost || sender.isManager) : null;
  };
  const onCommand = payload => {
    if (typeof payload?.text === 'string' && payload.text.startsWith(HAND_PREFIX)) { s.hands?.message(payload); return; }
    if (payload?.text === ROOM_NEWER) { log('newer connection', { marker: 'received' }); if (!s.silent && !s.stopped) { try { onNewer?.(); } catch { /* the page's own business */ } } return; }
    const text = payload?.text, from = String(payload?.senderId);
    if (text === WHITEBOARD_SIGNAL.ask) { answerBoard(); return; }
    if (text !== WHITEBOARD_SIGNAL.open && text !== WHITEBOARD_SIGNAL.closed) return;
    const believed = trusted(from);
    if (text === WHITEBOARD_SIGNAL.open) {
      if (believed === true) { s.board.waiting.delete(from); board({ told: from }); }
      else if (believed === null && s.board.waiting.size < WAITING_SENDERS) s.board.waiting.add(from);
    } else {
      s.board.waiting.delete(from);
      if (believed === true) s.board.closedMarkerAt = Date.now();
      if (believed === true && s.board.told === from) board({ told: null });
    }
  };
  // One line per refused directive and host, so a blocked Zoom address is visible in a
  // teacher's console. Report-only policies are not refusals.
  const onCspBlocked = event => {
    if (event?.disposition && event.disposition !== 'enforce') return;
    const detail = cspBlockedDetail(event), key = `${detail.directive} ${detail.host} ${detail.source || ''}`;
    if (s.blocked.has(key) || s.blocked.size >= 20) return;
    s.blocked.add(key);
    log('csp blocked', detail);
  };
  const people = (event, list) => {
    for (const user of Array.isArray(list) ? list : [list]) {
      if (user?.userId === undefined) continue;
      if (event === 'added') s.people.set(user.userId, user.displayName); else s.people.delete(user.userId);
      // A presenter who leaves without closing takes the whiteboard along.
      if (event === 'removed' && s.board.told === String(user.userId) && board({ told: null })) viewerClosed();
      log(`participant ${event}`, { id: user.userId, label: user.displayName, host: user.isHost || undefined, total: s.people.size });
    }
  };
  // Somebody who joins while this participant presents the whiteboard is told too.
  const onAdded = list => {
    people('added', list);
    answerBoard();
    for (const from of [...s.board.waiting]) {
      const believed = trusted(from);
      if (believed === null) continue;
      s.board.waiting.delete(from);
      if (believed) board({ told: from });
    }
    s.hands?.added(list);
    readGroup();
  };
  const onRemoved = list => { people('removed', list); s.hands?.removed(list); };
  // A participant made co-host (or no longer) changes what the raise-hand button offers.
  const onUpdated = list => { s.hands?.updated(list); readAudio(); readGroup(); };
  // Zoom's group events: a status change (opened, closing, closed) or this participant's own.
  const onGroupEvent = () => readGroup();
  const onVisibility = () => log('page visibility', { state: win.document?.visibilityState });
  // Leaving on visibilitychange would drop a learner who only switches tab or app, and the
  // event cannot tell that from closing the page; pagehide is the exit signal.
  const onPageHide = event => {
    log('page exit', { persisted: event?.persisted || undefined });
    try { s.toolkit?.leaveSession?.()?.catch?.(() => {}); } catch { /* no session */ }
  };
  // A page restored from the back/forward cache has no connection any more.
  const onPageShow = event => { if (event?.persisted) win.location.reload(); };

  function teardown() {
    if (s.teardown) return s.teardown;
    s.stopped = true;
    stopAnswer();
    stopNewer();
    s.hands?.stop();
    stopCameraWatch();
    stopGroupWait();
    stopBoardCheck();
    stopGrace();
    if (s.stopTexts) { s.stopTexts(); s.stopTexts = null; }
    if (s.stopOverlays) { s.stopOverlays(); s.stopOverlays = null; }
    container?.removeEventListener?.('click', onClick, true);
    win?.removeEventListener?.('pagehide', onPageHide);
    win?.removeEventListener?.('pageshow', onPageShow);
    win?.removeEventListener?.('offline', onOffline);
    win?.removeEventListener?.('online', onOnline);
    win?.removeEventListener?.('click', onEndClick, true);
    win?.document?.removeEventListener?.('visibilitychange', onVisibility);
    win?.document?.removeEventListener?.('securitypolicyviolation', onCspBlocked);
    s.teardown = chain = chain.then(() => ready).then(async () => {
      const toolkit = s.toolkit;
      if (!toolkit) return;
      // Let a join that is in flight answer first: destroying under it could leave the
      // connection alive with nothing on the page to end it.
      if (s.attempting) await Promise.race([new Promise(resolve => { s.settle = resolve; }), delay(15000)]);
      stopWatchdog();
      try { await capped(toolkit.leaveSession(), 8000); } catch { /* not in a session */ }
      try { toolkit.off?.('connection-change', onConnection); toolkit.off?.('user-added', onAdded); toolkit.off?.('user-removed', onRemoved);
        toolkit.off?.('whiteboard-status-change', onBoardStatus); toolkit.off?.('peer-whiteboard-state-change', onBoardPeer);
        toolkit.off?.('command-channel-message', onCommand); toolkit.off?.('command-channel-status', onCommandStatus);
        toolkit.off?.('user-updated', onUpdated); toolkit.off?.('current-audio-change', onAudioChange);
        toolkit.off?.('active-share-change', onActiveShare);
        toolkit.off?.('subsession-countdown', onGroupCountdown); toolkit.off?.('closing-subsession-countdown', onGroupClosingCountdown);
        toolkit.off?.('chat-on-message', onChatMessage);
        for (const event of GROUP_EVENTS) toolkit.off?.(event, onGroupEvent); } catch { /* client gone */ }
      try { await capped(toolkit.destroy(), 25000); } catch { /* already destroyed */ }
      s.toolkit = null;
      // The token-log wrapper goes with the room (section 4 of the reliability plan).
      if (s.jwt) { s.jwt = false; restoreToolkitJwtLog(win); }
      log('room closed');
    });
    return s.teardown;
  }

  function fail(detail) {
    if (s.ended) return;
    s.ended = true;
    log('room failed', { code: detail?.code, reason: detail?.reason });
    if (!s.silent) onClosing?.();
    teardown().then(() => { if (!s.silent) onError?.(detail); });
  }
  function left() {
    if (s.ended) return;
    s.ended = true;
    log('room left');
    // The session is already closed; do not keep the participant waiting on the cleanup.
    capped(teardown(), 3000).then(() => { if (!s.silent) onLeft?.({ closed: s.closed }); });
  }

  win?.document?.addEventListener?.('securitypolicyviolation', onCspBlocked);
  const ready = chain.then(async () => {
    if (s.stopped) return;
    // The media chunks download beside the toolkit bundle and are in place before the
    // join; if they are not there after 20 s the room opens anyway and the trace says so.
    const [loaded, media] = await Promise.all([loadToolkit(),
      preloadMedia ? Promise.resolve().then(preloadMedia).catch(() => ({ loaded: [], failed: ['all'] })) : null]);
    if (media && !s.stopped) log('media chunks', { loaded: media.loaded?.join(','), failed: media.failed?.join(',') });
    const toolkit = loaded?.default || loaded;
    if (s.stopped) return;
    s.toolkit = toolkit;
    // joinSession first awaits any leave or destroy the toolkit still has pending, then
    // creates its instance. Our teardown has normally finished both by now, so the instance
    // exists as soon as the call returns and everything below attaches to it. If the 8 s
    // leave cap or the 25 s destroy cap ran out first, the handlers below can attach to the
    // instance that is still being destroyed; that room ends as the error card with
    // « Réessayer ».
    // Three toolkit texts our French file cannot reach, for the whole room (see the module).
    s.stopTexts = watchToolkitTexts(win, resources);
    if (boardOverlays) s.stopOverlays = watchBoardOverlays(win, { banner: boardBanner, onClosed: name => log('whiteboard overlay', { closed: name }) });
    s.jwt = dropToolkitJwtLog(win);
    s.stopCameraWatch = watchDeviceMessages(win, resources, (message, reason) => log(`${message} message`, { reason }));
    const joining = toolkit.joinSession(container, { ...config, language });
    if (resources && language) {
      const i18n = toolkit.i18n.getInstance();
      i18n.addResourceBundle(language, 'translation', resources, true, true);
      toolkit.i18n.setLanguageList([language]);
      Promise.resolve(i18n.changeLanguage?.(language)).catch(() => {});
      Promise.resolve(toolkit.i18n.setLanguage(language)).catch(() => {});
    }
    toolkit.onSessionClosed(left);
    toolkit.onSessionDestroyed(left);
    toolkit.on('connection-change', onConnection);
    toolkit.on('user-added', onAdded);
    toolkit.on('user-removed', onRemoved);
    toolkit.on('whiteboard-status-change', onBoardStatus);
    toolkit.on('peer-whiteboard-state-change', onBoardPeer);
    toolkit.on('command-channel-message', onCommand);
    toolkit.on('command-channel-status', onCommandStatus);
    toolkit.on('user-updated', onUpdated);
    toolkit.on('current-audio-change', onAudioChange);
    toolkit.on('active-share-change', onActiveShare);
    toolkit.on('subsession-countdown', onGroupCountdown);
    toolkit.on('closing-subsession-countdown', onGroupClosingCountdown);
    toolkit.on('chat-on-message', onChatMessage);
    for (const event of GROUP_EVENTS) toolkit.on(event, onGroupEvent);
    container?.addEventListener?.('click', onClick, true);
    win?.addEventListener?.('pagehide', onPageHide);
    win?.addEventListener?.('pageshow', onPageShow);
    win?.addEventListener?.('offline', onOffline);
    win?.addEventListener?.('online', onOnline);
    win?.addEventListener?.('click', onEndClick, true);
    win?.document?.addEventListener?.('visibilitychange', onVisibility);
    log('room opening', { prejoin: preview || undefined });
    if (!preview) beginAttempt();
    Promise.resolve(joining).then(() => { s.joined = true; settled(); }, error => {
      if (s.stopped || s.joined) return;
      if (!TOOLKIT_JOIN_TIMEOUT.test(String(error?.message || error))) { settled(); fail({ code: 'toolkit', reason: String(error?.message || error) }); return; }
      // The toolkit's own 60 s timer: harmless on the pre-join screen or while our timer runs.
      if (!s.attempting && !previewShown()) fail({ code: 'join_timeout' });
    });
  }).catch(error => fail({ code: 'toolkit', reason: String(error?.message || error) }));

  return {
    // Unmount: tear down without calling the page back. Resolves when the room is gone.
    stop() { s.silent = true; return teardown(); },
    ready,
    // Raise hand, for the page's button and panel. Each returns false when it did nothing.
    hands: {
      raise: () => s.hands?.raise() || false,
      lower: () => s.hands?.lower() || false,
      lowerOf: id => s.hands?.lowerOf(id) || false,
      lowerAll: () => s.hands?.lowerAll() || false,
    },
    // The page confirmed a pass that superseded an older connection.
    announceNewer,
    // « Revenir à la salle principale » in the page's phone bar. False when it did nothing.
    groups: { back: backToMain },
    // « Terminer le cours pour tous »: whether Zoom lists this participant as the host, and
    // the confirmed end (resolves true when it was sent).
    end: { available: () => !s.stopped && s.joined && isHost(), confirm: endForAll },
    // « Rouvrir le tableau blanc » after a reconnection closed it (round 4, S3b).
    board: { reopen: reopenBoard },
  };
}
