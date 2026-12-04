// Online room, client side (room lifecycle and French): the Zoom room session controller
// with a fake toolkit, the same-browser tab guard with fake Web Locks and BroadcastChannel,
// the error-code mapping, the French resource file against the key list of the installed
// toolkit bundle, and the approved room configuration. No network, browser or database.
// Run by npm test.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { startZoomRoom, roomSettled, closedKind, ROOM_NEWER } from '../src/lib/online/zoom-room-session.mjs';
import { createPassWatcher, passOutcome, closedOutcome, tookOverNotice, ROOM_PASS_TEXT } from '../src/lib/online/room-pass.mjs';
import { createTabGuard, roomGuardKey } from '../src/lib/online/room-tab-guard.mjs';
import { roomErrorFor, roomErrorKey, passExpired, ROOM_ERRORS } from '../src/lib/online/zoom-room-errors.mjs';
import { preloadZoomMediaChunks, ZOOM_MEDIA_LIB, ZOOM_MEDIA_CHUNKS } from '../src/lib/online/zoom-media-chunks.mjs';
import { whiteboardCapability, whiteboardDeviceRule, cspBlockedDetail, expectedCspRefusal, underWhiteboardSource, EXPECTED_CSP_REFUSAL, WHITEBOARD_SOURCES, WHITEBOARD_SIGNAL, WHITEBOARD_READ_ONLY_TEXT } from '../src/lib/online/zoom-whiteboard.mjs';
import { groupOpenOptions, groupTimerSeconds, correctGroupTimer, GROUP_TIMER_DEFAULT_SECONDS } from '../src/lib/online/zoom-groups.mjs';
import { dropToolkitJwtLog, restoreToolkitJwtLog, TOOLKIT_JWT_LOG, CAMERA_REASON, DEVICES_REASON, cameraReasonFromText, cameraReasonFromDevice, devicesReasonFromText, devicesReasonFromDevice, DEVICE_MESSAGES } from '../src/lib/online/zoom-toolkit-messages.mjs';
import { createHands, parseHandMessage, HAND_SIGNAL, HAND_PREFIX, HAND_TEXT, MAX_HANDS, MAX_WAITING, MAX_AGE_SECONDS, ANSWER_WINDOW_MS } from '../src/lib/online/zoom-hands.mjs';
import { toolkitEnglish, TOOLKIT_BUNDLE, reachable, UNREACHABLE_PREFIXES } from './lib/zoom-toolkit-resources.mjs';
import { shellDrift, jsxOutline } from './lib/online-room-harness.mjs';
import { AUDIO_HINT_TEXT, ROTATE_TEXT, NOTICE_MS, PORTRAIT_PHONE, showAudioHint, noticeFor, portraitPhone } from '../src/lib/online/room-notice.mjs';
import * as cards from '../src/lib/online/room-cards.mjs';
import { groupState, leaveGroup, GROUP_STATUS, GROUP_EVENTS, GROUP_TEXT } from '../src/lib/online/zoom-groups.mjs';
import { frenchToolkitTexts, watchToolkitTexts, DEFAULT_DEVICE_LABEL, HELP_REQUEST_TITLE, BUTTON_TEXTS, MESSAGE_TEXTS, SELF_VIEW_LABEL, CHAT } from '../src/lib/online/zoom-toolkit-messages.mjs';
import { CONNECTION_LOST_TEXT, CHAT_NOTICE_TEXT, GROUP_WARNINGS, groupReturnText, groupReturnLeft, groupWarningDue } from '../src/lib/online/room-notice.mjs';
import { END_FOR_ALL, LEAVE_TOGGLE, CHAT_INPUT, NETWORK_RECONNECT, BOARD_CHECK_MS, BOARD_CLOSE_GRACE_MS, BOARD_BUTTON } from '../src/lib/online/zoom-room-session.mjs';
import { closeBoardOverlays, watchBoardOverlays, BOARD_CHOOSER, BOARD_CLOUD_BANNER, BOARD_CONTAINER } from '../src/lib/online/zoom-whiteboard.mjs';
import { PEN_HINT_TEXT, BOARD_LOST_TEXT, BOARD_CLOSED_TEXT, BIG_VIEW_TEXT, bigViewSize } from '../src/lib/online/room-notice.mjs';
import { groupWaitSeconds } from '../src/lib/online/zoom-groups.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

// ---- Fake toolkit: a singleton like the real one; records every call in order. ----
function fakeToolkit(calls, { destroyMs = 0 } = {}) {
  let instance = 0, inSession = false;
  const handlers = {}, closed = new Set(), destroyed = new Set(), bundles = {};
  let settleJoin = null;
  const toolkit = {
    joinSession(container, config) {
      instance++;
      calls.push(`join#${instance}`);
      toolkit.lastConfig = config;
      return new Promise((resolve, reject) => { settleJoin = { resolve, reject }; });
    },
    onSessionClosed(fn) { calls.push(`onSessionClosed#${instance}`); closed.add(fn); },
    onSessionDestroyed(fn) { calls.push(`onSessionDestroyed#${instance}`); destroyed.add(fn); },
    on(event, fn) { calls.push(`on:${event}#${instance}`); (handlers[event] ||= new Set()).add(fn); },
    off(event, fn) { handlers[event]?.delete(fn); },
    async leaveSession() { calls.push('leave'); inSession = false; },
    async destroy() { calls.push('destroy:start'); await tick(destroyMs); closed.clear(); destroyed.clear(); for (const key of Object.keys(handlers)) delete handlers[key]; calls.push('destroy:end'); },
    i18n: {
      getInstance: () => ({ addResourceBundle(language, ns, resources) { calls.push(`resources:${language}`); bundles[language] = resources; }, changeLanguage: async language => { calls.push(`changeLanguage:${language}`); } }),
      setLanguageList(list) { calls.push(`languageList:${list.join(',')}`); },
      async setLanguage(language) { calls.push(`setLanguage:${language}`); },
    },
    // Test controls
    emit(event, payload) { for (const fn of [...(handlers[event] || [])]) fn(payload); },
    connect() { inSession = true; toolkit.emit('connection-change', { state: 'Connected' }); settleJoin?.resolve(); },
    timeOut() { settleJoin?.reject(new Error('Timed out waiting for session to join')); },
    close() { for (const fn of [...closed]) fn(); },
    bundles,
  };
  return toolkit;
}
function fakeContainer(labels = []) {
  const listeners = [];
  return { labels,
    querySelectorAll: () => labels.map(text => ({ textContent: text })),
    addEventListener: (type, fn) => listeners.push(fn), removeEventListener: (type, fn) => listeners.splice(listeners.indexOf(fn), 1),
    click(text) { for (const fn of [...listeners]) fn({ target: { closest: () => ({ textContent: text }) } }); } };
}
function fakeWindow() {
  const listeners = {};
  const docListeners = {};
  return { reloaded: 0, document: { visibilityState: 'visible',
    addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); }, removeEventListener: (type, fn) => { docListeners[type] = (docListeners[type] || []).filter(f => f !== fn); },
    fire(type, event) { for (const fn of docListeners[type] || []) fn(event); }, count: type => (docListeners[type] || []).length },
    location: { reload() { this.count = (this.count || 0) + 1; } },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }, removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter(f => f !== fn); },
    fire(type, event) { for (const fn of listeners[type] || []) fn(event); }, count: type => (listeners[type] || []).length };
}
const SECRET = { token: 'eyJ.SECRET-TOKEN.sig', sessionName: 'eh-roomref.lesson-uuid' };
const FEATURES = { preview: { enable: true, isAllowModifyName: false } };
function open(toolkit, calls, logs, extra = {}) {
  const container = fakeContainer(['Rejoindre le cours']), win = fakeWindow();
  const room = startZoomRoom({ loadToolkit: async () => ({ default: toolkit }), container, win,
    config: { videoSDKJWT: SECRET.token, sessionName: SECRET.sessionName, userName: 'Amal B.', featuresOptions: FEATURES, leaveOnPageUnload: true },
    language: 'fr-FR', resources: { 'preview.join_button': 'Rejoindre le cours' }, joinLabel: 'Rejoindre le cours',
    onLeft: () => calls.push('page:onLeft'), onError: detail => calls.push(`page:onError:${detail.code}`), onClosing: () => calls.push('page:onClosing'),
    log: (event, detail) => logs.push([event, detail]), ...extra });
  return { room, container, win };
}

// 1. Handlers and the French resources go on the new instance, right after joinSession.
{
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const { room, win } = open(toolkit, calls, logs);
  await room.ready;
  assert.deepEqual(calls, ['join#1', 'resources:fr-FR', 'languageList:fr-FR', 'changeLanguage:fr-FR', 'setLanguage:fr-FR',
    'onSessionClosed#1', 'onSessionDestroyed#1', 'on:connection-change#1', 'on:user-added#1', 'on:user-removed#1',
    'on:whiteboard-status-change#1', 'on:peer-whiteboard-state-change#1', 'on:command-channel-message#1', 'on:command-channel-status#1', 'on:user-updated#1', 'on:current-audio-change#1', 'on:active-share-change#1',
    'on:subsession-countdown#1', 'on:closing-subsession-countdown#1', 'on:chat-on-message#1', 'on:subsession-state-change#1', 'on:subsession-user-update#1'], 'registration order');
  assert.equal(toolkit.lastConfig.language, 'fr-FR');
  assert.deepEqual(toolkit.lastConfig.featuresOptions.preview, { enable: true, isAllowModifyName: false });
  assert.equal(win.count('pagehide'), 1, 'pagehide listener registered');
  // Page exit leaves the session; a tab switch (visibilitychange) does not.
  calls.length = 0;
  win.fire('pagehide', { persisted: false });
  assert.deepEqual(calls, ['leave'], 'pagehide leaves');
  // Unmount: leave, then destroy, awaited; the page is not called back.
  calls.length = 0;
  await room.stop();
  assert.deepEqual(calls, ['leave', 'destroy:start', 'destroy:end']);
  assert.equal(win.count('pagehide'), 0, 'listeners removed');
}

// 2. Serialised teardown: a second room never joins before the first has been destroyed
//    (five quick reload-like restarts never overlap), and the toolkit's own 60 s timer on
//    the pre-join screen is not a failure.
{
  const calls = [], logs = [], toolkit = fakeToolkit(calls, { destroyMs: 20 });
  let previous = open(toolkit, calls, logs);
  await previous.room.ready;
  toolkit.timeOut();
  await tick(5);
  assert.ok(!calls.some(c => c.startsWith('page:')), 'toolkit timeout on the pre-join screen is ignored');
  for (let i = 0; i < 5; i++) {
    previous.room.stop(); // not awaited, like a React cleanup
    previous = open(toolkit, calls, logs);
  }
  await previous.room.ready;
  const order = calls.filter(c => /^(join#|destroy:)/.test(c));
  for (let i = 1; i < order.length; i++) {
    if (order[i].startsWith('join#')) assert.equal(order[i - 1], 'destroy:end', `join after a finished destroy: ${order.join(' ')}`);
    if (order[i] === 'destroy:start') assert.ok(order[i - 1].startsWith('join#') || order[i - 1] === 'destroy:end', order.join(' '));
  }
  // Rooms stopped before they ever started are skipped; the last one joined exactly once.
  assert.equal(order.filter(c => c.startsWith('join#')).length, 2, order.join(' '));
  assert.ok(!calls.some(c => c.startsWith('page:')), 'a stopped room never calls the page back');
  await previous.room.stop();
  await roomSettled();
}

// 3. A failed join: the toolkit is left and destroyed before the page may offer a retry,
//    and the page gets the SDK error code.
{
  const calls = [], logs = [], toolkit = fakeToolkit(calls, { destroyMs: 10 });
  const { room, container } = open(toolkit, calls, logs);
  await room.ready;
  calls.length = 0;
  container.click('Rejoindre le cours');
  toolkit.emit('connection-change', { state: 'Fail', errorCode: 3009, reason: 'user has been removed' });
  await roomSettled();
  await tick();
  assert.deepEqual(calls, ['page:onClosing', 'leave', 'destroy:start', 'destroy:end', 'page:onError:3009']);
  toolkit.emit('connection-change', { state: 'Fail', errorCode: 200 });
  toolkit.close();
  await tick(5);
  assert.equal(calls.length, 5, 'one outcome per room');
}

// 4. A join that never answers: our timer (from the click on the pre-join button) fails
//    it, and the room is destroyed before the retry is offered. A connected room is safe.
{
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const { room, container } = open(toolkit, calls, logs, { joinTimeoutMs: 30 });
  await room.ready;
  calls.length = 0;
  await tick(50);
  assert.deepEqual(calls, [], 'no timer before the participant asks to join');
  container.click('Autre bouton');
  await tick(50);
  assert.deepEqual(calls, [], 'only the join button starts the timer');
  container.click('Rejoindre le cours');
  await tick(60);
  await roomSettled();
  await tick();
  assert.deepEqual(calls, ['page:onClosing', 'leave', 'destroy:start', 'destroy:end', 'page:onError:join_timeout']);

  const calls2 = [], toolkit2 = fakeToolkit(calls2);
  const second = open(toolkit2, calls2, logs, { joinTimeoutMs: 30 });
  await second.room.ready;
  second.container.click('Rejoindre le cours');
  toolkit2.connect();
  await tick(60);
  assert.ok(!calls2.some(c => c.startsWith('page:')), 'connected: no timeout');
  // The toolkit's leave button or the session ending: the page leaves once.
  toolkit2.close(); toolkit2.close();
  await tick(20);
  assert.deepEqual(calls2.filter(c => c.startsWith('page:')), ['page:onLeft']);
  await roomSettled();
}

// 5. A toolkit that cannot load is an error with a retry, after cleanup.
{
  const calls = [];
  const room = startZoomRoom({ loadToolkit: async () => { throw new Error('chunk failed'); }, container: fakeContainer(), win: fakeWindow(), config: { featuresOptions: FEATURES },
    onError: detail => calls.push(`page:onError:${detail.code}`), log() {} });
  await room.ready; await roomSettled(); await tick();
  assert.deepEqual(calls, ['page:onError:toolkit']);
}

// 6. Console diagnostics: connection states and participants with the display label only.
{
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const { room } = open(toolkit, calls, logs);
  await room.ready;
  toolkit.connect();
  toolkit.emit('user-added', [{ userId: 1, displayName: 'Amal B.', isHost: false, userIdentity: 'pass-jti', userGuid: 'guid' }]);
  toolkit.emit('user-added', [{ userId: 2, displayName: 'Sara L.', isHost: true }]);
  toolkit.emit('user-removed', [{ userId: 2, displayName: 'Sara L.' }]);
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'network' });
  await room.stop();
  const events = logs.map(([event]) => event);
  for (const expected of ['room opening', 'connection', 'participant added', 'participant removed', 'room closed']) assert.ok(events.includes(expected), expected);
  assert.deepEqual(logs.filter(([event]) => event.startsWith('participant')).map(([, d]) => d.total), [1, 2, 1]);
  const printed = JSON.stringify(logs);
  for (const secret of [SECRET.token, SECRET.sessionName, 'pass-jti', 'guid']) assert.ok(!printed.includes(secret), `diagnostics never carry ${secret}`);
}

// 7. Media chunks (reconnect loop of 2026-11-15): the room loads the SDK's lazy chunks as
//    plain scripts from the library host and version the pinned toolkit uses, before the
//    join; a chunk that does not load does not stop the room and may be tried again.
{
  // The toolkit builds its library URL from a version constant; ours must be the same.
  const bundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  const versions = [...bundle.matchAll(/"https:\/\/source\.zoom\.us\/videosdk\/"\.concat\(([\w$]+), "\/lib"\)/g)]
    .map(([, name]) => new RegExp(`[ ,]${name.replace(/\$/g, '\\$')} = "([^"]+)"`).exec(bundle)?.[1]);
  assert.ok(versions.length > 0, 'toolkit bundle: media library URL found');
  for (const version of versions) assert.equal(ZOOM_MEDIA_LIB, `https://source.zoom.us/videosdk/${version}/lib`, 'media chunk version matches the pinned toolkit');
  assert.match(bundle, /const [\w$]+ = "js_media\.min\.js"/);
  // The host is one the room path's script-src already allows; no header changes for it.
  assert.ok(read('next.config.mjs').includes(`ZOOM_SCRIPT_HOSTS = ['${new URL(ZOOM_MEDIA_LIB).origin}']`));
  assert.deepEqual([...ZOOM_MEDIA_CHUNKS], ['wmsc', 'pako', 'annoter']);

  const fakeDoc = fail => {
    const added = [];
    return { added, head: { appendChild(el) { added.push(el); queueMicrotask(() => (fail(el.src) ? el.onerror : el.onload)?.()); } },
      createElement: () => ({ remove() { this.removed = true; } }) };
  };
  let doc = fakeDoc(src => src.includes('annoter'));
  let result = await preloadZoomMediaChunks({ doc });
  assert.deepEqual(result, { loaded: ['wmsc', 'pako'], failed: ['annoter'] });
  assert.deepEqual(doc.added.map(el => el.src), ZOOM_MEDIA_CHUNKS.map(name => `${ZOOM_MEDIA_LIB}/${name}.min.js`));
  assert.ok(doc.added.every(el => el.async === true) && doc.added[2].removed === true && !doc.added[0].removed);
  // A second room on the same page: loaded chunks are not loaded twice, the failed one is retried.
  doc = fakeDoc(() => false);
  result = await preloadZoomMediaChunks({ doc });
  assert.deepEqual(result, { loaded: ['wmsc', 'pako', 'annoter'], failed: [] });
  assert.deepEqual(doc.added.map(el => el.src), [`${ZOOM_MEDIA_LIB}/annoter.min.js`]);
  assert.deepEqual(await preloadZoomMediaChunks({ doc: null }), { loaded: [], failed: ['wmsc', 'pako', 'annoter'] }, 'no document: nothing loaded, nothing thrown');

  // In the room: asked for once, in place before joinSession, and traced by chunk name only.
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const { room } = open(toolkit, calls, logs, { preloadMedia: async () => { await tick(15); calls.push('media'); return { loaded: ['wmsc', 'pako'], failed: ['annoter'] }; } });
  await room.ready;
  assert.deepEqual(calls.slice(0, 2), ['media', 'join#1'], 'chunks are in place before the join');
  assert.deepEqual(logs.find(([event]) => event === 'media chunks')?.[1], { loaded: 'wmsc,pako', failed: 'annoter' });
  await room.stop();
  // A preload that throws does not stop the room.
  const calls2 = [], logs2 = [], toolkit2 = fakeToolkit(calls2);
  const second = open(toolkit2, calls2, logs2, { preloadMedia: () => { throw new Error('no network'); } });
  await second.room.ready;
  assert.equal(calls2[0], 'join#1');
  assert.deepEqual(logs2.find(([event]) => event === 'media chunks')?.[1], { loaded: '', failed: 'all' });
  assert.ok(!calls2.some(c => c.startsWith('page:')));
  await second.room.stop();
  assert.match(read('src/components/online/ZoomRoom.jsx'), /preloadMedia: preloadZoomMediaChunks,/);
}

// 8. Whiteboard (plan online-classroom-tools.md, PR A): the read-only line follows the
//    capability the SDK reports, never the window width; a device without the canvas
//    learns that a whiteboard is open from the presenter's marker only; the presenter
//    sends that marker; and a refused address becomes one trace line, directive and host.
{
  // The SDK client the toolkit exposes, as far as the room reads it.
  const sdk = ({ capable, users = [], sent = [] }) => ({ sent,
    getWhiteboardClient: () => ({ isWhiteboardEnabled: () => capable }),
    getAllUser: () => users, getCommandClient: () => ({ send: async text => { sent.push(text); } }) });
  const HOST = { userId: 16778240, displayName: 'Sara L.', isHost: true }, LEARNER = { userId: 16781312, displayName: 'Amal B.', isHost: false };
  const start = async (client, extra = {}) => {
    const calls = [], logs = [], board = [], toolkit = fakeToolkit(calls);
    const { room, win } = open(toolkit, calls, logs, { onWhiteboard: state => board.push(state), ...extra });
    if (client !== undefined) win.zmClient = client;
    await room.ready;
    toolkit.connect();
    return { calls, logs, board, toolkit, room, win };
  };
  const lines = logs => logs.filter(([event]) => event === 'whiteboard').map(([, d]) => `${d.open}/${d.readonly || 'no'}`);

  // A device without the canvas (phone, tablet, two cores): Zoom sends it no whiteboard
  // event; the host's marker opens the line and closes it.
  {
    const r = await start(sdk({ capable: false, users: [HOST, LEARNER] }));
    assert.deepEqual(r.logs.find(([event]) => event === 'whiteboard available')?.[1], { available: 'no', source: 'sdk' });
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    assert.deepEqual(r.board, [{ open: true, readOnly: true }]);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    assert.equal(r.board.length, 1, 'a repeated marker (sent again when somebody joins) changes nothing');
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.closed });
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    // Only the host or a manager is believed; any other text is ignored.
    r.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('command-channel-message', { senderId: '999', text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: 'eh-whiteboard:open ' });
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: 'anything else' });
    assert.equal(r.board.length, 2, 'markers from a learner, an unknown sender or with another text are ignored');
    // A presenter who leaves without closing takes the line away; so does the session closing.
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('user-removed', [{ userId: HOST.userId, displayName: HOST.displayName }]);
    assert.deepEqual(r.board.slice(2), [{ open: true, readOnly: true }, { open: false, readOnly: false }]);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('connection-change', { state: 'Closed', reason: 'ended by host' });
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    assert.deepEqual(lines(r.logs), ['yes/yes', 'no/no', 'yes/yes', 'no/no', 'yes/yes', 'no/no']);
    assert.deepEqual(r.calls.filter(c => c.startsWith('page:')), [], 'a whiteboard never ends or fails the room');
    assert.ok(r.win.zmClient.sent.every(text => text === WHITEBOARD_SIGNAL.ask), 'a viewer never sends « open » or « closed »');
    await r.room.stop();
  }
  // Arriving late (review B3 of 2026-11-16): a participant asks once it is in the session
  // and again when its command channel connects; a marker from a sender who is not in
  // its list yet waits for that sender; after a reconnection the line is dropped and
  // asked for again (N1), so a stale line never stays.
  {
    const users = [LEARNER];
    const r = await start(sdk({ capable: false, users }));
    assert.deepEqual(r.win.zmClient.sent, [WHITEBOARD_SIGNAL.ask], 'asked at the join');
    r.toolkit.emit('command-channel-status', 'Connecting');
    r.toolkit.emit('command-channel-status', 'Connected');
    assert.deepEqual(r.win.zmClient.sent, [WHITEBOARD_SIGNAL.ask, WHITEBOARD_SIGNAL.ask], 'asked again when the command channel connects');
    // The answer arrives before the host is in this participant's list.
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    assert.deepEqual(r.board, [], 'not believed before the sender is known');
    users.push({ userId: 3, displayName: 'Nour K.', isHost: false });
    r.toolkit.emit('user-added', [{ userId: 3, displayName: 'Nour K.' }]);
    assert.deepEqual(r.board, [], 'another participant appearing changes nothing');
    users.push(HOST);
    r.toolkit.emit('user-added', [HOST]);
    assert.deepEqual(r.board, [{ open: true, readOnly: true }], 'believed once the sender is listed as the host');
    // A waiting marker from somebody who turns out to be a learner is dropped.
    const users2 = [HOST];
    const r2 = await start(sdk({ capable: false, users: users2 }));
    r2.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.open });
    users2.push(LEARNER);
    r2.toolkit.emit('user-added', [LEARNER]);
    assert.deepEqual(r2.board, []);
    // A waiting « open » followed by « closed » from the same sender is cancelled.
    r2.toolkit.emit('command-channel-message', { senderId: '777', text: WHITEBOARD_SIGNAL.open });
    r2.toolkit.emit('command-channel-message', { senderId: '777', text: WHITEBOARD_SIGNAL.closed });
    users2.push({ userId: 777, isHost: true });
    r2.toolkit.emit('user-added', [{ userId: 777, displayName: 'X' }]);
    assert.deepEqual(r2.board, []);
    await r2.room.stop();
    // Review note N2 of 2026-11-16: a learner's early marker does not take the place of
    // the host's. Both wait; the host's is believed when the host is listed, in either
    // order of arrival, and the learner's is dropped.
    for (const order of [[HOST, LEARNER], [LEARNER, HOST]]) {
      const users3 = [{ userId: 9, displayName: 'Moi', isHost: false }];
      const r3 = await start(sdk({ capable: false, users: users3 }));
      for (const sender of order) r3.toolkit.emit('command-channel-message', { senderId: String(sender.userId), text: WHITEBOARD_SIGNAL.open });
      assert.deepEqual(r3.board, []);
      users3.push(LEARNER);
      r3.toolkit.emit('user-added', [LEARNER]);
      assert.deepEqual(r3.board, [], 'the learner appearing first changes nothing');
      users3.push(HOST);
      r3.toolkit.emit('user-added', [HOST]);
      assert.deepEqual(r3.board, [{ open: true, readOnly: true }], `the host's marker survived the learner's (${order.map(u => u.displayName).join(' then ')})`);
      await r3.room.stop();
    }
    // A learner's « closed » does not cancel the host's waiting « open »; the host's does.
    {
      const users4 = [{ userId: 9, displayName: 'Moi', isHost: false }];
      const r4 = await start(sdk({ capable: false, users: users4 }));
      r4.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
      r4.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.open });
      r4.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.closed });
      users4.push(HOST, LEARNER);
      r4.toolkit.emit('user-added', [HOST, LEARNER]);
      assert.deepEqual(r4.board, [{ open: true, readOnly: true }]);
      // Many unknown senders: the list of waiting markers is bounded, and nothing breaks.
      for (let i = 0; i < 500; i++) r4.toolkit.emit('command-channel-message', { senderId: String(5000 + i), text: WHITEBOARD_SIGNAL.open });
      r4.toolkit.emit('user-added', [{ userId: 4, displayName: 'Nour K.' }]);
      assert.deepEqual(r4.board, [{ open: true, readOnly: true }]);
      await r4.room.stop();
    }
    // Reconnection: the line goes, the participant asks again, the presenter's answer restores it.
    const asked = r.win.zmClient.sent.length;
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'failover' });
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false }, 'no stale line while reconnecting');
    r.toolkit.emit('connection-change', { state: 'Connected' });
    assert.equal(r.win.zmClient.sent.length, asked + 1, 'asked again after the reconnection');
    assert.equal(r.win.zmClient.sent.at(-1), WHITEBOARD_SIGNAL.ask);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    assert.deepEqual(r.board.at(-1), { open: true, readOnly: true });
    // If the whiteboard was closed meanwhile, nobody answers and the line stays away.
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'network' });
    r.toolkit.emit('connection-change', { state: 'Connected' });
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    assert.deepEqual(r.calls.filter(c => c.startsWith('page:')), [], 'none of this ends or fails the room');
    await r.room.stop();
  }
  // A device with the canvas: the SDK's own events open the whiteboard, and the line
  // stays hidden whatever the window width is (the fake window has none at all).
  {
    const r = await start(sdk({ capable: true, users: [HOST, LEARNER] }));
    assert.deepEqual(r.logs.find(([event]) => event === 'whiteboard available')?.[1], { available: 'yes', source: 'sdk' });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 1);
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    assert.deepEqual(r.board, [{ open: true, readOnly: false }]);
    // The presenter stops: Zoom raises the viewer's own status change too. A viewer never
    // sends the marker, at the start or at the stop.
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 0);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.closed });
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    r.toolkit.emit('user-added', [{ userId: 3, displayName: 'Nour K.' }]);
    r.toolkit.emit('command-channel-message', { senderId: '3', text: WHITEBOARD_SIGNAL.ask });
    assert.deepEqual(r.win.zmClient.sent, [WHITEBOARD_SIGNAL.ask], 'a viewer asks at the join and never sends « open », « closed » or an answer');
    await r.room.stop();
  }
  // The presenter: its own status change sends the marker, once per change. Arrivals
  // and questions are answered, at most once per interval (review note N1 of
  // 2026-11-16): a burst gets one answer at once and one when the interval is over.
  // Nothing but the fixed texts.
  {
    const r = await start(sdk({ capable: true, users: [HOST] }), { boardAnswerMs: 40 });
    const sent = () => r.win.zmClient.sent.slice(1); // after the question every participant asks at the join
    assert.deepEqual(r.win.zmClient.sent, [WHITEBOARD_SIGNAL.ask]);
    r.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.ask });
    r.toolkit.emit('user-added', [{ userId: 5, displayName: 'Nour K.' }]);
    await tick(60);
    assert.deepEqual(sent(), [], 'no whiteboard: a question or an arrival gets no answer');
    r.toolkit.emit('whiteboard-status-change', 1);
    r.toolkit.emit('whiteboard-status-change', 2);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open], 'pending then in progress: one marker');
    // A class comes back from its groups: everybody appears again and asks, at once.
    r.toolkit.emit('user-added', [{ userId: LEARNER.userId, displayName: LEARNER.displayName }]);
    for (let i = 0; i < 25; i++) r.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId + i), text: WHITEBOARD_SIGNAL.ask });
    for (let i = 0; i < 25; i++) r.toolkit.emit('user-added', [{ userId: 100 + i, displayName: 'X' }]);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open], 'inside the interval nothing more is sent at once');
    await tick(70);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.open], 'the whole burst gets one answer when the interval is over');
    await tick(60);
    assert.equal(sent().length, 2, 'and only one');
    // After the interval a question is answered at once.
    r.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.ask });
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.open], 'the presenter answers a question');
    // The presenter does not ask while presenting (a reconnection of its own included).
    r.toolkit.emit('command-channel-status', 'Connected');
    assert.equal(sent().length, 3);
    // An answer that is still waiting is dropped when the whiteboard closes: « closed » is the last word.
    r.toolkit.emit('command-channel-message', { senderId: String(LEARNER.userId), text: WHITEBOARD_SIGNAL.ask });
    r.toolkit.emit('whiteboard-status-change', 0);
    r.toolkit.emit('user-added', [{ userId: 3, displayName: 'Nour K.' }]);
    r.toolkit.emit('command-channel-message', { senderId: '3', text: WHITEBOARD_SIGNAL.ask });
    await tick(70);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.open, WHITEBOARD_SIGNAL.closed]);
    // A new whiteboard is announced at once, whatever was answered just before.
    r.toolkit.emit('whiteboard-status-change', 2);
    assert.equal(sent().at(-1), WHITEBOARD_SIGNAL.open);
    assert.equal(sent().length, 5);
    r.toolkit.emit('whiteboard-status-change', 0);
    assert.deepEqual({ ...WHITEBOARD_SIGNAL }, { open: 'eh-whiteboard:open', closed: 'eh-whiteboard:closed', ask: 'eh-whiteboard:ask' }, 'three fixed texts and nothing else');
    // Round 4: the presenter's report says so (`presenting: true`), so the page gives it no pen hint.
    assert.deepEqual(r.board, [{ open: true, readOnly: false, presenting: true }, { open: false, readOnly: false }, { open: true, readOnly: false, presenting: true }, { open: false, readOnly: false }]);
    // A room that stops with an answer waiting sends nothing afterwards.
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('command-channel-message', { senderId: '3', text: WHITEBOARD_SIGNAL.ask });
    const before = r.win.zmClient.sent.length;
    const client = r.win.zmClient;
    await r.room.stop();
    await tick(70);
    assert.equal(client.sent.length, before, 'no answer after the room has stopped');
  }
  {
    const r = await start(sdk({ capable: true, users: [HOST] }));
    // A command channel that throws or is missing never breaks the room.
    r.win.zmClient = { getWhiteboardClient: () => ({ isWhiteboardEnabled: () => true }), getCommandClient: () => { throw new Error('gone'); } };
    r.toolkit.emit('whiteboard-status-change', 2);
    r.win.zmClient = undefined;
    r.toolkit.emit('whiteboard-status-change', 0);
    assert.deepEqual(r.calls.filter(c => c.startsWith('page:')), []);
    await r.room.stop();
  }
  // The SDK client is not exposed: Zoom's own device rule decides (read in the bundle:
  // not an Android or iOS browser, and more than two cores), and the trace says so.
  {
    const desktop = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36', hardwareConcurrency: 8, maxTouchPoints: 0 };
    assert.equal(whiteboardDeviceRule(desktop), true);
    assert.equal(whiteboardDeviceRule({ ...desktop, hardwareConcurrency: 2 }), false, 'two cores');
    assert.equal(whiteboardDeviceRule({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile Safari/537.36', hardwareConcurrency: 8 }), false, 'Android');
    assert.equal(whiteboardDeviceRule({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1', hardwareConcurrency: 6 }), false, 'iPhone');
    assert.equal(whiteboardDeviceRule({ ...desktop, maxTouchPoints: 5 }), false, 'iPad presenting itself as a Mac');
    assert.equal(whiteboardDeviceRule(undefined), false);
    assert.deepEqual(whiteboardCapability({ navigator: desktop }), { capable: true, source: 'device' });
    assert.deepEqual(whiteboardCapability({ navigator: { ...desktop, hardwareConcurrency: 2 } }), { capable: false, source: 'device' });
    // The SDK's answer wins over the device rule, both ways.
    assert.deepEqual(whiteboardCapability({ navigator: desktop, zmClient: sdk({ capable: false }) }), { capable: false, source: 'sdk' });
    assert.deepEqual(whiteboardCapability({ navigator: { ...desktop, hardwareConcurrency: 2 }, zmClient: sdk({ capable: true }) }), { capable: true, source: 'sdk' });
    assert.deepEqual(whiteboardCapability({ navigator: desktop, zmClient: { getWhiteboardClient() { throw new Error('not ready'); } } }), { capable: true, source: 'device' });
    const r = await start(undefined);
    r.win.navigator = { ...desktop, hardwareConcurrency: 2 };
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    assert.deepEqual(r.board, [{ open: true, readOnly: true }], 'device rule used only when the SDK client is not exposed');
    assert.equal(r.logs.find(([event]) => event === 'whiteboard available')?.[1].source, 'device');
    await r.room.stop();
  }
  // Refused addresses: one line each, directive and host only.
  {
    const D = (directive, host, source, expected) => ({ directive, host, source, expected });
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'script-src-elem', blockedURI: 'https://us06st1.zoom.us/web_client_whiteboard/mveoc7k9/dist/es/whiteboard-sdk.js?token=SECRET#frag' }), D('script-src-elem', 'us06st1.zoom.us'));
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'script-src-elem', blockedURI: 'blob:https://admin.english-hills.com/6117af9a-0000-4000-8000-000000000000' }), D('script-src-elem', 'blob'));
    assert.deepEqual(cspBlockedDetail({ violatedDirective: "style-src 'self' 'unsafe-inline'", blockedURI: 'inline' }), D('style-src', 'inline'));
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'connect-src', blockedURI: 'wss://rwcff.cloud.zoom.us:443/wc/media/123?jwt=SECRET' }), D('connect-src', 'rwcff.cloud.zoom.us'));
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'img-src', blockedURI: 'data' }), D('img-src', 'data'));
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'script-src', blockedURI: 'not a url / with a path' }), D('script-src', 'unknown'));
    assert.deepEqual(cspBlockedDetail(undefined), D('unknown', 'unknown'));
    assert.deepEqual(cspBlockedDetail({ effectiveDirective: 'frame-src', blockedURI: 'https://docs.zoomdev.us', sourceFile: 'https://admin.example/online/room/24040756?x=1' }), D('frame-src', 'docs.zoomdev.us', 'admin.example'));

    // The one named refusal (owner decision of 2026-11-16): script-src, « eval », raised by
    // a script under the approved whiteboard source. Since the owner's D2 amendment of
    // 2026-11-29 that source is any Zoom subdomain under the whiteboard path, because
    // Zoom picks the host per session. Everything else is unexpected: the same refusal
    // from the page's own script, from a Zoom host outside the whiteboard path (the
    // library host included), from zoom.us itself, from a look-alike host or path, over
    // http or another port, and any other directive or value.
    assert.deepEqual([...WHITEBOARD_SOURCES], ['https://*.zoom.us/web_client_whiteboard/']);
    assert.ok(read('next.config.mjs').includes(`ZOOM_WHITEBOARD_SOURCES = [${WHITEBOARD_SOURCES.map(source => `'${source}'`).join(', ')}];`), 'the same source as the header');
    assert.equal(EXPECTED_CSP_REFUSAL, 'whiteboard-eval-probe');
    const evalFrom = (sourceFile, extra = {}) => ({ effectiveDirective: 'script-src', blockedURI: 'eval', sourceFile, ...extra });
    // The hosts the #194 review found serving the whiteboard, and the Production evidence
    // of 2026-11-29 (us06st1, build mwo75s4m).
    for (const host of ['us02st1', 'us04st1', 'us05st1', 'us06st1', 'us07st1', 'eu01st1', 'a.b', 'US06ST1']) {
      const event = evalFrom(`https://${host}.zoom.us/web_client_whiteboard/mwo75s4m/dist/es/pwa-Dj0eFPfC.js`);
      assert.equal(underWhiteboardSource(event.sourceFile), true, host);
      assert.equal(expectedCspRefusal(event), true, host);
      assert.deepEqual(cspBlockedDetail(event), D('script-src', 'eval', `${host.toLowerCase()}.zoom.us`, 'whiteboard-eval-probe'));
    }
    assert.equal(underWhiteboardSource('https://us06st1.zoom.us/web_client_whiteboard/mwo75s4m/dist/css/whiteboard-sdk.css?v=1#x'), true, 'a query and a fragment do not matter');
    assert.equal(underWhiteboardSource('https://us06st1.zoom.us:443/web_client_whiteboard/x.js'), true, 'the default port, written out');
    for (const sourceFile of ['https://admin.english-hills.com/_next/static/chunks/app.js', 'https://source.zoom.us/videosdk/2.5.0/lib/js_media.min.js',
      // Other paths on a Zoom host, and the path without its final slash.
      'https://us05st1.zoom.us/other/pwa.js', 'https://us05st1.zoom.us/web_client_whiteboard', 'https://us05st1.zoom.us/web_client_whiteboard_evil/pwa.js', 'https://us05st1.zoom.us/x/web_client_whiteboard/pwa.js',
      'https://us05st1.zoom.us/web_client_whiteboard/../other/pwa.js', 'https://us05st1.zoom.us/web_client_whiteboard/%2e%2e/other/pwa.js', 'https://us05st1.zoom.us/WEB_CLIENT_WHITEBOARD/pwa.js', 'https://us05st1.zoom.us//web_client_whiteboard/pwa.js',
      // Look-alike hosts: zoom.us itself (a wildcard needs a subdomain), a longer domain, a
      // suffix without the dot, another top-level domain, a trailing dot, an address in
      // the user-name part, the query or the fragment.
      'https://zoom.us/web_client_whiteboard/pwa.js', 'https://us05st1.zoom.us.evil.com/web_client_whiteboard/pwa.js', 'https://zoom.us.evil.com/web_client_whiteboard/pwa.js', 'https://us05st1.zoom.us.evil.example/web_client_whiteboard/pwa.js',
      'https://evilzoom.us/web_client_whiteboard/pwa.js', 'https://us05st1.notzoom.us/web_client_whiteboard/pwa.js', 'https://us05st1.zoom.com/web_client_whiteboard/pwa.js', 'https://us05st1.zoom.us./web_client_whiteboard/pwa.js',
      'https://us05st1.zoom.us@evil.example/web_client_whiteboard/pwa.js', 'https://evil.example/?https://us05st1.zoom.us/web_client_whiteboard/', 'https://evil.example/#https://us05st1.zoom.us/web_client_whiteboard/',
      'https://evil.example/https://us05st1.zoom.us/web_client_whiteboard/pwa.js', 'https://evil.example\\@us05st1.zoom.us.evil.example/web_client_whiteboard/pwa.js',
      // Another scheme or port.
      'http://us05st1.zoom.us/web_client_whiteboard/pwa.js', 'wss://us05st1.zoom.us/web_client_whiteboard/pwa.js', 'https://us05st1.zoom.us:8443/web_client_whiteboard/pwa.js', 'blob:https://us05st1.zoom.us/web_client_whiteboard/6117af9a',
      'data:text/javascript,https://us05st1.zoom.us/web_client_whiteboard/', 'us05st1.zoom.us/web_client_whiteboard/pwa.js', '//us05st1.zoom.us/web_client_whiteboard/pwa.js', 'not a url', '', undefined, null]) {
      assert.equal(underWhiteboardSource(sourceFile), false, String(sourceFile));
      assert.equal(expectedCspRefusal(evalFrom(sourceFile)), false, String(sourceFile));
      assert.equal(cspBlockedDetail(evalFrom(sourceFile)).expected, undefined);
    }
    const good = 'https://us05st1.zoom.us/web_client_whiteboard/mwfe40q7/dist/es/pwa-Dj0eFPfC.js';
    assert.equal(expectedCspRefusal(evalFrom(good, { effectiveDirective: 'script-src-elem' })), false, 'another directive');
    assert.equal(expectedCspRefusal(evalFrom(good, { blockedURI: 'inline' })), false, 'another blocked value');
    assert.equal(expectedCspRefusal(evalFrom(good, { blockedURI: 'wasm-eval' })), false);
    assert.equal(expectedCspRefusal(evalFrom(good, { blockedURI: 'blob' })), false);
    assert.equal(expectedCspRefusal(undefined), false);

    const calls = [], logs = [], toolkit = fakeToolkit(calls);
    const { room, win } = open(toolkit, calls, logs);
    assert.equal(win.document.count('securitypolicyviolation'), 1, 'listening before the toolkit has loaded');
    await room.ready;
    const refused = 'https://us06st1.zoom.us/web_client_whiteboard/mveoc7k9/dist/es/whiteboard-sdk.js?token=SECRET';
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src-elem', blockedURI: refused, disposition: 'enforce', sourceFile: 'https://admin.example/online/room/24040756' });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src-elem', blockedURI: refused.replace('whiteboard-sdk.js', 'other.js'), disposition: 'enforce' });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'style-src-elem', blockedURI: refused.replace('.js', '.css'), disposition: 'enforce' });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src-elem', blockedURI: 'blob:https://admin.example/6117af9a', disposition: 'enforce' });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'img-src', blockedURI: 'https://elsewhere.example/x.png', disposition: 'report' });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src', blockedURI: 'eval', disposition: 'enforce', sourceFile: 'https://us05st1.zoom.us/web_client_whiteboard/mwfe40q7/dist/es/pwa-Dj0eFPfC.js', lineNumber: 280802 });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src', blockedURI: 'eval', disposition: 'enforce', sourceFile: 'https://us05st1.zoom.us/web_client_whiteboard/mwfe40q7/dist/es/pwa-Dj0eFPfC.js', lineNumber: 5 });
    win.document.fire('securitypolicyviolation', { effectiveDirective: 'script-src', blockedURI: 'eval', disposition: 'enforce', sourceFile: 'https://admin.example/_next/static/chunks/app.js' });
    const blocked = logs.filter(([event]) => event === 'csp blocked').map(([, detail]) => JSON.parse(JSON.stringify(detail)));
    assert.deepEqual(blocked, [{ directive: 'script-src-elem', host: 'us06st1.zoom.us', source: 'admin.example' }, { directive: 'script-src-elem', host: 'us06st1.zoom.us' }, { directive: 'style-src-elem', host: 'us06st1.zoom.us' },
      { directive: 'script-src-elem', host: 'blob' }, { directive: 'script-src', host: 'eval', source: 'us05st1.zoom.us', expected: 'whiteboard-eval-probe' }, { directive: 'script-src', host: 'eval', source: 'admin.example' }],
      'one line per directive, host and asking host; the named refusal is marked, the same refusal from the page itself is not; a report-only policy is not a refusal');
    // As printed: only the named refusal carries `expected=`.
    const printedLines = [];
    const realInfo = console.info; console.info = line => printedLines.push(line);
    try { for (const [event, detail] of logs.filter(([event]) => event === 'csp blocked')) (await import('../src/lib/online/zoom-room-session.mjs')).roomLog(event, detail); } finally { console.info = realInfo; }
    assert.deepEqual(printedLines.map(line => line.replace(/^\[online room\] \S+ /, '')).slice(-2), ['csp blocked directive=script-src host=eval source=us05st1.zoom.us expected=whiteboard-eval-probe', 'csp blocked directive=script-src host=eval source=admin.example']);
    const printed = JSON.stringify(logs);
    for (const secret of ['web_client_whiteboard', 'mveoc7k9', 'mwfe40q7', 'pwa-', '280802', 'SECRET', 'whiteboard-sdk', '24040756', '6117af9a', '/online/room', '_next']) assert.ok(!printed.includes(secret), `the trace never carries ${secret}`);
    await room.stop();
    assert.equal(win.document.count('securitypolicyviolation'), 0, 'listener removed with the room');
  }
  assert.equal(WHITEBOARD_READ_ONLY_TEXT, 'Le tableau blanc s’affiche en lecture seule sur cet appareil. Pour écrire au tableau, utilisez un ordinateur.');

  // The toolkit still reads the undocumented whiteboard key (N4): its default
  // configuration carries the three values and its code reads each of them. An upgrade
  // that drops or renames the key fails here.
  const bundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  assert.ok(/whiteboard:\s*\{\s*enable:\s*!0,\s*enableExport:\s*!0,\s*enableViewerUserExport:\s*!0\s*\}/.test(bundle), 'toolkit default configuration has the whiteboard key');
  assert.ok(/featuresOptions\?\.whiteboard\?\.enable(?![\w$])/.test(bundle), 'toolkit reads whiteboard.enable');
  assert.ok(/featuresOptions\?\.whiteboard\?\.enableExport(?![\w$])/.test(bundle), 'toolkit reads whiteboard.enableExport');
  assert.ok(/whiteboard:\s*\{\s*enableExport:\s*[\w$]+,\s*enableViewerUserExport:\s*[\w$]+\s*\}/.test(bundle), 'toolkit reads whiteboard.enableViewerUserExport');
  // What the room relies on besides the key: the SDK client under window.zmClient, the
  // two whiteboard events, the command channel event and Zoom's device rule.
  assert.ok(bundle.includes('window.zmClient = '), 'toolkit exposes the SDK client');
  for (const event of ['"whiteboard-status-change"', '"peer-whiteboard-state-change"', '"command-channel-message"', '"command-channel-status"']) assert.ok(bundle.includes(event), event);
  assert.ok(/navigator\.hardwareConcurrency\s*>\s*2\s*&&\s*![\w$]+\)/.test(bundle), 'the device rule is still: more than two cores and not Android or iOS');
}

// 9. Groups (plan online-classroom-tools.md, PR B). A move into a group or back is
//    `Reconnecting` then `Connected`: never a leave, a failure or a closing, never the
//    join timer, whatever the reason says; the participant list starts again. `Closed`
//    still leaves and `Fail` still shows the error card.
{
  const REASONS = ['join breakout room', 'move to breakout room', 'back to main session', 'a reason this code has never seen', undefined];
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const { room, container } = open(toolkit, calls, logs, { joinTimeoutMs: 40 });
  await room.ready;
  container.click('Rejoindre le cours');
  toolkit.connect();
  toolkit.emit('user-added', [{ userId: 1, displayName: 'Sara L.', isHost: true }, { userId: 2, displayName: 'Amal B.' }, { userId: 3, displayName: 'Nour K.' }]);
  calls.length = 0;
  for (const reason of REASONS) {
    logs.length = 0;
    toolkit.emit('connection-change', { state: 'Reconnecting', reason });
    // Zoom lists everybody again with new ids and sends no « removed » event.
    toolkit.emit('user-added', [{ userId: 100, displayName: 'Amal B.' }]);
    toolkit.emit('connection-change', { state: 'Connected' });
    toolkit.emit('user-added', [{ userId: 101, displayName: 'Nour K.' }]);
    assert.deepEqual(logs.filter(([event]) => event.startsWith('participant')).map(([, d]) => d.total), [1, 2], `the list starts again on a move (${reason})`);
    assert.deepEqual(logs.filter(([event]) => event === 'room move').map(([, d]) => d.reason), [reason]);
    await tick(60); // well past the join timeout: a move never starts the join timer
  }
  assert.deepEqual(calls, [], 'a move never calls onLeft, onError or onClosing, never leaves and never destroys');
  assert.ok(!logs.some(([event]) => event === 'join attempt' || event === 'room failed' || event === 'room left'));
  // The source never looks at the reason text.
  // Step 3 of the UI/UX audit: Zoom's group countdown events are named « …subsession-countdown »,
  // and one reason is compared, the network's `failover` (the connection-lost line), never a move's.
  const source = read('src/lib/online/zoom-room-session.mjs').replace(/^\s*\/\/.*$/gm, '').replace(/'(closing-)?subsession-countdown'/g, "''");
  assert.ok(!/breakout|main session|subsession/i.test(source), 'no behaviour depends on the reason text');
  assert.equal((source.match(/payload\?\.reason/g) || []).length, 5, 'the reason is only printed (connection, room move), handed to the error mapping (on Fail), mapped by closedKind (on Closed, reliability PR) or compared with the network failover (step 3)');
  // Round 4: the same comparison also remembers a presenter's board for the check after the reconnection.
  // Only the presenter's (#251 review B1): a learner with the canvas also has `own`.
  assert.match(source, /if \(payload\?\.reason === NETWORK_RECONNECT\) \{ lost\(\{ network: true \}\); if \(s\.board\.presenting\) s\.board\.cut = true; \}/);
  assert.ok(!/s\.board\.presenting \|\| s\.board\.own/.test(source), 'the board check never arms or counts for a learner\'s own board');
  assert.match(source, /export const NETWORK_RECONNECT = 'failover';/);
  // Closed still leaves, once.
  toolkit.emit('connection-change', { state: 'Closed', reason: 'ended by host' });
  toolkit.close();
  await tick(10);
  assert.deepEqual(calls.filter(c => c.startsWith('page:')), ['page:onLeft']);
  await room.stop();
  // Fail after a move still shows the error card, after cleanup.
  const calls2 = [], logs2 = [], toolkit2 = fakeToolkit(calls2);
  const second = open(toolkit2, calls2, logs2);
  await second.room.ready;
  toolkit2.connect();
  toolkit2.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
  toolkit2.emit('connection-change', { state: 'Fail', errorCode: 200, reason: 'network' });
  await tick(10);
  assert.deepEqual(calls2.filter(c => c.startsWith('page:') || c.startsWith('destroy')), ['page:onClosing', 'destroy:start', 'destroy:end', 'page:onError:200']);
  await second.room.stop();
}

// 10. The timer of the toolkit's groups window (owner decision of 2026-11-16). The
//     toolkit passes what the teacher typed as a string and never switches Zoom's timer
//     on; the room corrects the options on their way to Zoom and touches nothing else.
{
  // What the teacher typed is minutes; a number came from Zoom and is seconds.
  assert.equal(GROUP_TIMER_DEFAULT_SECONDS, 1800);
  assert.equal(groupTimerSeconds('10'), 600);
  assert.equal(groupTimerSeconds(' 2 '), 120);
  assert.equal(groupTimerSeconds('1.5'), 90);
  assert.equal(groupTimerSeconds('1,5'), 90);
  assert.equal(groupTimerSeconds(1800), 1800);
  assert.equal(groupTimerSeconds(600), 600);
  assert.equal(groupTimerSeconds('99999'), 24 * 60 * 60, 'capped at a day');
  for (const bad of ['', ' ', '0', '-5', 'abc', '1e999', 0, -1, NaN, Infinity, null, undefined, {}, []]) assert.equal(groupTimerSeconds(bad), 1800, `unusable value ${JSON.stringify(bad)} is Zoom's default`);
  // As the toolkit calls it (observed with Zoom, 2026-11-16): box ticked, value typed.
  const typed = { isAutoJoinSubsession: false, isSubsessionSelectionEnabled: false, isBackToMainSessionEnabled: true, isTimerEnabled: false, timerDuration: '90', isTimerAutoEnabled: true, waitSeconds: 0, isAutoMoveBackToMainSession: false };
  assert.deepEqual(groupOpenOptions(typed), { ...typed, isTimerEnabled: true, timerDuration: 5400 });
  assert.equal(typed.timerDuration, '90', 'the toolkit\'s own object is not changed');
  // Box ticked, nothing typed: Zoom's default duration, with the timer on.
  assert.deepEqual(groupOpenOptions({ ...typed, timerDuration: 1800 }), { ...typed, isTimerEnabled: true, timerDuration: 1800 });
  // Box not ticked: no timer, and a typed value can no longer make the call time out.
  assert.deepEqual(groupOpenOptions({ ...typed, isTimerAutoEnabled: false }), { ...typed, isTimerAutoEnabled: false, isTimerEnabled: false, timerDuration: 5400 });
  assert.deepEqual(groupOpenOptions({ ...typed, isTimerAutoEnabled: false, isTimerEnabled: true, timerDuration: 1800 }), { ...typed, isTimerAutoEnabled: false, isTimerEnabled: false, timerDuration: 1800 }, 'the timer follows the box only');
  // Every other option goes through untouched, in every combination.
  for (const back of [true, false]) for (const auto of [true, false]) {
    const out = groupOpenOptions({ ...typed, isBackToMainSessionEnabled: back, isAutoJoinSubsession: auto, waitSeconds: 30 });
    assert.deepEqual([out.isBackToMainSessionEnabled, out.isAutoJoinSubsession, out.waitSeconds, out.isAutoMoveBackToMainSession, out.isSubsessionSelectionEnabled], [back, auto, 30, false, false]);
  }
  assert.equal(groupOpenOptions(undefined), undefined);
  assert.equal(groupOpenOptions(null), null);

  // On the SDK client: once per client object, the list of groups untouched, the SDK's
  // own answer (or refusal) handed back as it is.
  const seen = [], opened = [];
  const subsession = { openSubsessions(list, options) { seen.push([list, options, this === subsession]); return options?.fail ? Promise.reject({ type: 'INVALID_OPERATION' }) : Promise.resolve('opened'); } };
  const win = { zmClient: { getSubsessionClient: () => subsession } };
  assert.equal(correctGroupTimer(win, seconds => opened.push(seconds)), true);
  const corrected = subsession.openSubsessions;
  assert.equal(correctGroupTimer(win, () => opened.push('twice')), true);
  assert.equal(subsession.openSubsessions, corrected, 'not wrapped twice');
  const list = [{ subsessionId: '{A}', subsessionName: 'Subsession 1', userList: [{ userId: 2, displayName: 'Amal B.' }] }];
  assert.equal(await subsession.openSubsessions(list, typed), 'opened');
  assert.equal(seen[0][0], list, 'the same list object');
  assert.deepEqual(seen[0][1], { ...typed, isTimerEnabled: true, timerDuration: 5400 });
  assert.equal(seen[0][2], true, 'called on the client itself');
  await subsession.openSubsessions(list, { ...typed, isTimerAutoEnabled: false });
  await assert.rejects(subsession.openSubsessions(list, { ...typed, fail: true }), { type: 'INVALID_OPERATION' });
  assert.deepEqual(opened, [5400, 0, 5400], 'the trace gets the timer in seconds, or 0 without one');
  // A trace that throws does not stop the call; a missing client is not an error.
  const other = { openSubsessions: async () => 'ok' };
  assert.equal(correctGroupTimer({ zmClient: { getSubsessionClient: () => other } }, () => { throw new Error('trace'); }), true);
  assert.equal(await other.openSubsessions([], typed), 'ok');
  for (const missing of [undefined, {}, { zmClient: {} }, { zmClient: { getSubsessionClient: () => null } }, { zmClient: { getSubsessionClient() { throw new Error('not ready'); } } }, { zmClient: { getSubsessionClient: () => ({}) } }])
    assert.equal(correctGroupTimer(missing), false);
  // Review N2 of #195: a client that refuses the assignment (frozen, or a setter that
  // throws) is not an error either; the call stays Zoom's own.
  const frozen = Object.freeze({ openSubsessions: async () => 'zoom' });
  assert.equal(correctGroupTimer({ zmClient: { getSubsessionClient: () => frozen } }), false);
  const guarded = {};
  Object.defineProperty(guarded, 'openSubsessions', { get: () => async () => 'zoom', set() { throw new Error('read-only'); } });
  assert.equal(correctGroupTimer({ zmClient: { getSubsessionClient: () => guarded } }), false);
  const sealed = Object.preventExtensions({ openSubsessions: async () => 'zoom' });
  assert.equal(correctGroupTimer({ zmClient: { getSubsessionClient: () => sealed } }), false, 'cannot be marked: not reported as corrected');
  // Review N5: never below one second (Zoom reads 0 as no timer).
  assert.equal(groupTimerSeconds('0.001'), 1);
  assert.equal(groupTimerSeconds('0,004'), 1);
  assert.equal(groupTimerSeconds(0.2), 1);
  assert.equal(groupTimerSeconds(1e-9), 1);

  // The room puts it on at every connection (a retry gets a new client), and traces the
  // timer only: never a group name or who is in a group.
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const r = open(toolkit, calls, logs);
  const sub = { openSubsessions: async () => {} };
  r.win.zmClient = { getSubsessionClient: () => sub };
  await r.room.ready;
  toolkit.connect();
  const wrapped = sub.openSubsessions;
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
  toolkit.emit('connection-change', { state: 'Connected' });
  assert.equal(sub.openSubsessions, wrapped);
  await sub.openSubsessions([{ subsessionId: '{A}', subsessionName: 'Les Lions', userList: [{ userId: 2, displayName: 'Amal B.' }] }], { ...typed, timerDuration: '10' });
  await sub.openSubsessions([], { ...typed, isTimerAutoEnabled: false });
  assert.deepEqual(logs.filter(([event]) => event === 'groups open').map(([, d]) => d), [{ timer: '600s' }, { timer: 'off' }]);
  assert.ok(!JSON.stringify(logs).includes('Les Lions') && !JSON.stringify(logs.filter(([event]) => event === 'groups open')).includes('Amal'), 'the trace never carries a group name');
  assert.deepEqual(logs.filter(([event]) => event === 'groups timer').map(([, d]) => d), [{ correction: 'on' }], 'traced once, at the first connection');
  await r.room.stop();
  // Without the SDK client (or with one that refuses the correction) the room still
  // connects, asks for the whiteboard and traces `correction=off`, once.
  for (const client of [undefined, { getSubsessionClient: () => Object.freeze({ openSubsessions: async () => {} }) }, { getSubsessionClient() { throw new Error('gone'); } }]) {
    const c2 = [], l2 = [], t2 = fakeToolkit(c2);
    const r2 = open(t2, c2, l2);
    const sent = [];
    r2.win.zmClient = client && { ...client, getCommandClient: () => ({ send: async text => sent.push(text) }) };
    await r2.room.ready;
    t2.connect();
    t2.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
    t2.emit('connection-change', { state: 'Connected' });
    assert.deepEqual(l2.filter(([event]) => event === 'groups timer').map(([, d]) => d), [{ correction: 'off' }]);
    assert.ok(!c2.some(call => call.startsWith('page:')), 'nothing reaches the page');
    if (client) assert.deepEqual(sent, [WHITEBOARD_SIGNAL.ask, WHITEBOARD_SIGNAL.ask], 'the whiteboard question still goes out after each connection');
    await r2.room.stop();
  }

  // The facts the correction rests on, read in the installed bundle. An upgrade that
  // repairs the toolkit (or changes the call) fails here, and the correction is re-read.
  const bundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  assert.ok(bundle.includes('window.zmClient = '), 'toolkit exposes the SDK client');
  assert.ok(/onChange: \(\w+\) => \w+\("timerDuration", \w+\.target\.value\)/.test(bundle), 'the toolkit still passes the typed value as a string');
  assert.ok(!/isTimerEnabled/.test(bundle.slice(bundle.indexOf('uikit-subsession-rooms-settings-dialog') - 6000, bundle.indexOf('uikit-subsession-rooms-settings-dialog') + 8000)), 'the toolkit\'s settings still never switch the timer on');
  assert.ok(/\.isTimerEnabled && \w+\.timerDuration > 0/.test(bundle), 'Zoom counts down only when isTimerEnabled is true');
  assert.ok(/await \w+\.openSubsessions\(\w+, \{\s*\.\.\.\w+,\s*waitSeconds:/.test(bundle), 'the toolkit opens the groups with openSubsessions(list, options)');
}

// ---- Tab guard ----
function fakeLocks() {
  const held = new Map(), queue = new Map();
  const grant = (name, callback, resolve) => {
    held.set(name, true);
    Promise.resolve(callback({ name })).then(value => {
      held.delete(name);
      resolve(value);
      const next = queue.get(name)?.shift();
      if (next) grant(name, next.callback, next.resolve);
    });
  };
  return { request(name, options, callback) {
    return new Promise((resolve, reject) => {
      if (!held.has(name)) return grant(name, callback, resolve);
      if (options.ifAvailable) return Promise.resolve(callback(null)).then(resolve);
      const entry = { callback, resolve };
      (queue.get(name) || queue.set(name, []).get(name)).push(entry);
      options.signal?.addEventListener('abort', () => { queue.set(name, queue.get(name).filter(e => e !== entry)); reject(new DOMException('aborted', 'AbortError')); });
      return undefined;
    });
  } };
}
function fakeChannels() {
  const all = new Set();
  return class Channel {
    constructor(name) { this.name = name; all.add(this); }
    postMessage(data) { for (const other of all) if (other !== this && other.name === this.name) queueMicrotask(() => other.onmessage?.({ data })); }
    close() { all.delete(this); }
  };
}
{
  assert.equal(roomGuardKey('lesson', 'person'), 'eh-online-room:lesson:person');
  assert.notEqual(roomGuardKey('lesson', 'a'), roomGuardKey('lesson', 'b'), 'a parent may open two children in two tabs');
  // Web Locks: the second tab is refused; « Utiliser cet onglet » makes the first leave.
  const locks = fakeLocks(), Channel = fakeChannels(), key = roomGuardKey('l1', 'p1');
  const events = [];
  const first = createTabGuard({ key, locks, Channel, retryMs: 5, onTakeover: () => { events.push('first asked to leave'); setTimeout(() => { events.push('first left the room'); first.release(); }, 20); } });
  const second = createTabGuard({ key, locks, Channel, retryMs: 5, onTakeover: () => events.push('second asked to leave') });
  assert.equal(await first.acquire(), 'held');
  assert.equal(await second.acquire(), 'busy');
  assert.equal(await createTabGuard({ key: roomGuardKey('l2', 'p1'), locks, Channel }).acquire(), 'held', 'another lesson is free');
  const taking = second.takeOver().then(result => { events.push(`second ${result}`); return result; });
  assert.equal(await taking, 'held');
  assert.deepEqual(events, ['first asked to leave', 'first left the room', 'second held'], 'the second tab enters only after the first has left');
  assert.equal(first.held, false);
  // A first tab that does not answer: the takeover gives up.
  const third = createTabGuard({ key, locks, Channel, retryMs: 5, takeoverMs: 30 });
  assert.equal(await third.acquire(), 'busy');
  second.close(); // closing releases
  assert.equal(await third.acquire(), 'held');
  const stuck = createTabGuard({ key, locks, Channel, retryMs: 5, takeoverMs: 30 });
  third.close = () => {}; // never answers
  const deaf = createTabGuard({ key: roomGuardKey('l3', 'p1'), locks, Channel: null, retryMs: 5 });
  assert.equal(await deaf.acquire(), 'held');
  assert.equal(await createTabGuard({ key: roomGuardKey('l3', 'p1'), locks, Channel: null, retryMs: 5, takeoverMs: 30 }).takeOver(), 'busy');
  assert.equal(await stuck.acquire(), 'busy');

  // No Web Locks: BroadcastChannel ping, takeover and release.
  const Channel2 = fakeChannels(), key2 = roomGuardKey('l4', 'p1');
  const a = createTabGuard({ key: key2, locks: null, Channel: Channel2, pingMs: 30, onTakeover: () => setTimeout(() => a.release(), 10) });
  const b = createTabGuard({ key: key2, locks: null, Channel: Channel2, pingMs: 30, takeoverMs: 200 });
  assert.equal(await a.acquire(), 'held');
  assert.equal(await b.acquire(), 'busy');
  assert.equal(await b.takeOver(), 'held');
  assert.equal(a.held, false);
  // Neither API: the tab is let in, as before this change.
  assert.equal(await createTabGuard({ key: key2, locks: null, Channel: null }).acquire(), 'unguarded');
}

// ---- Error mapping (R4 diagnosis table): by code, never by Zoom's text.
{
  const text = detail => roomErrorFor(detail).text, retry = detail => roomErrorFor(detail).retry;
  // Account or key refused.
  for (const code of [3004, 3620, 3627, 4007, 4011, 4012, 4013, 4014, 4015, 4017, 4018, 5013]) {
    assert.equal(text({ code }), 'La salle de cours n’est pas disponible pour le moment. Prévenez l’accueil.', String(code));
    assert.equal(retry({ code }), false);
  }
  // Session full: the existing capacity text.
  assert.equal(text({ code: 4005 }), 'Ce cours en ligne est complet.');
  // Network or timeout.
  for (const code of [200, 3621, 'join_timeout']) {
    assert.equal(text({ code }), 'Connexion instable. Vérifiez votre réseau, puis réessayez.', String(code));
    assert.equal(retry({ code }), true);
  }
  // Token expired or invalid: Zoom's own code, or code 200 once the platform knows the pass is past its expiry.
  assert.equal(text({ code: 4016 }), 'Votre accès a expiré. Rouvrez la salle depuis votre espace.');
  assert.equal(text({ code: 200, passExpired: true }), 'Votre accès a expiré. Rouvrez la salle depuis votre espace.');
  assert.equal(retry({ code: 200, passExpired: true }), true);
  assert.equal(roomErrorFor({ code: 4005, passExpired: true }).key, 'full', 'an expired pass only re-reads the catch-all code');
  assert.equal(roomErrorFor({ code: 'join_timeout', passExpired: true }).key, 'network');
  // Zoom's wording never decides: the same code with any reason gives the same text.
  assert.equal(text({ code: 200, reason: 'Verify JWT failed' }), text({ code: 200, reason: 'The token has expired' }));
  // Anything else: the existing provider_error text, with a retry.
  // Removed by the host (D15): Zoom refuses this browser for the session; no retry.
  assert.equal(text({ code: 3009 }), 'L’enseignant vous a retiré du cours.');
  assert.equal(retry({ code: 3009 }), false);
  for (const code of [3000, 3008, 3625, 4004, 4006, 4008, 5012, 'toolkit', 987654, '__proto__', undefined]) {
    assert.equal(text({ code }), 'La salle de cours n’a pas pu être ouverte. Réessayez dans un instant.', String(code));
    assert.equal(retry({ code }), true);
  }
  assert.equal(roomErrorFor(undefined).key, 'other');
  assert.deepEqual(Object.keys(ROOM_ERRORS), ['account', 'pass', 'full', 'network', 'removed', 'other']);
  // #200 review N3: the 3009 card offers « Quitter » (as the live removed card), and only it.
  assert.deepEqual(Object.entries(ROOM_ERRORS).filter(([, row]) => row.quit === true).map(([key]) => key), ['removed']);
  assert.deepEqual(roomErrorFor({ code: 3009 }), { key: 'removed', text: 'L’enseignant vous a retiré du cours.', retry: false, quit: true });
  const roomPage = read('src/app/(admin)/online/room/[id]/page.jsx');
  // (UI/UX audit step 2, P1-11: a refused card without a quit row has the page's own « Quitter » instead.)
  assert.ok(/state\.room\?\.quit\s*\?\s*<Button onClick=\{\(\) => leaveRoom\(back\)\}[^>]*>\{ROOM_PASS_TEXT\.quit\}<\/Button>/.test(roomPage), 'the room page shows « Quitter » on a quit row');
  assert.equal(roomErrorKey(200), 'network');
  // The pass expiry comes from the embed, on the participant's clock.
  const at = Date.parse('2026-11-14T10:00:00Z');
  assert.equal(passExpired({ tokenExpiresAt: '2026-11-14T10:00:00Z', expiresAt: '2026-11-14T09:00:00Z' }, at - 1), false);
  assert.equal(passExpired({ tokenExpiresAt: '2026-11-14T10:00:00Z' }, at), true);
  assert.equal(passExpired({ expiresAt: '2026-11-14T10:00:00Z' }, at + 1), true);
  assert.equal(passExpired({}, at), false);
  assert.equal(passExpired(undefined, at), false);
}

// ---- French resources against the installed toolkit bundle ----
{
  const english = toolkitEnglish();
  const french = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  assert.ok(Object.keys(english).length > 1000, 'the bundle key list was read');
  const wanted = Object.keys(english).filter(reachable);
  const placeholders = text => (text.match(/\{\{\s*\w+\s*\}\}|<\/?\w+>/g) || []).map(p => p.replace(/\s/g, '')).sort().join(' ');
  for (const key of wanted) {
    assert.ok(Object.hasOwn(french, key), `fr-FR is missing ${key}`);
    assert.equal(typeof french[key], 'string', key);
    assert.equal(french[key].trim() === '', english[key].trim() === '', `fr-FR ${key} is empty`);
    assert.equal(placeholders(french[key]), placeholders(english[key]), `fr-FR ${key} keeps its placeholders`);
  }
  for (const key of Object.keys(french)) assert.ok(Object.hasOwn(english, key) && reachable(key), `fr-FR has an unknown or unreachable key: ${key}`);
  for (const prefix of UNREACHABLE_PREFIXES) assert.ok(Object.keys(english).some(key => key.startsWith(prefix)), `stale exclusion ${prefix}`);
  // Whiteboard strings are reachable since PR A (plan online-classroom-tools.md) and are
  // French: none is left equal to the English one, except the two file formats.
  assert.ok(!UNREACHABLE_PREFIXES.includes('whiteboard.'));
  const whiteboardKeys = Object.keys(english).filter(key => key.startsWith('whiteboard.'));
  assert.equal(whiteboardKeys.length, 29);
  for (const key of whiteboardKeys) assert.equal(french[key] === english[key], ['whiteboard.format_pdf', 'whiteboard.format_png'].includes(key), `${key} is French`);
  assert.equal(french['whiteboard.start_tooltip'], 'Ouvrir le tableau blanc');
  assert.equal(french['whiteboard.stop_button'], 'Fermer le tableau blanc');
  assert.equal(french['whiteboard.export_and_close'], 'Exporter et fermer');
  // Groups are reachable since PR B and are French, with the owner's words (D10):
  // « Groupes », « salle principale ». None is left equal to the English one except the
  // two words that are the same in both languages, and none says « sous-groupe ».
  assert.ok(!UNREACHABLE_PREFIXES.includes('subsession.'));
  const groupKeys = Object.keys(english).filter(key => key.startsWith('subsession.'));
  assert.equal(groupKeys.length, 174);
  for (const key of groupKeys) assert.equal(french[key] === english[key], ['subsession.minutes', 'subsession.options'].includes(key), `${key} is French`);
  for (const [key, value] of Object.entries(french)) assert.ok(!/sous-groupe|subsession|breakout/i.test(value.replace(/\{\{\s*\w+\s*\}\}/g, '')), `${key} uses the owner's word`);
  assert.equal(french['subsession.label'], 'Groupes');
  assert.equal(french['subsession.menu_title'], 'Groupes');
  assert.equal(french['subsession.ask_for_help'], 'Demander de l’aide');
  assert.equal(french['subsession.broadcast_message_title'], 'Message à tous les groupes');
  assert.equal(french['subsession.close_all_rooms'], 'Fermer tous les groupes');
  assert.equal(french['subsession.invite_join_room_tip_content'], 'Vous êtes invité à rejoindre le groupe :');
  // The toolkit's own leave menu inside a group: two choices that cannot be confused.
  assert.equal(french['leave.button_leave_subsession'], 'Revenir à la salle principale');
  assert.equal(french['leave.session'], 'Quitter le cours');
  assert.equal(french['subsession.return_to_main_session'], 'Revenir à la salle principale');
  assert.match(french['subsession.leave_room_tips'], /salle principale/);
  // Spot checks: the screens every participant sees.
  assert.equal(french['preview.join_button'], 'Rejoindre le cours');
  assert.equal(french['gallery.no_other_participants'], 'En attente des autres participants…', 'UI/UX audit step 3, P1-10');
  assert.equal(french['settings.language.fr-FR'], 'Français');
  // The toolkit ships no French itself (if it ever does, revisit this file).
  assert.ok(!/"fr-FR":\s*\{\s*translation/.test(readFileSync(new URL('../node_modules/@zoom/videosdk-ui-toolkit/dist/videosdk-ui-toolkit.min.esm.js', import.meta.url), 'utf8')));
}

// ---- The approved room configuration and the component contract (source checks) ----
{
  const component = read('src/components/online/ZoomRoom.jsx');
  // Owner decision 2026-11-14: pre-join device screen on, name locked (T-P4 unchanged).
  assert.match(component, /preview: \{ enable: true, isAllowModifyName: false \}/);
  for (const off of ['recording', 'invite', 'phone', 'feedback', 'troubleshoot', 'caption', 'header', 'playback', 'virtualBackground'])
    assert.match(component, new RegExp(`${off}: \\{ enable: false`), `${off} stays off`);
  // Groups (PR B, D4): on; chat files and the emoji picker stay off (D7).
  assert.match(component, /\n  subsession: \{ enable: true \},\n/);
  assert.match(component, /chat: \{ enable: true, enableEmoji: false \}/);
  assert.match(component, /ROOM_LANGUAGE = 'fr-FR'/);
  // Whiteboard (D3): on, the teacher exports, learners draw but do not export. The
  // learner's enableExport is false as well: enableViewerUserExport alone leaves Zoom's
  // own « Exporter au format PNG » link in the learner's whiteboard.
  assert.match(component, /\n  whiteboard: \{ enable: true, enableExport: true, enableViewerUserExport: false \},\n/);
  assert.match(component, /LEARNER_WHITEBOARD = Object\.freeze\(\{ enable: true, enableExport: false, enableViewerUserExport: false \}\)/);
  assert.match(component, /featuresFor = role => \(role === 'host' \? FEATURES : Object\.freeze\(\{ \.\.\.FEATURES, whiteboard: LEARNER_WHITEBOARD \}\)\)/);
  assert.match(component, /featuresOptions: featuresFor\(role\), leaveOnPageUnload: true/);
  // The read-only line is part of the room's short notice (phone room, step 1 of the UI/UX
  // audit): same text, same marker logic, keyed on what the room says (readOnly), never on
  // the width. Only the « turn your phone » part asks the window (room-notice.mjs).
  assert.match(component, /\{notice\.readOnly && <span data-testid="room-whiteboard-readonly">\{WHITEBOARD_READ_ONLY_TEXT\}<\/span>\}/);
  // Round 4: the board's report also says whether this participant presents it (pen hint for viewers only).
  assert.match(component, /tell\('board', open, board\.readOnly === true, board\.presenting === true\)/);
  // Round 4: « Voir en grand » asks the same portrait query as the « turn » part (both are phone-held-upright only).
  assert.equal(component.split('window.matchMedia(PORTRAIT_PHONE)').length - 1, 2, 'the « turn » part and « Voir en grand »');
  assert.ok(!/innerWidth|matchMedia|sm:hidden[^\n]*whiteboard/.test(component.replaceAll('window.matchMedia(PORTRAIT_PHONE)', '')), 'the read-only line is not keyed on the window width (the only media query is the portrait one)');
  // The room effect depends on the embed only; the page's callbacks are read through a ref.
  // The size observer (below) runs once, with no dependencies.
  const deps = [...component.matchAll(/\}, \[([^\]]*)\]\);/g)].map(m => m[1]);
  assert.deepEqual(deps, ['token, sessionName, displayName, role', '', 'hands, closing', 'group, closing', 'noticeAt', 'lineAt', 'turning', 'sharing, showRoom', 'bigOn'], 'one effect on the embed only, the size observer, the hands and the group state going up to the page, the notice timer, the line timer (review B2 of #247), the turn, and (round 4) « Voir en grand »: offered while sharing, measured while on');
  assert.match(component, /useEffect\(\(\) => \(\) => callbacks\.current\.onHands\?\.\(null\), \[\]\);/, 'no hands left on the page once the room is gone');
  assert.match(component, /useEffect\(\(\) => \(\) => callbacks\.current\.onGroup\?\.\(null\), \[\]\);/, 'no group state left on the page once the room is gone');
  // Room size (the squeezed whiteboard, owner, Production, 2026-11-22). The room box fills
  // what the page frame leaves (a definite height for the toolkit's h-full), never a
  // minimum height alone; the toolkit's window-sized boxes fill the room instead; the
  // toolkit hears a window resize whenever the room box changes size.
  // A phone in landscape has about 300 px for the room: the room's own minimum is lower
  // below `lg` (a computer keeps 18rem), so the page never scrolls (UI/UX audit P0-2).
  // Round 4: the box also carries « Voir en grand » (`data-big` and its sizes, only while it is on); its classes are unchanged.
  assert.match(component, /data-testid="zoom-room" lang="fr" hidden=\{closing\} data-share=\{sharing \? 'on' : undefined\} data-big=\{bigOn \? 'on' : undefined\} style=\{bigStyle\}\n\s+className="min-h-40 w-full flex-1 overflow-hidden rounded-xl border bg-black lg:min-h-72" \/>/);
  assert.ok(!/min-h-\[70vh\]/.test(component), 'no minimum height alone');
  for (const rule of ['[data-testid="zoom-room"] div[style*="height: 100svh"] { height: 100% !important; }', '[data-testid="zoom-room"] div[style*="width: 100vw"] { width: 100% !important; }',
    '[data-testid="zoom-room"] #uikit-whiteboard-container[style*="height: 75%"] { height: max(75%, calc(100% - 8.5rem)) !important; }'])
    assert.ok(component.includes(rule), `room style rule: ${rule}`);
  // Before joining (review of #210, N1 and N2): the device screen is the room's height,
  // the card a column no taller, the camera preview the part that shrinks, the join
  // button at the card's bottom edge if the card must scroll. The screen and the card
  // are found by the title's id, and the toolkit still has what the rules name.
  // (The style is a template built from a few constants; it is evaluated as written.)
  const styleSource = component.slice(component.indexOf('const SCREEN = '), component.indexOf('const loadToolkit'));
  const style = new Function(`${styleSource.replace(/export const/g, 'const')}; return ROOM_STYLE;`)();
  for (const rule of ['[data-testid="zoom-room"] div:has(> div > #uikit-preview-title) { height: 100% !important; min-height: 0 !important; max-height: 100% !important; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) { display: flex !important; flex-direction: column !important; min-height: 0 !important; max-height: 100% !important; container-type: inline-size; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > * { flex: 0 0 auto !important; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(video-player-container) { flex: 0 1 calc(100cqw * 9 / 16) !important; min-height: 6rem !important; align-items: stretch !important; margin-bottom: 1rem !important; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(video-player-container):has(> div[style*="width: 190px"]) { flex-basis: 253px !important; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(video-player-container) > div { width: auto !important; height: 100% !important; max-width: 100% !important; margin-bottom: 0 !important; }',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(#uikit-preview-join-button) { position: sticky !important; bottom: 0 !important; z-index: 1 !important; background: inherit !important; }',
    // The phone header (item 7 and N5): the technical name is out of the header, and a
    // group's own name is replaced.
    '[data-testid="zoom-room"] .uikit-mobile-header h1 { display: none !important; }',
    '[data-testid="zoom-room"] .uikit-mobile-header div[title]:has(> span.truncate) > span { display: none !important; }',
    '[data-testid="zoom-room"] .uikit-mobile-header div[title]:has(> span.truncate)::before { content: "Groupe"; font-size: 1.125rem; font-weight: 600; white-space: nowrap; }',
    '[data-testid="zoom-room"] .uikit-mobile-header div[title="Subsession 1"]:has(> span.truncate)::before { content: "Groupe 1"; }',
    '[data-testid="zoom-room"] .uikit-mobile-header div[title="Subsession 20"]:has(> span.truncate)::before { content: "Groupe 20"; }'])
    assert.ok(style.includes(rule), `room style rule: ${rule}`);
  assert.equal(style.split('\n').filter(line => /div\[title="Subsession \d+"\]/.test(line)).length, 20, 'one label per numbered group, 1 to 20');
  // N1: every declaration of a rule scoped to the room is !important, except the text
  // the room adds itself (a ::before the toolkit has no rule for) and the size container.
  for (const line of style.split('\n').filter(line => !line.includes('::before')))
    for (const declaration of line.slice(line.indexOf('{') + 1, line.lastIndexOf('}')).split(';').map(d => d.trim()).filter(Boolean))
      assert.ok(/ !important$/.test(declaration) || declaration === 'container-type: inline-size', `!important: ${declaration} — ${line.slice(0, 60)}`);
  // N6: no class name of the toolkit's window-sized boxes is written in the component,
  // or Tailwind would emit it as a utility for the whole application.
  assert.ok(!/(min|max)-h-\\*\[100dvh/.test(component), 'no 100dvh class name in the component');
  assert.match(component, /new ResizeObserver\(/);
  assert.match(component, /requestAnimationFrame\(\(\) => window\.dispatchEvent\(new Event\('resize'\)\)\)/);
  assert.match(component, /if \(first\) return;/, 'no resize event for the first measurement');
  const frame = read('src/components/online/RoomFrame.jsx');
  // In the room the frame is the screen's height, never more (no 32rem floor any more:
  // max(min(32rem, 100dvh), 100dvh) is 100dvh), with the app's top bar gone below `lg`.
  for (const piece of ['h-screen', 'supports-[height:100dvh]:h-dvh', '[&>*]:shrink-0', 'max-w-standard', 'gap-2 sm:gap-3'])
    assert.ok(frame.includes(piece), `room frame in the room: ${piece}`);
  assert.ok(!/32rem|3\.5rem\)\)/.test(frame.slice(frame.indexOf('const IN_ROOM'), frame.indexOf('const ELSEWHERE'))), 'no fixed minimum and no top-bar space in the room');
  for (const side of ['top', 'right', 'bottom', 'left'])
    for (const [prefix, size] of [['', '0.5rem'], ['sm:', '0.75rem']])
      assert.ok(frame.includes(`${prefix}p${side[0]}-[max(${size},env(safe-area-inset-${side}))]`), `the room keeps its ${side} edge in the safe area (${prefix || 'base'})`);
  assert.match(frame, /\$\{inRoom \? IN_ROOM : ELSEWHERE\}/);
  const roomPage = read('src/app/(admin)/online/room/[id]/page.jsx');
  assert.match(roomPage, /<RoomFrame inRoom=\{state\.phase === 'in_room'\}>/);
  assert.match(roomPage, /<RoomHeader back=\{back\} inRoom=\{state\.phase === 'in_room'\} hands=\{state\.phase === 'in_room' \? hands : null\}\n\s+group=\{state\.phase === 'in_room' \? group : null\} card=\{card\} link=\{roomLink\} \/>/);
  const harnessSource = read('scripts/lib/online-room-harness.mjs');
  assert.match(harnessSource, /<AdminShell><RoomFrame inRoom=\{state\.phase === 'in_room'\}>/, 'the harness uses the page frame');
  assert.ok(!/height: 78vh|harness\.css/.test(harnessSource), 'the harness gives the room no size of its own');
  // N3 of the #210 review: the harness copies the app's boxes around the room, and its
  // build stops when the app's boxes are not the ones it copies: a class that changed,
  // and a box that was added, removed or moved.
  assert.deepEqual(shellDrift(), [], 'the harness copies the app\'s boxes as they are');
  const layoutPath = 'src/app/(admin)/layout.jsx', sidebarPath = 'src/components/layout/Sidebar.jsx', pagePath = 'src/app/(admin)/online/room/[id]/page.jsx';
  const changed = (path, from, to) => { const text = read(path); assert.ok(text.includes(from), `${path} has « ${from} »`); return shellDrift({ [path]: text.replace(from, to) }); };
  assert.match(changed(layoutPath, '<Sidebar />', '<Sidebar />\n        <div className="h-10 w-full">Annonce</div>').join('\n'), /layout\.jsx has « div\.h-10 w-full », which the room harness does not copy/, 'a box added to the admin layout');
  assert.match(changed(layoutPath, 'pt-14 lg:pt-0', 'pt-16 lg:pt-0').join('\n'), /layout\.jsx no longer has « div\.pt-14 lg:pt-0\[data-shell=top-bar-space\] »/, 'a class changed in the admin layout');
  // The immersive room's hooks are part of the boxes (phone room, step 1 of the UI/UX audit).
  assert.match(changed(layoutPath, ' data-shell="top-bar-space"', '').join('\n'), /layout\.jsx no longer has « div\.pt-14 lg:pt-0\[data-shell=top-bar-space\] »/, 'the top-bar space hook removed');
  assert.match(changed(sidebarPath, ' data-shell="top-bar"', '').join('\n'), /Sidebar\.jsx no longer has « div\.lg:hidden fixed[^»]*\[data-shell=top-bar\] »/, 'the top bar hook removed');
  assert.match(shellDrift({ harness: harnessSource.replace(' data-shell="top-bar" ', ' ') }).join('\n'), /the room harness page no longer has « div\.lg:hidden fixed[^»]*\[data-shell=top-bar\] »/, 'the hook missing from the harness');
  assert.match(changed(sidebarPath, '<>\n      <div className="lg:hidden fixed', '<>\n      <div className="h-8" />\n      <div className="lg:hidden fixed').join('\n'), /Sidebar\.jsx has « div\.h-8 »/, 'a box added beside the sidebar');
  assert.match(changed(pagePath, '      {room}\n', '      <p className="rounded-lg border p-3">Nouveau</p>\n      {room}\n').join('\n'), /page\.jsx has « p\.rounded-lg border p-3 », which the room harness does not copy/, 'an element added above the room');
  assert.match(changed(pagePath, '<p className="rounded-lg border bg-card p-3 text-sm" role="status" data-testid="room-took-over">', '<p className="rounded-lg border bg-card p-4 text-sm" role="status" data-testid="room-took-over">').join('\n'), /page\.jsx no longer has « \{state\.phase === 'in_room' && tookOver\} p\.rounded-lg border bg-card p-3 text-sm »/, 'the took-over notice changed');
  assert.match(changed(pagePath, '      {room}\n', '').join('\n'), /page\.jsx no longer has « \{room\} »/, 'the room removed');
  assert.deepEqual(changed(pagePath, "{state.phase === 'displaced' && (", "{state.phase === 'displaced' && state.extra && ("), [], 'another phase\'s card is not the room\'s layout');
  // The harness's own page is read the same way: the took-over notice must be in it.
  assert.match(shellDrift({ harness: harnessSource.replace(/\n[^\n]*data-testid="room-took-over"[^\n]*\n/, '\n') }).join('\n'), /the room harness page no longer has « \{state\.phase === 'in_room' && tookOver\} p\.rounded-lg border bg-card p-3 text-sm »/, 'the notice missing from the harness');
  // The audio hint is ZoomRoom's now (shown only while the sound is off), not the page's.
  assert.ok(!/room-audio-hint/.test(roomPage) && !/room-audio-hint/.test(harnessSource), 'no audio hint in the page or the harness');
  assert.deepEqual(jsxOutline('<a className="x" onClick={() => go(a > b ? "}" : 1)}><b /><>{ok && (<i className="y">t</i>)}{/* note */}{label}</></a>', '<a', 3), ['a.x', '  b', '  <>', '    {ok} i.y', '    {label}'], 'the outline reader: arrows, quoted braces, fragments, comments');
  assert.ok(!/onLeft, onError\]/.test(component));
  assert.match(component, /callbacks\.current\.onLeft/);
  // French resources are inline: no language file is fetched from any host.
  assert.match(component, /import frFR from '@\/lib\/online\/zoom-fr-FR\.json'/);
  assert.ok(!/https?:\/\//.test(component) && !/https?:\/\//.test(read('src/lib/online/zoom-room-session.mjs')) && !/https?:\/\//.test(read('src/lib/online/zoom-groups.mjs')) && read('src/lib/online/zoom-whiteboard.mjs').match(/https?:\/\/[^\s'"`]+/g).every(url => WHITEBOARD_SOURCES.includes(url)), 'no URL in the room code but the whiteboard source');
  // The one URL the room adds is the Zoom library host, in zoom-media-chunks.mjs (checked above).
  assert.deepEqual(read('src/lib/online/zoom-media-chunks.mjs').match(/https?:\/\/[^\s'"`$)]+/g).filter(url => !url.startsWith('https://source.zoom.us/videosdk/')), []);
  // The empty-gallery pager rule is scoped to the room container.
  assert.match(component, /\[data-testid="zoom-room"\] \.flex-grow[^\n]*:has\(/);
  // The toolkit's leave menu stays visible once placed (it hides itself on every redraw,
  // every second while a group timer runs). The facts the rule rests on, in the bundle:
  // the menu layer's inline style, and the clean-up that hides it.
  assert.match(component, /\n\.zoom-ui-toolkit-root > div\[style\*="visibility: hidden"\]\[style\*="z-index: 1000"\]:not\(\[style\*="top: 0px"\]\) \{ visibility: visible !important; \}\n\$\{POLISH_STYLE\}`;/);
  const toolkitBundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  assert.ok(/visibility: \w+ \? "visible" : "hidden",\s*top: \w+\?\.top,\s*left: \w+\?\.left,\s*zIndex: 1e3/.test(toolkitBundle), 'the toolkit menu layer still has this inline style');
  assert.ok(/window\.removeEventListener\("orientationchange", \w+\), \w+\(!1\);\s*\};\s*\}, \[\w+, \w+, \w+\]\)/.test(toolkitBundle), 'the toolkit menu still hides itself in the clean-up of an effect that depends on its onClickOutside');
  assert.ok(/useState\(\{ top: 0, left: 0 \}\)/.test(toolkitBundle), 'an unplaced menu is at top 0');
  const page = read('src/app/(admin)/online/room/[id]/page.jsx');
  assert.match(page, /Vous êtes déjà connecté à ce cours dans un autre onglet\./);
  assert.match(page, /Utiliser cet onglet/);
  assert.ok(!/Touchez l’icône casque/.test(page + component), 'the old hint is gone');
  assert.match(component, /\{showAudioHint\(audio\) && !closing && <p className="rounded-lg border bg-card p-2 text-sm sm:hidden" data-testid="room-audio-hint">\{AUDIO_HINT_TEXT\}<\/p>\}/);
  assert.match(page, /await roomSettled\(\);\n\s+if \(displaced\.current\) return;\n\s+const sent = Date\.now\(\);\n\s+const result = await onlinePost\('\/api\/online\/join'/, 'a retry waits for the previous room before asking for a pass');
  assert.ok(!/next\/link|useRouter/.test(page), 'the room page keeps full document navigation (A6)');
  // « Quitter le cours » (PR B): asks first whenever the participant is in the room, and
  // reads nothing from Zoom to decide; both ways out are plain anchors.
  // The link sits in the page frame's header (RoomFrame.jsx, shared with the room harness).
  assert.match(page, /<RoomHeader back=\{back\} inRoom=\{state\.phase === 'in_room'\} hands=\{state\.phase === 'in_room' \? hands : null\}\n\s+group=\{state\.phase === 'in_room' \? group : null\} card=\{card\} link=\{roomLink\} \/>/);
  assert.match(read('src/components/online/RoomFrame.jsx'), /<RoomLeaveLink href=\{back\} inRoom=\{inRoom\} link=\{link\} \/>/);
  const leave = read('src/components/online/RoomLeaveLink.jsx');
  // In the phone room's bar the word is « Quitter »; the name stays « Quitter le cours », and
  // a computer still reads « Quitter le cours ».
  assert.match(leave, /<a href=\{href\} data-testid="room-leave" aria-label="Quitter le cours" onClick=\{event => \{ if \(inRoom\) \{ event\.preventDefault\(\); ask\(\); \} \}\}><LogOut \/> <span>Quitter\{inRoom \? <span className="max-lg:hidden"> le cours<\/span> : ' le cours'\}<\/span><\/a>/);
  assert.match(leave, /<AlertDialogTitle>Quitter le cours \?<\/AlertDialogTitle>/);
  assert.match(leave, /<AlertDialogDescription>\{ROOM_CARD_TEXT\.leaveQuestion\}<\/AlertDialogDescription>/);
  // UI/UX audit P2-9: the question also says the learner may come back.
  assert.equal(cards.ROOM_CARD_TEXT.leaveQuestion, 'Vous sortirez de la salle pour tout le cours. Vous pourrez revenir tant que le cours est ouvert.');
  assert.match(leave, /<AlertDialogAction asChild><a href=\{href\} data-testid="room-leave-yes">Quitter le cours<\/a><\/AlertDialogAction>/);
  assert.ok(!/zmClient|subsession|next\/link|useRouter|location/.test(leave), 'the leave link knows nothing about Zoom or groups and navigates by plain anchors');
  // Review B1: a takeover during a join in flight stops that join at every await.
  assert.match(page, /onTakeover: \(\) => \{ if \(live\) \{ displaced\.current = true; setState\(\{ phase: 'displaced' \}\); \} \}/);
  const joinBody = page.slice(page.indexOf('const join = useCallback'), page.indexOf('}, [id, student]);'));
  assert.equal((joinBody.match(/if \(displaced\.current\) return;/g) || []).length, 4, 'entry, after roomSettled, after the pass request, after the window check');
  assert.match(joinBody, /await roomSettled\(\);\n\s+if \(displaced\.current\) return;\n\s+const sent = Date\.now\(\);\n\s+const result = await onlinePost/);
  assert.match(joinBody, /await onlinePost\([^\n]+\n[^\n]*\n\s+if \(displaced\.current\) return;\n\s+if \(result\.ok[ )]/);
}

// 11. Toolkit messages (classroom polish, part C).
{
  // The decoded token payload is dropped; nothing else is.
  const printed = [];
  const out = { log(...args) { printed.push(args); } };
  const original = out.log;
  const win = { console: out };
  assert.equal(dropToolkitJwtLog(win), true);
  assert.equal(dropToolkitJwtLog(win), true, 'idempotent');
  const filtered = out.log;
  assert.notEqual(filtered, original);
  out.log(TOOLKIT_JWT_LOG, { tpc: 'eh-roomref.lesson-uuid', user_identity: 'ref' });
  out.log(`${TOOLKIT_JWT_LOG} again`);
  out.log('[online room] 2026-11-17T10:00:00Z connection state=Connected');
  out.log('other', TOOLKIT_JWT_LOG);
  out.log({ a: 1 });
  assert.deepEqual(printed, [['[online room] 2026-11-17T10:00:00Z connection state=Connected'], ['other', TOOLKIT_JWT_LOG], [{ a: 1 }]]);
  assert.equal(dropToolkitJwtLog(win), true);
  assert.equal(out.log, filtered, 'not wrapped twice');
  for (const bad of [undefined, {}, { console: {} }, { console: Object.freeze({ log() {} }) }]) assert.equal(dropToolkitJwtLog(bad), false);
  // In the room: installed before the join.
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const roomWin = fakeWindow();
  roomWin.console = { log: () => calls.push('console.log') };
  const join = toolkit.joinSession;
  toolkit.joinSession = (...args) => { calls.push(roomWin.console.log(TOOLKIT_JWT_LOG, {}) === undefined && calls.at(-1) !== 'console.log' ? 'jwt-dropped' : 'jwt-printed'); return join.apply(toolkit, args); };
  const r = open(toolkit, calls, logs, { win: roomWin });
  await r.room.ready;
  assert.equal(calls[0], 'jwt-dropped');
  await r.room.stop();

  // The camera message: a French reason from the printed error name, else from the device.
  assert.equal(cameraReasonFromText('[object Object]'), null);
  assert.equal(cameraReasonFromText('NotReadableError: Could not start video source'), CAMERA_REASON.busy);
  assert.equal(cameraReasonFromText('NotAllowedError: Permission denied'), CAMERA_REASON.blocked);
  assert.equal(cameraReasonFromText('NotFoundError: Requested device not found'), CAMERA_REASON.missing);
  assert.equal(cameraReasonFromText('OverconstrainedError'), CAMERA_REASON.unsupported);
  assert.equal(cameraReasonFromText('VIDEO_CAMERA_IS_TAKEN'), CAMERA_REASON.busy);
  assert.equal(cameraReasonFromDevice({ permission: 'denied', cameras: 1 }), CAMERA_REASON.blocked);
  assert.equal(cameraReasonFromDevice({ permission: 'granted', cameras: 0 }), CAMERA_REASON.missing);
  assert.equal(cameraReasonFromDevice({ permission: 'granted', cameras: 1 }), CAMERA_REASON.busy);
  assert.equal(cameraReasonFromDevice({ permission: 'prompt', cameras: 2 }), CAMERA_REASON.other);
  assert.equal(cameraReasonFromDevice({ permission: 'unknown', cameras: null }), CAMERA_REASON.other);
  for (const reason of Object.values(CAMERA_REASON)) assert.ok(!/[A-Z]{3,}|Error|object/.test(reason) && /^[a-zé’]/.test(reason), `French, readable after the colon: ${reason}`);
  // The « start devices » message (review note of #197): the same treatment, with reasons
  // that name the camera or the microphone.
  assert.equal(devicesReasonFromText('[object Object]'), null);
  assert.equal(devicesReasonFromText('NotAllowedError: Permission denied'), DEVICES_REASON.blocked);
  assert.equal(devicesReasonFromText('NotReadableError: Could not start audio source'), DEVICES_REASON.busy);
  assert.equal(devicesReasonFromText('NotFoundError: Requested device not found'), DEVICES_REASON.missing);
  assert.equal(devicesReasonFromText('OverconstrainedError'), DEVICES_REASON.unsupported);
  assert.equal(devicesReasonFromDevice({ permission: 'granted', micPermission: 'denied', cameras: 1, mics: 1 }), DEVICES_REASON.blocked);
  assert.equal(devicesReasonFromDevice({ permission: 'denied', micPermission: 'granted', cameras: 1, mics: 1 }), DEVICES_REASON.blocked);
  assert.equal(devicesReasonFromDevice({ permission: 'granted', micPermission: 'granted', cameras: 1, mics: 0 }), DEVICES_REASON.missing);
  assert.equal(devicesReasonFromDevice({ permission: 'granted', micPermission: 'granted', cameras: 1, mics: 1 }), DEVICES_REASON.busy);
  assert.equal(devicesReasonFromDevice({ permission: 'prompt', micPermission: 'granted', cameras: 1, mics: 1 }), DEVICES_REASON.other);
  assert.equal(devicesReasonFromDevice({ permission: 'unknown', micPermission: 'unknown', cameras: null, mics: null }), DEVICES_REASON.other);
  for (const reason of Object.values(DEVICES_REASON)) assert.ok(!/[A-Z]{3,}|Error|object/.test(reason) && /^[a-zé’]/.test(reason) && /caméra|micro|appareil/.test(reason), `French, names the device: ${reason}`);
  assert.deepEqual(DEVICE_MESSAGES.map(m => [m.key, m.name]), [['preview.error_start_camera', 'camera'], ['preview.error_start_devices', 'devices']]);

  // The facts these rest on, read in the installed bundle (re-read on any upgrade, PR C).
  const bundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  assert.equal(bundle.split(`console.log("${TOOLKIT_JWT_LOG}", `).length - 1, 1, 'the toolkit still writes the decoded payload with exactly this call');
  assert.ok(/\w+\(\w+\("preview\.error_start_camera"\) \+ \w+, \{ variant: "error" \}\)/.test(bundle), 'the camera message is still the key followed by the error, concatenated');
  assert.ok(/\w+\(\w+\("preview\.error_start_devices"\) \+ [\w$]+, \{ variant: "error" \}\)/.test(bundle), 'the « start devices » message is still the key followed by the error, concatenated');
  const french = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  assert.equal(french['preview.error_start_camera'], 'La caméra n’a pas pu démarrer : ');
  assert.equal(french['preview.error_start_devices'], 'Les périphériques n’ont pas pu démarrer : ');
  const session = read('src/lib/online/zoom-room-session.mjs');
  assert.match(session, /s\.jwt = dropToolkitJwtLog\(win\);\n\s+s\.stopCameraWatch = watchDeviceMessages\(win, resources,[^\n]*\n\s+const joining = toolkit\.joinSession/, 'both are in place before the join');
  // [Reliability PR] The wrapper's comment says what is true now: restored at the room's teardown.
  assert.match(read('src/lib/online/zoom-toolkit-messages.mjs'), /Idempotent\. Restored at the room's teardown[\s\S]*only if the console still holds this\n\/\/ wrapper/);
}

// 12. Raise hand « Lever la main » (PR D design addendum, owner decisions of 2026-11-17).
//     Markers on the command channel: the sender acts only on its own hand (Zoom's sender
//     id); « lower » and « lower-all » are believed only from the host or a manager; a
//     payload without a sender id is never believed; order kept and rebuilt from the
//     answers after the teacher's reconnection; bounded; answers rate-limited; a hand
//     goes down on a move, a reconnection and a leave; no button inside a group.
{
  const HOST = { userId: 16778240, displayName: 'Sara L.', isHost: true }, MANAGER = { userId: 16779264, displayName: 'Co A.', isManager: true };
  const AMAL = { userId: 16781312, displayName: 'Amal B.' }, NOUR = { userId: 16782336, displayName: 'Nour K.' };
  const handClient = ({ users, self, status = 'main session', fail = false }) => {
    const client = { sent: [], status, users,
      getAllUser: () => client.users, getCurrentUserInfo: () => ({ userId: self }),
      getSubsessionClient: () => ({ getUserStatus: () => client.status }),
      getCommandClient: () => ({ send: async (text, target) => {
        if (fail) throw new Error('not connected');
        client.sent.push(target === undefined ? text : `${text}@${target}`); return { text, senderId: self };
      } }) };
    return client;
  };
  const hands = state => state.hands.map(h => h.name);

  // Parsing: exact texts only, a numeric sender id only, the seconds capped.
  assert.deepEqual(parseHandMessage({ senderId: '16781312', text: 'eh-hand:raise' }), { kind: 'raise', from: '16781312' });
  assert.deepEqual(parseHandMessage({ senderId: 16781312, text: 'eh-hand:lower-self' }), { kind: 'lowerSelf', from: '16781312' });
  assert.deepEqual(parseHandMessage({ senderId: '1', text: 'eh-hand:raised:12' }), { kind: 'raised', from: '1', age: 12 });
  assert.deepEqual(parseHandMessage({ senderId: '1', text: 'eh-hand:raised:99999' }), { kind: 'raised', from: '1', age: MAX_AGE_SECONDS });
  for (const bad of [{ text: 'eh-hand:raise' }, { senderId: 'undefined', text: 'eh-hand:raise' }, { senderId: '', text: 'eh-hand:raise' }, { senderId: 'Amal', text: 'eh-hand:raise' },
    { senderId: '1', text: 'eh-hand:raise ' }, { senderId: '1', text: 'eh-hand:RAISE' }, { senderId: '1', text: 'eh-hand:raised:' }, { senderId: '1', text: 'eh-hand:raised:-1' },
    { senderId: '1', text: 'eh-hand:raised:123456' }, { senderId: '1', text: 'eh-hand:raised:12 Amal' }, { senderId: '1', text: 'eh-hand:lower:16781312' }, { senderId: '1', text: 'eh-hand:hello' },
    { senderId: '1', text: 'eh-whiteboard:open' }, { senderId: '1', text: 42 }, null, undefined])
    assert.equal(parseHandMessage(bad), null, `refused: ${JSON.stringify(bad)}`);
  assert.equal(HAND_PREFIX, 'eh-hand:');
  assert.deepEqual(Object.values(HAND_SIGNAL), ['eh-hand:raise', 'eh-hand:lower-self', 'eh-hand:ask', 'eh-hand:raised:', 'eh-hand:lower', 'eh-hand:lower-all']);
  assert.deepEqual([HAND_TEXT.raise, HAND_TEXT.lower, HAND_TEXT.panel(2), HAND_TEXT.lowerOne, HAND_TEXT.lowerAll],
    ['Lever la main', 'Baisser la main', 'Mains levées (2)', 'Baisser', 'Baisser toutes les mains']);

  // The teacher's list.
  {
    let t = 1_000_000;
    const users = [HOST, MANAGER, AMAL, NOUR];
    const client = handClient({ users, self: HOST.userId });
    const states = [], logs = [];
    const h = createHands({ teacher: true, win: { zmClient: client }, now: () => t, onChange: state => states.push(state), log: (event, detail) => logs.push([event, detail]) });
    const msg = (from, text) => h.message({ senderId: from === undefined ? undefined : String(from), text });
    h.connected();
    assert.deepEqual(client.sent, ['eh-hand:ask'], 'the teacher asks at the join');
    assert.equal(states.at(-1).available, true);
    t += 1000; msg(NOUR.userId, 'eh-hand:raise');
    t += 1000; msg(AMAL.userId, 'eh-hand:raise');
    assert.deepEqual(hands(states.at(-1)), ['Nour K.', 'Amal B.'], 'in the order raised');
    assert.deepEqual(states.at(-1).cue, { count: 2, label: 'Amal B.' });
    const count = states.length;
    msg(AMAL.userId, 'eh-hand:raise');
    assert.equal(states.length, count, 'a repeated raise changes nothing (it keeps its place)');
    // Spoofing: a learner's « lower » or « lower-all » changes nothing; nor does a payload
    // without a sender id; a learner's lower-self lowers only their own hand.
    msg(AMAL.userId, 'eh-hand:lower-all'); msg(AMAL.userId, 'eh-hand:lower'); msg(undefined, 'eh-hand:lower-all'); msg(undefined, 'eh-hand:lower-self');
    msg('999', 'eh-hand:lower-all');
    assert.equal(states.length, count, 'no spoofed lower is believed');
    msg(NOUR.userId, 'eh-hand:lower-self');
    assert.deepEqual(hands(states.at(-1)), ['Amal B.']);
    msg(NOUR.userId, 'eh-hand:lower-self');
    assert.deepEqual(hands(states.at(-1)), ['Amal B.'], 'nobody lowers another learner\'s hand');
    // The host, a manager and this page itself have no hand; no raise for somebody else exists.
    msg(MANAGER.userId, 'eh-hand:raise'); msg(HOST.userId, 'eh-hand:raise'); msg(undefined, 'eh-hand:raise');
    assert.deepEqual(hands(states.at(-1)), ['Amal B.']);
    // A sender not yet in the list waits for it, with the time it raised.
    t += 1000; msg(77, 'eh-hand:raise');
    t += 1000; msg(NOUR.userId, 'eh-hand:raise');
    users.push({ userId: 77, displayName: 'Late R.' });
    h.added([{ userId: 77 }]);
    assert.deepEqual(hands(states.at(-1)), ['Amal B.', 'Late R.', 'Nour K.'], 'a waiting raise keeps the time it arrived');
    // The teacher lowers one learner: at once on this page, and « lower » to that learner only.
    client.sent.length = 0;
    assert.equal(h.lowerOf(String(AMAL.userId)), true);
    assert.deepEqual(client.sent, [`eh-hand:lower@${AMAL.userId}`]);
    assert.deepEqual(hands(states.at(-1)), ['Late R.', 'Nour K.']);
    assert.equal(h.lowerOf('123'), false, 'nothing to lower');
    // A participant who leaves, reloads or moves into a group is « removed »: the hand goes.
    h.removed([{ userId: 77 }]);
    assert.deepEqual(hands(states.at(-1)), ['Nour K.']);
    // « lower-all » from a manager is believed.
    msg(MANAGER.userId, 'eh-hand:lower-all');
    assert.deepEqual(hands(states.at(-1)), []);
    // The teacher's own « Baisser toutes les mains ».
    msg(AMAL.userId, 'eh-hand:raise');
    client.sent.length = 0;
    assert.equal(h.lowerAll(), true);
    assert.deepEqual(client.sent, ['eh-hand:lower-all']);
    assert.deepEqual(hands(states.at(-1)), []);
    // The teacher's reconnection (a visit to a group, a network drop): the list is
    // forgotten, then rebuilt from the answers, in the order the hands went up.
    t = 2_000_000; msg(AMAL.userId, 'eh-hand:raise');
    t = 2_010_000; msg(NOUR.userId, 'eh-hand:raise');
    h.reconnecting();
    assert.deepEqual(hands(states.at(-1)), []);
    assert.equal(states.at(-1).available, false);
    t = 2_060_000; client.sent.length = 0; h.connected();
    assert.deepEqual(client.sent, ['eh-hand:ask']);
    msg(NOUR.userId, 'eh-hand:raised:50');
    msg(AMAL.userId, 'eh-hand:raised:60');
    assert.deepEqual(hands(states.at(-1)), ['Amal B.', 'Nour K.'], 'rebuilt in the order raised, whatever the order of the answers');
    // An answer outside the window after this page's question counts from its arrival.
    users.push({ userId: 78, displayName: 'Old A.' });
    t += ANSWER_WINDOW_MS + 1; msg(78, `eh-hand:raised:${MAX_AGE_SECONDS}`);
    assert.deepEqual(hands(states.at(-1)), ['Amal B.', 'Nour K.', 'Old A.'], 'an unsolicited answer cannot jump the queue');
    // The command channel connecting again: a question.
    client.sent.length = 0; h.commandReady();
    assert.deepEqual(client.sent, ['eh-hand:ask']);
    // Closed: nothing left.
    h.closed();
    assert.deepEqual(hands(states.at(-1)), []);
    // The trace: totals only, never a name or an id.
    assert.ok(logs.length > 0 && logs.every(([event, detail]) => event === 'hands' && Object.keys(detail).join() === 'total'), JSON.stringify(logs.slice(0, 3)));
    assert.ok(!/Amal|Nour|1678/.test(JSON.stringify(logs)));
    // Stopped: no more drawing.
    h.stop(); const n = states.length; h.connected(); msg(AMAL.userId, 'eh-hand:raise');
    assert.equal(states.length, n);
  }
  // Bounds: at most MAX_HANDS hands and MAX_WAITING senders waiting.
  {
    const users = [HOST];
    const client = handClient({ users, self: HOST.userId });
    let last = null;
    const h = createHands({ teacher: true, win: { zmClient: client }, onChange: state => { last = state; } });
    h.connected();
    for (let i = 0; i < MAX_HANDS + 50; i++) { users.push({ userId: 1000 + i, displayName: `L${i}` }); h.message({ senderId: String(1000 + i), text: 'eh-hand:raise' }); }
    assert.equal(last.hands.length, MAX_HANDS);
    // The waiting senders resolve against the list the page reads when they appear.
    const later = [HOST, ...Array.from({ length: MAX_WAITING + 40 }, (_, i) => ({ userId: 5000 + i, displayName: `W${i}` }))];
    const winH2 = { zmClient: handClient({ users: [HOST], self: HOST.userId }) };
    const h4 = createHands({ teacher: true, win: winH2, onChange: state => { last = state; } });
    h4.connected();
    for (let i = 0; i < MAX_WAITING + 40; i++) h4.message({ senderId: String(5000 + i), text: 'eh-hand:raise' });
    winH2.zmClient = handClient({ users: later, self: HOST.userId });
    h4.added([{ userId: 5000 }]);
    assert.equal(last.hands.length, MAX_WAITING, 'at most MAX_WAITING senders wait');
  }
  // A teacher inside a group: no panel and no question there.
  {
    const client = handClient({ users: [HOST, AMAL], self: HOST.userId, status: 'in room' });
    let last = null;
    const h = createHands({ teacher: true, win: { zmClient: client }, onChange: state => { last = state; } });
    h.connected();
    assert.equal(last.available, false);
    assert.deepEqual(client.sent, []);
  }

  // The learner's button.
  {
    let t = 5_000_000;
    const client = handClient({ users: [HOST, MANAGER, AMAL, NOUR], self: AMAL.userId });
    const states = [], logs = [];
    const h = createHands({ teacher: false, win: { zmClient: client }, now: () => t, answerMs: 60, onChange: state => states.push(state), log: (event, detail) => logs.push([event, detail]) });
    const msg = (from, text) => h.message({ senderId: from === undefined ? undefined : String(from), text });
    assert.equal(h.raise(), false, 'not before the participant is in');
    h.connected();
    assert.deepEqual(client.sent, [], 'a learner does not ask');
    assert.deepEqual(states.at(-1), { teacher: false, available: true, up: false, loweredAt: 0 });
    assert.equal(h.raise(), true);
    assert.deepEqual(client.sent, ['eh-hand:raise']);
    assert.equal(states.at(-1).up, true);
    assert.equal(h.raise(), false, 'already up');
    assert.equal(h.lowerOf(String(NOUR.userId)), false, 'a learner lowers nobody else');
    assert.equal(h.lowerAll(), false);
    // Spoofed lowers from a learner, a stranger or without a sender id: the hand stays up.
    msg(NOUR.userId, 'eh-hand:lower'); msg(NOUR.userId, 'eh-hand:lower-all'); msg(undefined, 'eh-hand:lower'); msg(undefined, 'eh-hand:lower-all'); msg(999, 'eh-hand:lower');
    msg(NOUR.userId, 'eh-hand:lower-self');
    assert.equal(states.at(-1).up, true, 'no spoofed lower is believed');
    // Answers: the seconds since the hand went up, at most one per interval.
    client.sent.length = 0;
    t += 7400;
    msg(HOST.userId, 'eh-hand:ask'); msg(HOST.userId, 'eh-hand:ask'); msg(NOUR.userId, 'eh-hand:ask');
    assert.deepEqual(client.sent, ['eh-hand:raised:7'], 'one answer at once');
    await tick(120);
    assert.deepEqual(client.sent, ['eh-hand:raised:7', 'eh-hand:raised:7'], 'and one more after the interval, for the burst');
    msg(undefined, 'eh-hand:ask');
    await tick(120);
    assert.equal(client.sent.length, 2, 'a question without a sender id is not answered');
    // The teacher lowers this hand: down, a line for the learner, and « lower-self » for the other teacher pages.
    client.sent.length = 0;
    t += 1000; msg(HOST.userId, 'eh-hand:lower');
    assert.deepEqual(states.at(-1), { teacher: false, available: true, up: false, loweredAt: t });
    assert.deepEqual(client.sent, ['eh-hand:lower-self']);
    // « lower-all » from a manager.
    h.raise(); assert.equal(states.at(-1).loweredAt, 0, 'raising again clears the line');
    client.sent.length = 0; msg(MANAGER.userId, 'eh-hand:lower-all');
    assert.equal(states.at(-1).up, false);
    assert.deepEqual(client.sent, [], 'no lower-self is needed after lower-all');
    // The learner's own « Baisser la main ».
    h.raise(); client.sent.length = 0;
    assert.equal(h.lower(), true);
    assert.deepEqual(client.sent, ['eh-hand:lower-self']);
    assert.equal(h.lower(), false);
    // A move or a reconnection lowers the hand; the button is back, down, in the main room.
    h.raise();
    h.reconnecting();
    assert.deepEqual(states.at(-1), { teacher: false, available: false, up: false, loweredAt: 0 });
    assert.equal(h.raise(), false, 'no hand during a move');
    // Inside a group: no button.
    client.status = 'in room'; h.connected();
    assert.equal(states.at(-1).available, false);
    assert.equal(h.raise(), false);
    client.status = 'joining'; h.reconnecting(); h.connected();
    assert.equal(states.at(-1).available, false, 'on the way into a group counts as in the group');
    // Back in the main room.
    client.status = 'leaving'; h.reconnecting(); h.connected();
    assert.equal(states.at(-1).available, true);
    client.status = 'invited'; h.reconnecting(); h.connected();
    assert.equal(states.at(-1).available, true, 'invited to a group is still the main room');
    // Zoom updating the group state after « Connected »: read again later, and before raising.
    client.status = 'main session'; h.reconnecting(); h.connected();
    h.raise();
    client.status = 'in room'; h.commandReady();
    assert.deepEqual(states.at(-1), { teacher: false, available: false, up: false, loweredAt: 0 }, 'the hand goes down when the group state arrives late');
    client.status = 'main session'; h.reconnecting(); h.connected();
    client.status = 'in room';
    assert.equal(h.raise(), false, 'checked again before raising');
    assert.equal(states.at(-1).available, false);
    // Leaving.
    client.status = 'main session'; h.reconnecting(); h.connected(); h.raise(); h.closed();
    assert.deepEqual(states.at(-1), { teacher: false, available: false, up: false, loweredAt: 0 });
    // The trace: states and causes only.
    assert.ok(logs.every(([event, detail]) => event === 'hand' && Object.keys(detail).join() === 'state,by'));
    assert.deepEqual([...new Set(logs.map(([, d]) => d.by))].sort(), ['leave', 'move', 'self', 'teacher']);
  }
  // A raise Zoom refuses puts the button back.
  {
    const logs = [];
    let last = null;
    const h = createHands({ teacher: false, win: { zmClient: handClient({ users: [HOST, AMAL], self: AMAL.userId, fail: true }) }, onChange: state => { last = state; }, log: (event, detail) => logs.push(detail) });
    h.connected();
    assert.equal(h.raise(), true);
    await tick(10);
    assert.equal(last.up, false);
    assert.deepEqual(logs.at(-1), { state: 'down', by: 'failed' });
  }
  // In the room: the markers reach the hands only; the room passes connection states,
  // participants and the command channel; nothing is drawn without a role or after a stop.
  {
    const calls = [], logs = [], toolkit = fakeToolkit(calls), states = [];
    const users = [HOST, AMAL];
    const client = handClient({ users, self: HOST.userId });
    const { room, win } = open(toolkit, calls, logs, { hands: 'teacher', onHands: state => states.push(state) });
    win.zmClient = client;
    await room.ready;
    toolkit.connect();
    assert.equal(states.at(-1).available, true);
    assert.deepEqual(client.sent.filter(text => text.startsWith(HAND_PREFIX)), ['eh-hand:ask']);
    toolkit.emit('command-channel-message', { senderId: String(AMAL.userId), text: 'eh-hand:raise' });
    assert.deepEqual(hands(states.at(-1)), ['Amal B.']);
    assert.equal(room.hands.lowerOf(String(AMAL.userId)), true);
    assert.deepEqual(client.sent.filter(text => text.startsWith('eh-hand:lower')), [`eh-hand:lower@${AMAL.userId}`]);
    toolkit.emit('command-channel-message', { senderId: String(AMAL.userId), text: 'eh-hand:raise' });
    toolkit.emit('user-removed', [{ userId: AMAL.userId, displayName: AMAL.displayName }]);
    assert.deepEqual(hands(states.at(-1)), [], 'a participant removed by Zoom takes the hand along');
    toolkit.emit('command-channel-message', { senderId: String(AMAL.userId), text: 'eh-hand:raise' });
    toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
    assert.deepEqual(hands(states.at(-1)), []);
    client.sent.length = 0;
    toolkit.emit('connection-change', { state: 'Connected' });
    toolkit.emit('command-channel-status', 'Connected');
    assert.deepEqual(client.sent.filter(text => text.startsWith(HAND_PREFIX)), ['eh-hand:ask', 'eh-hand:ask'], 'asked again after the reconnection and when the channel connects');
    // A hand marker never reaches the whiteboard, and a whiteboard marker never the hands.
    toolkit.emit('command-channel-message', { senderId: String(AMAL.userId), text: 'eh-whiteboard:open' });
    assert.ok(!logs.some(([event, d]) => event === 'whiteboard' && d.open === 'yes'));
    assert.ok(logs.some(([event, d]) => event === 'hands' && d.total === 1));
    assert.deepEqual(calls.filter(c => c.startsWith('page:')), [], 'raise hand never ends or fails the room');
    await room.stop();
    const n = states.length;
    toolkit.emit('command-channel-message', { senderId: String(AMAL.userId), text: 'eh-hand:raise' });
    assert.equal(states.length, n, 'nothing after the room stopped');
    // Without a role: no hands, and the actions do nothing.
    const calls2 = [], toolkit2 = fakeToolkit(calls2), states2 = [];
    const r2 = open(toolkit2, calls2, [], { onHands: state => states2.push(state) });
    r2.win.zmClient = handClient({ users: [HOST, AMAL], self: AMAL.userId });
    await r2.room.ready;
    toolkit2.connect();
    assert.equal(r2.room.hands.raise(), false);
    assert.deepEqual(states2, []);
    await r2.room.stop();
    // The component: the learner's role from the pass; the actions go through the room.
    const component = read('src/components/online/ZoomRoom.jsx');
    assert.match(component, /hands: role === 'host' \? 'teacher' : 'learner',\n\s+onHands: setHands,/);
    // Phone room (UI/UX audit, step 1): the state goes up to the page, which draws the button
    // in its bar; the page's buttons act through the room's handle, never on Zoom.
    assert.match(component, /const handle = \{ announceNewer: \(\) => started\.announceNewer\(\), hands: started\.hands, groups: started\.groups,\n\s+end: \{ available: \(\) => started\.end\.available\(\), ask: \(\) => setEnding\(true\) \} \};/);
    assert.match(component, /useEffect\(\(\) => \{ callbacks\.current\.onHands\?\.\(closing \? null : hands\); \}, \[hands, closing\]\);/);
    const bar = read('src/components/online/RoomFrame.jsx');
    assert.match(bar, /const act = name => \(\.\.\.args\) => link\?\.current\?\.hands\?\.\[name\]\?\.\(\.\.\.args\);/);
    assert.match(bar, /\{inRoom && hands\?\.available && \(\n\s+<div className="min-w-0 max-lg:flex-1 lg:order-last lg:basis-full" data-testid="room-bar-hands">\n\s+<RoomHands state=\{hands\} onRaise=\{act\('raise'\)\} onLower=\{act\('lower'\)\} onLowerOf=\{act\('lowerOf'\)\} onLowerAll=\{act\('lowerAll'\)\} \/>/);
    const panel = read('src/components/online/RoomHands.jsx');
    assert.ok(!/zmClient|getCommandClient|eh-hand:/.test(panel), 'the button and the panel never talk to Zoom');
    assert.match(panel, /<Button type="button" size="lg" variant=\{up \? 'default' : 'outline'\} aria-pressed=\{up\} data-testid="room-hand"\n\s+className=\{`min-h-11 /, 'the learner\'s button is at least 44 px high (a finger on a phone)');
    assert.equal((panel.match(/min-h-11/g) || []).length, 4, 'every control of the button and the panel is 44 px high');
    assert.ok(!/Audio|\.play\(|sound/i.test(panel.replace(/No sound\./, '')), 'no sound');
  }
}

// ---- « Guide de la salle » on the teacher's lesson list (static text) ----
{
  const guide = read('src/app/(admin)/teacher-portal/online/page.jsx');
  const text = guide.slice(guide.indexOf('data-testid="room-guide"'), guide.indexOf('</details>')).replace(/<[^>]+>/g, '');
  // Owner decision of 2026-11-16: teachers are told not to use « Zoom Canvas ».
  assert.match(text, /N’utilisez pas l’outil « Zoom Canvas » du tableau blanc : la salle le bloque et il ne fonctionne pas\./);
  // D4: always a timer, and the teacher visits each group; the duration is typed, in minutes.
  assert.match(text, /Toujours un minuteur\. Dans « Paramètres », cochez « Fermer automatiquement les groupes après » et saisissez vous-même la durée en minutes/);
  assert.match(text, /Passez dans chaque groupe\./);
  // Review N6 and N8 of #195: the field may show seconds after a first opening; a group not renamed reaches the learner as « Subsession 1 ».
  assert.match(text, /Après une première ouverture, le champ peut afficher la durée en secondes : retapez toujours le nombre de minutes avant d’ouvrir\./);
  assert.match(text, /Donnez un nom à chaque groupe avec « Renommer » : l’invitation que reçoit l’apprenant affiche ce nom, sinon elle dit « Subsession 1 »\./);
  // D11: a learner on a phone for whom a group fails stays in the main room.
  assert.match(text, /Si un groupe ne fonctionne pas pour l’un d’eux, laissez-le sans groupe : il reste avec vous dans la salle principale\./);
  assert.match(text, /Ne nommez jamais un apprenant animateur ou co-animateur\./);
  assert.match(text, /« Réessayer » ramène un apprenant dans la salle principale/);
  // Raise hand (PR D): the room's own words, no sound, hidden in a group, back after a reload or a visit.
  assert.match(text, /Mains levées\. Les apprenants ont un bouton « Lever la main » au-dessus de la salle, sur ordinateur comme sur téléphone\./);
  assert.ok(text.includes(`« ${HAND_TEXT.panel('…')} »`) && text.includes(`« ${HAND_TEXT.lowerOne} »`) && text.includes(`« ${HAND_TEXT.lowerAll} »`) && text.includes(`« ${HAND_TEXT.raise} »`), 'the guide quotes the panel and button labels');
  assert.match(text, /sans aucun son/);
  assert.match(text, /Dans un groupe, le bouton n’existe pas : les mains servent dans la salle principale\./);
  assert.match(text, /Une main se baisse toute seule quand l’apprenant quitte le cours, part dans un groupe ou se reconnecte\./);
  // The words of the guide are the words of the room.
  const french = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  for (const key of ['whiteboard.start_tooltip', 'whiteboard.export_and_close', 'subsession.auto_close_after', 'subsession.open_all_rooms', 'subsession.unassigned_participants', 'subsession.assign', 'subsession.join', 'leave.button_leave_subsession',
    'subsession.broadcast', 'subsession.ask_for_help', 'subsession.close_all_rooms', 'subsession.rename_button'])
    assert.ok(text.includes(`« ${french[key]} »`), `the guide quotes the room's own label for ${key}: « ${french[key]} »`);
  // The one English word quoted on purpose is what Zoom shows the learner (N8).
  assert.ok(!/sous-groupe|breakout|subsession/i.test(text.replace('« Subsession 1 »', '')));
}

// 13. [Reliability PR] Plan online-room-reliability.md (ORR-r2), section 1 and 4.
// Manual timers for the pass watcher.
function manualTimers() {
  let next = 1;
  const intervals = new Map(), timeouts = new Map();
  return {
    setInterval(fn) { const id = next++; intervals.set(id, fn); return id; },
    clearInterval(id) { intervals.delete(id); },
    setTimeout(fn) { const id = next++; timeouts.set(id, fn); return id; },
    clearTimeout(id) { timeouts.delete(id); },
    async round() { for (const fn of [...intervals.values()]) fn(); await tick(0); await tick(0); },
    async fire() { const all = [...timeouts.entries()]; timeouts.clear(); for (const [, fn] of all) fn(); await tick(0); await tick(0); },
    get intervals() { return intervals.size; }, get timeouts() { return timeouts.size; },
  };
}
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222',
  C = '33333333-3333-4333-8333-333333333333', D = '44444444-4444-4444-8444-444444444444';
{
  // D15 (2026-11-18): the platform never removes a participant. Zoom refuses a removed
  // connection's browser for the rest of the session (code 3009), so no module of the
  // application names removeUser, and no page asks for a leftover list. #200 review N4:
  // every source file under src, and the bare word (a call through a variable or a
  // bracket counts too); only comments are skipped.
  const files = readdirSync('src', { recursive: true }).filter(name => /\.(m?js|cjs|jsx|tsx?)$/.test(name)).map(name => `src/${name}`);
  assert.ok(files.length > 200 && files.includes('src/lib/online/zoom-room-session.mjs') && files.includes('src/app/(admin)/online/room/[id]/page.jsx'), 'all of src was read');
  for (const file of files) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    assert.ok(!/removeUser/.test(code), `${file} never names removeUser`);
    assert.ok(!code.includes('online_list_room_leftovers') && !/listLeftovers/.test(code), `${file} asks for no leftover list`);
  }
}
{
  // Closed by the host: each of Zoom's three reasons, and none.
  assert.equal(closedKind('kicked by host'), 'removed');
  assert.equal(closedKind('expeled by host'), 'removed');
  assert.equal(closedKind('ended by host'), 'ended');
  for (const other of [undefined, '', 'free meeting ended', 'rejoin_timeout', 'Kicked By Host']) assert.equal(closedKind(other), null);
  for (const [reason, closed] of [['kicked by host', 'removed'], ['expeled by host', 'removed'], ['ended by host', 'ended'], [undefined, null], ['free meeting ended', null]]) {
    const calls = [], logs = [], toolkit = fakeToolkit(calls);
    const seen = [];
    const r = open(toolkit, calls, logs, { onLeft: detail => seen.push(detail) });
    await r.room.ready;
    toolkit.connect(); await tick(0);
    toolkit.emit('connection-change', { state: 'Closed', reason });
    if (!closed) toolkit.close();
    toolkit.close();
    await tick(20);
    assert.deepEqual(seen, [{ closed }], `${reason}: onLeft once with closed=${closed}`);
  }
  // The page's answer.
  const check = answer => async () => answer;
  assert.deepEqual(await closedOutcome('ended', () => { throw new Error('no check for an end'); }), { kind: 'ended' });
  assert.deepEqual(await closedOutcome(null, check(null)), { kind: 'portal' });
  assert.deepEqual(await closedOutcome('removed', check({ ok: true, superseded: false, revoked: false })), { kind: 'removed' });
  assert.deepEqual(await closedOutcome('removed', check({ ok: true, superseded: true, revoked: false })), { kind: 'superseded' });
  assert.deepEqual(await closedOutcome('removed', check({ ok: true, superseded: false, revoked: true })), { kind: 'left', reason: 'pass_invalid' });
  assert.deepEqual(await closedOutcome('removed', check({ ok: false, reason: 'guest_removed', superseded: false, revoked: true })), { kind: 'left', reason: 'guest_removed' });
  assert.deepEqual(await closedOutcome('removed', async () => { throw new Error('network'); }), { kind: 'removed' });
  assert.equal(ROOM_PASS_TEXT.removed, 'L’enseignant vous a retiré du cours.');
  assert.equal(ROOM_PASS_TEXT.ended, 'L’enseignant a terminé le cours pour tous.');
  assert.equal(ROOM_PASS_TEXT.superseded, 'Ce cours est ouvert sur un autre appareil ou dans un autre onglet.');
  assert.equal(ROOM_PASS_TEXT.tookOver('Sara B.'), 'Vous avez pris la place de Sara B. dans ce cours : son autre connexion a été fermée.');
  // #200 review N2: the notice is for a parent only.
  assert.equal(tookOverNotice('parent', 'Sara B.'), ROOM_PASS_TEXT.tookOver('Sara B.'));
  for (const role of ['student', 'teacher', 'admin', 'director', 'receptionist', undefined, null]) assert.equal(tookOverNotice(role, 'Sara B.'), null, `no notice for ${role}`);
}
{
  // The newer-device marker: sent on request, at most once per boardAnswerMs, again once
  // when the command channel connects; received, it calls onNewer.
  const calls = [], logs = [], toolkit = fakeToolkit(calls);
  const sent = [];
  let newer = 0;
  const r = open(toolkit, calls, logs, { boardAnswerMs: 40, onNewer: () => { newer++; } });
  r.win.zmClient = { getCommandClient: () => ({ send: text => { sent.push(text); return Promise.resolve(''); } }), getAllUser: () => [] };
  await r.room.ready;
  toolkit.connect(); await tick(0);
  assert.equal(r.room.announceNewer(), true);
  r.room.announceNewer(); r.room.announceNewer();
  assert.deepEqual(sent.filter(t => t === ROOM_NEWER), [ROOM_NEWER], 'once at once');
  await tick(60);
  assert.deepEqual(sent.filter(t => t === ROOM_NEWER), [ROOM_NEWER, ROOM_NEWER], 'one trailing marker for a burst');
  toolkit.emit('command-channel-status', 'Connected');
  await tick(60);
  assert.equal(sent.filter(t => t === ROOM_NEWER).length, 3, 'once more when the channel connects');
  toolkit.emit('command-channel-status', 'Connected');
  await tick(60);
  assert.equal(sent.filter(t => t === ROOM_NEWER).length, 3, 'only once');
  toolkit.emit('command-channel-message', { text: ROOM_NEWER, senderId: '12' });
  toolkit.emit('command-channel-message', { text: ROOM_NEWER + 'x', senderId: '12' });
  assert.equal(newer, 1, 'the exact marker only');
  await r.room.stop();
  assert.equal(r.room.announceNewer(), false, 'nothing after the room ended');
}
{
  // The console wrapper is restored at teardown, and only if it is still ours.
  const original = function log() {};
  const win = { console: { log: original } };
  assert.equal(dropToolkitJwtLog(win), true);
  assert.equal(dropToolkitJwtLog(win), true);
  assert.equal(restoreToolkitJwtLog(win), false, 'a second room still uses it');
  assert.notEqual(win.console.log, original);
  assert.equal(restoreToolkitJwtLog(win), true);
  assert.equal(win.console.log, original, 'the original is back');
  assert.equal(restoreToolkitJwtLog(win), false, 'nothing to restore twice');
  dropToolkitJwtLog(win);
  const other = function otherLog() {};
  win.console.log = other;
  assert.equal(restoreToolkitJwtLog(win), false);
  assert.equal(win.console.log, other, 'a console.log replaced since is left alone');
  // In the room: on leave (Closed), on an error and on unmount.
  for (const end of ['closed', 'error', 'unmount']) {
    const calls = [], logs = [], toolkit = fakeToolkit(calls);
    const roomWin = fakeWindow();
    const before = function log() {};
    roomWin.console = { log: before };
    const r = open(toolkit, calls, logs, { win: roomWin });
    await r.room.ready;
    assert.notEqual(roomWin.console.log, before, `${end}: wrapped while the room lives`);
    toolkit.connect(); await tick(0);
    if (end === 'closed') { toolkit.close(); await tick(20); }
    else if (end === 'error') { toolkit.emit('connection-change', { state: 'Fail', errorCode: 1, reason: 'x' }); await tick(20); }
    else await r.room.stop();
    await roomSettled();
    assert.equal(roomWin.console.log, before, `${end}: restored at teardown`);
  }
}
{
  // The pass watcher: confirm at join, retried after a failure, acting on the answer.
  const timers = manualTimers();
  const asked = [], outcomes = [], events = [];
  const answers = { online_confirm_pass: [new Error('network'), new Error('503'), { ok: true, superseded: false, revoked: false, superseded_others: 1, took_over_other_account: true }], online_check_pass: [] };
  const rpc = async (name, args) => {
    asked.push([name, args.p_jti]);
    const next = answers[name].shift() ?? { ok: true, superseded: false, revoked: false };
    if (next instanceof Error) throw next;
    return next;
  };
  let clock = 0;
  const watch = createPassWatcher({ pass: A, rpc, timers, now: () => clock, onOutcome: o => outcomes.push(o),
    onTookOver: () => events.push('took over'), onSupersededOthers: () => events.push('newer'), log: (event, detail) => events.push(`${event}:${detail.state}`) });
  await timers.round();
  assert.deepEqual(asked, [['online_check_pass', A]], 'before the join: the check only');
  asked.length = 0;
  watch.joined(); await tick(0); await tick(0);
  assert.deepEqual(asked, [['online_confirm_pass', A]], 'confirmed at once when inside (N7)');
  assert.deepEqual(outcomes, [], 'a failed confirmation keeps the room');
  assert.equal(watch.confirmed, false);
  watch.joined(); await tick(0);
  assert.equal(asked.length, 1, 'a second Connected does not confirm again');
  await timers.round();
  assert.deepEqual(asked.map(([name]) => name), ['online_confirm_pass', 'online_confirm_pass'], 'retried at the next 10-second round');
  assert.equal(watch.confirmed, false);
  await timers.round();
  assert.equal(watch.confirmed, true);
  assert.deepEqual(events.filter(e => !e.includes(':')), ['newer', 'took over'], 'acts on the answer');
  assert.deepEqual(outcomes, []);
  await timers.round();
  assert.equal(asked.at(-1)[0], 'online_check_pass', 'then checks every round');
  // A newer device's marker: one check at once, at most once per gap, one trailing.
  asked.length = 0; clock = 100000;
  watch.checkNow(); await tick(0);
  watch.checkNow(); watch.checkNow();
  assert.equal(asked.length, 1); assert.equal(timers.timeouts, 1);
  await timers.fire();
  assert.equal(asked.length, 2, 'one trailing check');
  // Superseded: the card, once; the watcher stops.
  answers.online_check_pass.push({ ok: true, superseded: true, revoked: false });
  await timers.round();
  assert.deepEqual(outcomes, [{ kind: 'superseded' }]);
  assert.equal(timers.intervals, 0, 'stopped: no automatic retry');
  // An older pass confirming late is told superseded and acts on it.
  const late = [];
  const t2 = manualTimers();
  const w2 = createPassWatcher({ pass: B, rpc: async () => ({ ok: true, superseded: true, revoked: false, superseded_others: 0, took_over_other_account: false }), timers: t2, onOutcome: o => late.push(o) });
  w2.joined(); await tick(0); await tick(0);
  assert.deepEqual(late, [{ kind: 'superseded' }]);
  // Revoked, not qualifying, and a failed check.
  assert.deepEqual(passOutcome({ ok: true, superseded: false, revoked: true }), { kind: 'left', reason: 'pass_invalid' });
  assert.deepEqual(passOutcome({ ok: false, reason: 'lesson_cancelled', superseded: false, revoked: false }), { kind: 'left', reason: 'lesson_cancelled' });
  assert.deepEqual(passOutcome({ ok: true, superseded: false, revoked: false }), { kind: 'stay' });
  assert.deepEqual(passOutcome(null), { kind: 'stay' });
  const t3 = manualTimers(); const kept = [];
  const traced = [];
  const w3 = createPassWatcher({ pass: C, rpc: async () => { throw new Error('offline'); }, timers: t3, onOutcome: o => kept.push(o), log: (event, detail) => traced.push([event, detail]) });
  await t3.round(); await t3.round();
  assert.deepEqual(kept, [], 'a failed check keeps the room');
  assert.deepEqual(traced, [['pass check', { state: 'failed' }], ['pass check', { state: 'failed' }]], 'a failed check is traced, state only');
  w3.stop();
  // #200 review N6: the room page gives the watcher the room's trace, which never names a pass.
  assert.ok(/createPassWatcher\(\{\s*pass, rpc: onlineRpc, log: roomLog,/.test(read('src/app/(admin)/online/room/[id]/page.jsx')), 'the room page passes roomLog');
  assert.ok(events.every(e => !e.includes(A)), 'no pass id in the trace');
  // Provider-neutral: no Zoom word in the watcher.
  const code = read('src/lib/online/room-pass.mjs').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/zoom|userKey|zmClient/i.test(code));
}
{
  // Raise hand, review notes of #199: N2 (no button for a host or manager page), N3
  // (lower-self owed after a drop or a refused send), N5 (no cue for a rebuilt hand).
  const sent = [];
  let me = { userId: 20, displayName: 'Amal B.' }, accept = true, sub = 'initial';
  const users = () => [{ userId: 7, displayName: 'Sara L.', isHost: true }, me, { userId: 21, displayName: 'Nour K.' }];
  const win = { zmClient: { getAllUser: users, getCurrentUserInfo: () => me, getSubsessionClient: () => ({ getUserStatus: () => sub }),
    getCommandClient: () => ({ send: text => { sent.push(text); return accept ? Promise.resolve('') : Promise.reject(new Error('refused')); } }) } };
  const states = [];
  const learner = createHands({ teacher: false, win, onChange: state => states.push(state) });
  learner.connected();
  assert.equal(states.at(-1).available, true);
  // N3: a drop with the hand up, then back: lower-self is sent.
  assert.equal(learner.raise(), true); await tick(0);
  sent.length = 0;
  learner.reconnecting();
  assert.deepEqual(sent, [], 'nothing can be sent while reconnecting');
  learner.connected(); await tick(0);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf], 'owed lower-self sent once back');
  learner.commandReady(); await tick(0);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf], 'paid: not sent again');
  // N3: a refused lower-self is sent again at the next chance.
  learner.raise(); await tick(0);
  sent.length = 0; accept = false;
  learner.lower(); await tick(0);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf]);
  accept = true;
  learner.commandReady(); await tick(0);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf, HAND_SIGNAL.lowerSelf], 'retried after a refusal');
  learner.added(); await tick(0);
  assert.equal(sent.length, 2, 'not after it was taken');
  // Inside a group: owed, not sent there.
  learner.raise(); await tick(0); sent.length = 0;
  learner.reconnecting(); sub = 'in room'; learner.connected(); await tick(0);
  assert.deepEqual(sent, [], 'not inside a group');
  sub = 'initial'; learner.reconnecting(); learner.connected(); await tick(0);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf], 'sent back in the main room');
  // N2: made co-host with the hand up: the hand goes down, lower-self is sent, no button.
  learner.raise(); await tick(0); sent.length = 0;
  me = { ...me, isManager: true };
  learner.updated(); await tick(0);
  assert.equal(states.at(-1).available, false, 'no button for a manager');
  assert.equal(states.at(-1).up, false);
  assert.deepEqual(sent, [HAND_SIGNAL.lowerSelf]);
  assert.equal(learner.raise(), false, 'a manager cannot raise');
  me = { userId: 20, displayName: 'Amal B.' };
  learner.updated();
  assert.equal(states.at(-1).available, true, 'the button comes back');
  // N2 at the join: a page whose participant is the host has no button.
  me = { userId: 7, displayName: 'Sara L.', isHost: true };
  const hostStates = [];
  const hostLearner = createHands({ teacher: false, win, onChange: state => hostStates.push(state) });
  hostLearner.connected();
  assert.equal(hostStates.at(-1).available, false);
  me = { userId: 20, displayName: 'Amal B.' };
  learner.stop(); hostLearner.stop();
  // N5: a hand rebuilt from an answer joins without the cue; a new raise gives it.
  const tStates = [];
  let clock = 1000000;
  const teacherWin = { zmClient: { ...win.zmClient, getCurrentUserInfo: () => ({ userId: 7 }), getCommandClient: () => ({ send: () => Promise.resolve('') }) } };
  const teacherHands = createHands({ teacher: true, win: teacherWin, now: () => clock, onChange: state => tStates.push(state) });
  teacherHands.connected();
  teacherHands.message({ text: `${HAND_SIGNAL.raised}30`, senderId: '20' });
  assert.deepEqual(tStates.at(-1).hands.map(h => h.name), ['Amal B.']);
  assert.equal(tStates.at(-1).cue.count, 0, 'a restored hand gives no cue');
  teacherHands.message({ text: HAND_SIGNAL.raise, senderId: '21' });
  assert.equal(tStates.at(-1).cue.count, 1, 'a new raise gives the cue');
  assert.equal(tStates.at(-1).cue.label, 'Nour K.');
  // A restored hand waiting for its sender keeps no cue.
  teacherHands.message({ text: `${HAND_SIGNAL.raised}5`, senderId: '99' });
  teacherWin.zmClient.getAllUser = () => [...users(), { userId: 99, displayName: 'Rim T.' }];
  teacherHands.added([{ userId: 99 }]);
  assert.deepEqual(tStates.at(-1).hands.map(h => h.name).sort(), ['Amal B.', 'Nour K.', 'Rim T.']);
  assert.equal(tStates.at(-1).cue.count, 1, 'still no cue for a rebuilt hand');
  teacherHands.stop();
}
{
  // The teacher guide, owner decision D15 (2026-11-18): « Retirer » blocks the device for the
  // lesson (Zoom 3009); a double disappears on its own.
  const guide = read('src/app/(admin)/teacher-portal/online/page.jsx');
  const text = guide.slice(guide.indexOf('data-testid="room-guide"'), guide.indexOf('</details>')).replace(/<[^>]+>/g, '');
  assert.ok(text.includes('Si un apprenant apparaît deux fois, ne le retirez pas : l’ancienne connexion disparaît seule en 3 minutes maximum. « Retirer » bloque cet appareil jusqu’à la fin du cours.'));
  // #200 review N3 (the way back after « Retirer ») and N1 (the owner's sentence after a drop).
  assert.ok(text.includes('« Retirer » bloque cet appareil jusqu’à la fin du cours. Un apprenant retiré ne peut revenir que depuis un autre appareil ou un autre navigateur.'));
  assert.ok(text.includes('Après une coupure de votre appareil, pour terminer le cours pour tous, choisissez d’abord « Reprendre le rôle d’animateur ».'));
  assert.equal(JSON.parse(read('src/lib/online/zoom-fr-FR.json'))['leave.button_reclaim_host'], 'Reprendre le rôle d’animateur', 'the guide names the room\'s own label');
  assert.ok(!/n’est pas une exclusion|peut revenir avec « Rejoindre »/.test(text), 'the « not a ban » sentence is gone');
}

// 14. Phone room (UI/UX audit of 2026-11-29, step 1: P0-1, P0-2, the hint part of P1-1,
// the notice of P0-5).
{
  // The session tells the page whether the participant's audio is joined: read from the
  // SDK at each Connected, followed by current-audio-change; a mute is not a leave; a move
  // into a group or back is not reported and the state is read again once connected.
  const calls = [], logs = [], toolkit = fakeToolkit(calls), audio = [], shares = [];
  const { room, win } = open(toolkit, calls, logs, { onAudio: joined => audio.push(joined), onShare: share => shares.push(share.active) });
  let me = { userId: 5, audio: '' };
  win.zmClient = { getCurrentUserInfo: () => me, getAllUser: () => [me] };
  await room.ready;
  assert.deepEqual(audio, [], 'nothing before the participant is in the session (the pre-join screen)');
  toolkit.connect();
  assert.deepEqual(audio, [false], 'in the session without sound');
  toolkit.emit('current-audio-change', { action: 'join', type: 'computer' });
  toolkit.emit('current-audio-change', { action: 'muted', source: 'active' });
  toolkit.emit('current-audio-change', { action: 'unmuted', source: 'active' });
  assert.deepEqual(audio, [false, true], 'joined; a mute or an unmute changes nothing');
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
  toolkit.emit('current-audio-change', { action: 'leave' });
  assert.deepEqual(audio, [false, true], 'a move into a group is not reported');
  me = { userId: 9, audio: 'computer' };
  toolkit.emit('connection-change', { state: 'Connected' });
  assert.deepEqual(audio, [false, true], 'read again once connected: still joined');
  toolkit.emit('current-audio-change', { action: 'leave' });
  assert.deepEqual(audio, [false, true, false], '« Quitter l’audio » brings the hint back');
  assert.ok(logs.some(([event, d]) => event === 'audio' && d.joined === 'no') && logs.some(([event, d]) => event === 'audio' && d.joined === 'yes'));
  // Somebody else's share: started and stopped; the participant's own share is not reported.
  toolkit.emit('active-share-change', { state: 'Active', userId: 9 });
  assert.deepEqual(shares, [], 'its own share');
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  toolkit.emit('active-share-change', { state: 'Inactive', userId: 7 });
  assert.deepEqual(shares, [true, false], 'started once, then stopped');
  // #242 review, note 2: a move (Reconnecting) ends the share as far as the page knows, so
  // the share Zoom reports after the move gives its notice again; a close does too.
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
  me = { userId: 11, audio: '' };
  toolkit.emit('connection-change', { state: 'Connected' });
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  assert.deepEqual(shares, [true, false, true, false, true], 'the same share after a move is reported again');
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'network' });
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  assert.deepEqual(shares, [true, false, true, false, true, false, true], 'a network reconnection forgets it too');
  toolkit.emit('connection-change', { state: 'Connected' });
  toolkit.emit('active-share-change', { state: 'Inactive', userId: 7 });
  assert.deepEqual(shares.slice(-1), [false]);
  assert.ok(!calls.some(c => /send|startAudio|muteAudio/.test(c)), 'nothing is sent to Zoom');
  await room.stop();
  toolkit.emit('current-audio-change', { action: 'join' });
  toolkit.emit('active-share-change', { state: 'Active', userId: 7 });
  assert.deepEqual([audio.length, shares.length], [3, 8], 'nothing after the room stopped');
  // The real SDK may not have filled `audio` in at the first Connected (seen with the
  // real toolkit, 2026-11-29): nobody has joined audio before the question, so « no audio »;
  // `user-updated` then reads the SDK's own state again.
  const calls2 = [], toolkit2 = fakeToolkit(calls2), audio2 = [];
  const r2 = open(toolkit2, calls2, [], { onAudio: joined => audio2.push(joined) });
  let me2 = { userId: 3 };
  r2.win.zmClient = { getCurrentUserInfo: () => me2, getAllUser: () => [me2] };
  await r2.room.ready;
  toolkit2.connect();
  assert.deepEqual(audio2, [false], 'unknown at the first Connected: no audio');
  me2 = { userId: 3, audio: 'computer' };
  toolkit2.emit('user-updated', [{ userId: 3, audio: 'computer' }]);
  assert.deepEqual(audio2, [false, true], 'user-updated reads the joined audio');
  await r2.room.stop();

  // The texts and rules (room-notice.mjs).
  assert.equal(AUDIO_HINT_TEXT, 'Pas de son ? Touchez le casque en bas à gauche.');
  assert.equal(ROTATE_TEXT, 'Tournez votre téléphone pour voir en grand.');
  assert.equal(NOTICE_MS, 8000);
  assert.equal(PORTRAIT_PHONE, '(orientation: portrait) and (max-width: 639.98px)');
  assert.deepEqual([showAudioHint(null), showAudioHint(true), showAudioHint(false)], [false, false, true], 'the hint only while in the session with the sound off');
  assert.equal(noticeFor('share', { portrait: false }), null, 'a share on a computer or a phone in landscape: nothing');
  assert.deepEqual(noticeFor('share', { portrait: true, readOnly: true }), { about: 'share', rotate: true, readOnly: false });
  assert.deepEqual(noticeFor('board', { portrait: true, readOnly: true }), { about: 'board', rotate: true, readOnly: true }, 'one line for both');
  assert.deepEqual(noticeFor('board', { portrait: false, readOnly: true }), { about: 'board', rotate: false, readOnly: true }, 'the read-only line in landscape or on a tablet');
  // Round 4 (P0 item 2): a board on a device with the canvas (a computer) now says how to write,
  // except to its presenter; before round 4 this case said nothing.
  assert.deepEqual(noticeFor('board', { portrait: false, readOnly: false }), { about: 'board', rotate: false, readOnly: false, pen: true });
  assert.equal(noticeFor('board', { portrait: false, readOnly: false, presenting: true }), null, 'the teacher who presents gets no pen hint');
  assert.equal(noticeFor('share', { portrait: false, readOnly: false }), null, 'never for a share');
  assert.equal(portraitPhone({ matchMedia: query => ({ matches: query === PORTRAIT_PHONE }) }), true);
  assert.equal(portraitPhone({ matchMedia: () => { throw new Error('no'); } }), false);
  assert.equal(portraitPhone({}), false);

  // The audio question in French (P1-1): « Activer le son », « Plus tard ».
  const french = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  assert.equal(french['notification.enable_audio_title'], 'Activer le son');
  assert.equal(french['notification.enable_audio_content'], 'Pour entendre l’enseignant, activez le son.');
  assert.equal(french['notification.enable_audio_button'], 'Activer le son');
  assert.equal(french['notification.not_now'], 'Plus tard');
  // « notification.not_now » is used by the audio question only (both of its variants).
  const bundle = readFileSync(TOOLKIT_BUNDLE, 'utf8');
  assert.equal((bundle.match(/\w\("notification\.not_now"\)/g) || []).length, 2);
  assert.equal((bundle.match(/id: "uikit-join-audio-consent-not-now",\s*children: \w\("notification\.not_now"\)/g) || []).length, 2);
  // The SDK events the room follows are in the bundle.
  for (const event of ['"current-audio-change"', '"active-share-change"']) assert.ok(bundle.includes(event), event);

  // The component: the hint and the notice belong to the room; the notice lets taps through
  // and stays in the safe area on a phone.
  const component = read('src/components/online/ZoomRoom.jsx');
  assert.match(component, /onShare: event => \{ share\.current = event\.active === true; setSharing\(share\.current \|\| boardOpen\.current\); tell\('share', share\.current\); \},\n\s+onAudio: setAudio,/);
  assert.match(component, /const next = noticeFor\(about, \{ readOnly, presenting, portrait: portraitPhone\(window\) \}\);/);
  assert.ok(component.includes("if (about === 'share' && boardOpen.current) return;"), 'the whiteboard (also a share for Zoom) keeps its own notice');
  assert.ok(component.includes('window.matchMedia(PORTRAIT_PHONE)') && component.includes('current?.readOnly ? { ...current, rotate: false } : null'), 'turning the phone takes the « turn » part away');
  assert.match(component, /const timer = setTimeout\(\(\) => setNotice\(null\), NOTICE_MS\);/);
  assert.match(component, /if \(!active\) \{ setNotice\(current => \(current\?\.about === about \? null : current\)\); return; \}/, 'it goes when what it is about stops');
  for (const piece of ['pointer-events-none', 'max-lg:fixed', 'max-lg:left-[max(0.5rem,env(safe-area-inset-left))]', 'max-lg:right-[max(0.5rem,env(safe-area-inset-right))]', 'max-lg:top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem)]'])
    assert.ok(component.includes(piece), `notice: ${piece}`);
  // Landscape pre-join (P0-2): two columns in a screen no taller than 32rem; every rule !important.
  const styleSource = component.slice(component.indexOf('const SCREEN = '), component.indexOf('const loadToolkit'));
  const style = new Function(`${styleSource.replace(/export const/g, 'const')}; return ROOM_STYLE;`)();
  const landscape = style.slice(style.indexOf('@media (orientation: landscape) and (max-height: 32rem) {'), style.indexOf('\n}\n', style.indexOf('@media (orientation: landscape)')));
  for (const rule of ['[data-testid="zoom-room"] div:has(> #uikit-preview-title) { display: grid !important; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > * { grid-column: 2 !important;',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(video-player-container) { grid-column: 1 !important; grid-row: 1 / -1 !important;',
    '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(#uikit-preview-join-button) { grid-row: 5 !important;'])
    assert.ok(landscape.includes(rule), `landscape pre-join: ${rule}`);

  // Immersive mode: the frame marks <body>, globals.css hides the app's top bar and its
  // space below lg through hooks; neither the sidebar nor the admin layout knows the room.
  const frame = read('src/components/online/RoomFrame.jsx');
  assert.match(frame, /const mark = inRoom \? IMMERSIVE : CARD;\n\s+document\.body\.dataset\.room = mark;\n\s+return \(\) => \{ if \(document\.body\.dataset\.room === mark\) delete document\.body\.dataset\.room; \};/);
  assert.match(frame, /export const IMMERSIVE = 'immersive';\nexport const CARD = 'card';/);
  assert.match(frame, /export function RoomFrame\(\{ inRoom, children \}\) \{\n\s+useImmersiveRoom\(inRoom\);/);
  const css = read('src/app/globals.css');
  assert.ok(css.includes(`@media not all and (min-width: 1024px) {
  body[data-room='immersive'] [data-shell='top-bar'] { display: none; }
  body[data-room='immersive'] [data-shell='top-bar-space'] { padding-top: 0; }
}`), 'globals.css: the immersive rules, below lg only');
  // The room route's other states (#242 review, note 1): the top bar and its space grow by
  // the top inset, the cards keep their sides and bottom in the safe area; 0 insets give
  // the boxes they had (3.5rem, px-4, p-3 / sm:p-6).
  assert.ok(css.includes(`@media not all and (min-width: 1024px) {
  body[data-room='card'] [data-shell='top-bar'] { height: calc(3.5rem + env(safe-area-inset-top)); padding-top: env(safe-area-inset-top); padding-left: max(1rem, env(safe-area-inset-left)); padding-right: max(1rem, env(safe-area-inset-right)); }
  body[data-room='card'] [data-shell='top-bar-space'] { padding-top: calc(3.5rem + env(safe-area-inset-top)); }
}`), 'globals.css: the card states\' top bar in the safe area, below lg only');
  const elsewhere = frame.slice(frame.indexOf('const CARD_SAFE'), frame.indexOf('// Before the first paint'));
  for (const piece of ['pt-3 ', 'sm:pt-6 ', 'min-h-[calc(100vh-3.5rem-env(safe-area-inset-top))]'])
    assert.ok(elsewhere.includes(piece), `card states: ${piece}`);
  for (const side of ['right', 'bottom', 'left'])
    for (const [prefix, size] of [['', '0.75rem'], ['sm:', '1.5rem']])
      assert.ok(elsewhere.includes(`${prefix}p${side[0]}-[max(${size},env(safe-area-inset-${side}))]`), `the card states keep their ${side} edge in the safe area (${prefix || 'base'})`);
  assert.ok(!/ p-3 | sm:p-6 /.test(elsewhere), 'no plain padding left on the card states');
  const sidebar = read('src/components/layout/Sidebar.jsx'), admin = read('src/app/(admin)/layout.jsx');
  assert.equal((sidebar.match(/data-shell="top-bar"/g) || []).length, 1);
  assert.equal((admin.match(/data-shell="top-bar-space"/g) || []).length, 1);
  assert.ok(!/online|room|usePathname\(\)[^\n]*room/i.test(admin), 'the admin layout has no route check');
  assert.ok(!/\/online\/room|data-room|immersive/.test(sidebar), 'the sidebar has no route check');
  // viewport-fit=cover on the room route only; the root layout keeps Next.js's default viewport.
  const roomLayout = read('src/app/(admin)/online/room/[id]/layout.jsx');
  assert.match(roomLayout, /export const viewport = \{ width: 'device-width', initialScale: 1, viewportFit: 'cover' \};/);
  assert.ok(!/use client/.test(roomLayout), 'a server layout (viewport is a server export)');
  assert.ok(!/viewport/.test(read('src/app/layout.jsx')), 'the root layout is unchanged');
  // The bar: « Quitter » on the right, 44 px; the title on a computer only.
  assert.match(frame, /<h1 className=\{inRoom \? 'text-lg font-bold sm:text-xl max-lg:hidden' : 'text-lg font-bold sm:text-xl'\}>Cours en ligne<\/h1>/);
  assert.match(read('src/components/online/RoomLeaveLink.jsx'), /className=\{inRoom \? 'ml-auto max-lg:h-11 max-lg:px-4 max-lg:text-sm' : undefined\}/);
}


// 15. Pre-join and leaving on a phone, cards and wording (UI/UX audit of 2026-11-29, step 2:
// P0-3, P0-4, P1-11, P2-8, P2-9, P2-11).
{
  // Group state from the SDK client: in a group only with the user status 'in room' while
  // the groups are open or closing; a return is offered when Zoom would take it.
  const client = ({ status = 2, user = 'in room', allow = true, me = {} } = {}) => ({ zmClient: {
    getCurrentUserInfo: () => me,
    getSubsessionClient: () => ({ getUserStatus: () => user, getSubsessionStatus: () => status, getSubsessionOptions: () => ({ isBackToMainSessionEnabled: allow }) }) } });
  assert.deepEqual(GROUP_STATUS, { inProgress: 2, closing: 3 });
  assert.deepEqual(GROUP_EVENTS, ['subsession-state-change', 'subsession-user-update']);
  assert.equal(GROUP_TEXT.back, 'Revenir à la salle principale');
  assert.equal(GROUP_TEXT.back, JSON.parse(read('src/lib/online/zoom-fr-FR.json'))['subsession.go_back_main_session'], 'the toolkit\'s own French words for the return');
  assert.deepEqual(groupState(client()), { inGroup: true, canReturn: true });
  assert.deepEqual(groupState(client({ allow: false })), { inGroup: true, canReturn: false }, 'return not allowed by the teacher: no button');
  assert.deepEqual(groupState(client({ allow: false, status: 3 })), { inGroup: true, canReturn: true }, 'the groups are closing: Zoom takes a return');
  assert.deepEqual(groupState(client({ allow: false, me: { isHost: true } })), { inGroup: true, canReturn: true }, 'the host may always return');
  assert.deepEqual(groupState(client({ allow: false, me: { isManager: true } })), { inGroup: true, canReturn: true }, 'so may a manager');
  for (const other of [client({ user: 'invited' }), client({ user: 'main session' }), client({ user: 'joining' }), client({ status: 1 }), client({ status: 4 }), {}, null, { zmClient: { getSubsessionClient: () => { throw new Error('gone'); } } }])
    assert.deepEqual(groupState(other), { inGroup: false, canReturn: false });
  let left = 0;
  assert.deepEqual(await leaveGroup({ zmClient: { getSubsessionClient: () => ({ leaveSubsession: async () => { left++; return ''; } }) } }), { ok: true });
  assert.equal(left, 1);
  assert.deepEqual(await leaveGroup({ zmClient: { getSubsessionClient: () => ({ leaveSubsession: () => Promise.reject({ errorCode: 7505 }) }) } }), { ok: false, code: 7505 });
  assert.deepEqual(await leaveGroup({ zmClient: { getSubsessionClient: () => ({ leaveSubsession: () => { throw new Error('x'); } }) } }), { ok: false, code: 'error' });
  assert.deepEqual(await leaveGroup({}), { ok: false, code: 'unavailable' });
  const groupsSource = read('src/lib/online/zoom-groups.mjs');
  assert.ok(!/removeUser|moveBackToMainSession|moveUserToSubsession|assignUserToSubsession|joinSubsession\(/.test(groupsSource.replace(/^\s*\/\/.*$/gm, '')), 'the return is the participant\'s own leaveSubsession(), nothing else');
}
{
  // The session: the group state goes to the page (`onGroup`) once per change; a move or
  // a close says « not in a group »; `groups.back()` asks Zoom once, waits, and offers the
  // button again after a refusal.
  const calls = [], logs = [], toolkit = fakeToolkit(calls), seen = [];
  const { room, win } = open(toolkit, calls, logs, { onGroup: state => seen.push(state) });
  let status = 1, user = 'initial', allow = true, refuse = false, leaves = 0;
  win.zmClient = { getCurrentUserInfo: () => ({ userId: 5 }), getAllUser: () => [],
    getSubsessionClient: () => ({ getUserStatus: () => user, getSubsessionStatus: () => status, getSubsessionOptions: () => ({ isBackToMainSessionEnabled: allow }),
      leaveSubsession: () => { leaves++; return refuse ? Promise.reject({ errorCode: 7505 }) : Promise.resolve(''); } }) };
  await room.ready;
  for (const event of GROUP_EVENTS) assert.ok(calls.includes(`on:${event}#1`), `listens to ${event}`);
  assert.equal(room.groups.back(), false, 'nothing to do before the participant is in');
  toolkit.connect();
  assert.deepEqual(seen, [], 'in the main room: nothing changes');
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
  status = 2; user = 'in room';
  toolkit.emit('connection-change', { state: 'Connected' });
  assert.deepEqual(seen.at(-1), { inGroup: true, canReturn: true, pending: false });
  allow = false;
  toolkit.emit('subsession-state-change', { status: 2 });
  assert.deepEqual(seen.at(-1), { inGroup: true, canReturn: false, pending: false }, 'read again on Zoom\'s group event');
  assert.equal(room.groups.back(), false, 'no return when Zoom would refuse it');
  assert.equal(leaves, 0);
  status = 3;
  toolkit.emit('subsession-user-update', {});
  assert.deepEqual(seen.at(-1), { inGroup: true, canReturn: true, pending: false }, 'closing: the return is offered');
  refuse = true;
  assert.equal(room.groups.back(), true);
  assert.deepEqual(seen.at(-1), { inGroup: true, canReturn: true, pending: true }, 'pending while Zoom answers');
  assert.equal(room.groups.back(), false, 'one request at a time');
  await tick(5);
  assert.equal(leaves, 1);
  assert.deepEqual(seen.at(-1), { inGroup: true, canReturn: true, pending: false }, 'a refusal puts the button back');
  assert.ok(logs.some(([event, d]) => event === 'group return' && d.state === 'refused' && d.code === 7505));
  refuse = false;
  assert.equal(room.groups.back(), true);
  await tick(5);
  assert.equal(leaves, 2);
  assert.equal(seen.at(-1).pending, true, 'accepted: pending until Zoom moves the participant');
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'back to main session' });
  assert.deepEqual(seen.at(-1), { inGroup: false, canReturn: false, pending: false }, 'the move: not in a group any more');
  status = 2; user = 'main session';
  toolkit.emit('connection-change', { state: 'Connected' });
  assert.deepEqual(seen.at(-1), { inGroup: false, canReturn: false, pending: false });
  assert.ok(logs.filter(([event]) => event === 'group').every(([, d]) => Object.keys(d).every(key => ['in', 'back', 'pending'].includes(key))), 'the trace says states only');
  // A close (the lesson ends inside a group) says « not in a group » too.
  user = 'in room';
  toolkit.emit('connection-change', { state: 'Reconnecting' });
  toolkit.emit('connection-change', { state: 'Connected' });
  assert.equal(seen.at(-1).inGroup, true);
  toolkit.emit('connection-change', { state: 'Closed', reason: 'ended by host' });
  assert.equal(seen.at(-1).inGroup, false);
  await room.stop();
  const ZoomRoomSource = read('src/components/online/ZoomRoom.jsx');
  assert.match(ZoomRoomSource, /onGroup: setGroup,/);
  assert.match(ZoomRoomSource, /useEffect\(\(\) => \{ callbacks\.current\.onGroup\?\.\(closing \? null : group\); \}, \[group, closing\]\);/);
}
{
  // The page's bar: « Revenir à la salle principale » below `lg` only, inside a group,
  // when the return is offered; disabled while it is pending; « Quitter » stays. The top
  // « Quitter le cours » is not drawn while a card is shown.
  const frame = read('src/components/online/RoomFrame.jsx');
  assert.match(frame, /const canGoBack = inRoom && group\?\.inGroup === true && group\.canReturn === true;/);
  assert.match(frame, /\{canGoBack && \(\n\s+<Button type="button" variant="outline" className="h-auto min-h-11 min-w-0 whitespace-normal px-3 py-1 text-left leading-tight max-lg:flex-1 lg:hidden"\n\s+disabled=\{group\.pending === true\} onClick=\{\(\) => link\?\.current\?\.groups\?\.back\?\.\(\)\} data-testid="room-group-back">/);
  assert.match(frame, /<span>\{GROUP_TEXT\.back\}<\/span>/);
  assert.match(frame, /\{!card && <RoomLeaveLink href=\{back\} inRoom=\{inRoom\} link=\{link\} \/>\}/);
  const page = read('src/app/(admin)/online/room/[id]/page.jsx');
  assert.match(page, /onHands=\{setHands\} onGroup=\{setGroup\} link=\{roomLink\} \/>/);
  // The scoped style: every phone rule is inside that media query (a computer's room and
  // pre-join are unchanged). Step 3 (item 9): the toolkit's red header button is hidden at
  // every width, because its header exists only in the toolkit's mobile layout (a phone, or
  // a tablet at 1024 px and wider); a computer never has it.
  const component = read('src/components/online/ZoomRoom.jsx');
  const styleSource = component.slice(component.indexOf('const SCREEN = '), component.indexOf('const loadToolkit'));
  const style = new Function(`${styleSource.replace(/export const/g, 'const')}; return ROOM_STYLE;`)();
  const phone = style.slice(style.indexOf('@media (max-width: 1023.98px) {'), style.indexOf('@media (orientation: landscape)'));
  assert.ok(phone.startsWith('@media (max-width: 1023.98px) {') && phone.trim().endsWith('}'), 'one block for phones');
  assert.ok(!phone.includes('bg-red-500'), 'no longer only on phones');
  assert.ok(style.split('\n').includes('[data-testid="zoom-room"] .uikit-mobile-header button.bg-red-500 { display: none !important; }'), 'the toolkit\'s mobile-layout leave button is hidden at every width (top level, no media query)');
  const outside = style.replace(phone, '');
  assert.ok(!/bg-red-500|uikit-preview-speaker-select|uikit-preview-mic-button/.test(outside.slice(0, outside.indexOf('@media (orientation: landscape)'))), 'no phone rule outside the phone block');
  const devices = '[data-testid="zoom-room"] div:has(> #uikit-preview-title) > div:has(#uikit-preview-speaker-select)';
  for (const rule of [`${devices} { flex-direction: column !important; gap: 0.5rem !important; margin-bottom: 1rem !important; background-color: transparent !important; }`,
    `${devices} > div { width: 100% !important; padding: 0 !important; }`,
    `${devices} select { height: 2.75rem !important; min-height: 2.75rem !important; padding-left: 7rem !important; padding-right: 2.25rem !important; font-size: 1rem !important; }`,
    `${devices} div.relative:has(> #uikit-preview-speaker-select)::before { content: "Haut-parleur"; }`,
    `${devices} div.relative:has(> #uikit-preview-mic-select)::before { content: "Micro"; }`,
    `${devices} div.relative:has(> #uikit-preview-camera-select)::before { content: "Caméra"; }`,
    '[data-testid="zoom-room"] #uikit-preview-mic-button::after { content: "Son" !important; font-size: 0.6875rem !important; line-height: 1 !important; font-weight: 600 !important; }',
    '[data-testid="zoom-room"] #uikit-preview-camera-button::after { content: "Caméra" !important; font-size: 0.6875rem !important; line-height: 1 !important; font-weight: 600 !important; }'])
    assert.ok(phone.includes(rule), `phone rule: ${rule}`);
  assert.match(phone, /#uikit-preview-mic-button, \[data-testid="zoom-room"\] #uikit-preview-camera-button \{[^}]*min-width: 3\.5rem !important; min-height: 2\.75rem !important;/, 'the preview buttons are at least 44 px high');
  const landscape = style.slice(style.indexOf('@media (orientation: landscape) and (max-height: 32rem) {'));
  assert.ok(landscape.includes(`${devices} button { display: none !important; }`), 'landscape: the test buttons give way');
  assert.ok(landscape.includes(`${devices} { gap: 0.25rem !important; margin-bottom: 0.25rem !important; }`));
  assert.ok(landscape.includes('[data-testid="zoom-room"] div:has(> #uikit-preview-title) > #uikit-preview-title { display: none !important; }'), 'landscape: the card\'s title gives way to the three 44 px rows');
  assert.ok(style.includes(`@media (max-width: 1023.98px) and (orientation: portrait) and (max-height: 47.5rem) {\n${devices} button { display: none !important; }\n}`), 'a short portrait phone: the test buttons give way, nothing else');
  const veryShort = style.slice(style.indexOf('@media (max-width: 1023.98px) and (orientation: portrait) and (max-height: 37.5rem) {'), style.indexOf('@media (orientation: landscape)'));
  assert.ok(veryShort.startsWith('@media') && veryShort.trim().endsWith('}'), 'one block for portrait screens under 37.5rem (review of #244, B1)');
  assert.ok(veryShort.includes('[data-testid="zoom-room"] #uikit-preview-mic-button::after, [data-testid="zoom-room"] #uikit-preview-camera-button::after { content: none !important; }'), 'under 37.5rem: no caption');
  assert.match(veryShort, /#uikit-preview-camera-button \{ min-width: 2\.75rem !important; padding: 0\.25rem !important; \}/, 'under 37.5rem: the buttons stay 44 px wide (and 44 px high from the phone block)');
  assert.ok(!/select \{|::before|bg-red-500|display: none/.test(veryShort), 'under 37.5rem: spacing and the two buttons only; the rows and their names are untouched');
  assert.equal(phone.indexOf('@media'), 0); assert.ok(style.indexOf('@media (max-width: 1023.98px)') < style.indexOf('@media (orientation: landscape)'), 'the landscape rules come last and win');
  // The labels are the French resource file's own words.
  const fr = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  assert.deepEqual([fr['preview.speaker_label'], fr['preview.mic_label'], fr['preview.camera_label']], ['Haut-parleur', 'Micro', 'Caméra']);
}
{
  // Three toolkit texts our French file cannot reach: the facts are in the bundle check
  // (check-zoom-toolkit-facts.mjs); here, the words.
  const fr = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  assert.equal(DEFAULT_DEVICE_LABEL, 'Same as System');
  assert.equal(fr['footer.same_as_system'], 'Identique au système');
  assert.equal(fr['common.close'], 'Fermer'); assert.equal(fr['common.cancel'], 'Annuler');
  assert.equal(fr['subsession.join_room'], 'Rejoindre le groupe', 'the invitation keeps its title');
  assert.equal(HELP_REQUEST_TITLE, 'Demande d’aide');
  assert.ok(fr['whiteboard.stop_screen_share_confirm'].length > 20);
  assert.equal(frenchToolkitTexts(null, fr), 0, 'no page: nothing');
  // A small DOM with only what the watcher uses (review of #244, item 2): the stop-share dialog's own
  // « Fermer » becomes « Annuler »; a « Fermer » next to it but outside its box, and one under the
  // same message without the dialog's box, stay as they are; nothing is written unchanged.
  {
    class Text { constructor(value) { this.nodeType = 3; this.parentElement = null; let v = value; Object.defineProperty(this, 'nodeValue', { get: () => v, set: next => { this.writes = (this.writes || 0) + 1; v = next; } }); } get textContent() { return this.nodeValue; } }
    class El {
      constructor(tag, attrs = {}, kids = []) { this.nodeType = 1; this.tagName = tag.toUpperCase(); this.id = attrs.id || ''; this.classes = (attrs.class || '').split(/\s+/).filter(Boolean); this.parentElement = null; this.ownerDocument = DOC; this.childNodes = kids.map(k => typeof k === 'string' ? new Text(k) : k); for (const k of this.childNodes) k.parentElement = this; }
      get textContent() { return this.childNodes.map(k => k.textContent).join(''); }
      matches(selector) { return selector.split(',').some(one => { const m = one.trim().match(/^([a-z0-9]*)(?:#([\w-]+))?(?:\.([\w-]+))?$/i); return !!m && (!m[1] || m[1].toUpperCase() === this.tagName) && (!m[2] || m[2] === this.id) && (!m[3] || this.classes.includes(m[3])); }); }
      *walk() { for (const k of this.childNodes) { if (k.nodeType === 1) { yield k; yield* k.walk(); } } }
      querySelectorAll(selector) { return [...this.walk()].filter(e => e.matches(selector)); }
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
      closest(selector) { for (let e = this; e; e = e.parentElement) if (e.matches(selector)) return e; return null; }
    }
    const DOC = { createTreeWalker: root => { const texts = []; const go = e => { for (const k of e.childNodes) { if (k.nodeType === 3) texts.push(k); else go(k); } }; go(root); let i = 0; return { nextNode: () => texts[i++] || null }; } };
    const question = fr['whiteboard.stop_screen_share_confirm'];
    const inside = new El('button', {}, ['Fermer']), nextTo = new El('button', {}, ['Fermer']), unboxed = new El('button', {}, ['Fermer']);
    const body = new El('body', {}, [
      new El('div', { class: 'fixed inset-0' }, [new El('div', { class: 'rounded-2xl shadow-2xl' }, [new El('h2', {}, ['Arrêter le partage d’écran ?']), new El('div', {}, [new El('p', {}, [question])]), new El('div', {}, [inside, new El('button', {}, ['OK'])])]), nextTo]),
      new El('div', {}, [new El('div', {}, [new El('p', {}, [question])]), unboxed]),
      new El('select', { id: 'uikit-preview-mic-select' }, [new El('option', {}, ['Same as System']), new El('option', {}, ['Micro USB'])]),
      new El('div', { id: 'uikit-subsession-ask-for-help-confirm', class: 'rounded-2xl' }, [new El('h2', {}, ['Rejoindre le groupe']), new El('button', {}, ['Fermer'])]),
    ]);
    assert.equal(frenchToolkitTexts(body, fr), 3, 'three texts change');
    assert.equal(inside.textContent, 'Annuler', 'the dialog\'s own button');
    assert.equal(nextTo.textContent, 'Fermer', 'a « Fermer » next to the dialog, outside its box, is untouched');
    assert.equal(unboxed.textContent, 'Fermer', 'the same message without the dialog\'s box: untouched (no grandparent fallback)');
    assert.equal(body.querySelector('option').textContent, 'Identique au système');
    assert.equal(body.querySelector('div#uikit-subsession-ask-for-help-confirm').querySelector('h2').textContent, HELP_REQUEST_TITLE);
    assert.equal(body.querySelector('div#uikit-subsession-ask-for-help-confirm').querySelector('button').textContent, 'Fermer', 'the help window keeps its own « Fermer »');
    const writes = () => [...body.walk()].flatMap(e => e.childNodes).reduce((n, k) => n + (k.writes || 0), 0);
    const before = writes();
    assert.equal(frenchToolkitTexts(body, fr), 0, 'a second pass changes nothing');
    assert.equal(writes(), before, 'and writes nothing');
    const same = new El('body', {}, [new El('div', { class: 'rounded-2xl' }, [new El('p', {}, [question]), new El('button', {}, ['Fermer'])])]);
    assert.equal(frenchToolkitTexts(same, { ...fr, 'common.cancel': 'Fermer' }), 0, 'from === to: nothing is written');
    assert.equal(same.querySelector('button').childNodes[0].writes || 0, 0);
  }
  assert.equal(typeof watchToolkitTexts({}, fr), 'function', 'no document: a no-op stop');
  const session = read('src/lib/online/zoom-room-session.mjs');
  assert.match(session, /s\.stopTexts = watchToolkitTexts\(win, resources\);/);
  assert.match(session, /if \(s\.stopTexts\) \{ s\.stopTexts\(\); s\.stopTexts = null; \}/, 'stopped with the room');
}
{
  // Cards (P1-11).
  const { ROOM_CARD_TEXT, showsCard, cardMessage, retryWaitMs } = cards;
  assert.equal(ROOM_CARD_TEXT.cancelled, 'Ce cours est annulé. Vous allez revenir à vos cours.');
  assert.equal(ROOM_CARD_TEXT.backToLessons, 'Revenir à mes cours');
  assert.equal(ROOM_CARD_TEXT.opening, 'Ouverture de la salle…');
  assert.equal(ROOM_CARD_TEXT.loading, 'Chargement de la salle…');
  for (const phase of ['checking', 'joining', 'in_room']) assert.equal(showsCard(phase), false, phase);
  for (const phase of ['other_tab', 'displaced', 'superseded', 'removed', 'ended', 'refused', 'left']) assert.equal(showsCard(phase), true, phase);
  assert.equal(showsCard('checking', false), true, 'a wrong link is a card');
  assert.equal(cardMessage({ phase: 'left', reason: 'lesson_cancelled', message: 'Ce cours est annulé.' }), 'Ce cours est annulé. Vous allez revenir à vos cours.', 'the learner did not leave');
  assert.equal(cardMessage({ phase: 'left', reason: 'course_closed', message: 'Ce cours en ligne est clôturé.' }), 'Vous avez quitté la salle. Ce cours en ligne est clôturé.', 'other automatic leaves as before');
  assert.equal(cardMessage({ phase: 'refused', reason: 'not_eligible', message: 'Vous n’êtes pas inscrit à ce cours.' }), 'Vous n’êtes pas inscrit à ce cours. Contactez l’accueil.');
  assert.equal(cardMessage({ phase: 'refused', reason: 'window_closed', message: 'La salle n’est pas ouverte à cette heure.' }), 'La salle n’est pas ouverte à cette heure.');
  assert.equal(cardMessage({ phase: 'refused', reason: 'provider_error', message: 'x' }), 'x');
  const now = Date.parse('2026-11-30T18:00:00Z');
  assert.equal(retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T18:52:00Z' }, now), 52 * 60000, 'disabled until the opening time');
  assert.equal(retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T17:00:00Z' }, now), 0, 'a time already past: pressable');
  assert.equal(retryWaitMs({ reason: 'window_closed', opensAt: null }, now), 0);
  assert.equal(retryWaitMs({ reason: 'provider_error', opensAt: '2026-11-30T18:52:00Z' }, now), 0);
  assert.equal(retryWaitMs({ reason: 'window_closed', opensAt: 'nonsense' }, now), 0);
  const page = read('src/app/(admin)/online/room/[id]/page.jsx');
  assert.match(page, /const card = showsCard\(state\.phase, valid\);/);
  assert.match(page, /disabled=\{retryIn > 0\} data-testid="room-retry"/);
  assert.match(page, /\{state\.phase === 'left' && <Button onClick=\{\(\) => leaveRoom\(back\)\} size="lg" className="min-h-11" data-testid="room-left-back">\{ROOM_CARD_TEXT\.backToLessons\}<\/Button>\}/);
  assert.match(page, /const timer = setTimeout\(\(\) => leaveRoom\(back\), 6000\);/, 'the automatic return stays');
  assert.match(page, /<Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden \/>/, 'a spinner while opening and loading');
  assert.match(page, /\{valid && \(state\.phase === 'joining' \|\| state\.phase === 'checking'\) && <Pending text=\{ROOM_CARD_TEXT\.opening\} \/>\}/);
  assert.match(page, /loading: \(\) => <Pending text=\{ROOM_CARD_TEXT\.loading\} \/> \}\);/);
  // Every card has its own way out once the top one is hidden.
  for (const id of ['room-not-found', 'room-other-tab', 'room-displaced', 'room-superseded']) {
    const at = page.indexOf(`data-testid="${id}"`);
    assert.ok(at > 0 && page.slice(at, page.indexOf('</div>\n      )}', at)).includes('{quit}'), `${id} has « Quitter »`);
  }
  assert.match(page, /: quit\)\}/, 'a refused card without its own quit row gets « Quitter »');
}

// 16. Polish (UI/UX audit of 2026-11-29, step 3: P1-6, P1-7, P1-8, P1-4, the « Réessayer »
// clock). The page's words, the warning arithmetic, the server clock, and the session's
// connection-lost, group warning, chat notice and « Terminer le cours » paths.
{
  assert.equal(CONNECTION_LOST_TEXT, 'Connexion perdue — reconnexion en cours…');
  assert.equal(CHAT_NOTICE_TEXT, 'Nouveau message de l’enseignant dans le chat.');
  assert.deepEqual(GROUP_WARNINGS, [60, 10]);
  assert.equal(groupReturnText(60), 'Retour à la salle principale dans 1 min');
  assert.equal(groupReturnText(10), 'Retour à la salle principale dans 10 s');
  // Seconds left before the return: the group's countdown plus Zoom's closing buffer, or the
  // closing countdown alone.
  assert.equal(groupReturnLeft({ countdown: 50, waitSeconds: 10 }), 60);
  assert.equal(groupReturnLeft({ countdown: 50, closing: true, waitSeconds: 10 }), 50);
  assert.equal(groupReturnLeft({ countdown: 70 }), 70);
  for (const bad of [undefined, null, 'x', -1, NaN]) assert.equal(groupReturnLeft({ countdown: bad }), null, String(bad));
  // Each warning once per visit, in order, whatever the tick rate.
  const run = (from, to, step = 1) => { const warned = new Set(), due = []; for (let left = from; left >= to; left -= step) { const at = groupWarningDue(left, warned); if (at) due.push([left, at]); } return due; };
  assert.deepEqual(run(120, 0), [[60, 60], [10, 10]]);
  assert.deepEqual(run(30, 0), [[30, 60], [10, 10]], 'a visit that starts under a minute is told at once');
  assert.deepEqual(run(8, 0), [[8, 10]], 'a visit that starts under 10 s gets the 10 s warning only');
  assert.deepEqual(run(125, 0, 7), [[55, 60], [6, 10]], 'ticks that skip the exact second');
  assert.equal(groupWarningDue(NaN, new Set()), null);
  assert.equal(groupWaitSeconds({ zmClient: { getSubsessionClient: () => ({ getSubsessionOptions: () => ({ waitSeconds: 10 }) }) } }), 10);
  for (const win of [{}, null, { zmClient: { getSubsessionClient: () => { throw new Error('gone'); } } }, { zmClient: { getSubsessionClient: () => ({ getSubsessionOptions: () => ({ waitSeconds: -3 }) }) } }])
    assert.equal(groupWaitSeconds(win), 0);
  // « Réessayer »: the server's clock from the join response's Date header (whole seconds, so
  // + 500 ms), against the middle of the round trip; without it, the device clock.
  assert.equal(cards.serverOffset({ date: 1_000_000, sent: 999_000, received: 999_400 }), 1300);
  assert.equal(cards.serverOffset({ date: null, sent: 1, received: 2 }), 0);
  assert.equal(cards.serverOffset({ date: 5, sent: 10, received: 2 }), 0);
  // A server time more than 12 h away from the device's is not believed: the device clock
  // (review note of #247).
  assert.equal(cards.MAX_SERVER_OFFSET_MS, 12 * 3600 * 1000);
  const H = 3600 * 1000;
  assert.equal(cards.serverOffset({ date: 11 * H, sent: 500, received: 500 }), 11 * H, '11 h: believed');
  assert.equal(cards.serverOffset({ date: 12 * H, sent: 500, received: 500 }), 12 * H, 'exactly 12 h: believed');
  assert.equal(cards.serverOffset({ date: 12 * H + 1000, sent: 500, received: 500 }), 0, 'more than 12 h ahead: the device clock');
  assert.equal(cards.serverOffset({ date: -13 * H, sent: 0, received: 0 }), 0, 'more than 12 h behind: the device clock');
  assert.equal(cards.retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T18:52:00Z', offset: cards.serverOffset({ date: Date.parse('2027-01-01T00:00:00Z'), sent: Date.parse('2026-11-30T18:00:00Z'), received: Date.parse('2026-11-30T18:00:00Z') }) }, Date.parse('2026-11-30T18:00:00Z')), 52 * 60000, 'a wrong Date header a month ahead: the button still waits for the opening time');
  const now = Date.parse('2026-11-30T18:00:00Z');
  assert.equal(cards.retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T18:52:00Z', offset: 2 * 60000 }, now), 50 * 60000, 'a device two minutes slow: the server says 50 minutes');
  assert.equal(cards.retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T18:52:00Z', offset: -60000 }, now), 53 * 60000);
  assert.equal(cards.retryWaitMs({ reason: 'window_closed', opensAt: '2026-11-30T18:52:00Z' }, now), 52 * 60000, 'no offset: the device clock, as before');
  const page = read('src/app/(admin)/online/room/[id]/page.jsx');
  assert.match(page, /offset: serverOffset\(\{ date: result\.date, sent, received \}\)/);
  assert.match(read('src/lib/online/queries.js'), /response\.headers\?\.get\?\.\('date'\)/, 'the Date header of the same response');
}
{
  assert.equal(END_FOR_ALL, '#end-for-all-button');
  assert.equal(LEAVE_TOGGLE, '#leave-button');
  assert.equal(CHAT_INPUT, '#uikit-chat-message-input');
  assert.equal(NETWORK_RECONNECT, 'failover');
  const calls = [], logs = [], events = [], toolkit = fakeToolkit(calls);
  const { room, win } = open(toolkit, calls, logs, { onConnectionLost: on => events.push(`lost:${on}`), onGroupWarning: at => events.push(`warn:${at}`),
    onChat: () => events.push('chat'), onEndAsk: () => events.push('end?') });
  const me = { userId: 1, isHost: false };
  win.zmClient = { getCurrentUserInfo: () => me, getAllUser: () => [{ userId: 1 }, { userId: 2, isHost: true }, { userId: 3 }, { userId: 4, isManager: true }],
    getSubsessionClient: () => ({ getUserStatus: () => 'in room', getSubsessionStatus: () => 2, getSubsessionOptions: () => ({ waitSeconds: 10, isBackToMainSessionEnabled: true }) }),
    leave: async end => { events.push(`leave:${end}`); } };
  await room.ready;
  win.fire('offline', {});
  win.fire('online', {});
  assert.deepEqual(events, [], 'offline before the join: nothing (the join has its own cards)');
  toolkit.connect();
  await tick();
  // P1-7: a network loss is told at once and cleared on reconnection; a group move is not a loss.
  win.fire('offline', {});
  toolkit.emit('connection-change', { state: 'Connected' });
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
  toolkit.emit('connection-change', { state: 'Connected' });
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
  toolkit.emit('connection-change', { state: 'Connected' });
  win.fire('offline', {});
  win.fire('online', {});
  assert.deepEqual(events.splice(0), ['lost:true', 'lost:false', 'lost:true', 'lost:false', 'lost:true', 'lost:false']);
  // P1-8: in a group, the warnings come from Zoom's own countdown (+ the closing buffer).
  for (const countdown of [55, 51, 50, 49, 20]) toolkit.emit('subsession-countdown', { countdown });
  for (const countdown of [10, 9, 1]) toolkit.emit('closing-subsession-countdown', { countdown });
  assert.deepEqual(events.splice(0), ['warn:60', 'warn:10']);
  toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'join breakout room' });
  toolkit.emit('subsession-countdown', { countdown: 40 });
  assert.deepEqual(events.splice(0), [], 'during a move nobody is in a group');
  toolkit.emit('connection-change', { state: 'Connected' });
  toolkit.emit('subsession-countdown', { countdown: 40 });
  assert.deepEqual(events.splice(0), ['warn:60'], 'a new visit is told again');
  // P1-4: a chat message from the host or a manager while the chat is closed.
  for (const userId of [1, 3, 99, undefined]) toolkit.emit('chat-on-message', { sender: { userId } });
  assert.deepEqual(events.splice(0), [], 'own, learner, unknown sender: no notice');
  toolkit.emit('chat-on-message', { sender: { userId: 2 }, message: 'Bonjour' });
  toolkit.emit('chat-on-message', { sender: { userId: 4 } });
  assert.deepEqual(events.splice(0), ['chat', 'chat']);
  win.document.querySelector = selector => selector === CHAT_INPUT ? {} : null;
  toolkit.emit('chat-on-message', { sender: { userId: 2 } });
  assert.deepEqual(events.splice(0), [], 'chat open: no notice');
  delete win.document.querySelector;
  assert.ok(logs.filter(([event]) => event === 'chat message').every(([, detail]) => JSON.stringify(detail) === '{"from":"teacher"}'), 'no message content or id in the trace');
  // P1-6: the click on the toolkit's « Terminer le cours » is held for the page's question.
  const click = target => { const event = { target: { closest: selector => (selector === target ? {} : null) }, prevented: 0, stopped: 0, preventDefault() { this.prevented++; }, stopImmediatePropagation() { this.stopped++; } }; win.fire('click', event); return event; };
  const held = click(END_FOR_ALL), other = click('#leave-meeting-button');
  assert.deepEqual([held.prevented, held.stopped, other.prevented, other.stopped], [1, 1, 0, 0], 'only « Terminer le cours » is held; « Quitter le cours » and the co-host window are not');
  assert.deepEqual(events.splice(0), ['end?']);
  assert.equal(room.end.available(), false, 'not the Zoom host: no « Terminer le cours pour tous »');
  me.isHost = true;
  assert.equal(room.end.available(), true);
  assert.equal(await room.end.confirm(), true);
  assert.deepEqual(events.splice(0), ['leave:true'], 'no toolkit item on screen: the SDK\'s own leave(true)');
  const source = read('src/lib/online/zoom-room-session.mjs').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/removeUser/.test(source), 'D15: nothing calls removeUser');
  await room.stop();
  for (const type of ['offline', 'online', 'click']) assert.equal(win.count(type), 0, `${type} listener removed`);
  toolkit.emit('chat-on-message', { sender: { userId: 2 } });
  win.fire('offline', {});
  assert.deepEqual(events, [], 'nothing after the room stops');
}

// 17. Review of #247 (B1): the toolkit's English literals are rewritten in the toolkit's own
// places only, never in the chat: a message that reads exactly one of them stays as its
// sender wrote it, in every loop of the watcher (self-view label, share label, buttons,
// messages, « Subsession n », the step-2 dialog texts).
{
  const fr = JSON.parse(read('src/lib/online/zoom-fr-FR.json'));
  class Text { constructor(value) { this.nodeType = 3; this.parentElement = null; this.nodeValue = value; } get textContent() { return this.nodeValue; } }
  const parse = one => {
    const m = one.trim().match(/^([a-z][\w-]*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/i);
    if (!m) return null;
    const parts = [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:(\^?=)"([^"]*)")?\]/g)];
    return { tag: m[1]?.toUpperCase(), parts };
  };
  class El {
    constructor(tag, attrs = {}, kids = []) {
      this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = { ...attrs }; this.parentElement = null; this.ownerDocument = DOC;
      this.childNodes = kids.map(k => typeof k === 'string' ? new Text(k) : k); for (const k of this.childNodes) k.parentElement = this;
    }
    get id() { return this.attrs.id || ''; }
    get children() { return this.childNodes.filter(k => k.nodeType === 1); }
    get previousElementSibling() { const sib = this.parentElement?.children || []; const i = sib.indexOf(this); return i > 0 ? sib[i - 1] : null; }
    get textContent() { return this.childNodes.map(k => k.textContent).join(''); }
    matches(selector) {
      return selector.split(',').some(one => {
        const q = parse(one); if (!q) return false;
        if (q.tag && q.tag !== this.tagName) return false;
        const classes = (this.attrs.class || '').split(/\s+/);
        return q.parts.every(([, id, cls, attr, op, value]) => id ? this.id === id : cls ? classes.includes(cls)
          : !(attr in this.attrs) ? false : !op ? true : op === '=' ? this.attrs[attr] === value : String(this.attrs[attr]).startsWith(value));
      });
    }
    *walk() { for (const k of this.children) { yield k; yield* k.walk(); } }
    querySelectorAll(selector) { return [...this.walk()].filter(e => e.matches(selector)); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { for (let e = this; e; e = e.parentElement) if (e.matches(selector)) return e; return null; }
  }
  const DOC = { createTreeWalker: root => { const texts = []; const go = e => { for (const k of e.childNodes) { if (k.nodeType === 3) texts.push(k); else go(k); } }; go(root); let i = 0; return { nextNode: () => texts[i++] || null }; } };
  const english = [...Object.keys(BUTTON_TEXTS), ...Object.keys(MESSAGE_TEXTS), SELF_VIEW_LABEL.from, 'Subsession 2', 'content'];
  assert.equal(english.length, 8, 'every rewritten literal is tried');
  // The same texts in the toolkit's own places (they change) and as chat messages, sent and
  // received, in the shapes the watcher looks for (span, p, button, the self-view box, the
  // share label), under the message list and under a message's own box.
  const places = () => [
    new El('div', { class: 'cursor-move' }, [new El('video-player-container'), new El('div', { class: 'absolute' }, [SELF_VIEW_LABEL.from])]),
    new El('div', {}, [new El('div', {}, [new El('span', {}, ["Amal B.'s"])]), new El('span', {}, ['content'])]),
    ...Object.keys(BUTTON_TEXTS).map(text => new El('button', {}, [text])),
    ...Object.keys(MESSAGE_TEXTS).map(text => new El('p', {}, [text])),
    ...Object.keys(MESSAGE_TEXTS).map(text => new El('span', {}, [text])),
    new El('span', {}, ['Rejoindre Subsession 2 ?']),
  ];
  const message = (id, kids) => new El('div', { id: `uikit-chat-message-${id}` }, [new El('div', { id: `uikit-chat-message-sender-${id}` }, ['Amal B.']),
    new El('div', { id: `uikit-chat-message-content-${id}`, class: 'bg-gray-200 rounded-lg' }, [new El('div', { class: 'text-sm' }, kids)])]);
  const chatTexts = english.map(text => new El('span', {}, [text]));
  const sent = message('m1', [...chatTexts.slice(0, 4), ...places()]);
  const received = message('m2', [...chatTexts.slice(4), ...places()]);
  const list = new El('div', { id: 'uikit-chat-message-list' }, [sent, received]);
  // A message box outside the list (a phone's chat panel drawn elsewhere) is still the chat.
  const loose = new El('div', { id: 'uikit-chat-message-content-m3' }, places());
  const toolkit = new El('div', { class: 'zoom-ui-toolkit-root' }, [...places(), list, loose, new El('select', { id: 'uikit-preview-mic-select' }, [new El('option', {}, ['Same as System'])])]);
  const room = new El('div', { 'data-testid': 'zoom-room' }, places());
  const body = new El('body', {}, [room, toolkit]);
  assert.ok(list.matches(CHAT) && sent.matches(CHAT) && loose.matches(CHAT), 'the chat selector holds the list and each message');
  const chatBefore = [...list.walk(), ...loose.walk()].map(e => e.textContent);
  const changed = frenchToolkitTexts(body, fr);
  const chatAfter = [...list.walk(), ...loose.walk()].map(e => e.textContent);
  assert.deepEqual(chatAfter, chatBefore, 'nothing in the chat changes, sent or received');
  for (const text of english) assert.ok(list.textContent.includes(text), `a chat message « ${text} » stays as written`);
  // The same texts outside the chat do change: the exclusion is the chat only.
  const outside = [room, toolkit].flatMap(scope => scope.children.filter(e => e !== list && e !== loose && !e.matches('select')));
  const flat = outside.map(e => e.textContent).join('|');
  for (const text of ['Vous', 'Écran de Amal B.', 'Annuler', 'Partager l’écran', 'En attente des autres participants…', 'Rejoindre Groupe 2 ?', ...Object.values(MESSAGE_TEXTS)]) assert.ok(flat.includes(text), `outside the chat: ${text}`);
  for (const text of [SELF_VIEW_LABEL.from, ...Object.keys(BUTTON_TEXTS), ...Object.keys(MESSAGE_TEXTS), 'Subsession 2']) assert.ok(!flat.split('|').includes(text), `outside the chat, « ${text} » is replaced`);
  assert.equal(toolkit.querySelector('option').textContent, 'Identique au système', 'the device choice still changes');
  assert.equal(changed, 2 * (1 + 1 + 2 + 3 + 3 + 1) + 1, 'every place outside the chat, once');
  assert.equal(frenchToolkitTexts(body, fr), 0, 'a second pass changes nothing');
  // The step-2 dialog texts: a « Fermer » under the stop-share message inside a chat message stays.
  const question = fr['whiteboard.stop_screen_share_confirm'];
  const chatDialog = new El('div', { id: 'uikit-chat-message-list' }, [new El('div', { class: 'rounded-2xl' }, [new El('p', {}, [question]), new El('button', {}, ['Fermer'])])]);
  assert.equal(frenchToolkitTexts(new El('body', {}, [chatDialog]), fr), 0, 'the dialog rule never reaches into the chat');
  // Every loop of the watcher asks the same exclusion.
  const watcher = read('src/lib/online/zoom-toolkit-messages.mjs');
  assert.ok(watcher.includes("export const CHAT = '#uikit-chat-message-list, [id^=\"uikit-chat-message-\"]';"));
  assert.ok(watcher.includes('const NO_REWRITE = `textarea, input, select, script, style, [contenteditable], ${CHAT}`;'));
  assert.match(watcher, /node\.nodeValue\.trim\(\) !== from \|\| untouchable\(node\)\) return 0;/, 'self-view, buttons and messages (setText)');
  assert.match(watcher, /word\.textContent !== SHARE_LABEL\.content \|\| untouchable\(word\)\) continue;/, 'the share label');
  assert.match(watcher, /!node\.nodeValue\.includes\('Subsession '\) \|\| untouchable\(node\)\) continue;/, '« Subsession n »');
  assert.match(watcher, /from === to \|\| inChat\(element\) \|\|/, 'the step-2 dialog texts');
}

// 18. Review of #247 (B2): the read-only notice of the whiteboard and « Tournez votre
// téléphone » keep their 8 s; a group warning or a teacher's message is a line of its own
// under the notice, with its own 8 s, and a newer line replaces only the older line.
{
  const component = read('src/components/online/ZoomRoom.jsx');
  assert.match(component, /const say = \(about, text\) => setLine\(\{ about, text, at: Date\.now\(\) \}\);/, 'a line goes to its own state');
  assert.ok(!/setNotice\(\{ about, text/.test(component), 'nothing else writes a line into the notice');
  assert.match(component, /onGroupWarning: seconds => say\('group', groupReturnText\(seconds\)\),\n\s+onChat: \(\) => say\('chat', CHAT_NOTICE_TEXT\),/);
  assert.match(component, /const lineAt = line\?\.at \?\? null;\n\s+useEffect\(\(\) => \{\n\s+if \(lineAt === null\) return undefined;\n\s+const timer = setTimeout\(\(\) => setLine\(null\), NOTICE_MS\);/, 'the line has its own 8 s');
  assert.match(component, /const timer = setTimeout\(\(\) => setNotice\(null\), NOTICE_MS\);\n\s+return \(\) => clearTimeout\(timer\);\n\s+\}, \[noticeAt\]\);/, 'the notice keeps its timer, keyed on its own start only');
  assert.match(component, /<p role="status" data-testid="room-notice" className=\{NOTICE_CARD\}>/);
  assert.match(component, /<p role="status" data-testid="room-line" className=\{NOTICE_CARD\}>\n\s+<span data-testid=\{`room-notice-\$\{line\.about\}`\}>\{line\.text\}<\/span>/);
  assert.match(component, /<div data-testid="room-notices" className=\{NOTICES\}>/);
  assert.match(component, /const NOTICES = `\$\{PLACE\} flex flex-col gap-2`;/, 'one place, one card under the other');
  assert.match(component, /setNotice\(null\);\n\s+setLine\(null\);/, 'both cleared when the room starts again');
  // The self-view hidden during a share or the whiteboard: the toolkit's mobile layout only.
  assert.ok(component.includes('[data-testid="zoom-room"][data-share="on"]:has(.uikit-footer-mobile) div.cursor-move:has(> video-player-container) { visibility: hidden !important; }'));
  assert.ok(!component.includes('[data-testid="zoom-room"][data-share="on"] div.cursor-move'), 'never on the laptop layout');
}

// 19. Round 4 (P0 of the investigation of the 2026-11-30 test).
// 19a. Zoom's template chooser and cloud-recording banner are closed with Zoom's own close button,
//      once per box, only inside the whiteboard, only for exactly Zoom's text, never in the chat.
{
  assert.equal(BOARD_CONTAINER, '#uikit-whiteboard-container');
  assert.deepEqual({ ...BOARD_CHOOSER }, { box: '[class*="_popupOutlet_"] > [class*="_cardInMeeting_"]', title: 'h2', text: 'De quoi avez-vous besoin pour cette réunion ?', close: '[class*="_header_"] button[aria-label="Fermer"]' });
  assert.deepEqual({ ...BOARD_CLOUD_BANNER }, { box: '[class*="_alertOutlet_"] [role="alert"]', title: '[class*="_alertDescription_"]', text: 'L’enregistrement dans le cloud est désactivé lors de cette réunion.', close: '.MuiAlert-action button[aria-label="Fermer"]' });
  // A stand-in DOM that answers exactly the selectors the watcher asks (the live markup is
  // asserted by the real-Zoom classroom script, part « round4 »).
  const button = () => ({ clicks: 0, click() { this.clicks++; } });
  const box = ({ title, close = button(), inChat = false }) => ({ close, title,
    querySelector: selector => (selector === BOARD_CHOOSER.title || selector === BOARD_CLOUD_BANNER.title ? { textContent: title }
      : selector === BOARD_CHOOSER.close || selector === BOARD_CLOUD_BANNER.close ? close : null),
    closest: selector => (inChat && selector.includes('uikit-chat-message') ? {} : null) });
  const board = (chooser = [], banner = []) => ({ matches: selector => selector === BOARD_CONTAINER, closest: () => null,
    querySelectorAll: selector => (selector === BOARD_CHOOSER.box ? chooser : selector === BOARD_CLOUD_BANNER.box ? banner : []) });
  const page = boards => ({ matches: () => false, closest: () => null, querySelectorAll: selector => (selector === BOARD_CONTAINER ? boards : []) });
  // Zoom writes a no-break space before « ? »: the text is compared with spaces normalised.
  const chooser = box({ title: 'De quoi avez-vous besoin pour cette réunion ?' });
  const banner = box({ title: BOARD_CLOUD_BANNER.text });
  const other = box({ title: 'Erreur du tableau blanc' });
  const chat = box({ title: BOARD_CHOOSER.text, inChat: true });
  const noButton = box({ title: BOARD_CHOOSER.text, close: null });
  const done = new WeakSet();
  const root = page([board([chooser, other, chat, noButton], [banner])]);
  assert.deepEqual(closeBoardOverlays(root, { done }), ['chooser', 'banner'], 'the chooser and the banner, nothing else');
  assert.deepEqual([chooser.close.clicks, banner.close.clicks, other.close.clicks, chat.close.clicks], [1, 1, 0, 0], 'Zoom\'s own close button, once; another popup and a chat look-alike untouched');
  assert.deepEqual(closeBoardOverlays(root, { done }), [], 'a box already closed is never clicked again');
  assert.equal(chooser.close.clicks, 1);
  // The banner can be left alone.
  const banner2 = box({ title: BOARD_CLOUD_BANNER.text }), chooser2 = box({ title: BOARD_CHOOSER.text });
  assert.deepEqual(closeBoardOverlays(page([board([chooser2], [banner2])]), { kinds: { chooser: BOARD_CHOOSER } }), ['chooser']);
  assert.equal(banner2.close.clicks, 0);
  // Outside the whiteboard nothing is looked at.
  assert.deepEqual(closeBoardOverlays(page([])), []);
  assert.deepEqual(closeBoardOverlays(null), []);
  assert.equal(typeof watchBoardOverlays({}), 'function', 'no document: a no-op stop');
  // Started and stopped with the room, as the text watcher.
  const session = read('src/lib/online/zoom-room-session.mjs');
  assert.match(session, /if \(boardOverlays\) s\.stopOverlays = watchBoardOverlays\(win, \{ banner: boardBanner, onClosed: name => log\('whiteboard overlay', \{ closed: name \}\) \}\);/);
  assert.match(session, /if \(s\.stopOverlays\) \{ s\.stopOverlays\(\); s\.stopOverlays = null; \}/, 'disconnected at teardown');
  const watcher = read('src/lib/online/zoom-whiteboard.mjs');
  assert.ok(watcher.includes("const OVERLAY_NO_TOUCH = '#uikit-chat-message-list, [id^=\"uikit-chat-message-\"]';"), 'the same chat exclusion as the text watcher');
  assert.ok(!/style\.display|\.remove\(\)|display: none/.test(watcher.replace(/^\s*\/\/.*$/gm, '')), 'nothing hidden or removed: only Zoom\'s own close button is clicked');
}
// 19b. The pen hint (laptop learner), the board lost on a teacher reconnection, « Voir en grand ».
{
  assert.equal(PEN_HINT_TEXT, 'Pour écrire au tableau : touche P, ou « Tous les outils » puis « Stylo ».');
  assert.equal(BOARD_LOST_TEXT.title, 'La connexion a été perdue et Zoom a fermé le tableau blanc. Son contenu ne peut pas être récupéré.');
  assert.equal(BOARD_LOST_TEXT.reopen, 'Rouvrir le tableau blanc');
  assert.equal(BOARD_CLOSED_TEXT, 'Le tableau blanc a été fermé.');
  assert.deepEqual({ ...BIG_VIEW_TEXT }, { open: 'Voir en grand', close: 'Fermer' });
  assert.equal(BOARD_CHECK_MS, 4000); assert.equal(BOARD_CLOSE_GRACE_MS, 3000); assert.equal(BOARD_BUTTON, '#uikit-footer-whiteboard');
  // A 2:1 board in the 372 × 728 video area of a 390 × 844 phone: full height, 1456 × 728, panned.
  assert.deepEqual(bigViewSize({ width: 372, height: 728 }, { width: 356, height: 178 }), { area: { width: 372, height: 728 }, picture: { width: 1456, height: 728 }, pan: true });
  // A tall picture fits without panning.
  assert.deepEqual(bigViewSize({ width: 372, height: 728 }, { width: 100, height: 200 }), { area: { width: 372, height: 728 }, picture: { width: 364, height: 728 }, pan: false });
  for (const bad of [[null, { width: 1, height: 1 }], [{ width: 0, height: 1 }, { width: 1, height: 1 }], [{ width: 1, height: 1 }, { width: NaN, height: 1 }]]) assert.equal(bigViewSize(...bad), null);

  const HOST = { userId: 16778240, displayName: 'Sara L.', isHost: true }, LEARNER = { userId: 16781312, displayName: 'Amal B.', isHost: false };
  const sdk = ({ capable, users = [], sent = [], status = () => 2 }) => ({ sent,
    getWhiteboardClient: () => ({ isWhiteboardEnabled: () => capable, getWhiteboardStatus: status }),
    getAllUser: () => users, getCommandClient: () => ({ send: async text => { sent.push(text); } }) });
  const start = async (client, extra = {}) => {
    const calls = [], logs = [], board = [], lost = [], toolkit = fakeToolkit(calls);
    const { room, win } = open(toolkit, calls, logs, { onWhiteboard: state => board.push(state), onBoardLost: detail => lost.push(detail), boardCheckMs: 30, boardGraceMs: 30, boardAnswerMs: 10, ...extra });
    win.zmClient = client;
    await room.ready;
    toolkit.connect();
    return { calls, logs, board, lost, toolkit, room, win };
  };
  // The teacher presents; Zoom reconnects the page for the network; the board is closed after it.
  {
    let status = 2;
    const r = await start(sdk({ capable: true, users: [HOST], status: () => status }));
    r.toolkit.emit('whiteboard-status-change', 2);
    assert.deepEqual(r.board, [{ open: true, readOnly: false, presenting: true }]);
    const sent = () => r.win.zmClient.sent.filter(text => text !== WHITEBOARD_SIGNAL.ask);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open]);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
    status = 0;
    r.toolkit.emit('connection-change', { state: 'Connected' });
    // Newcomers ask while the board is in doubt: no « open » answer.
    r.toolkit.emit('user-added', [{ userId: 7, displayName: 'Nour K.' }]);
    r.toolkit.emit('command-channel-message', { senderId: '7', text: WHITEBOARD_SIGNAL.ask });
    await tick(20);
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open], 'no answer while the board is in doubt');
    assert.deepEqual(r.lost, []);
    await tick(40);
    assert.deepEqual(r.lost, [{ presenter: true }], 'the page is told once');
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    assert.deepEqual(sent(), [WHITEBOARD_SIGNAL.open], 'no marker: nobody else has the board any more');
    assert.deepEqual(r.logs.filter(([event]) => event === 'whiteboard after reconnection').map(([, d]) => d), [{ status: 0 }]);
    // « Rouvrir »: the toolkit's own button.
    let clicked = 0;
    r.win.document.querySelector = selector => (selector === BOARD_BUTTON ? { matches: s2 => s2 === 'button', disabled: false, getAttribute: () => null, click: () => { clicked++; } } : null);
    assert.equal(r.room.board.reopen(), true);
    assert.equal(clicked, 1);
    r.toolkit.emit('whiteboard-status-change', 2);
    assert.deepEqual(r.board.at(-1), { open: true, readOnly: false, presenting: true });
    assert.equal(r.room.board.reopen(), false, 'nothing to reopen while it is open');
    await r.room.stop();
  }
  // Still in progress after the reconnection: nothing is said, the held answers go out.
  {
    const r = await start(sdk({ capable: true, users: [HOST], status: () => 2 }));
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
    r.toolkit.emit('connection-change', { state: 'Connected' });
    r.toolkit.emit('command-channel-message', { senderId: '7', text: WHITEBOARD_SIGNAL.ask });
    await tick(60);
    assert.deepEqual(r.lost, []);
    assert.deepEqual(r.board, [{ open: true, readOnly: false, presenting: true }]);
    assert.ok(r.win.zmClient.sent.filter(text => text === WHITEBOARD_SIGNAL.open).length >= 2, 'the question is answered once the board is confirmed');
    await r.room.stop();
  }
  // #251 review note 1: Zoom reports the presenter's board closed (status 0) between
  // `Reconnecting` and the check: the card all the same.
  {
    let status = 2;
    const r = await start(sdk({ capable: true, users: [HOST], status: () => status }));
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
    status = 0;
    r.toolkit.emit('whiteboard-status-change', 0);
    r.toolkit.emit('connection-change', { state: 'Connected' });
    await tick(60);
    assert.deepEqual(r.lost, [{ presenter: true }], 'the board was presenting at Reconnecting');
    assert.deepEqual(r.logs.filter(([event]) => event === 'whiteboard after reconnection').map(([, d]) => d), [{ status: 0 }]);
    await r.room.stop();
  }
  // #251 review note 2: an answer already waiting on its timer is not sent while the board is in doubt.
  {
    let status = 2;
    const r = await start(sdk({ capable: true, users: [HOST], status: () => status }), { boardAnswerMs: 15, boardCheckMs: 40 });
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('command-channel-message', { senderId: '7', text: WHITEBOARD_SIGNAL.ask });
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
    status = 0;
    r.toolkit.emit('connection-change', { state: 'Connected' });
    await tick(25);
    const opens = () => r.win.zmClient.sent.filter(text => text === WHITEBOARD_SIGNAL.open).length;
    assert.equal(opens(), 1, 'the waiting answer stays silent while `cut`');
    await tick(60);
    assert.deepEqual(r.lost, [{ presenter: true }]);
    assert.equal(opens(), 1, 'never « open » for a board Zoom closed');
    await r.room.stop();
  }
  // #251 review B1: a learner with the canvas, its own network reconnection, the teacher's board
  // still open (Zoom raises the learner's status 0 and a peer stop just after `Connected`, then the
  // board again): no check, no card, no « fermé » line.
  {
    let status = 2;
    const r = await start(sdk({ capable: true, users: [HOST, LEARNER], status: () => status }));
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: NETWORK_RECONNECT });
    status = 0;
    r.toolkit.emit('connection-change', { state: 'Connected' });
    r.toolkit.emit('whiteboard-status-change', 0);
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    await tick(60);
    assert.deepEqual(r.lost, [], 'no card and no line for the learner');
    assert.ok(!r.logs.some(([event]) => event === 'whiteboard after reconnection' || event === 'whiteboard lost'), 'the check is the presenter\'s only');
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    status = 2; r.toolkit.emit('whiteboard-status-change', 2);
    assert.deepEqual(r.board.at(-1), { open: true, readOnly: false }, 'the learner still sees the board, never as presenter');
    await tick(60);
    assert.deepEqual(r.lost, []);
    // Later, outside the settling window, Zoom's stop without the teacher's marker is the line as before.
    r.toolkit.emit('user-removed', [HOST]);
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 0);
    await tick(60);
    assert.deepEqual(r.lost, [{ presenter: false }]);
    await r.room.stop();
  }
  // The teacher's reconnection while a learner with the canvas watches: the teacher gets the card.
  // (Covered by the first case above; the learner's side follows its marker as before.)
  // #251 review note 3: a learner with the canvas moved into a group; the main room's board stop
  // arrives just after the move's `Connected`: no « fermé » line.
  {
    const r = await start(sdk({ capable: true, users: [HOST, LEARNER], status: () => 0 }));
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
    r.toolkit.emit('connection-change', { state: 'Connected' });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 0);
    await tick(60);
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    assert.deepEqual(r.lost, [], 'a stop that belongs to the move');
    await r.room.stop();
  }
  // A move into a group is not a network reconnection: no check, no card.
  {
    const r = await start(sdk({ capable: true, users: [HOST], status: () => 0 }));
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
    r.toolkit.emit('connection-change', { state: 'Connected' });
    await tick(60);
    assert.deepEqual(r.lost, []);
    assert.ok(!r.logs.some(([event]) => event === 'whiteboard after reconnection'));
    await r.room.stop();
  }
  // A learner without the canvas: the presenter is gone (a new identity after its reconnection).
  {
    const users = [HOST, LEARNER];
    const r = await start(sdk({ capable: false, users }));
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('user-removed', [HOST]);
    assert.deepEqual(r.board.at(-1), { open: false, readOnly: false });
    await tick(60);
    assert.deepEqual(r.lost, [{ presenter: false }]);
    await r.room.stop();
  }
  // A learner with the canvas: the teacher closes the board (peer stop, own status 0, then the
  // presenter's marker): no line. Zoom's own stop without the marker, the presenter gone: the line.
  {
    const r = await start(sdk({ capable: true, users: [HOST, LEARNER] }));
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 2);
    assert.deepEqual(r.board, [{ open: true, readOnly: false }], 'a viewer is never reported as presenting (Zoom raises its own status too)');
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 0);
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.closed });
    await tick(60);
    assert.deepEqual(r.lost, [], 'closed by the teacher');
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Start', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 2);
    r.toolkit.emit('user-removed', [HOST]);
    r.toolkit.emit('peer-whiteboard-state-change', { action: 'Stop', userId: HOST.userId });
    r.toolkit.emit('whiteboard-status-change', 0);
    await tick(60);
    assert.deepEqual(r.lost, [{ presenter: false }], 'closed with its presenter gone');
    assert.ok(!r.win.zmClient.sent.some(text => text === WHITEBOARD_SIGNAL.open || text === WHITEBOARD_SIGNAL.closed), 'a viewer never sends « open » or « closed »');
    await r.room.stop();
  }
  // The learner's own reconnection or move closes its board without any line.
  {
    const r = await start(sdk({ capable: false, users: [HOST, LEARNER] }));
    r.toolkit.emit('command-channel-message', { senderId: String(HOST.userId), text: WHITEBOARD_SIGNAL.open });
    r.toolkit.emit('connection-change', { state: 'Reconnecting', reason: 'move to subsession' });
    await tick(60);
    assert.deepEqual(r.lost, []);
    await r.room.stop();
  }
  // The component.
  const component = read('src/components/online/ZoomRoom.jsx');
  assert.match(component, /onBoardLost: \(\{ presenter \}\) => \{ if \(presenter\) setBoardLost\(true\); else say\('board-closed', BOARD_CLOSED_TEXT\); \},/, 'the teacher\'s card, the learner\'s 8 s line');
  assert.match(component, /\{notice\.pen && <span data-testid="room-whiteboard-pen">\{PEN_HINT_TEXT\}<\/span>\}/);
  assert.match(component, /if \(open\) setBoardLost\(false\);/, 'the card goes when the board is open again');
  assert.match(component, /data-testid="room-board-reopen">\{BOARD_LOST_TEXT\.reopen\}<\/button>/);
  // « Voir en grand »: the toolkit's mobile layout only, under `data-big`, view only.
  assert.ok(component.includes("const MOBILE_ROOM = '[data-testid=\"zoom-room\"]:has(.uikit-footer-mobile)';"));
  assert.ok(component.includes('export const BIG_SHARE = `${MOBILE_ROOM} .uikit-main-content div.bg-black:has(> div.react-draggable > video-player-container)`;'));
  assert.match(component, /\{ position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; transform: none !important; z-index: 20 !important; overflow-x: auto !important;/);
  assert.ok(!/rotate\(90deg\)|rotate-90/.test(component), 'no quarter turn: Zoom\'s SDK draws from on-screen rectangles');
  // The finger pans the picture: the toolkit's swipe box cancels touch starts, so the room stops
  // the touches at the share's box while big, and only then (removed on « Fermer »).
  assert.ok(component.includes("const BIG_TOUCHES = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];") && component.includes('const keepTouch = event => event.stopPropagation();'));
  assert.match(component, /if \(share && !held\.includes\(share\)\) \{ held\.push\(share\); for \(const type of BIG_TOUCHES\) share\.addEventListener\(type, keepTouch, \{ passive: true \}\); \}/);
  assert.match(component, /for \(const share of held\) for \(const type of BIG_TOUCHES\) share\.removeEventListener\(type, keepTouch\);/);
  assert.ok(!/preventDefault/.test(component.slice(component.indexOf('const BIG_TOUCHES'), component.indexOf('const ROOM_STYLE'))), 'the room never cancels a touch itself');
  assert.ok(!/@media/.test(component.slice(component.indexOf('const BIG_STYLE'), component.indexOf('const ROOM_STYLE'))), 'no media query: nothing applies without data-big');
  assert.match(component, /\{bigAvailable && showRoom && !bigOn && \(/);
  // #251 review note 5: « Voir en grand » follows the toolkit's changes at once (one observer per
  // effect, a frame at most), and a tap before the picture is sized is kept until it is.
  assert.equal((component.match(/const stopWatch = watchRoom\(container\.current, (look|measure)\);/g) || []).length, 2);
  assert.ok(component.includes("observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });"));
  assert.ok(component.includes('bigAsked.current = !size;') && component.includes('if (there && bigAsked.current) {'));
  // The guide.
  const guide = read('src/app/(admin)/teacher-portal/online/page.jsx');
  // #251 review note 6: one story for export and reopening.
  assert.ok(guide.includes('Le contenu d’un tableau blanc fermé ne peut pas être récupéré : en le fermant, choisissez « Exporter et fermer » pour en garder une copie (PDF).'));
  assert.ok(guide.includes('menu ☰ en haut à gauche du tableau, puis « Exporter » (en PDF ou en PNG, selon ce que Zoom propose)'));
  assert.ok(guide.includes('« Rouvrir le tableau blanc » ouvre un nouveau tableau, vide.'));
  assert.ok(!/ne peut pas être rouvert|Exportez le tableau \(PNG\)|rouvrez-le/.test(guide), 'no « cannot be reopened » beside « Rouvrir », no PNG-only line');
  assert.ok(guide.includes('« Participer », en haut du tableau, sert seulement à suivre de nouveau votre vue'));
  assert.ok(guide.includes('N’insérez pas d’objet « Dessin »'));
  assert.ok(guide.includes('touche P (ou « Tous les outils » puis « Stylo »)') && !guide.includes('« + » puis « Stylo »'), 'the guide uses the hint\'s wording (owner, 2026-12-02)');
}

console.log('online room unit regressions passed');
