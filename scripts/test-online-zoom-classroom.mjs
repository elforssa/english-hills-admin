// Classroom tools against Zoom Video SDK, with the real UI Toolkit and the room path's
// headers EXACTLY as next.config.mjs ships them in Production (plan
// online-classroom-tools.md, OCT-r3, Tests). Local only, never in CI: it needs the Zoom
// developer credentials in the git-ignored .env.local (OL_ENV_FILE points elsewhere, e.g.
// from a worktree) and a network path to Zoom. Installed Chrome. Touches no database.
//
// This script has NO option to widen or change the headers. A diagnosis under another
// policy needs a separate throw-away script; a run of this one is a proof of the policy
// in the repository at the head named in its report.
//
// Whiteboard half (PR A). A teacher (host, computer), a learner (computer) and a
// phone-shaped participant (390 px, touch, Android user agent) join one throw-away
// session. It passes when:
//   1. no Content-Security-Policy refusal is reported for any participant, over the
//      whole run (the browser's securitypolicyviolation event, its console message, and
//      the room's own `csp blocked` trace line), EXCEPT the one refusal the owner named
//      on 2026-11-16: directive script-src, blocked value « eval », raised by a script
//      under an approved whiteboard source (Zoom's whiteboard probes whether it may
//      compile code and carries on without). The same refusal from any other source, and
//      any other refusal, fails the run;
//   2. the teacher starts the whiteboard with the toolkit's own button and it reaches
//      « in progress » for the teacher and the learner;
//   3. the teacher draws a real stroke (the whiteboard's keyboard shortcut for the pen,
//      then a pointer drag): the whiteboard's undo control becomes available to the
//      teacher and the learner's canvas changes;
//   4. the learner draws a real stroke: the same, the other way round;
//   5. the phone reports isWhiteboardEnabled() false, receives the whiteboard as a share
//      stream, has no canvas or drawing tool, and shows the read-only notice when the
//      whiteboard opens; a second phone that joins while the whiteboard is open shows it
//      too, and so does the first phone after a reload of its page. The notice is timed
//      (owner, 2026-11-30): in each of these moments it appears and goes by itself after
//      about 8 s (NOTICE_MS, within LINE_SPAN), the whiteboard still open; each phone's
//      page logs when it appears and goes (a MutationObserver, kept across reloads);
//   6. the learner has no export control; the teacher's PDF export downloads a file;
//   7. after the stop everyone is back on the camera view, and the connection never left
//      Connected.
//
// Groups half (PR B, « Groupes »). The same session, with the second phone left without a
// group (the teacher rule of D11). Every step is a click in the toolkit's OWN groups
// window and dialogs; the SDK is only read, to know where each participant is. The whole
// sequence runs twice, with « Autoriser les participants à revenir à la salle principale
// à tout moment » ticked, then not ticked. In each pass:
//   G1. the teacher creates two groups, sets the timer in the settings, assigns the
//       learner and the phone by hand and opens the groups (first pass: assigned, then
//       opened; second pass: opened, then assigned); the room's trace shows the timer it
//       sent to Zoom (the toolkit's own timer is broken; zoom-groups.mjs corrects it);
//   G2. each of the two accepts the toolkit's invitation and arrives in its group; the
//       teacher's message to all groups reaches both;
//   G3. the learner asks for help; the teacher gets the dialog, joins that group, then
//       comes back through the toolkit's leave control;
//   G4. ONE tap on the toolkit's own leave control inside a group leaves nobody out of
//       the lesson, on the computer and on the phone, and the computer's menu is still
//       visible three seconds later, while the timer counts down; with the return allowed the second
//       tap, on « Revenir à la salle principale », brings the participant back to the
//       main room; without it the toolkit offers no return, and the participant is still
//       in the lesson and in the group; « Quitter le cours » at the top of the page asks
//       first and « Rester dans le cours » keeps the room;
//   G5. first pass: the teacher closes all groups; second pass: nobody closes them, the
//       timer does. Everybody is back in the main room;
//   G6. over the whole pass, for every participant: the page phase is in_room, the
//       address is the room, the room never reported « left » or « failed », the
//       connection states are only Reconnecting and Connected, the participant without a
//       group never moved, and after each return the toolbar has the controls it had
//       before the move (none missing; one that appears in addition is reported);
//   G7. (review N1 of #195) audio: after every arrival in a group, every return to the
//       main room and the teacher's visit, each participant who had computer audio has
//       it again, with the microphone in the state it had before the move (a working
//       microphone control, never « join audio »), within AUDIO_BACK_MS. Zoom's SDK
//       rejoins the audio by itself a few seconds after the move, without a tap (found
//       2026-11-17 in installed Chrome without the autoplay switch; the toolkit does not
//       rejoin it and the room does not either); how long it took is in the report.
// Then whiteboard and groups together: the timed read-only notice appears on both phones
// when the whiteboard opens; inside a group (no whiteboard there) the phone shows none;
// back in the main room the phone asks, the presenter answers and the notice appears
// again for about 8 s; the phone that stayed in the main room gets no new notice, since
// the whiteboard never left its screen.
// Media part (classroom polish: existing features that had no proof). The teacher runs in
// its own Chrome, which picks a tab titled TONE_TITLE when a share is started (a page of
// the teacher's that plays a 440 Hz tone; Chrome's audio output is disabled, so nothing
// is heard on the test machine). Every step clicks the toolkit's own controls:
//   M1. the teacher mutes the learner (participants panel, « Couper le micro »): the
//       learner is muted; whether the learner can unmute themself is recorded;
//   M2. « Couper tous les micros »: both learners are muted, the teacher is not; whether
//       each can unmute themself is recorded;
//   M3. share with computer sound: the SDK asks the browser for the shared tab's sound
//       (the « share tab audio » box of Chrome's picker), the browser hands back an
//       audio track, Zoom lists the teacher as sharing sound for each learner, and with
//       every microphone muted the learners receive audio while the share runs and none
//       before it; the teacher's own microphone during the share is recorded;
//   M4. annotation on the shared tab: a pencil stroke by the teacher appears on the
//       learner's screen, and a pencil stroke by the learner appears on the teacher's
//       (pixels counted in screenshots of the shared area); the phone's annotation
//       controls are recorded;
//   M5. no Content-Security-Policy refusal during the media part (stop condition S2).
// Hands part (PR D, « Lever la main »), by clicks on our own button and panel (no toolkit
// control involved), with the teacher, the learner and both phones:
//   H0. every learner has the button above the room, in the screen and covered by
//       nothing (computer and phones); the teacher has « Mains levées (0) »;
//   H1. the learner and a phone raise: the teacher sees both, in order, with a cue;
//   H2. a spoofed « lower » and « lower-all » sent by hand from a learner's page change
//       nothing;
//   H3. a late joiner: the teacher reloads and joins again; the list comes back in order;
//   H4. « Baisser » for one learner; H5. « Baisser toutes les mains »;
//   H6. a raised hand goes down when its learner moves into a group (no button inside;
//       back in the main room, hand down); a hand in the main room stays;
//   H7. a reconnection (reload) and H8. a leave take the hand away;
//   H9. nobody leaves the room by accident; the trace carries totals and states only.
// Room size (owner, Production, 2026-11-22: with the whiteboard open the board was a strip
// of about 200 px between the thumbnails and the toolkit's footer). The teacher and the
// learner use a 1440 × 900 window, the phones 390 × 844. The room harness sets the room
// in the app's own page frame and stylesheet (RoomFrame.jsx, globals.css, the admin
// layout's boxes), so the sizes are the app's. At each point below, for each participant
// named, the page needs no scroll, the room is inside the screen, the toolkit's footer is
// inside the room (on a phone after a tap, since Zoom hides the phone's controls after a
// few seconds) and « Quitter le cours » is on the screen:
//   L1. everybody after joining (gallery view);
//   L2. after « Ouvrir le tableau blanc », for the teacher and the learner: the whiteboard
//       canvas is at least LAYOUT.board (60 %) of the window's height and wholly on the
//       screen inside the room; the phone (the whiteboard as a picture, the read-only
//       notice over the top of the room) fits;
//   L3. during the teacher's tab share: the learner's view of the share is at least
//       LAYOUT.share (55 %) of the window's height and wholly on the screen inside the
//       room. 55, not 60: the toolkit draws a share in a 16:9 box at most 80 % of the
//       video area's width, so beside the 240 px menu of a 1440 px screen it cannot be
//       taller than about 59 %; the phone fits;
//   L4. the teacher with two raised hands listed above the room;
//   L5. the learner and the phone inside a group, and the teacher meanwhile.
// Two more, from the review of #210 (their rules are above the functions):
//   L0. before joining, at 1280 × 720, 1366 × 768, 1440 × 900, 390 × 844 and, on a phone in
//       landscape, 844 × 390, 667 × 375, 800 × 360 and 915 × 412: « Rejoindre
//       le cours » is wholly on the screen, inside the room, without any scroll;
//   L6. inside a group on the phone: no technical session name in the toolkit's header,
//       « Groupe n » instead; the toolkit's red leave button is hidden (UI/UX audit step 2,
//       P0-4) and the room bar has « Revenir à la salle principale » and « Quitter ».
// UI/UX audit step 2 (P0-3, P0-4, P2-8, P2-11):
//   P0-3. before joining on a phone (portrait 390 × 844, 390 × 664, 360 × 800 and the four
//       landscape sizes): the three device choices one per row, ≥ 44 px high, each with its
//       French name before it (« Haut-parleur », « Micro », « Caméra »); in portrait the two
//       preview buttons ≥ 44 px with « Son » / « Caméra » (without the caption under 37.5rem:
//       375 × 553, 360 × 560, 320 × 568; both buttons and their icons wholly visible in
//       the preview, L0); the test buttons give way under 47.5rem; « Same as System » nowhere (Chrome's
//       test devices have names, so it is rarely offered; the lifecycle test proves the
//       French text); on a computer none of this (the row of three as before);
//   G4 on the phone: no tap on any toolkit control; with the return allowed the bar's
//       « Revenir à la salle principale » brings the phone back; without it there is none;
//   G3: the teacher's help window is titled « Demande d’aide »;
//   M4c. « Ouvrir le tableau blanc » during a share asks to stop the share with « Annuler »
//       (not « Fermer »); « Annuler » keeps the share.
// Round 4 (P0 of the 2026-11-30 test), in the whiteboard half: R4-1, Zoom's template chooser
//   is closed by the room for the teacher and the learner, and the cloud-recording banner for
//   the teacher (the room's trace says so, before this script clears anything); R4-2, the
//   learner's computer shows the pen hint for about 8 s, the teacher and the phone do not. The
//   checks that disturb the session (a teacher reconnection, 200 s idle, the phone's « Voir en
//   grand ») are in test-online-zoom-round4.mjs.
// OL_CLASSROOM_LAYOUT_SHOTS=<directory> saves a screenshot at each of these points (the
// whiteboard's document name, which carries the session name, is masked).
// Over the whole run: no participant's console has the toolkit's decoded-token line, and
// each participant's trace says once per join that the groups timer correction is on;
// zero Content-Security-Policy refusals except the named whiteboard one (check 1).
// OL_CLASSROOM_PART=prejoin|whiteboard|groups|media|hands runs one part only, for repairs; such a
// run is reported as PARTIAL and is not a proof.
// OL_CLASSROOM_SHOTS=<directory> saves a screenshot per participant when the run breaks.
// Writes a JSON report (OL_ZOOM_CLASSROOM_REPORT, default
// scripts/.zoom-classroom-report.json, git-ignored). A failed assertion blocks the merge.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { buildRoomHarness, serveRoomHarness } from './lib/online-room-harness.mjs';
import { createZoomVideoProvider } from '../src/lib/online/provider/zoom-video.mjs';
import { WHITEBOARD_READ_ONLY_TEXT, WHITEBOARD_SOURCES, EXPECTED_CSP_REFUSAL, underWhiteboardSource } from '../src/lib/online/zoom-whiteboard.mjs';
import { NOTICE_MS } from '../src/lib/online/room-notice.mjs';

// The Production policy: next.config.mjs adds 'unsafe-eval' and the local Supabase hosts
// outside Production, so the configuration is evaluated the way the Production build does.
process.env.NODE_ENV = 'production';
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
const { default: nextConfig, ZOOM_WHITEBOARD_SOURCES } = await import('../next.config.mjs');

const envFile = process.env.OL_ENV_FILE || '.env.local';
const file = existsSync(envFile) ? Object.fromEntries(readFileSync(envFile, 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
})) : {};
const env = { ONLINE_VIDEO_PROVIDER_API_KEY: process.env.ONLINE_VIDEO_PROVIDER_API_KEY || file.ONLINE_VIDEO_PROVIDER_API_KEY,
  ONLINE_VIDEO_PROVIDER_API_SECRET: process.env.ONLINE_VIDEO_PROVIDER_API_SECRET || file.ONLINE_VIDEO_PROVIDER_API_SECRET };
if (!env.ONLINE_VIDEO_PROVIDER_API_KEY || !env.ONLINE_VIDEO_PROVIDER_API_SECRET) {
  console.error('SKIP zoom classroom: set ONLINE_VIDEO_PROVIDER_API_KEY and ONLINE_VIDEO_PROVIDER_API_SECRET in .env.local');
  process.exit(2);
}
const reportPath = process.env.OL_ZOOM_CLASSROOM_REPORT || 'scripts/.zoom-classroom-report.json';
setTimeout(() => { console.error('FAIL zoom classroom stalled'); process.exit(1); }, 25 * 60_000).unref();
const PART = ['prejoin', 'whiteboard', 'groups', 'media', 'hands', 'polish'].includes(process.env.OL_CLASSROOM_PART) ? process.env.OL_CLASSROOM_PART : 'all';

const git = args => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return null; } };
const zoom = createZoomVideoProvider(env);
const run = `ehtest-${randomBytes(6).toString('hex')}`;
const LABEL = { teacher: 'Test P.', learner: 'Test D.', phone: 'Test T.', phone2: 'Test U.' };
const ref = () => `00000000-0000-4000-8000-${randomBytes(6).toString('hex')}`;
const embed = async query => (await zoom.mintJoinToken({ roomRef: run, displayName: LABEL[query.person] || LABEL.learner, role: query.role === 'host' ? 'host' : 'participant',
  expiresAt: new Date(Date.now() + 70 * 60000).toISOString(), participantRef: ref(), lessonRef: query.lesson })).embed;

// The room path's headers, exactly as Next.js sends them (later rules win per key).
const roomHeaders = Object.entries(Object.fromEntries((await nextConfig.headers())
  .filter(rule => rule.source === '/(.*)' || rule.source === '/online/room/:path*').flatMap(rule => rule.headers.map(h => [h.key, h.value]))))
  .filter(([key]) => ['Content-Security-Policy', 'Permissions-Policy'].includes(key)).map(([key, value]) => ({ key, value }));
assert.equal(roomHeaders.length, 2, 'room CSP and Permissions-Policy found');
const policy = roomHeaders.find(h => h.key === 'Content-Security-Policy').value;
assert.ok(!policy.includes("'unsafe-eval'") && !policy.includes('127.0.0.1'), 'the Production policy, not the development one');

const report = { run: new Date().toISOString(), head: git(['rev-parse', 'HEAD']), workingTreeClean: git(['status', '--porcelain']) === '',
  policy, permissionsPolicy: roomHeaders.find(h => h.key === 'Permissions-Policy').value, whiteboardSources: ZOOM_WHITEBOARD_SOURCES, results: {}, people: {} };
const pass = (name, ok, detail = {}) => { report.results[name] = { ok, ...detail }; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(detail)); if (!ok) process.exitCode = 1; };

const harness = await buildRoomHarness({ fake: false });
const { server, origin } = await serveRoomHarness({ ...harness, embed, headers: roomHeaders });
const channel = process.env.OL_BROWSER_CHANNEL === 'chromium' ? undefined : (process.env.OL_BROWSER_CHANNEL || 'chrome');
const browser = await chromium.launch({ headless: true, channel, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
// The teacher's Chrome: a share picks the tab titled TONE_TITLE (Chrome's picker cannot be
// clicked headless; the fake picker would share a silent fake screen), and its sound is
// captured without being played on the test machine.
const TONE_TITLE = 'EH classroom tone';
const teacherBrowser = await chromium.launch({ headless: true, channel, ignoreDefaultArgs: ['--mute-audio'],
  args: ['--use-fake-device-for-media-stream', `--auto-select-tab-capture-source-by-title=${TONE_TITLE}`, '--autoplay-policy=no-user-gesture-required', '--disable-audio-output'] });
// Chrome's audio output is only disabled when the browser itself is not muted; both are checked in the report.
report.teacherBrowser = { tabCaptureByTitle: TONE_TITLE, audioOutput: 'disabled' };
const contexts = [];
const people = ['teacher', 'learner', 'phone'];
const everyone = [...people, 'phone2'];
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' };
// The one named refusal: script-src, « eval », from a script under an approved whiteboard source.
const underWhiteboard = url => underWhiteboardSource(url);

async function enter(page) {
  const join = page.getByRole('button', { name: 'Rejoindre le cours' });
  await join.waitFor({ timeout: 60000 });
  await page.locator('[data-testid="zoom-room"] button.bg-red-500, [data-testid="zoom-room"] button:has(svg)').first().click();
  await page.waitForTimeout(1500);
  await join.click();
  await page.waitForFunction(() => window.zmClient?.getSessionInfo?.().isInMeeting === true, null, { timeout: 90000 });
}
async function open(label, role, options, { from = role === 'host' ? teacherBrowser : browser, permissions = ['camera', 'microphone'], join = true } = {}) {
  const seen = report.people[label] = { connection: [], csp: [], expectedRefusals: [], trace: [], whiteboardHosts: [], whiteboardBuilds: [], elsewhere: [], jwtLines: 0, cameraMessages: [], readOnlyNotice: [], penNotice: [] };
  const context = await from.newContext({ permissions, acceptDownloads: true, ...options });
  contexts.push(context);
  // Every refusal is recorded; only the named one goes to `expectedRefusals`.
  const refused = entry => (entry.expected ? seen.expectedRefusals : seen.csp).push(entry);
  await context.exposeFunction('__cspBlocked', entry => refused({ via: 'event', directive: entry.directive, blocked: entry.blocked, source: entry.source.replace(/^(https:\/\/[^/]+\/web_client_whiteboard\/)[^/]+\//, '$1<build>/'),
    expected: entry.directive === 'script-src' && entry.blocked === 'eval' && underWhiteboard(entry.source) }));
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e =>
    window.__cspBlocked({ directive: e.effectiveDirective, blocked: String(e.blockedURI).split('?')[0].slice(0, 120), source: String(e.sourceFile || '').split('?')[0].slice(0, 160) })));
  // The read-only notice (owner, 2026-11-30: timed): when it appears and goes, on this
  // script's clock, kept across reloads of the page.
  await context.exposeFunction('__readOnlyNotice', shown => seen.readOnlyNotice.push({ at: Date.now(), shown }));
  // Round 4: the same for the laptop learner's pen hint.
  await context.exposeFunction('__penNotice', shown => seen.penNotice.push({ at: Date.now(), shown }));
  await context.addInitScript(() => {
    let last = false, pen = false;
    new MutationObserver(() => {
      const now = !!document.querySelector('[data-testid="room-whiteboard-readonly"]');
      if (now !== last) { last = now; window.__readOnlyNotice(now); }
      const penNow = !!document.querySelector('[data-testid="room-whiteboard-pen"]');
      if (penNow !== pen) { pen = penNow; window.__penNotice(penNow); }
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await context.newPage();
  page.on('console', message => {
    const text = message.text();
    const line = text.match(/^\[online room\] \S+ (.*)$/)?.[1];
    if (line) {
      const state = line.match(/^connection state=(\w+)(?: code=(\S+))?(?: reason=(.*))?/);
      if (state) seen.connection.push({ state: state[1], reason: state[3] });
      if (/^(whiteboard|csp blocked|room (left|failed|closed|move)|groups (open|timer)|group return warning|connection lost|end for all|chat message|(camera|devices) message|hands? )/.test(line)) seen.trace.push(line);
      if (line.startsWith('csp blocked')) refused({ via: 'trace', line, expected: /^csp blocked directive=script-src host=eval source=[a-z0-9-]+(\.[a-z0-9-]+)*\.zoom\.us expected=whiteboard-eval-probe$/.test(line) && line.endsWith(`expected=${EXPECTED_CSP_REFUSAL}`) });
    } else if (text.startsWith('[JWT]')) {
      seen.jwtLines++;
    } else if (/Content Security Policy/.test(text)) {
      refused({ via: 'console', text: text.replace(/\?[^'"\s]*/g, '').slice(0, 220), expected: /'unsafe-eval'/.test(text) && /script-src/.test(text) && underWhiteboard(message.location()?.url) });
    }
  });
  page.on('request', request => {
    const url = request.url();
    if (!url.includes('/web_client_whiteboard/')) return;
    const host = new URL(url).host, build = url.split('/web_client_whiteboard/')[1].split('/')[0];
    if (!seen.whiteboardHosts.includes(host)) seen.whiteboardHosts.push(host);
    if (!seen.whiteboardBuilds.includes(build)) seen.whiteboardBuilds.push(build);
  });
  // Any document other than the room (the stand-in portal of the harness, for instance).
  page.on('framenavigated', frame => { if (frame === page.mainFrame() && new URL(frame.url()).pathname !== '/') seen.elsewhere.push(new URL(frame.url()).pathname); });
  await page.goto(`${origin}/?lesson=l1&person=${label}&role=${role}`);
  if (join) await enter(page);
  return page;
}

const BOARD = '#uikit-whiteboard-container';
const boardState = page => page.evaluate(() => {
  const board = window.zmClient?.getWhiteboardClient?.();
  const labels = [...document.querySelectorAll('button, [role="button"], [role="menuitem"], a')].map(el => (el.getAttribute('aria-label') || el.title || el.textContent || '').trim()).filter(Boolean);
  return { status: board?.getWhiteboardStatus?.(), enabled: board?.isWhiteboardEnabled?.(), canvas: !!document.querySelector('#uikit-whiteboard-container canvas'),
    drawingTools: labels.filter(l => /^(Stylo|Pense-bête|Tous les outils|Effacer la page|Annuler|Rétablir)$/.test(l)), exportControls: labels.filter(l => /export/i.test(l)).map(l => l.slice(0, 40)),
    readOnlyLine: document.querySelector('[data-testid="room-whiteboard-readonly"]')?.textContent || null,
    sharers: (window.zmClient?.getAllUser?.() || []).filter(u => u.sharerOn).map(u => u.displayName), phase: window.__phase,
    inMeeting: !!window.zmClient?.getSessionInfo?.().isInMeeting };
});
const until = async (page, test, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (test(await boardState(page))) return true; await page.waitForTimeout(500); } return false; };
// The timed read-only notice (owner, 2026-11-30) on `label`'s page: it appeared at or after
// `since` (within `ms`) and went by itself NOTICE_MS later (LINE_SPAN allows for the
// timer and the observer). `{ appeared, seconds, timed }`, from the page's own log.
const LINE_SPAN = [NOTICE_MS - 1000, NOTICE_MS + 3000];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function readOnlyNotice(label, since, ms = 30000) {
  const log = () => report.people[label].readOnlyNotice;
  // Each wait reads the log at least once: a check made after the notice already went
  // (5b runs after the strokes) finds both entries at once.
  const first = async (find, until) => { for (;;) { const found = find(); if (found || Date.now() >= until) return found || null; await pause(250); } };
  const shown = await first(() => log().find(e => e.shown && e.at >= since), Date.now() + ms);
  if (!shown) return { appeared: false, seconds: null, timed: false };
  const gone = await first(() => log().find(e => !e.shown && e.at > shown.at), shown.at + LINE_SPAN[1] + 2000);
  const lasted = gone ? gone.at - shown.at : null;
  return { appeared: true, seconds: lasted === null ? null : Math.round(lasted / 100) / 10, timed: lasted !== null && lasted >= LINE_SPAN[0] && lasted <= LINE_SPAN[1] };
}
// Whether the notice appeared on `label`'s page between `from` and `to`.
const noticeBetween = (label, from, to = Date.now()) => report.people[label].readOnlyNotice.some(e => e.shown && e.at >= from && e.at <= to);
// Zoom's whiteboard opens with a template chooser and a tool tip over the canvas.
async function clearOverlays(page) {
  for (let round = 0; round < 3; round++) {
    const close = page.locator(`${BOARD} [role="dialog"] button[aria-label="Fermer"], [role="dialog"] button[aria-label="Fermer"], ${BOARD} button[aria-label="Fermer"]`);
    for (let i = (await close.count()) - 1; i >= 0; i--) await close.nth(i).click({ timeout: 1500 }).catch(() => {});
    await page.getByRole('button', { name: 'OK', exact: true }).first().click({ timeout: 800 }).catch(() => {});
    await page.waitForTimeout(400);
  }
}
// The lower canvas holds the drawing. Remember it, then count the pixels that changed.
const snapshot = page => page.evaluate(() => {
  const canvas = document.querySelector('#uikit-whiteboard-container canvas.lower-canvas') || document.querySelector('#uikit-whiteboard-container canvas');
  if (!canvas) return false;
  window.__boardBefore = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  return true;
});
const changedPixels = page => page.evaluate(() => {
  const canvas = document.querySelector('#uikit-whiteboard-container canvas.lower-canvas') || document.querySelector('#uikit-whiteboard-container canvas');
  const before = window.__boardBefore;
  if (!canvas || !before) return -1;
  const now = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  if (now.length !== before.length) return now.length;
  let changed = 0;
  for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - before[i]) + Math.abs(now[i + 1] - before[i + 1]) + Math.abs(now[i + 2] - before[i + 2]) > 60) changed++;
  return changed;
});
// The undo control, by its accessible name (French interface; English as a fallback).
const UNDO = '#uikit-whiteboard-container button[aria-label="Annuler"], #uikit-whiteboard-container button[aria-label="Undo"]';
const undoState = page => page.evaluate(selector => { const b = document.querySelector(selector); return b ? (!b.disabled && b.getAttribute('aria-disabled') !== 'true') : null; }, UNDO);
const boardControls = page => page.evaluate(() => [...document.querySelectorAll('#uikit-whiteboard-container button')].filter(b => b.offsetParent !== null).map(b => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim().slice(0, 30)).filter(Boolean).slice(0, 40));
// A pointer drag with the pen, in a free part of the canvas. The pen is chosen with the
// whiteboard's own keyboard shortcut (« p »), which does not depend on where Zoom puts
// the pen in its toolbar or on what it is called; the toolbar moved between two Zoom
// builds on 2026-11-16. When the stroke does not register, the error says what the
// whiteboard offers now, so the step can be repaired quickly.
async function stroke(page, who, yFraction) {
  await clearOverlays(page);
  const canvas = page.locator(`${BOARD} canvas.upper-canvas, ${BOARD} canvas`).last();
  const box = await canvas.boundingBox({ timeout: 15000 }).catch(() => null);
  if (!box) throw new Error(`${who} stroke: no whiteboard canvas found under ${BOARD} (Zoom changed the whiteboard markup?)`);
  const undoBefore = await undoState(page);
  if (undoBefore === null) throw new Error(`${who} stroke: the undo control (aria-label « Annuler » or « Undo ») is not in the whiteboard any more; controls now: ${JSON.stringify(await boardControls(page))}`);
  // A click on an empty part of the canvas gives it the keyboard; then the pen shortcut.
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * (yFraction - 0.12));
  await page.keyboard.press('p');
  await page.waitForTimeout(500);
  const y = box.y + box.height * yFraction, x0 = box.x + box.width * 0.42, x1 = box.x + box.width * 0.72;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let step = 1; step <= 24; step++) await page.mouse.move(x0 + (x1 - x0) * step / 24, y + Math.sin(step / 3) * 18);
  await page.mouse.up();
  await page.waitForTimeout(800);
  const undoAfter = await undoState(page);
  if (!undoAfter) throw new Error(`${who} stroke: the pen shortcut « p » and a drag did not make undo available (shortcut changed, or the canvas did not take the keyboard); controls now: ${JSON.stringify(await boardControls(page))}`);
  await page.keyboard.press('Escape');
  return { undoBefore, undoAfter, pen: 'keyboard shortcut p' };
}
const changedWithin = async (page, ms = 20000) => { let changed = 0; for (const end = Date.now() + ms; Date.now() < end;) { changed = await changedPixels(page); if (changed > 150) break; await page.waitForTimeout(500); } return changed; };

// ---- Room size (L1–L5) ----
const LAPTOP = { width: 1440, height: 900 };
const LAYOUT = { board: 0.6, share: 0.55 };
report.layout = { window: LAPTOP, phone: PHONE.viewport, thresholds: LAYOUT, points: {} };
// The page's boxes: the room, the toolkit's footer, the whiteboard canvas (its largest),
// the learner's share view (the toolkit's 16:9 share box, when it is shown) and the leave link.
const layoutOf = page => page.evaluate(() => {
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } : null; };
  const shown = el => !!el && getComputedStyle(el).visibility === 'visible';
  const room = document.querySelector('[data-testid="zoom-room"]');
  const board = [...document.querySelectorAll('#uikit-whiteboard-container canvas')].map(box).filter(Boolean).sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
  const share = [...(room?.querySelectorAll('div.group.bg-opacity-50') || [])].filter(el => shown(el) && shown(el.parentElement)).map(box).filter(Boolean)[0] || null;
  return { viewport: { width: innerWidth, height: innerHeight }, scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    room: box(room), footer: box(room?.querySelector('footer')), board, share, leave: box(document.querySelector('[data-testid="room-leave"]')) };
});
const inside = (inner, outer, slack = 1) => !!(inner && outer && inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack);
const screenOf = l => ({ x: 0, y: 0, width: l.viewport.width, height: l.viewport.height });
const fits = l => l.scroll.height <= l.viewport.height + 1 && l.scroll.width <= l.viewport.width + 1 && inside(l.room, screenOf(l)) && inside(l.footer, l.room) && inside(l.leave, screenOf(l));
// Zoom hides a phone's controls a few seconds after the last touch; a tap on the room shows them.
async function layoutNow(page) {
  let l = await layoutOf(page);
  if (l.viewport.width < 768 && l.room && !inside(l.footer, l.room)) {
    await page.mouse.click(l.room.x + l.room.width / 2, l.room.y + l.room.height * 0.35);
    await page.waitForTimeout(800);
    l = await layoutOf(page);
  }
  return l;
}
// L0. Before joining: the toolkit's device screen at each window size. « Rejoindre le
// cours » is wholly on the screen and inside the room without any scroll (the card is at
// its top, and the button is what a click at its centre reaches); the locked name and
// the three device choices are on the screen too, and the camera preview keeps a usable
// size. Nobody joins: these pages never enter the Zoom session.
const PREJOIN_SIZES = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }];
// Phones in landscape (UI/UX audit of 2026-11-29, P0-2): the two-column card.
const PREJOIN_LANDSCAPE = [{ width: 844, height: 390 }, { width: 667, height: 375 }, { width: 800, height: 360 }, { width: 915, height: 412 }];
const PREJOIN_PREVIEW_MIN = 90;
// Phones in portrait (UI/UX audit step 2): the smaller heights too.
// The short ones (review of #244, B1): 375 × 553, 360 × 560 and 320 × 568, phones in a browser with its bars.
const PREJOIN_PORTRAIT = [{ width: 390, height: 844 }, { width: 390, height: 664 }, { width: 360, height: 800 }, { width: 375, height: 553 }, { width: 360, height: 560 }, { width: 320, height: 568 }];
const DEVICE_NAMES = ['Haut-parleur', 'Micro', 'Caméra'];
const prejoinOf = page => page.evaluate(() => {
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } : null; };
  const join = document.querySelector('#uikit-preview-join-button');
  const card = document.querySelector('#uikit-preview-title')?.parentElement;
  const centre = join ? (b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))(join.getBoundingClientRect()) : null;
  const name = document.querySelector('#uikit-preview-name-input');
  return { viewport: { width: innerWidth, height: innerHeight }, scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    room: box(document.querySelector('[data-testid="zoom-room"]')), join: box(join), joinReached: !!join && !!centre && (centre === join || join.contains(centre)),
    card: box(card), cardScrollTop: card ? Math.round(card.scrollTop + (card.parentElement?.scrollTop || 0)) : null,
    name: box(name), nameLocked: !!name && name.disabled === true && name.value.length > 0,
    devices: ['#uikit-preview-speaker-select', '#uikit-preview-mic-select', '#uikit-preview-camera-select'].map(id => box(document.querySelector(id))),
    preview: box(document.querySelector('[data-testid="zoom-room"] video-player-container')?.parentElement),
    previewButtons: ['#uikit-preview-mic-button', '#uikit-preview-camera-button'].map(id => box(document.querySelector(id))),
    // Each preview button and its icon as the screen shows them: the visible part (clipped by every
    // ancestor that hides its overflow) must be the whole box (review of #244, B1).
    previewClip: ['#uikit-preview-mic-button', '#uikit-preview-camera-button'].map(id => {
      const button = document.querySelector(id);
      if (!button) return null;
      const visible = el => { let r = el.getBoundingClientRect(), v = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        for (let a = el.parentElement; a; a = a.parentElement) { const c = getComputedStyle(a); if (c.overflow !== 'visible' || c.overflowX !== 'visible' || c.overflowY !== 'visible') { const q = a.getBoundingClientRect(); v = { l: Math.max(v.l, q.left), t: Math.max(v.t, q.top), r: Math.min(v.r, q.right), b: Math.min(v.b, q.bottom) }; } }
        return { whole: v.r - v.l >= r.width - 0.5 && v.b - v.t >= r.height - 0.5, width: Math.round(r.width), height: Math.round(r.height) }; };
      const icon = button.querySelector('svg');
      return { button: visible(button), icon: icon ? visible(icon) : null };
    }),
    // UI/UX audit step 2, P0-3.
    labels: ['speaker', 'mic', 'camera'].map(name => { const select = document.querySelector(`#uikit-preview-${name}-select`); const c = select ? getComputedStyle(select.parentElement, '::before').content : 'none'; return c && c !== 'none' && c !== 'normal' ? c.replace(/^"|"$/g, '') : null; }),
    captions: ['mic', 'camera'].map(name => { const b = document.querySelector(`#uikit-preview-${name}-button`); const c = b ? getComputedStyle(b, '::after').content : 'none'; return c && c !== 'none' && c !== 'normal' ? c.replace(/^"|"$/g, '') : null; }),
    optionTexts: [...document.querySelectorAll('#uikit-preview-speaker-select option, #uikit-preview-mic-select option')].map(o => o.textContent.trim()) };
});
// P0-3 on a phone: one choice per row (same left edge, each below the other), ≥ 44 px, its
// French name before it; in portrait the preview buttons ≥ 44 px with their caption.
// Everywhere: no « Same as System ». On a computer: no name, no caption, one row.
const deviceRowsGood = (l, phone, portrait) => {
  const [a, b, c] = l.devices;
  if (!a || !b || !c || l.optionTexts.includes('Same as System')) return false;
  if (!phone) return l.labels.every(x => x === null) && l.captions.every(x => x === null) && a.y === b.y && b.y === c.y;
  return l.labels.join('|') === DEVICE_NAMES.join('|') && l.devices.every(d => d.height >= 44) && a.y < b.y && b.y < c.y && a.x === b.x && b.x === c.x
    && (!portrait || (l.previewButtons.every(x => x && x.height >= 44) && (l.viewport.height >= 600 ? l.captions.join('|') === 'Son|Caméra' : l.captions.every(x => x === null))));
};
const prejoinGood = l => { const screen = screenOf(l); return l.scroll.height <= l.viewport.height + 1 && l.scroll.width <= l.viewport.width + 1
  && inside(l.room, screen) && inside(l.join, screen) && inside(l.join, l.room) && l.joinReached && l.cardScrollTop === 0
  && inside(l.name, screen) && l.nameLocked && l.devices.every(d => inside(d, screen) && inside(d, l.room))
  && inside(l.preview, l.room) && l.preview.height >= PREJOIN_PREVIEW_MIN && l.previewButtons.every(b => inside(b, l.preview))
  && l.previewClip.every(c => c && c.button.whole && (!c.icon || c.icon.whole)); };
async function prejoinCheck() {
  const seen = {};
  const look = async (page, key) => {
    await page.getByRole('button', { name: 'Rejoindre le cours' }).waitFor({ timeout: 60000 });
    let l = await prejoinOf(page);
    for (const end = Date.now() + 10000; !prejoinGood(l) && Date.now() < end;) { await page.waitForTimeout(500); l = await prejoinOf(page); }
    const phone = l.viewport.width < 1024, portrait = l.viewport.height > l.viewport.width;
    seen[key] = { ok: prejoinGood(l), rows: deviceRowsGood(l, phone, portrait), ...l };
    if (process.env.OL_CLASSROOM_LAYOUT_SHOTS) await page.screenshot({ path: `${process.env.OL_CLASSROOM_LAYOUT_SHOTS}/L0-${key}.png`, mask: [page.getByText(/ehtest-/)] }).catch(() => {});
  };
  const visit = async (options, sizes) => {
    const context = await browser.newContext({ permissions: ['camera', 'microphone'], ...options });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}/?lesson=l0&person=learner&role=participant`);
      for (const size of sizes) { await page.setViewportSize(size); await page.waitForTimeout(600); await look(page, `${size.width}x${size.height}`); }
    } finally { await context.close().catch(() => {}); }
  };
  await visit({ viewport: PREJOIN_SIZES[0] }, PREJOIN_SIZES);
  await visit(PHONE, PREJOIN_PORTRAIT);
  await visit({ ...PHONE, viewport: PREJOIN_LANDSCAPE[0] }, PREJOIN_LANDSCAPE);
  report.layout.points['L0. before joining'] = seen;
  pass(`L0. before joining, at ${Object.keys(seen).join(', ')}: « Rejoindre le cours » is wholly on the screen and inside the room without any scroll; the locked name, the three device choices and the camera preview (≥ ${PREJOIN_PREVIEW_MIN} px) are on the screen`,
    Object.values(seen).every(entry => entry.ok), Object.fromEntries(Object.entries(seen).map(([key, entry]) => [key, { ok: entry.ok, room: entry.room, join: entry.join, joinReached: entry.joinReached, cardScrollTop: entry.cardScrollTop, preview: entry.preview, nameLocked: entry.nameLocked, devices: entry.devices.map(d => d && d.y + d.height) }])));
  pass(`P0-3. before joining on a phone (${Object.keys(seen).filter(k => +k.split('x')[0] < 1024).join(', ')}): one device choice per row, ≥ 44 px, with « ${DEVICE_NAMES.join(' », « ')} » before it; in portrait the preview buttons ≥ 44 px with « Son » / « Caméra » (no caption under 600 px high); « Same as System » nowhere${Object.values(seen).some(entry => entry.optionTexts.includes('Identique au système')) ? ', « Identique au système » instead' : ' (this browser\'s devices have names, so the toolkit offers no system default here; the French text is proven by the lifecycle test)'}; on a computer (${Object.keys(seen).filter(k => +k.split('x')[0] >= 1024).join(', ')}) the row of three as before`,
    Object.values(seen).every(entry => entry.rows), Object.fromEntries(Object.entries(seen).map(([key, entry]) => [key, { rows: entry.rows, labels: entry.labels, captions: entry.captions, heights: entry.devices.map(d => d && d.height), ys: entry.devices.map(d => d && d.y), previewButtons: entry.previewButtons.map(b => b && b.height), defaultShown: [...new Set(entry.optionTexts.filter(t => /syst/i.test(t)))] }])));
}
// L6. Inside a group on a phone (review of #210, item 7 and N5): the toolkit's phone
// header prints the session's technical name and Zoom's own name for the group, and the
// two together pushed its red leave button off the header. Read after a tap (Zoom hides
// the header with the controls): no text of the header that a person can see carries the
// run's session name or « Subsession »; the leave button is wholly on the screen, inside
// the header, and is what a tap at its centre reaches; what the room prints instead
// (`label`) is « Groupe » and the group's number.
const phoneHeaderOf = page => page.evaluate(session => {
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } : null; };
  const header = document.querySelector('#uikit-mobile-header');
  if (!header) return null;
  const seenBy = el => { for (let e = el; e && e !== header.parentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility !== 'visible' || parseFloat(c.fontSize) === 0 || parseFloat(c.opacity) === 0) return false; } return true; };
  const texts = [];
  for (const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT); walker.nextNode();) {
    const node = walker.currentNode, text = node.textContent.trim();
    if (text && seenBy(node.parentElement) && (r => r.width > 0 && r.height > 0)((range => (range.selectNodeContents(node), range.getBoundingClientRect()))(document.createRange()))) texts.push(text);
  }
  // Text the room's style prints (a ::before with its own size, on an element whose own text is at size 0).
  const shownBox = el => { for (let e = el; e && e !== header.parentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility !== 'visible' || parseFloat(c.opacity) === 0) return false; } return true; };
  const added = [...header.querySelectorAll('*')].flatMap(el => ['::before', '::after'].map(pseudo => { const c = getComputedStyle(el, pseudo); return shownBox(el) && parseFloat(c.fontSize) > 0 ? c.content : 'none'; })).filter(c => c && c !== 'none' && c !== 'normal').map(c => c.replace(/^"|"$/g, ''));
  const leave = header.querySelector('button.bg-red-500');
  const reached = el => { if (!el) return false; const b = el.getBoundingClientRect(); const centre = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!centre && (centre === el || el.contains(centre)); };
  const back = document.querySelector('[data-testid="room-group-back"]'), quit = document.querySelector('[data-testid="room-leave"]');
  const all = [...texts, ...added];
  return { viewport: { width: innerWidth, height: innerHeight }, header: box(header), toolkitLeave: leave ? getComputedStyle(leave).display : 'absent',
    back: box(back), backText: back?.innerText.trim() || null, backReached: reached(back), quit: box(quit), quitText: quit?.innerText.trim() || null, quitReached: reached(quit),
    technical: all.filter(text => text.includes(session) || /subsession/i.test(text)).map(text => text.replace(session, '<session>')), label: added.join(' ') || null, texts: texts.map(text => text.replace(session, '<session>')) };
}, run);
async function phoneGroupHeaderCheck(phone) {
  const good = h => !!h && h.technical.length === 0 && /^Groupe( \d+)?$/.test(h.label || '') && h.toolkitLeave === 'none'
    && h.backText === 'Revenir à la salle principale' && inside(h.back, screenOf(h)) && h.back.height >= 44 && h.backReached && inside(h.quit, screenOf(h)) && h.quitReached;
  let h = null;
  for (const end = Date.now() + 15000; Date.now() < end;) {
    const l = await layoutOf(phone);
    await phone.mouse.click(l.room.x + l.room.width / 2, l.room.y + l.room.height * 0.35);
    await phone.waitForTimeout(700);
    h = await phoneHeaderOf(phone);
    if (good(h)) break;
  }
  if (process.env.OL_CLASSROOM_LAYOUT_SHOTS) await phone.screenshot({ path: `${process.env.OL_CLASSROOM_LAYOUT_SHOTS}/L6-phone.png`, mask: [phone.getByText(/ehtest-/)] }).catch(() => {});
  report.layout.points['L6. the phone header in a group'] = h;
  pass('L6. inside a group on a phone (390 × 844): the toolkit\'s header shows no technical session name and no « Subsession » but « Groupe n »; its red leave button is hidden (step 2, P0-4) and the room bar has « Revenir à la salle principale » (≥ 44 px) and « Quitter », both on the screen and reached by a tap', good(h), h || {});
}
// `wanted[who]`: 'board' or 'share' when that view must be big; polled, since the whiteboard
// and the share settle to their size a moment after they appear.
async function layoutCheck(name, people, wanted = {}) {
  const seen = {};
  for (const [who, page] of Object.entries(people)) {
    const need = wanted[who];
    const good = l => fits(l) && (!need || (inside(l[need], screenOf(l)) && inside(l[need], l.room) && l[need].height >= LAYOUT[need] * l.viewport.height));
    let l = await layoutNow(page);
    for (const end = Date.now() + 15000; !good(l) && Date.now() < end;) { await page.waitForTimeout(500); l = await layoutNow(page); }
    seen[who] = { ok: good(l), ...l, ...(need ? { [`${need}Share`]: l[need] ? Math.round(l[need].height / l.viewport.height * 1000) / 10 + ' %' : null } : {}) };
    if (process.env.OL_CLASSROOM_LAYOUT_SHOTS) await page.screenshot({ path: `${process.env.OL_CLASSROOM_LAYOUT_SHOTS}/${name.split('.')[0]}-${who}.png`, mask: [page.getByText(/ehtest-/)] }).catch(() => {});
  }
  report.layout.points[name] = seen;
  pass(`${name}: no page scroll, the room on the screen, the toolkit's footer inside the room, « Quitter le cours » on the screen${Object.keys(wanted).length ? `; ${Object.entries(wanted).map(([who, need]) => `${who}'s ${need === 'board' ? 'whiteboard canvas' : 'share view'} ≥ ${Math.round(LAYOUT[need] * 100)} % of the window's height, wholly on the screen`).join(', ')}` : ''}`,
    Object.values(seen).every(entry => entry.ok), Object.fromEntries(Object.entries(seen).map(([who, entry]) => [who, { ok: entry.ok, viewport: entry.viewport, scroll: entry.scroll, room: entry.room, footer: entry.footer, ...(wanted[who] ? { [wanted[who]]: entry[wanted[who]], share: entry[`${wanted[who]}Share`] } : {}) }])));
}

async function whiteboardHalf(pages) {
  const { teacher, learner, phone } = pages;
  const before = { teacher: await boardState(teacher), learner: await boardState(learner), phone: await boardState(phone) };

  // 2. Start, through the toolkit's own button.
  const boardOpenedAt = Date.now();
  await teacher.getByRole('button', { name: 'Ouvrir le tableau blanc' }).first().click({ timeout: 15000 });
  const started = { teacher: await until(teacher, s => s.status === 2 && s.canvas, 60000), learner: await until(learner, s => s.status === 2 && s.canvas, 60000) };
  pass('2. the teacher starts the whiteboard with the toolkit button; in progress for teacher and learner', started.teacher && started.learner,
    { started, button: 'Ouvrir le tableau blanc', hostsLoaded: Object.fromEntries(people.map(p => [p, report.people[p].whiteboardHosts])), builds: [...new Set(people.flatMap(p => report.people[p].whiteboardBuilds))] });
  const hosts = [...new Set(people.flatMap(p => report.people[p].whiteboardHosts))];
  pass('the whiteboard program came from a source the shipped header lists', hosts.length > 0 && hosts.every(host => underWhiteboardSource(`https://${host}/web_client_whiteboard/`)) && JSON.stringify(ZOOM_WHITEBOARD_SOURCES) === JSON.stringify([...WHITEBOARD_SOURCES]), { hosts, sources: ZOOM_WHITEBOARD_SOURCES });
  await teacher.waitForTimeout(4000);
  // Round 4, item 1: Zoom's template chooser (teacher and learner) and the cloud-recording
  // banner (teacher) are closed by the room itself, with Zoom's own button, before this script
  // touches anything (clearOverlays below stays as a safety net for other popups).
  const overlaysNow = page => page.evaluate(() => ({ chooser: [...document.querySelectorAll('#uikit-whiteboard-container [class*="_popupOutlet_"] > [class*="_cardInMeeting_"]')].filter(el => el.offsetParent !== null).length,
    banner: [...document.querySelectorAll('#uikit-whiteboard-container [class*="_alertOutlet_"] [role="alert"]')].filter(el => /cloud est désactivé/.test(el.textContent)).length }));
  const overlayTrace = label => report.people[label].trace.filter(line => line.startsWith('whiteboard overlay'));
  const overlays = { teacher: { ...await overlaysNow(teacher), trace: overlayTrace('teacher') }, learner: { ...await overlaysNow(learner), trace: overlayTrace('learner') } };
  pass('R4-1. the whiteboard template chooser is closed by the room for the teacher and the learner, and the cloud-recording banner for the teacher',
    overlays.teacher.chooser === 0 && overlays.learner.chooser === 0 && overlays.teacher.banner === 0
      && overlays.teacher.trace.includes('whiteboard overlay closed=chooser') && overlays.learner.trace.includes('whiteboard overlay closed=chooser'), overlays);
  // Round 4, item 2: the pen hint, on the learner's computer only, timed like the other notices.
  const penSeen = label => report.people[label].penNotice.filter(e => e.at >= boardOpenedAt);
  const penShown = penSeen('learner').find(e => e.shown), penGone = penShown && penSeen('learner').find(e => !e.shown && e.at > penShown.at);
  const penWait = Date.now() + NOTICE_MS + 4000;
  while (penShown && !report.people.learner.penNotice.some(e => !e.shown && e.at > penShown.at) && Date.now() < penWait) await pause(500);
  const penEnd = report.people.learner.penNotice.find(e => penShown && !e.shown && e.at > penShown.at);
  const penSeconds = penShown && penEnd ? (penEnd.at - penShown.at) / 1000 : null;
  pass('R4-2. the learner\'s computer shows the pen hint when the whiteboard opens, gone by itself after about 8 s; not the teacher, not the phone',
    !!penShown && penSeconds !== null && penSeconds * 1000 >= LINE_SPAN[0] && penSeconds * 1000 <= LINE_SPAN[1] && !penSeen('teacher').some(e => e.shown) && !penSeen('phone').some(e => e.shown),
    { learner: { appeared: !!penShown, seconds: penSeconds, goneBeforeCheck: !!penGone }, teacher: penSeen('teacher').length, phone: penSeen('phone').length });
  await clearOverlays(teacher); await clearOverlays(learner);
  await layoutCheck('L2. the whiteboard is open', { teacher, learner, phone }, { teacher: 'board', learner: 'board' });

  // 3. A real stroke by the teacher reaches the learner.
  await snapshot(learner);
  const teacherStroke = await stroke(teacher, 'teacher', 0.45);
  const learnerSaw = await changedWithin(learner);
  pass('3. teacher stroke: undo becomes available to the teacher and the learner\'s canvas changes', !teacherStroke.undoBefore && teacherStroke.undoAfter && learnerSaw > 150, { ...teacherStroke, learnerCanvasPixelsChanged: learnerSaw });

  // 4. A real stroke by the learner reaches the teacher (D3: learners on a computer draw).
  await snapshot(teacher);
  const learnerStroke = await stroke(learner, 'learner', 0.7);
  const teacherSaw = await changedWithin(teacher);
  pass('4. learner stroke: undo becomes available to the learner and the teacher\'s canvas changes', !learnerStroke.undoBefore && learnerStroke.undoAfter && teacherSaw > 150, { ...learnerStroke, teacherCanvasPixelsChanged: teacherSaw });

  // 5. The phone: no canvas, the whiteboard as a share stream, the read-only line.
  const phoneGotShare = await until(phone, s => s.sharers.includes(LABEL.teacher), 20000);
  const phoneNotice = await readOnlyNotice('phone', boardOpenedAt);
  const phoneNow = await boardState(phone), teacherBoard = await boardState(teacher);
  pass('5a. phone: isWhiteboardEnabled() false, whiteboard received as a share stream, no canvas and no drawing tool',
    before.phone.enabled === false && phoneNow.enabled === false && phoneGotShare && !phoneNow.canvas && phoneNow.drawingTools.length === 0,
    { enabled: phoneNow.enabled, sharers: phoneNow.sharers, canvas: phoneNow.canvas, drawingTools: phoneNow.drawingTools });
  pass('5b. phone: the read-only notice appears when the whiteboard opens and goes by itself after about 8 s, the whiteboard still open',
    phoneNotice.appeared && phoneNotice.timed && teacherBoard.status === 2 && phoneNow.readOnlyLine === null, { ...phoneNotice, teacherWhiteboardStatus: teacherBoard.status, lineNow: phoneNow.readOnlyLine });
  // 5c. A phone that joins while the whiteboard is already open (review B3).
  const lateAt = Date.now();
  const phone2 = await open('phone2', 'participant', PHONE);
  pages.phone2 = phone2;
  const lateShare = await until(phone2, s => s.sharers.includes(LABEL.teacher), 20000);
  const lateNotice = await readOnlyNotice('phone2', lateAt, 40000);
  pass('5c. a phone that joins while the whiteboard is open gets the share stream and the read-only notice, gone by itself after about 8 s', lateShare && lateNotice.appeared && lateNotice.timed, { share: lateShare, ...lateNotice });
  // 5d. The first phone reloads its page while the whiteboard is open.
  const reloadAt = Date.now();
  await phone.reload();
  await enter(phone);
  const reloadShare = await until(phone, s => s.sharers.includes(LABEL.teacher), 20000);
  const reloadNotice = await readOnlyNotice('phone', reloadAt, 40000);
  pass('5d. the phone shows the read-only notice again after a reload of its page, gone by itself after about 8 s', reloadShare && reloadNotice.appeared && reloadNotice.timed, { share: reloadShare, ...reloadNotice });
  const desktopLines = { teacher: (await boardState(teacher)).readOnlyLine, learner: (await boardState(learner)).readOnlyLine };
  pass('the read-only line is not shown on a device that has the canvas', desktopLines.teacher === null && desktopLines.learner === null, desktopLines);
  pass('whiteboard capability traced at each join, from the SDK', ['yes', 'yes', 'no'].every((want, i) => { const lines = report.people[people[i]].trace.filter(l => l.startsWith('whiteboard available')); return lines.length >= 1 && lines.every(l => l === `whiteboard available available=${want} source=sdk`); }),
    Object.fromEntries(people.map(p => [p, report.people[p].trace.filter(l => l.startsWith('whiteboard available'))])));

  // 6. Export: nothing for the learner (also inside Zoom's own menus); a PDF for the teacher.
  await clearOverlays(learner);
  const learnerExport = new Set((await boardState(learner)).exportControls);
  const menus = learner.locator(`${BOARD} button[aria-label="Plus d'options"]`);
  for (let i = 0; i < await menus.count(); i++) {
    await menus.nth(i).click({ timeout: 3000 }).catch(() => {});
    await learner.waitForTimeout(700);
    for (const label of (await boardState(learner)).exportControls) learnerExport.add(label);
    await learner.keyboard.press('Escape');
    await learner.waitForTimeout(300);
  }
  pass('6a. the learner has no export control (toolkit or whiteboard menus)', learnerExport.size === 0, { exportControls: [...learnerExport], menusOpened: await menus.count() });
  await clearOverlays(teacher);
  const download = teacher.waitForEvent('download', { timeout: 60000 }).then(async d => ({ name: d.suggestedFilename().replace(run, '<session>'), failure: await d.failure() }), error => ({ error: String(error.message).slice(0, 120) }));
  await teacher.getByRole('button', { name: 'Fermer le tableau blanc' }).first().click({ timeout: 10000 });
  await teacher.getByRole('button', { name: 'Exporter et fermer' }).first().click({ timeout: 10000 });
  const exported = await download;
  pass('6b. the teacher\'s PDF export downloads a file', /\.pdf$/i.test(exported.name || '') && !exported.failure, exported);

  // 7. Stop: everyone back on the camera view; the connection never left Connected.
  const stopped = { teacher: await until(teacher, s => s.status === 0 && !s.canvas, 30000), learner: await until(learner, s => s.status === 0 && !s.canvas, 30000),
    phone: await until(phone, s => s.sharers.length === 0 && s.readOnlyLine === null, 30000), phone2: await until(phone2, s => s.sharers.length === 0 && s.readOnlyLine === null, 30000) };
  const after = Object.fromEntries(await Promise.all(everyone.map(async p => [p, await boardState(pages[p])])));
  pass('7. stop: everyone is back on the camera view and still in the room', Object.values(stopped).every(Boolean) && everyone.every(p => after[p].inMeeting && after[p].phase === 'in_room' && after[p].readOnlyLine === null),
    { stopped, after: Object.fromEntries(everyone.map(p => [p, { status: after[p].status, canvas: after[p].canvas, sharers: after[p].sharers, phase: after[p].phase }])) });
  pass('7. the connection never left Connected', everyone.every(p => report.people[p].connection.length > 0 && report.people[p].connection.every(c => c.state === 'Connected')),
    Object.fromEntries(everyone.map(p => [p, report.people[p].connection.map(c => c.state).join(' ')])));
}

// ---- Groups half ----
const ROOM = '[data-testid="zoom-room"]';
const where = page => page.evaluate(() => {
  const sub = window.zmClient?.getSubsessionClient?.();
  const current = sub?.getCurrentSubsession?.() || {};
  const shown = el => el.offsetParent !== null;
  return { status: sub?.getSubsessionStatus?.(), inGroup: current.userStatus === 'in room', invited: current.userStatus === 'invited', group: current.subsessionId || '',
    // The audio control is one place in the toolbar whose button changes with the audio
    // state (join audio, then the microphone): it is reported apart, not as a control.
    toolbar: [...document.querySelectorAll('[data-testid="zoom-room"] button[id]')].filter(shown).map(b => b.id).filter(id => /^(uikit-footer-|footer-more-button$|leave-button$)/.test(id) && id !== 'uikit-footer-audio-button').sort(),
    // Review N1 of #195: what the audio control offers, read from Zoom and from the
    // toolkit's button together. « unmuted »: computer audio, microphone open, the
    // toolkit shows its microphone button; « muted »: computer audio, microphone closed,
    // the toolkit shows the crossed microphone; « join »: no computer audio, the toolkit
    // offers to join it (its headset button).
    audio: (() => {
      const user = window.zmClient?.getCurrentUserInfo?.() || {};
      const icon = [...document.querySelectorAll('#uikit-footer-audio svg')].map(svg => svg.getAttribute('class') || '').find(c => /lucide-(mic|mic-off|headphones|headset)\b/.test(c))?.match(/lucide-([\w-]+)/)?.[1] || 'none';
      const unmutedButton = !!document.querySelector('#audio-unmuted-button') && shown(document.querySelector('#audio-unmuted-button'));
      if (user.audio === 'computer' && user.muted === false && unmutedButton && icon === 'mic') return 'unmuted';
      if (user.audio === 'computer' && user.muted === true && icon === 'mic-off') return 'muted';
      if (!user.audio) return 'join';
      return `other(${user.audio},${user.muted},${icon})`;
    })(),
    headerButtons: document.querySelectorAll('#uikit-mobile-header button').length,
    phase: window.__phase, path: location.pathname, inMeeting: !!window.zmClient?.getSessionInfo?.().isInMeeting,
    readOnlyLine: document.querySelector('[data-testid="room-whiteboard-readonly"]')?.textContent || null,
    boardStatus: window.zmClient?.getWhiteboardClient?.()?.getWhiteboardStatus?.() };
});
const untilWhere = async (page, test, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (test(await where(page))) return true; await page.waitForTimeout(500); } return false; };
// G7 (review N1 of #195): after a move, the audio control is back as it was before the
// move (« unmuted » or « muted », never « join »), within AUDIO_BACK_MS of the arrival.
const AUDIO_BACK_MS = 30000;
async function audioBack(record, key, page, wanted) {
  const start = Date.now();
  const ok = (wanted === 'unmuted' || wanted === 'muted') && await untilWhere(page, w => w.audio === wanted, AUDIO_BACK_MS);
  const entry = { ok, wanted, now: (await where(page)).audio, seconds: Math.round((Date.now() - start) / 100) / 10 };
  (record.audioBack ||= {})[key] = entry;
  return entry.ok;
}
const audioPass = (tag, record) => pass(`${tag} G7. audio: after every move (into a group, back, the teacher's visit) each participant has a working microphone control again, in the state it had before the move, never « join audio », within ${AUDIO_BACK_MS / 1000} s, without a tap`,
  Object.keys(record.audioBack || {}).length > 0 && Object.values(record.audioBack).every(entry => entry.ok), { audioBack: record.audioBack });
const controls = page => page.evaluate(() => [...document.querySelectorAll('button, input[type="checkbox"], input[type="radio"]')].filter(b => b.offsetParent !== null).map(b => `${b.id ? '#' + b.id + ' ' : ''}${(b.getAttribute('aria-label') || b.title || b.textContent || '').trim().slice(0, 30)}`).filter(Boolean).slice(-30));
// A step in the toolkit's own interface; when Zoom's markup has moved, the error names the step and what is on screen now.
const step = async (page, what, action) => { try { return await action(); } catch (error) { throw new Error(`groups: ${what} — ${String(error?.message || error).split('\n')[0].slice(0, 700)}; controls now: ${JSON.stringify(await controls(page).catch(() => []))}`); } };
const POPPER = '#uikit-subsession-popper';
const groupsWindow = async teacher => { if (!(await teacher.locator(POPPER).count())) await teacher.locator('#uikit-footer-subsession-button').click({ timeout: 10000 }); await teacher.locator(POPPER).waitFor({ timeout: 10000 }); };
// The body text of a page, for what the toolkit shows (messages, dialogs).
const textOf = page => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
const dialogOf = (page, id) => page.evaluate(selector => { const el = document.querySelector(selector); const box = el?.closest('div.fixed') || el?.parentElement?.parentElement; return box ? box.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) : null; }, id);
// The toolkit's phone leave window, if anything opened it (step 2: nothing should).
// UI/UX audit step 2 (P0-4): on a phone the toolkit's red leave button is hidden; the room
// bar has « Revenir à la salle principale » inside a group when Zoom would take it.
const phoneBarOf = page => page.evaluate(() => {
  const leave = document.querySelector('#uikit-mobile-header button.bg-red-500'), back = document.querySelector('[data-testid="room-group-back"]');
  return { toolkitLeave: leave ? getComputedStyle(leave).display : 'absent', back: back ? { text: back.innerText.trim(), disabled: back.disabled, height: Math.round(back.getBoundingClientRect().height) } : null };
});
const phoneBack = page => page.evaluate(() => { const back = document.querySelector('[data-testid="room-group-back"]'); if (!back || back.disabled) return false; back.click(); return true; });
const phoneLeaveDialog = page => page.evaluate(() => {
  const root = [...document.querySelectorAll('body > .zoom-ui-toolkit-root')].find(el => /Leave|Quitter|principale|Main/i.test(el.innerText));
  return root ? { text: root.innerText.replace(/\s+/g, ' ').trim().slice(0, 200), buttons: [...root.querySelectorAll('button')].map(b => ({ text: b.textContent.trim(), title: b.title })) } : null;
});

// Create two groups for assignment by hand and set the options, in the toolkit's window.
async function prepareGroups(teacher, record, { allowReturn, minutes }) {
  await step(teacher, 'open the groups window', () => groupsWindow(teacher));
  await step(teacher, 'create two groups, assigned by hand', async () => {
    if (await teacher.locator('#uikit-subsession-recreate-button').count()) {
      await teacher.locator('#uikit-subsession-recreate-button').click();
      await teacher.waitForTimeout(600);
      const confirm = teacher.locator('#uikit-subsession-room-confirm-confirm-button');
      if (await confirm.count()) await confirm.click();
    }
    await teacher.locator('#uikit-subsession-choice-room-count-input').fill('2', { timeout: 10000 });
    await teacher.locator('#uikit-subsession-choice-manually-radio').check();
    await teacher.locator('#uikit-subsession-choice-create-button').click();
    await teacher.locator('#uikit-subsession-open-all-rooms-button').waitFor({ timeout: 15000 });
  });
  await step(teacher, 'set the options (return to the main room, timer)', async () => {
    await teacher.locator('#uikit-subsession-settings-button').click();
    const dialog = '#uikit-subsession-rooms-settings-dialog';
    await teacher.locator(dialog).waitFor({ timeout: 10000 });
    await teacher.locator(`${dialog}-back-to-main-session-checkbox`).setChecked(allowReturn);
    await teacher.locator(`${dialog}-auto-join-subsession-checkbox`).setChecked(false);
    await teacher.locator(`${dialog}-auto-close-subsession-rooms-checkbox`).setChecked(minutes > 0);
    if (minutes > 0) await teacher.locator(`${dialog}-auto-close-subsession-rooms-input`).fill(String(minutes));
    record.options = { allowReturn: await teacher.locator(`${dialog}-back-to-main-session-checkbox`).isChecked(), timerTicked: await teacher.locator(`${dialog}-auto-close-subsession-rooms-checkbox`).isChecked(),
      timerField: await teacher.locator(`${dialog}-auto-close-subsession-rooms-input`).inputValue() };
    // A click elsewhere in the window closes the settings: on its title, or on a tab when the title is under the whiteboard's banner.
    for (const elsewhere of [`${POPPER} h2`, '#uikit-subsession-rooms-view-expand-tab', '#uikit-subsession-rooms-view-collapse-tab']) {
      if (!(await teacher.locator(dialog).count())) break;
      await teacher.locator(elsewhere).click({ timeout: 2500 }).catch(() => {});
      await teacher.waitForTimeout(400);
    }
    await teacher.locator(dialog).waitFor({ state: 'detached', timeout: 5000 });
  });
}
const assignTo = (teacher, index, label) => step(teacher, `assign ${label} to group ${index + 1}`, async () => {
  await groupsWindow(teacher);
  await teacher.locator('#uikit-subsession-rooms-view button', { hasText: 'Répartir' }).nth(index).click();
  const modal = '#uikit-subsession-assign-participants-modal';
  await teacher.locator(`${modal} input[role="combobox"]`).click({ timeout: 10000 });
  await teacher.locator('[role="option"]', { hasText: LABEL[label] }).first().click({ timeout: 10000 });
  await teacher.locator(`${modal}-assign-button`).click();
  await teacher.locator(modal).waitFor({ state: 'detached', timeout: 5000 });
});

// A toolbar is complete when no control it had before is missing afterwards. A control
// that is there in addition is reported, not failed: the toolkit shows some (the arrow
// of the share options, for instance) a moment later than the others.
const missing = (before, after) => before.toolbar.filter(id => !after.toolbar.includes(id)).concat(after.headerButtons < before.headerButtons ? ['a button of the phone header'] : []);
const added = (before, after) => after.toolbar.filter(id => !before.toolbar.includes(id));
const leaveMenu = page => page.evaluate(() => [...document.querySelectorAll('#end-for-all-button, #leave-meeting-button, #leave-subsession-button')].filter(b => b.offsetParent !== null).map(b => ({ id: b.id, text: b.textContent.trim() })));

async function groupsPass(pages, { name, allowReturn, minutes, closedBy, assignFirst }) {
  const { teacher, learner, phone, phone2 } = pages;
  const movers = { learner, phone }, all = { teacher, learner, phone, phone2 };
  const tag = `groups (${name})`;
  const marks = Object.fromEntries(everyone.map(p => [p, { connection: report.people[p].connection.length, trace: report.people[p].trace.length }]));
  const record = report.groups[name] = { allowReturn, timerMinutes: minutes, closedBy };
  const before = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([p, page]) => [p, await where(page)])));
  const everyoneStill = async when => {
    const now = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([p, page]) => [p, await where(page)])));
    const bad = Object.entries(now).filter(([p, w]) => w.phase !== 'in_room' || w.path !== '/' || !w.inMeeting || report.people[p].elsewhere.length > 0).map(([p, w]) => ({ who: p, when, phase: w.phase, path: w.path, inMeeting: w.inMeeting }));
    return bad;
  };
  const strays = [];

  // G1. Create two groups, set the options, assign by hand, open.
  await prepareGroups(teacher, record, { allowReturn, minutes });
  const assign = (index, label) => assignTo(teacher, index, label);
  // How many participants the toolkit's window shows in each group.
  const counts = () => teacher.evaluate(() => [...(document.querySelector('#uikit-subsession-rooms-view')?.innerText.replace(/\s+/g, ' ').matchAll(/Groupe \d+ (\d+)/g) || [])].map(m => Number(m[1])));
  const plan = [[0, 'learner'], [1, 'phone']];
  // The toolkit keeps an assignment made before the opening in its own window only, and
  // forgets it whenever a participant's state changes (read in the bundle and observed):
  // the first pass assigns then opens, and assigns again if the window forgot; the
  // second pass opens first and assigns afterwards, which goes to Zoom at once.
  record.assignment = { order: assignFirst ? 'assigned, then opened' : 'opened, then assigned', forgottenBeforeOpening: 0, assignedAgainAfterOpening: [] };
  if (assignFirst) {
    for (let round = 0; round < 4; round++) {
      const shown = await counts();
      if (shown[0] === 1 && shown[1] === 1) break;
      if (round > 0) record.assignment.forgottenBeforeOpening++;
      for (const [index, label] of plan) if ((await counts())[index] !== 1) await assign(index, label);
    }
  }
  const openedAt = Date.now();
  await step(teacher, 'open all groups', () => teacher.locator('#uikit-subsession-open-all-rooms-button').click());
  const opened = await untilWhere(teacher, w => w.status === 2, 20000);
  const invited = {};
  for (const [index, label] of plan) {
    invited[label] = assignFirst && await untilWhere(pages[label], w => w.invited, 8000);
    if (!invited[label]) {
      if (assignFirst) record.assignment.assignedAgainAfterOpening.push(label);
      await assign(index, label);
      invited[label] = await untilWhere(pages[label], w => w.invited, 20000);
    }
  }
  const timerLine = report.people.teacher.trace.slice(marks.teacher.trace).filter(l => l.startsWith('groups open'));
  pass(`${tag} G1. the teacher creates two groups, sets the timer, ${assignFirst ? 'assigns by hand and opens them' : 'opens them and assigns by hand'}, all in the toolkit's groups window; both get the invitation`,
    opened && invited.learner && invited.phone && timerLine.length === 1 && timerLine[0] === `groups open timer=${minutes * 60}s` && record.options.allowReturn === allowReturn && record.options.timerTicked,
    { opened, invited, options: record.options, sentToZoom: timerLine, assignment: record.assignment });
  strays.push(...await everyoneStill('opened'));

  // G2. The invitation, the arrival, the message to all groups.
  const atInvitation = { learner: await where(learner), phone: await where(phone) };
  record.invitation = { learner: await dialogOf(learner, '#uikit-subsession-join-subsession-join'), phone: await dialogOf(phone, '#uikit-subsession-join-subsession-join') };
  // Step 3, P1-8: the invitation names « Groupe n », never Zoom's « Subsession n », and has no red alarm icon.
  const invitationIcon = page => page.evaluate(() => { const icon = document.querySelector('#uikit-subsession-join-subsession-confirm > div:first-child > div:first-child'); return icon ? getComputedStyle(icon).display : 'absent'; });
  record.invitationIcon = { learner: await invitationIcon(learner), phone: await invitationIcon(phone) };
  const calmInvitation = ['learner', 'phone'].every(p => /Groupe \d/.test(record.invitation[p] || '') && !/Subsession/.test(record.invitation[p] || '') && record.invitationIcon[p] !== 'flex' && record.invitationIcon[p] !== 'block');
  for (const [p, page] of Object.entries(movers)) await step(page, `${p} accepts the invitation`, () => page.locator('#uikit-subsession-join-subsession-join').click({ timeout: 10000 }));
  const arrived = { learner: await untilWhere(learner, w => w.inGroup, 40000), phone: await untilWhere(phone, w => w.inGroup, 40000) };
  for (const p of ['learner', 'phone']) await audioBack(record, `${p} arrives in its group`, movers[p], before[p].audio);
  const inGroups = { learner: await where(learner), phone: await where(phone), phone2: await where(phone2) };
  pass(`${tag} G2a. each accepts the toolkit's invitation (« Groupe n », no « Subsession », no red alarm icon) and arrives in its own group; the participant without a group stays in the main room`,
    calmInvitation && arrived.learner && arrived.phone && inGroups.learner.group !== inGroups.phone.group && !inGroups.phone2.inGroup, { arrived, invitation: record.invitation, invitationIcon: record.invitationIcon, differentGroups: inGroups.learner.group !== inGroups.phone.group });
  if (assignFirst) await layoutCheck('L5. the learner and the phone in their groups', { teacher, learner, phone });
  if (assignFirst) await phoneGroupHeaderCheck(phone);
  strays.push(...await everyoneStill('in groups'));
  const message = `Encore une minute ${name}`;
  await step(teacher, 'send a message to all groups', async () => {
    await groupsWindow(teacher);
    await teacher.locator('#uikit-subsession-broadcast-button').click({ timeout: 10000 });
    await teacher.locator('#uikit-subsession-broadcast-dialog-message-input').fill(message);
    await teacher.locator('#uikit-subsession-broadcast-dialog-send-button').click();
  });
  const received = {};
  for (const end = Date.now() + 15000; Date.now() < end && !(received.learner && received.phone);) { for (const [p, page] of Object.entries(movers)) received[p] = received[p] || (await textOf(page)).includes(message); await teacher.waitForTimeout(400); }
  pass(`${tag} G2b. the teacher's message to all groups reaches both groups`, !!received.learner && !!received.phone, received);

  // G3. Ask for help; the teacher joins that group and comes back.
  const teacherBefore = await where(teacher);
  await step(learner, 'the learner asks for help', async () => {
    await learner.locator('#uikit-footer-subsession-help-button').click({ timeout: 10000 });
    await learner.locator('button#uikit-subsession-ask-for-help-confirm').click({ timeout: 10000 });
  });
  await step(teacher, 'the teacher gets the help request', () => teacher.locator('#uikit-subsession-ask-for-help-confirm-message').waitFor({ timeout: 20000 }));
  record.helpRequest = (await teacher.locator('#uikit-subsession-ask-for-help-confirm-message').innerText()).replace(/\s+/g, ' ');
  // Step 2, P2-11: the teacher's help window is titled « Demande d’aide » (the watcher may take a frame).
  for (const end = Date.now() + 3000; Date.now() < end;) { record.helpTitle = await teacher.locator('div#uikit-subsession-ask-for-help-confirm h2').first().innerText().catch(() => null); if (record.helpTitle === 'Demande d’aide') break; await teacher.waitForTimeout(200); }
  await step(teacher, 'the teacher joins the group that asked', () => teacher.locator('button#uikit-subsession-ask-for-help-confirm').click());
  const visiting = await untilWhere(teacher, w => w.inGroup, 40000);
  if (visiting) await audioBack(record, 'teacher visits the group', teacher, teacherBefore.audio);
  const together = (await where(teacher)).group === (await where(learner)).group;
  await step(teacher, 'the teacher comes back through the leave control', async () => {
    // The toolbar is drawn again just after the arrival, which closes a menu opened too early.
    const seen = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!(await teacher.locator('#leave-meeting-button').isVisible())) await teacher.locator('#leave-button').click({ timeout: 10000 });
      await teacher.waitForTimeout(1200);
      seen.push((await leaveMenu(teacher)).map(item => item.id).join('+') || 'no menu');
      if (await teacher.locator('#leave-subsession-button').isVisible()) break;
      await teacher.waitForTimeout(1500);
    }
    if (!(await teacher.locator('#leave-subsession-button').isVisible())) throw new Error(`the teacher's leave menu never offered a visible return to the main room (seen: ${seen.join(', ')})`);
    await teacher.locator('#leave-subsession-button').click({ timeout: 10000 });
  });
  const teacherBack = await untilWhere(teacher, w => !w.inGroup && w.status === 2 && w.toolbar.length >= teacherBefore.toolbar.length, 40000);
  await audioBack(record, 'teacher back from the visit', teacher, teacherBefore.audio);
  const teacherAfter = await where(teacher);
  pass(`${tag} G3. a learner asks for help; the teacher gets the dialog titled « Demande d’aide », joins that group and returns with a complete toolbar`,
    visiting && together && teacherBack && missing(teacherBefore, teacherAfter).length === 0 && record.helpTitle === 'Demande d’aide',
    { request: record.helpRequest, helpTitle: record.helpTitle, visiting, together, teacherBack, toolbarMissing: missing(teacherBefore, teacherAfter), toolbarAdded: added(teacherBefore, teacherAfter), toolbarAfter: teacherAfter.toolbar });
  strays.push(...await everyoneStill('after the visit'));

  // G4. The toolkit's own leave control inside a group: one tap takes nobody out of the lesson.
  await learner.locator('#leave-button').click({ timeout: 10000 });
  await learner.waitForTimeout(800);
  const menu = await leaveMenu(learner);
  // The timer counts down: the toolkit redraws its leave button every second. The menu must still be there.
  await learner.waitForTimeout(3000);
  const menuStays = await learner.locator('#leave-meeting-button').isVisible();
  const learnerAfterTap = await where(learner);
  // The phone (step 2, P0-4): no toolkit leave control on screen; the bar has the return only when Zoom would take it.
  let phoneBar = await phoneBarOf(phone);
  for (const end = Date.now() + 10000; Date.now() < end && !!phoneBar.back !== allowReturn;) { await phone.waitForTimeout(500); phoneBar = await phoneBarOf(phone); }
  const phoneDialog = await phoneLeaveDialog(phone);
  const phoneAfterTap = await where(phone);
  record.leaveControl = { computer: menu, phone: phoneBar, phoneToolkitDialog: phoneDialog };
  record.leaveControl.computerMenuStillVisibleAfter3s = menuStays;
  const oneTapSafe = menuStays && learnerAfterTap.inGroup && learnerAfterTap.phase === 'in_room' && learnerAfterTap.inMeeting && phoneAfterTap.inGroup && phoneAfterTap.phase === 'in_room' && phoneAfterTap.inMeeting;
  const offersReturn = { computer: menu.some(item => item.id === 'leave-subsession-button'), phone: phoneBar.back?.text === 'Revenir à la salle principale' && phoneBar.back.height >= 44 };
  const phoneToolkitLeaveHidden = phoneBar.toolkitLeave === 'none' && !phoneDialog;
  if (allowReturn) {
    await step(learner, 'the learner returns with « Revenir à la salle principale »', () => learner.locator('#leave-subsession-button').click({ timeout: 10000 }));
    const phoneTapped = await phoneBack(phone);
    const back = { learner: await untilWhere(learner, w => !w.inGroup, 40000), phone: phoneTapped && await untilWhere(phone, w => !w.inGroup, 40000) };
    for (const p of ['learner', 'phone']) await audioBack(record, `${p} returns with « Revenir à la salle principale »`, movers[p], before[p].audio);
    // Still assigned, so the toolkit invites again: the toolbar must have every control it had before the groups and at the first invitation.
    await untilWhere(learner, w => w.toolbar.length >= atInvitation.learner.toolbar.length, 20000);
    await untilWhere(phone, w => w.toolbar.length >= atInvitation.phone.toolbar.length, 20000);
    const after = { learner: await where(learner), phone: await where(phone) };
    pass(`${tag} G4. with the return allowed: one tap on the computer's leave control leaves nobody out of the lesson and offers « Revenir à la salle principale »; the phone has no toolkit leave control and the room bar's « Revenir à la salle principale »; each brings the participant back to the main room with a complete toolbar`,
      oneTapSafe && phoneToolkitLeaveHidden && offersReturn.computer && offersReturn.phone && menu.find(item => item.id === 'leave-subsession-button')?.text === 'Revenir à la salle principale' && menu.find(item => item.id === 'leave-meeting-button')?.text === 'Quitter le cours'
        && back.learner && back.phone && ['learner', 'phone'].every(p => missing(atInvitation[p], after[p]).length === 0 && missing(before[p], after[p]).length === 0),
      { oneTapSafe, leaveControl: record.leaveControl, back, toolbarMissing: Object.fromEntries(['learner', 'phone'].map(p => [p, [...new Set([...missing(atInvitation[p], after[p]), ...missing(before[p], after[p])])]])),
        toolbarAdded: Object.fromEntries(['learner', 'phone'].map(p => [p, added(before[p], after[p])])), toolbarAfter: { learner: after.learner.toolbar, phone: after.phone.toolbar } });
  } else {
    // Nothing to return with: close what the tap opened, and check that both are still there.
    await learner.keyboard.press('Escape');
    await learner.mouse.click(640, 300);
    await learner.waitForTimeout(1500);
    const after = { learner: await where(learner), phone: await where(phone) };
    pass(`${tag} G4. with the return NOT allowed: one tap on the computer's leave control leaves nobody out of the lesson and offers no return; the phone has no toolkit leave control and no return in the room bar; both are still in their group`,
      oneTapSafe && phoneToolkitLeaveHidden && !phoneBar.back && !offersReturn.computer && !offersReturn.phone && after.learner.inGroup && after.phone.inGroup && after.learner.phase === 'in_room' && after.phone.phase === 'in_room',
      { oneTapSafe, leaveControl: record.leaveControl, stillInGroup: { learner: after.learner.inGroup, phone: after.phone.inGroup } });
  }
  // The page's own « Quitter le cours »: it asks, and staying keeps the room (asked from
  // inside a group when the return is not allowed, from the main room otherwise).
  const asker = allowReturn ? learner : phone, askerName = allowReturn ? 'learner' : 'phone';
  const askerBefore = await where(asker);
  await asker.getByTestId('room-leave').evaluate(link => link.click());
  const asked = await asker.getByTestId('room-leave-confirm').waitFor({ timeout: 5000 }).then(() => true, () => false);
  const askedText = asked ? (await asker.getByTestId('room-leave-confirm').innerText()).replace(/\s+/g, ' ') : null;
  const afterTap = await where(asker);
  if (asked) await asker.getByTestId('room-leave-stay').evaluate(button => button.click());
  await asker.waitForTimeout(800);
  const afterStay = await where(asker);
  pass(`${tag} G4. « Quitter le cours » at the top of the page asks first (${askerBefore.inGroup ? 'inside a group' : 'in the main room, groups open'}); « Rester dans le cours » keeps the room`,
    asked && /Quitter le cours \?/.test(askedText) && afterTap.phase === 'in_room' && afterTap.path === '/' && afterStay.phase === 'in_room' && afterStay.inMeeting && afterStay.inGroup === askerBefore.inGroup && (await asker.getByTestId('room-leave-confirm').count()) === 0,
    { who: askerName, inGroup: askerBefore.inGroup, askedText });
  strays.push(...await everyoneStill('after the leave controls'));

  // G5. The end of the groups: closed by the teacher, or by the timer.
  if (closedBy === 'teacher') {
    await step(teacher, 'the teacher closes all groups', async () => { await groupsWindow(teacher); await teacher.locator('#uikit-subsession-close-all-rooms-button').click({ timeout: 10000 }); });
  }
  const waitMs = closedBy === 'timer' ? Math.max(0, minutes * 60000 - (Date.now() - openedAt)) + 100000 : 100000;
  const closed = await untilWhere(teacher, w => w.status !== 2 && w.status !== 3, waitMs);
  const closedAfterSeconds = Math.round((Date.now() - openedAt) / 1000);
  const home = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([p, page]) => [p, await untilWhere(page, w => !w.inGroup && !w.invited && w.inMeeting, 60000)])));
  for (const p of ['learner', 'phone']) await audioBack(record, `${p} back after the groups closed (${closedBy})`, movers[p], before[p].audio);
  await teacher.waitForTimeout(3000);
  const after = Object.fromEntries(await Promise.all(Object.entries(all).map(async ([p, page]) => [p, await where(page)])));
  const toolbars = Object.fromEntries(Object.keys(all).map(p => [p, missing(before[p], after[p]).length === 0]));
  record.toolbarAddedAfterTheGroups = Object.fromEntries(Object.keys(all).map(p => [p, added(before[p], after[p])]));
  const timed = closedBy !== 'timer' || (closedAfterSeconds >= minutes * 60 - 5 && closedAfterSeconds <= minutes * 60 + 45);
  pass(`${tag} G5. ${closedBy === 'timer' ? `nobody closes the groups: the timer does, ${minutes} minute(s) after the opening` : 'the teacher closes all groups'}; everybody is back in the main room with every control they had before the groups`,
    closed && timed && Object.values(home).every(Boolean) && Object.values(toolbars).every(Boolean),
    { closed, closedAfterSeconds, home, toolbars, ...(Object.values(toolbars).every(Boolean) ? {} : { before: Object.fromEntries(Object.keys(all).map(p => [p, before[p].toolbar])), after: Object.fromEntries(Object.keys(all).map(p => [p, after[p].toolbar])) }) });
  strays.push(...await everyoneStill('after the groups'));
  // Step 3, P1-8: before the timer brings everybody back, each participant in a group is told
  // « Retour à la salle principale dans 1 min », then « … dans 10 s », once each.
  if (closedBy === 'timer') {
    const warnings = Object.fromEntries(['learner', 'phone'].map(p => [p, report.people[p].trace.slice(marks[p].trace).filter(l => l.startsWith('group return warning'))]));
    pass(`${tag} G5b. the timer pass: each participant in a group gets « Retour à la salle principale dans 1 min » and « … dans 10 s », once each, before the return`,
      Object.values(warnings).every(lines => lines.length === 2 && lines[0] === 'group return warning seconds=60' && lines[1] === 'group return warning seconds=10'), { warnings });
  }

  // G6. Over the whole pass.
  const since = Object.fromEntries(everyone.map(p => [p, { states: report.people[p].connection.slice(marks[p].connection), trace: report.people[p].trace.slice(marks[p].trace) }]));
  record.moves = Object.fromEntries(everyone.map(p => [p, since[p].states.filter(c => c.state === 'Reconnecting').map(c => c.reason)]));
  record.audio = Object.fromEntries(Object.keys(all).map(p => [p, { before: before[p].audio, after: after[p].audio }]));
  pass(`${tag} G6. nobody reached the portal: the phase stayed in_room, the address stayed the room, and the room never reported « left », « failed » or « closed », for every participant at every step`,
    strays.length === 0 && everyone.every(p => report.people[p].elsewhere.length === 0 && !since[p].trace.some(l => /^room (left|failed|closed)/.test(l))), { strays, elsewhere: Object.fromEntries(everyone.map(p => [p, report.people[p].elsewhere])) });
  pass(`${tag} G6. the connection states were only Reconnecting and Connected; each move is a Reconnecting with Zoom's reason; the participant without a group never moved`,
    everyone.every(p => since[p].states.every(c => ['Reconnecting', 'Connected'].includes(c.state))) && ['teacher', 'learner', 'phone'].every(p => record.moves[p].length >= 2) && record.moves.phone2.length === 0
      && everyone.every(p => since[p].states.length === 0 || since[p].states.at(-1).state === 'Connected'), { moves: record.moves });
  audioPass(tag, record);
}

// Whiteboard and groups together: the timed read-only notice of a device without the
// canvas appears each time a whiteboard becomes visible in the room where that device is
// (owner, 2026-11-30), and never in a group, where none is open.
async function boardAcrossGroups(pages) {
  const { teacher, learner, phone, phone2 } = pages;
  const tag = 'whiteboard and groups';
  const record = report.groups[tag] = {};
  const lineOf = async page => (await where(page)).readOnlyLine === WHITEBOARD_READ_ONLY_TEXT;
  const lineBecomes = async (page, wanted, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await lineOf(page) === wanted) return true; await page.waitForTimeout(500); } return false; };
  const boardOpen = async () => (await where(teacher)).boardStatus === 2;
  const openedAt = Date.now();
  await teacher.getByRole('button', { name: 'Ouvrir le tableau blanc' }).first().click({ timeout: 15000 });
  const started = await untilWhere(teacher, w => w.boardStatus === 2, 60000);
  const [phoneAtStart, phone2AtStart] = await Promise.all([readOnlyNotice('phone', openedAt), readOnlyNotice('phone2', openedAt)]);
  const shownAtStart = { phone: phoneAtStart, phone2: phone2AtStart };
  pass(`${tag}: a whiteboard is open in the main room; both phones show the read-only notice, gone by itself after about 8 s`,
    started && [phoneAtStart, phone2AtStart].every(n => n.appeared && n.timed) && await boardOpen(), shownAtStart);
  const phone2Since = Date.now();
  await clearOverlays(teacher);

  // Groups opened while the whiteboard is open; the first phone goes into a group.
  await prepareGroups(teacher, record, { allowReturn: true, minutes: 10 });
  await step(teacher, 'open all groups', () => teacher.locator('#uikit-subsession-open-all-rooms-button').click());
  const opened = await untilWhere(teacher, w => w.status === 2, 20000);
  record.whiteboardStillOpenAfterOpeningGroups = await boardOpen();
  await assignTo(teacher, 0, 'phone');
  const invited = await untilWhere(phone, w => w.invited, 20000);
  await step(phone, 'the phone accepts the invitation', () => phone.locator('#uikit-subsession-join-subsession-join').click({ timeout: 10000 }));
  const arrived = await untilWhere(phone, w => w.inGroup, 40000);
  const arrivedAt = Date.now();
  const goneInGroup = await lineBecomes(phone, false);
  await phone.waitForTimeout(4000); // past the presenter's answer interval: no late marker brings it back
  record.whiteboardStillOpenWithPhoneInGroup = await boardOpen();
  const inGroup = { phoneLine: await lineOf(phone), phoneNoticeInGroup: noticeBetween('phone', arrivedAt), phone2Line: await lineOf(phone2),
    phone2NewNotice: noticeBetween('phone2', phone2Since), learnerLine: await lineOf(learner) };
  pass(`${tag}: in its group, where no whiteboard is open, the phone shows no read-only notice; the phone that stayed in the main room, where the whiteboard never left its screen, gets no new one`,
    opened && invited && arrived && goneInGroup && !inGroup.phoneLine && !inGroup.phoneNoticeInGroup && !inGroup.phone2Line && !inGroup.phone2NewNotice && !inGroup.learnerLine,
    { opened, invited, arrived, ...inGroup, whiteboardOpenInMainRoom: record.whiteboardStillOpenWithPhoneInGroup });

  // Back to the main room: the phone asks, the presenter answers, the notice appears again.
  const returnAt = Date.now();
  for (const end = Date.now() + 10000; Date.now() < end && !(await phoneBarOf(phone)).back;) await phone.waitForTimeout(500);
  const tapped = await phoneBack(phone);
  const back = tapped && await untilWhere(phone, w => !w.inGroup, 40000);
  record.whiteboardStillOpenAfterReturn = await boardOpen();
  const noticeBack = record.whiteboardStillOpenAfterReturn ? await readOnlyNotice('phone', returnAt, 40000)
    : { appeared: (await phone.waitForTimeout(6000), noticeBetween('phone', returnAt)), seconds: null, timed: false };
  const phone2Again = noticeBetween('phone2', phone2Since);
  pass(`${tag}: back in the main room, the phone asks and the presenter answers: the read-only notice appears again while the whiteboard is open there and goes by itself after about 8 s; the phone that stayed gets no new one`,
    back && (record.whiteboardStillOpenAfterReturn ? noticeBack.appeared && noticeBack.timed : !noticeBack.appeared) && !phone2Again,
    { back, whiteboardOpen: record.whiteboardStillOpenAfterReturn, ...noticeBack, phone2NewNotice: phone2Again });

  // Close the groups, then the whiteboard: no line is left anywhere.
  await step(teacher, 'the teacher closes all groups', async () => { await groupsWindow(teacher); await teacher.locator('#uikit-subsession-close-all-rooms-button').click({ timeout: 10000 }); });
  const closed = await untilWhere(teacher, w => w.status !== 2 && w.status !== 3, 100000);
  await teacher.locator(`${POPPER}-close-button`).click({ timeout: 5000 }).catch(() => {});
  if (await boardOpen()) {
    await clearOverlays(teacher);
    const download = teacher.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await teacher.getByRole('button', { name: 'Fermer le tableau blanc' }).first().click({ timeout: 10000 });
    await teacher.getByRole('button', { name: 'Exporter et fermer' }).first().click({ timeout: 10000 });
    await download;
  }
  const boardClosed = await untilWhere(teacher, w => w.boardStatus === 0, 30000);
  const cleared = { phone: await lineBecomes(phone, false), phone2: await lineBecomes(phone2, false) };
  const end = Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([p, page]) => [p, await where(page)])));
  pass(`${tag}: groups and whiteboard closed: no read-only line is left, and everybody is in the main room, in the lesson`,
    closed && boardClosed && cleared.phone && cleared.phone2 && Object.values(end).every(w => w.phase === 'in_room' && w.inMeeting && !w.inGroup && w.readOnlyLine === null && w.path === '/'), { closed, boardClosed, cleared });
}

// Every participant has computer audio before the groups. A phone-shaped participant
// joins without it (the room's page tells phones to touch the headset icon): it taps.
async function audioBaseline(pages) {
  const baseline = {};
  for (const [p, page] of Object.entries(pages)) {
    if (!(await untilWhere(page, w => w.audio === 'unmuted' || w.audio === 'muted', 10000))) {
      await page.locator('#uikit-footer-audio-button').evaluate(button => button.click()).catch(() => {});
      await untilWhere(page, w => w.audio === 'unmuted' || w.audio === 'muted', 20000);
    }
    baseline[p] = (await where(page)).audio;
  }
  pass('G0. before the groups, every participant has computer audio with a working microphone control', Object.values(baseline).every(a => a === 'unmuted'), { baseline });
}

async function groupsHalf(pages) {
  report.groups = {};
  await audioBaseline(pages);
  await groupsPass(pages, { name: 'return allowed', allowReturn: true, minutes: 10, closedBy: 'teacher', assignFirst: true });
  await groupsPass(pages, { name: 'return not allowed', allowReturn: false, minutes: 2, closedBy: 'timer', assignFirst: false });
  await boardAcrossGroups(pages);
}

// ---- Media part (classroom polish, part B) ----
const micState = page => page.evaluate(() => { const u = window.zmClient?.getCurrentUserInfo?.() || {}; return { audio: u.audio, muted: u.muted }; });
const untilMic = async (page, test, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (test(await micState(page))) return true; await page.waitForTimeout(400); } return false; };
// The participant's own microphone button in the toolkit's footer (a tap: a DOM click, since Zoom hides a phone's footer a few seconds after the last touch).
const tapOwnMic = page => page.locator('#uikit-footer-audio-button, #audio-unmuted-button button').first().evaluate(button => button.click());
const PANEL = '#zoom-ui-toolkit-users-popper';
async function participantsPanel(teacher) {
  if (!(await teacher.locator(PANEL).count())) await teacher.locator('#uikit-footer-participants-button').click({ timeout: 10000 });
  await teacher.locator(PANEL).waitFor({ timeout: 10000 });
}
// A participant's row menu shows its « … » button only while the pointer is over the row.
async function rowMenu(teacher, label, item) {
  await participantsPanel(teacher);
  const row = teacher.locator(`${PANEL} div.py-2.px-3.relative.flex.items-center`, { hasText: label });
  await row.hover();
  await teacher.waitForTimeout(400);
  await row.locator('button').last().click({ timeout: 5000 });
  await teacher.waitForTimeout(500);
  const clicked = await teacher.evaluate(text => { const button = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.trim() === text); button?.click(); return !!button; }, item);
  if (!clicked) throw new Error(`the row menu of ${label} has no « ${item} »`);
}
const panelButton = (teacher, text) => teacher.evaluate(t => { const button = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.trim() === t); button?.click(); return !!button; }, text);
// What a participant's page plays: Zoom plays each received audio channel in its own
// <audio> element (a WebRTC track); the microphones and a shared sound arrive on separate
// ones. Zoom's audio statistics only describe the microphone channel, so the shared sound is
// measured here, on what the page would play: the loudest track and its main frequency.
const TONE_HZ = 440;
const heard = page => page.evaluate(async () => {
  const ctx = window.__ehListen ||= new AudioContext();
  await ctx.resume().catch(() => {});
  const tracks = [];
  for (const el of document.querySelectorAll('audio[id^="zoom-audio-tag"]')) {
    if (!el.srcObject?.getAudioTracks().length) continue;
    const an = ctx.createAnalyser(); an.fftSize = 8192;
    const source = ctx.createMediaStreamSource(el.srcObject); source.connect(an);
    const wave = new Float32Array(an.fftSize), bins = new Float32Array(an.frequencyBinCount);
    let peak = 0;
    for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 150)); an.getFloatTimeDomainData(wave); for (const v of wave) peak = Math.max(peak, Math.abs(v)); }
    an.getFloatFrequencyData(bins); let top = 1; for (let i = 2; i < bins.length; i++) if (bins[i] > bins[top]) top = i;
    source.disconnect();
    tracks.push({ peak: Math.round(peak * 1000) / 1000, hz: Math.round(top * ctx.sampleRate / an.fftSize) });
  }
  return tracks;
});
const toneIn = tracks => tracks.some(t => t.peak > 0.3 && Math.abs(t.hz - TONE_HZ) <= 10);
// Dark pixels in a screenshot of an area, counted in a blank page (the room's policy is not involved).
let pixelPage = null;
async function darkPixels(page, box) {
  pixelPage ||= await (await browser.newContext()).newPage();
  const png = (await page.screenshot({ clip: box })).toString('base64');
  return pixelPage.evaluate(async src => {
    const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 60 && data[i + 1] < 60 && data[i + 2] < 60) dark++;
    return dark;
  }, png);
}
// The biggest visible picture: the teacher's own share preview, or the share view of a learner.
const shareArea = async page => {
  for (const end = Date.now() + 20000; Date.now() < end; await page.waitForTimeout(500)) {
    const box = await page.evaluate(() => {
      const seen = [...document.querySelectorAll('#ZOOM_VIDEO_SDK_SELF_SHARE_CANVAS, video-player, canvas, video')].map(e => e.getBoundingClientRect()).filter(r => r.width > 300 && r.height > 200);
      const r = seen.sort((x, y) => y.width * y.height - x.width * x.height)[0];
      return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
    });
    if (box) return { x: Math.round(box.x + box.width * 0.2), y: Math.round(box.y + box.height * 0.2), width: Math.round(box.width * 0.6), height: Math.round(box.height * 0.6) };
  }
  return null;
};
async function pencilStroke(page, area, yFraction) {
  await page.locator('#uikit-annotation-toolbar-button').click({ timeout: 10000 });
  await page.waitForTimeout(700);
  await page.locator('#uikit-annotation-pencil').click({ timeout: 5000 });
  await page.waitForTimeout(500);
  const y = area.y + area.height * yFraction, x0 = area.x + area.width * 0.1, x1 = area.x + area.width * 0.9;
  await page.mouse.move(x0, y); await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(x0 + (x1 - x0) * i / 24, y + Math.sin(i / 3) * 25);
  await page.mouse.up();
  await page.waitForTimeout(800);
  return page.evaluate(() => { const undo = document.querySelector('#uikit-annotation-undo'); return undo ? !undo.disabled : null; });
}
const presenterInk = page => page.evaluate(() => { const c = document.querySelector('canvas[id^="__ZOOM_SDK_ANNOTATION_CANVAS"]'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
const growsWithin = async (read, from, by, ms = 15000) => { let now = from; for (const end = Date.now() + ms; Date.now() < end;) { now = await read(); if (now !== null && now - from >= by) break; await new Promise(r => setTimeout(r, 500)); } return now; };

async function mediaPart(pages) {
  const { teacher, learner, phone } = pages;
  const tag = 'media';
  const record = report.media = {};
  const marks = Object.fromEntries(Object.keys(pages).map(p => [p, report.people[p].csp.length]));
  // After the groups part the teacher's groups window is still open over the footer.
  if (await teacher.locator(POPPER).count()) await teacher.locator('#uikit-subsession-popper-close-button').click({ timeout: 5000 }).catch(() => {});
  await teacher.locator(POPPER).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  for (const page of [learner, phone]) if ((await micState(page)).muted !== false) { await tapOwnMic(page).catch(() => {}); await untilMic(page, m => m.audio === 'computer' && m.muted === false, 20000); }
  record.start = Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([p, page]) => [p, await micState(page)])));

  // M1. The teacher mutes one learner from the participants panel.
  await step(teacher, 'mute the learner from the participants panel', () => rowMenu(teacher, LABEL.learner, 'Couper le micro'));
  const learnerMuted = await untilMic(learner, m => m.muted === true);
  const phoneUntouched = (await micState(phone)).muted === false;
  await tapOwnMic(learner).catch(() => {});
  record.learnerCanUnmuteAfterMute = await untilMic(learner, m => m.muted === false, 8000);
  pass(`${tag} M1. the teacher mutes one learner with « Couper le micro »: that learner is muted, the other is not; the learner ${record.learnerCanUnmuteAfterMute ? 'CAN' : 'CANNOT'} unmute themself (recorded)`,
    learnerMuted && phoneUntouched, { learnerMuted, otherLearnerStillOpen: phoneUntouched, learnerCanUnmuteThemself: record.learnerCanUnmuteAfterMute });

  // M2. « Couper tous les micros ».
  await untilMic(learner, m => m.muted === false, 5000);
  await step(teacher, 'mute all from the participants panel', async () => { await participantsPanel(teacher); if (!(await panelButton(teacher, 'Couper tous les micros'))) throw new Error('no « Couper tous les micros »'); });
  const allMuted = { learner: await untilMic(learner, m => m.muted === true), phone: await untilMic(phone, m => m.muted === true) };
  const teacherOpen = (await micState(teacher)).muted === false;
  record.canUnmuteAfterMuteAll = {};
  for (const [p, page] of [['learner', learner], ['phone', phone]]) {
    await tapOwnMic(page).catch(() => {});
    record.canUnmuteAfterMuteAll[p] = await untilMic(page, m => m.muted === false, 8000);
  }
  pass(`${tag} M2. « Couper tous les micros » mutes both learners and not the teacher; unmuting themselves afterwards: learner ${record.canUnmuteAfterMuteAll.learner ? 'CAN' : 'CANNOT'}, phone ${record.canUnmuteAfterMuteAll.phone ? 'CAN' : 'CANNOT'} (recorded)`,
    allMuted.learner && allMuted.phone && teacherOpen, { allMuted, teacherStillOpen: teacherOpen, canUnmuteThemselves: record.canUnmuteAfterMuteAll });
  await teacher.locator(`${PANEL}-close-button`).click({ timeout: 3000 }).catch(() => {});

  // M3. Share a tab with its sound: a tab titled TONE_TITLE plays a 440 Hz tone; Chrome picks it (see teacherBrowser).
  const tone = await teacher.context().newPage();
  await tone.setContent(`<!doctype html><title>${TONE_TITLE}</title><body style="margin:0;background:#fff"><p style="font:40px sans-serif;padding:40px">Listen</p></body>`);
  record.toneContext = await tone.evaluate(async hz => { const ctx = new AudioContext(); const osc = ctx.createOscillator(); osc.frequency.value = hz; osc.connect(ctx.destination); osc.start(); window.__tone = ctx; await new Promise(r => setTimeout(r, 300)); return ctx.state; }, TONE_HZ);
  await teacher.evaluate(() => {
    window.__displayMedia = [];
    const devices = navigator.mediaDevices, original = devices.getDisplayMedia.bind(devices);
    devices.getDisplayMedia = async constraints => { const entry = { asked: { video: !!constraints?.video, audio: !!constraints?.audio } }; window.__displayMedia.push(entry);
      try { const stream = await original(constraints); entry.tracks = stream.getTracks().map(t => ({ kind: t.kind, label: t.label })); return stream; } catch (error) { entry.error = error.name; throw error; } };
  });
  const before = { learner: await heard(learner), phone: await heard(phone) };
  const micBefore = await micState(teacher);
  // Chrome refuses a screen share from a page that does not have the focus (InvalidStateError).
  await teacher.bringToFront();
  await step(teacher, 'share the tab with its sound', () => teacher.locator('#uikit-footer-share-screen-button').click({ timeout: 10000 }));
  const sharing = await teacher.waitForFunction(() => window.zmClient.getCurrentUserInfo()?.sharerOn === true, null, { timeout: 20000 }).then(() => true, () => false);
  await teacher.waitForTimeout(3000);
  await layoutCheck('L3. the teacher shares a tab', { learner, phone }, { learner: 'share' });
  // Step 3 (P1-10, P1-2): the share is labelled « Écran de Test P. », never « Test P.'s content »;
  // the phone's own floating picture is hidden while the share is on screen.
  const shareView = page => page.evaluate(() => {
    const text = document.querySelector('[data-testid="zoom-room"]')?.innerText || '';
    const self = [...document.querySelectorAll('[data-testid="zoom-room"] div.cursor-move')].find(d => [...d.children].some(c => c.tagName === 'VIDEO-PLAYER-CONTAINER'));
    return { ecran: text.includes('Écran de Test P.'), english: /\bcontent\b|'s\b/.test(text), selfView: self ? getComputedStyle(self).visibility : 'absent' };
  });
  for (const end = Date.now() + 5000; Date.now() < end;) { record.shareView = { learner: await shareView(learner), phone: await shareView(phone) }; if (record.shareView.learner.ecran || record.shareView.phone.ecran) break; await teacher.waitForTimeout(500); }
  pass(`${tag} M3c. the share is labelled « Écran de Test P. » (no « 's content »); the phone's own picture is not over the share`,
    (record.shareView.learner.ecran || record.shareView.phone.ecran) && !record.shareView.learner.english && !record.shareView.phone.english && record.shareView.phone.selfView !== 'visible', record.shareView);
  record.displayMedia = await teacher.evaluate(() => window.__displayMedia);
  const listed = Object.fromEntries(await Promise.all([['learner', learner], ['phone', phone]].map(async ([p, page]) => [p, await page.evaluate(name => { const u = (window.zmClient.getAllUser() || []).find(x => x.displayName === name); return { sharerOn: !!u?.sharerOn, bShareAudioOn: !!u?.bShareAudioOn }; }, LABEL.teacher)])));
  const during = { learner: await heard(learner), phone: await heard(phone) };
  const micDuring = await micState(teacher);
  // The teacher closes the microphone during the share: the shared sound goes on.
  if (micDuring.muted === false) await tapOwnMic(teacher).catch(() => {});
  const micClosed = await untilMic(teacher, m => m.muted === true, 8000);
  const whileMuted = { learner: await heard(learner), phone: await heard(phone) };
  await tapOwnMic(teacher).catch(() => {});
  const micReopened = await untilMic(teacher, m => m.muted === false, 8000);
  record.shareAudio = { toneHz: TONE_HZ, before, during, whileTeacherMuted: whileMuted, listed, teacherMic: { before: micBefore, during: micDuring, closedWithTheToolkitButton: micClosed, reopenedWithTheToolkitButton: micReopened } };
  const asked = record.displayMedia.at(-1);
  pass(`${tag} M3. share with computer sound: Chrome is asked for the tab's sound and gives the « Tab audio » track; Zoom lists the teacher as sharing sound; both learners' pages receive the ${TONE_HZ} Hz tone during the share and not before, also while the teacher's microphone is closed`,
    sharing && asked?.asked.audio === true && asked.tracks?.some(t => t.kind === 'audio' && t.label === 'Tab audio') && listed.learner.bShareAudioOn && listed.phone.bShareAudioOn
      && !toneIn(before.learner) && !toneIn(before.phone) && toneIn(during.learner) && toneIn(during.phone) && toneIn(whileMuted.learner) && toneIn(whileMuted.phone),
    { sharing, asked, ...record.shareAudio });
  pass(`${tag} M3b. the teacher's microphone keeps its state when the share with sound starts, and the toolkit's button closes and reopens it during the share`,
    micBefore.muted === micDuring.muted && micClosed && micReopened, record.shareAudio.teacherMic);

  // M4. Annotation on the shared tab, teacher then learner.
  const teacherArea = await shareArea(teacher), learnerArea = await shareArea(learner);
  record.annotation = { areas: { teacher: teacherArea, learner: learnerArea } };
  if (!teacherArea || !learnerArea) throw new Error(`media: no share area on screen (teacher ${!!teacherArea}, learner ${!!learnerArea})`);
  const learnerDark0 = await darkPixels(learner, learnerArea);
  const teacherUndo = await step(teacher, 'the teacher draws on the shared tab', () => pencilStroke(teacher, teacherArea, 0.35));
  const teacherInk = await presenterInk(teacher);
  const learnerDark1 = await growsWithin(() => darkPixels(learner, learnerArea), learnerDark0, 300);
  record.annotation.teacher = { undo: teacherUndo, presenterInk: teacherInk, learnerDarkPixels: [learnerDark0, learnerDark1] };
  pass(`${tag} M4a. annotation: the teacher's pencil stroke on the shared tab appears on the learner's screen`, teacherUndo === true && teacherInk > 0 && learnerDark1 - learnerDark0 >= 300, record.annotation.teacher);
  const teacherDark0 = await darkPixels(teacher, teacherArea), ink0 = await presenterInk(teacher);
  const learnerUndo = await step(learner, 'the learner draws on the shared tab', () => pencilStroke(learner, learnerArea, 0.7));
  const ink1 = await growsWithin(() => presenterInk(teacher), ink0, 300);
  const teacherDark1 = await darkPixels(teacher, teacherArea);
  record.annotation.learner = { undo: learnerUndo, presenterInk: [ink0, ink1], teacherDarkPixels: [teacherDark0, teacherDark1] };
  pass(`${tag} M4b. annotation: the learner's pencil stroke on the shared tab appears on the teacher's screen`, learnerUndo === true && ink1 - ink0 >= 300 && teacherDark1 - teacherDark0 >= 300, record.annotation.learner);
  record.annotation.phoneControls = await phone.evaluate(() => [...document.querySelectorAll('[id^="uikit-annotation-"]')].filter(b => b.offsetParent !== null).map(b => b.id));

  // M4c (step 2, P2-8). « Ouvrir le tableau blanc » during the share asks to stop it, with « Annuler », not « Fermer »; « Annuler » keeps the share.
  await step(teacher, 'ask for the whiteboard during the share', () => teacher.getByRole('button', { name: 'Ouvrir le tableau blanc' }).first().click({ timeout: 10000 }));
  const stopShareQuestion = () => teacher.evaluate(() => {
    const box = [...document.querySelectorAll('div.rounded-2xl')].find(d => d.offsetParent !== null && /tableau blanc/i.test(d.querySelector('p')?.textContent || ''));
    return box ? { title: box.querySelector('h2')?.textContent.trim() || null, message: box.querySelector('p').textContent.trim(), buttons: [...box.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean) } : null;
  });
  let question = null;
  for (const end = Date.now() + 8000; Date.now() < end && !question?.buttons.includes('Annuler');) { await teacher.waitForTimeout(300); question = await stopShareQuestion(); }
  const cancelled = question ? await teacher.evaluate(() => { const box = [...document.querySelectorAll('div.rounded-2xl')].find(d => d.offsetParent !== null && /tableau blanc/i.test(d.querySelector('p')?.textContent || '')); const b = [...box.querySelectorAll('button')].find(x => x.textContent.trim() === 'Annuler'); if (b) b.click(); return !!b; }) : false;
  await teacher.waitForTimeout(1500);
  record.stopShareQuestion = { ...question, cancelled, gone: !(await stopShareQuestion()), stillSharing: await teacher.evaluate(() => window.zmClient.getCurrentUserInfo()?.sharerOn === true) };
  pass(`${tag} M4c. « Ouvrir le tableau blanc » during the share asks to stop it with « Annuler » (not « Fermer »); « Annuler » closes the question and keeps the share`,
    !!question && question.buttons.includes('Annuler') && !question.buttons.includes('Fermer') && cancelled && record.stopShareQuestion.gone && record.stopShareQuestion.stillSharing, record.stopShareQuestion);

  // Stop the share with the toolkit's own control; the microphone comes back as it was.
  await step(teacher, 'stop the share', () => teacher.locator('#stop-screen-share-btn').click({ timeout: 10000 }));
  const stopped = await teacher.waitForFunction(() => window.zmClient.getCurrentUserInfo()?.sharerOn !== true, null, { timeout: 20000 }).then(() => true, () => false);
  record.teacherMicAfterShare = await micState(teacher);
  await tone.close();
  // M5. Over the media part.
  const refusals = Object.fromEntries(Object.keys(pages).map(p => [p, report.people[p].csp.slice(marks[p])]));
  pass(`${tag} M5. no Content-Security-Policy refusal while muting, sharing with sound and annotating (S2); the share stopped`, stopped && Object.values(refusals).every(list => list.length === 0), { stopped, refusals });
  // Everybody's microphone open again for what follows.
  for (const page of [teacher, learner, phone]) if ((await micState(page)).muted === true) await tapOwnMic(page).catch(() => {});
}

// ---- Hands part (PR D, « Lever la main ») ----
// What a page shows of raise hand, and where it is.
const handsOf = page => page.evaluate(() => {
  const button = document.querySelector('[data-testid="room-hand"]');
  const box = button?.getBoundingClientRect();
  const hit = box ? document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) : null;
  const room = document.querySelector('[data-testid="zoom-room"]')?.getBoundingClientRect();
  return { badge: document.querySelector('[data-testid="room-hands-badge"]')?.textContent.trim() || null,
    names: [...document.querySelectorAll('[data-testid="room-hands-name"]')].map(el => el.textContent.trim()),
    cue: document.querySelector('[data-testid="room-hands-panel"]')?.getAttribute('data-cue') || null,
    button: button?.textContent.trim() || null, lowered: document.querySelector('[data-testid="room-hand-lowered"]')?.textContent.trim() || null,
    // Our button is not covered by anything (what a finger at its centre would touch is the button) and sits above the room.
    uncovered: !!(button && hit && button.contains(hit)), aboveRoom: !!(box && room && box.bottom <= room.top + 1), inViewport: !!(box && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth),
    inGroup: window.zmClient?.getSubsessionClient?.()?.getUserStatus?.() === 'in room', isHost: !!window.zmClient?.getCurrentUserInfo?.()?.isHost,
    phase: window.__phase, inMeeting: !!window.zmClient?.getSessionInfo?.().isInMeeting };
});
const untilHands = async (page, test, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (test(await handsOf(page))) return true; await page.waitForTimeout(300); } return false; };
// A tap on our own button: a real click where nothing covers it, which is what the report proves.
const tapHand = async page => { const state = await handsOf(page); if (state.uncovered) await page.getByTestId('room-hand').click({ timeout: 10000 }); else await page.getByTestId('room-hand').evaluate(b => b.click()); return state.uncovered; };
const handTrace = p => report.people[p].trace.filter(line => /^hands? /.test(line));

async function handsPart(pages) {
  const { teacher, learner, phone, phone2 } = pages;
  const record = report.hands = {};
  const learners = { learner, phone, phone2 };
  const D = LABEL.learner, T = LABEL.phone, U = LABEL.phone2;
  // Close what an earlier part left over the footer.
  await teacher.locator(`${POPPER}-close-button`).click({ timeout: 2000 }).catch(() => {});

  // H0. Everybody in the main room: a « Lever la main » button for each learner, on the
  // computer and on the phones, above the room and covered by nothing; « Mains levées (0) »
  // for the teacher, who has no button.
  const ready = { teacher: await untilHands(teacher, h => h.badge === 'Mains levées (0)'),
    ...Object.fromEntries(await Promise.all(Object.entries(learners).map(async ([p, page]) => [p, await untilHands(page, h => h.button === 'Lever la main')]))) };
  const placement = Object.fromEntries(await Promise.all(Object.entries(learners).map(async ([p, page]) => { const h = await handsOf(page); return [p, { uncovered: h.uncovered, aboveRoom: h.aboveRoom, inViewport: h.inViewport }]; })));
  pass('H0. every learner has « Lever la main » above the room (computer and phones, in the screen, covered by nothing); the teacher has « Mains levées (0) » and no button',
    Object.values(ready).every(Boolean) && Object.values(placement).every(p => p.uncovered && p.aboveRoom && p.inViewport) && (await handsOf(teacher)).button === null, { ready, placement });

  // H1. The learner raises, then the phone: the teacher sees both, in that order, with a cue.
  record.tappedForReal = { learner: await tapHand(learner) };
  const cueSeen = await untilHands(teacher, h => h.cue === 'on' && h.names.join() === D, 15000);
  await teacher.waitForTimeout(2500);
  record.tappedForReal.phone = await tapHand(phone);
  const both = await untilHands(teacher, h => h.names.join() === [D, T].join() && h.badge === 'Mains levées (2)');
  const buttons = { learner: (await handsOf(learner)).button, phone: (await handsOf(phone)).button };
  pass('H1. a learner and a phone raise their hand with our button; the teacher sees « Mains levées (2) » with both names in the order raised, and a brief cue', cueSeen && both && buttons.learner === 'Baisser la main' && buttons.phone === 'Baisser la main',
    { cueSeen, teacher: await handsOf(teacher).then(h => ({ badge: h.badge, names: h.names })), buttons, tappedForReal: record.tappedForReal });
  await layoutCheck('L4. two raised hands listed for the teacher', { teacher });

  // H2. A learner's page sends « lower » to the phone and « lower-all » to everybody, by
  // hand on Zoom's command channel: nothing changes anywhere.
  record.spoof = await learner.evaluate(async label => {
    const client = window.zmClient, channel = client.getCommandClient();
    const target = client.getAllUser().find(u => u.displayName === label)?.userId;
    const sent = [];
    for (const [text, to] of [['eh-hand:lower', target], ['eh-hand:lower-all', undefined]]) {
      try { await (to === undefined ? channel.send(text) : channel.send(text, to)); sent.push(text); } catch (error) { sent.push(`${text} refused: ${String(error?.reason || error?.message || error).slice(0, 60)}`); }
    }
    return { target: !!target, sent };
  }, T);
  await teacher.waitForTimeout(4000);
  const afterSpoof = { teacher: (await handsOf(teacher)).names, phone: (await handsOf(phone)).button, learner: (await handsOf(learner)).button };
  pass('H2. a spoofed « lower » and « lower-all » sent from a learner\'s page are ignored: the phone\'s hand stays up and the teacher\'s list is unchanged',
    record.spoof.target && record.spoof.sent.join() === 'eh-hand:lower,eh-hand:lower-all' && afterSpoof.teacher.join() === [D, T].join() && afterSpoof.phone === 'Baisser la main' && afterSpoof.learner === 'Baisser la main', { spoof: record.spoof, afterSpoof });

  // H3. The second phone raises; the teacher reloads the page and joins again (a late
  // joiner): the list comes back, in the order raised.
  await teacher.waitForTimeout(2500);
  await tapHand(phone2);
  const three = await untilHands(teacher, h => h.names.join() === [D, T, U].join());
  await teacher.waitForTimeout(2500);
  const reloadedAt = Date.now();
  await teacher.reload();
  await enter(teacher);
  const back = await untilHands(teacher, h => h.names.join() === [D, T, U].join(), 30000);
  record.listBackAfterSeconds = Math.round((Date.now() - reloadedAt) / 1000);
  const teacherNow = await handsOf(teacher);
  pass('H3. a late joiner: after the teacher reloads and joins again, « Mains levées (3) » comes back with the names in the order raised', three && back && teacherNow.isHost,
    { three, back, names: teacherNow.names, teacherIsHostAgain: teacherNow.isHost, listBackAfterSeconds: record.listBackAfterSeconds });

  // H4. The teacher lowers one hand: that learner's button is back, with a line saying so.
  await teacher.getByTestId('room-hands-item').filter({ hasText: T }).getByRole('button', { name: 'Baisser' }).click({ timeout: 10000 });
  const lowered = await untilHands(phone, h => h.button === 'Lever la main' && h.lowered === 'Votre main a été baissée par l’enseignant.');
  const others = await untilHands(teacher, h => h.names.join() === [D, U].join());
  pass('H4. « Baisser » next to one learner: that learner\'s button is « Lever la main » again with « Votre main a été baissée par l’enseignant. »; the others keep their place', lowered && others,
    { phone: await handsOf(phone).then(h => ({ button: h.button, lowered: h.lowered })), teacher: (await handsOf(teacher)).names });

  // H5. « Baisser toutes les mains ».
  await teacher.getByTestId('room-hands-lower-all').click({ timeout: 10000 });
  const allDown = Object.fromEntries(await Promise.all(Object.entries(learners).map(async ([p, page]) => [p, await untilHands(page, h => h.button === 'Lever la main')])));
  const zero = await untilHands(teacher, h => h.badge === 'Mains levées (0)' && h.names.length === 0);
  pass('H5. « Baisser toutes les mains »: every learner\'s button is « Lever la main » again and the teacher has « Mains levées (0) »', zero && Object.values(allDown).every(Boolean), { allDown, zero });

  // H6. A raised hand goes down when its learner moves into a group; there is no button
  // in the group; back in the main room the button is there, hand down. The phone, which
  // stays in the main room with its hand up, stays on the list.
  await tapHand(learner);
  await teacher.waitForTimeout(2000);
  await tapHand(phone);
  const twoUp = await untilHands(teacher, h => h.names.join() === [D, T].join());
  const groups = {};
  await prepareGroups(teacher, groups, { allowReturn: true, minutes: 10 });
  await step(teacher, 'open all groups', () => teacher.locator('#uikit-subsession-open-all-rooms-button').click());
  await untilWhere(teacher, w => w.status === 2, 20000);
  await assignTo(teacher, 0, 'learner');
  await untilWhere(learner, w => w.invited, 20000);
  await step(learner, 'the learner accepts the invitation', () => learner.locator('#uikit-subsession-join-subsession-join').click({ timeout: 10000 }));
  const inGroup = await untilHands(learner, h => h.inGroup, 40000);
  const dropped = await untilHands(teacher, h => h.names.join() === T, 20000);
  await learner.waitForTimeout(3000);
  const inside = await handsOf(learner);
  await step(teacher, 'the teacher closes all groups', async () => { await groupsWindow(teacher); await teacher.locator('#uikit-subsession-close-all-rooms-button').click({ timeout: 10000 }); });
  const home = await untilHands(learner, h => !h.inGroup && h.inMeeting && h.button === 'Lever la main', 100000);
  await teacher.locator(`${POPPER}-close-button`).click({ timeout: 5000 }).catch(() => {});
  const phoneStill = (await handsOf(teacher)).names;
  pass('H6. a raised hand goes down when its learner moves into a group (gone from the teacher\'s list, no button inside the group); back in the main room the button is there, hand down; a hand in the main room stays',
    twoUp && inGroup && dropped && inside.button === null && home && phoneStill.join() === T, { twoUp, inGroup, dropped, buttonInGroup: inside.button, home, teacherAfter: phoneStill });

  // H7. A reconnection: the phone reloads its page with the hand up; the hand goes, and
  // the new page's button is down.
  await phone.reload();
  await enter(phone);
  const reloadDropped = await untilHands(teacher, h => h.names.length === 0, 20000);
  const reloadButton = await untilHands(phone, h => h.button === 'Lever la main', 20000);
  pass('H7. a learner who reconnects (page reloaded) loses the raised hand: gone from the teacher\'s list, and the button is « Lever la main »', reloadDropped && reloadButton, { reloadDropped, reloadButton });

  // H8. A learner who leaves: the second phone raises, then leaves the lesson.
  await tapHand(phone2);
  const up = await untilHands(teacher, h => h.names.join() === U);
  await phone2.close();
  const leaveDropped = await untilHands(teacher, h => h.names.length === 0, 30000);
  pass('H8. a learner who leaves the lesson with the hand up: the hand leaves the teacher\'s list', up && leaveDropped, { up, leaveDropped });

  // H9. Over the part: nobody left the room by accident; the trace is totals and states only.
  const traces = Object.fromEntries(['teacher', 'learner', 'phone', 'phone2'].map(p => [p, handTrace(p)]));
  const end = { teacher: await handsOf(teacher), learner: await handsOf(learner), phone: await handsOf(phone) };
  pass('H9. raise hand never takes anybody out of the room, and its trace lines carry totals and states only (no name, no id)',
    Object.values(end).every(h => h.phase === 'in_room' && h.inMeeting) && Object.values(traces).flat().every(line => /^(hands total=\d+|hand state=(up|down) by=(self|teacher|move|leave|failed))$/.test(line)) && traces.teacher.length > 0 && traces.learner.length > 0,
    { traces: Object.fromEntries(Object.entries(traces).map(([p, lines]) => [p, lines.slice(-8)])) });
}

// Step 3 of the UI/UX audit (P1-6, P1-4, P1-2).
async function polishPart({ teacher, learner, phone }) {
  // S1. « Terminer le cours » asks first; « Annuler » keeps everybody in the lesson.
  const leaveOpen = await teacher.locator('#end-for-all-button').isVisible();
  if (!leaveOpen) await teacher.locator('#leave-button').click({ timeout: 10000 });
  await teacher.locator('#end-for-all-button').click({ timeout: 10000 });
  const asked = await teacher.getByTestId('room-end-confirm').waitFor({ timeout: 5000 }).then(() => true, () => false);
  const askedText = asked ? (await teacher.getByTestId('room-end-confirm').innerText()).replace(/\s+/g, ' ') : null;
  if (asked) await teacher.getByTestId('room-end-cancel').click();
  await teacher.waitForTimeout(3000);
  const kept = Object.fromEntries(await Promise.all(Object.entries({ teacher, learner, phone }).map(async ([p, page]) => [p, await where(page)])));
  pass('S1. the teacher\'s « Terminer le cours » asks « Terminer le cours pour tous les apprenants ? » (« Annuler » / « Terminer pour tous »); « Annuler » keeps everybody in the lesson',
    asked && /Terminer le cours pour tous les apprenants \?/.test(askedText) && /Annuler/.test(askedText) && /Terminer pour tous/.test(askedText) && Object.values(kept).every(w => w.inMeeting && w.phase === 'in_room'),
    { askedText, kept: Object.fromEntries(Object.entries(kept).map(([p, w]) => [p, { inMeeting: w.inMeeting, phase: w.phase }])) });
  // S2. A teacher's chat message while the learner's chat is closed: a short notice, without the message.
  await teacher.evaluate(() => window.zmClient.getChatClient().sendToAll('Page douze, exercice trois'));
  const notice = await phone.getByTestId('room-notice-chat').waitFor({ timeout: 8000 }).then(() => phone.getByTestId('room-notice-chat').innerText(), () => null);
  pass('S2. a chat message from the teacher while the phone\'s chat is closed shows « Nouveau message de l’enseignant dans le chat. » (no message content)',
    notice === 'Nouveau message de l’enseignant dans le chat.', { notice });
  // S3. The phone's own picture: small, « Vous », above the footer, covering no other tile's middle.
  await phone.evaluate(() => window.zmClient.getMediaStream().startVideo().catch(() => {}));
  await phone.waitForTimeout(3000);
  await phone.mouse.click(195, 420);
  await phone.waitForTimeout(800);
  const self = await phone.evaluate(() => {
    const box = [...document.querySelectorAll('[data-testid="zoom-room"] div.cursor-move')].find(d => [...d.children].some(c => c.tagName === 'VIDEO-PLAYER-CONTAINER'));
    const footer = document.querySelector('.uikit-footer-mobile');
    if (!box || !footer) return { found: !!box, footer: !!footer };
    const r = box.getBoundingClientRect(), f = footer.getBoundingClientRect();
    return { found: true, width: Math.round(r.width), height: Math.round(r.height), aboveFooter: r.bottom <= f.top + 1, label: box.querySelector(':scope > div.absolute')?.textContent ?? null };
  });
  pass('S3. the phone\'s own picture is at most 72 × 128 px, labelled « Vous », and above the footer', self.found && self.width <= 72 && self.height <= 128 && self.aboveFooter && self.label === 'Vous', self);
  // S4 (review B2 of #247). The teacher opens the board, then writes in the chat 2 s after the
  // phone's read-only notice appears: that notice keeps its 8 s (7–11 s) and the chat line
  // shows too, both on screen at once.
  const boardAt = Date.now();
  await teacher.getByRole('button', { name: 'Ouvrir le tableau blanc' }).first().click({ timeout: 15000 });
  let shownAt = null;
  for (const end = Date.now() + 40000; !shownAt && Date.now() < end; await pause(200)) shownAt = report.people.phone.readOnlyNotice.find(e => e.shown && e.at >= boardAt)?.at ?? null;
  let chatSentAfter = null, together = false;
  if (shownAt) {
    await pause(Math.max(0, shownAt + 2000 - Date.now()));
    chatSentAfter = Date.now() - shownAt;
    await teacher.evaluate(() => window.zmClient.getChatClient().sendToAll('Regardez le tableau'));
    together = await phone.waitForFunction(() => !!document.querySelector('[data-testid="room-whiteboard-readonly"]') && document.querySelector('[data-testid="room-notice-chat"]')?.textContent === 'Nouveau message de l’enseignant dans le chat.', null, { timeout: 5000 }).then(() => true, () => false);
  }
  const kept8 = await readOnlyNotice('phone', boardAt, 1000);
  pass('S4. the teacher writes in the chat 2 s after the phone\'s read-only notice appears: the notice still lasts about 8 s (7–11 s) and the chat line shows with it',
    !!shownAt && together && kept8.appeared && kept8.timed, { chatSentAfterMs: chatSentAfter, together, ...kept8 });
  await clearOverlays(teacher);
  if ((await boardState(teacher)).status === 2) {
    const download = teacher.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await teacher.getByRole('button', { name: 'Fermer le tableau blanc' }).first().click({ timeout: 10000 }).catch(() => {});
    await teacher.getByRole('button', { name: 'Exporter et fermer' }).first().click({ timeout: 10000 }).catch(() => {});
    await download;
  }
  await until(teacher, st => st.status === 0, 30000);
  await until(phone, st => st.sharers.length === 0, 30000);
  // S5 (review B1 of #247). The learner writes « No other participants » and « Cancel » in the
  // chat: the sender's and the receivers' chat lists show both exactly as written.
  const WRITTEN = ['No other participants', 'Cancel'];
  for (const text of WRITTEN) { await learner.evaluate(t => window.zmClient.getChatClient().sendToAll(t), text); await learner.waitForTimeout(1200); }
  const chatPages = { learner, teacher, phone };
  for (const page of Object.values(chatPages)) await page.locator('#uikit-footer-chat-button').first().click({ force: true, timeout: 10000 }).catch(() => {});
  await learner.waitForTimeout(2500);
  const lists = Object.fromEntries(await Promise.all(Object.entries(chatPages).map(async ([p, page]) => [p, await page.evaluate(() => ({
    list: !!document.querySelector('#uikit-chat-message-list'),
    messages: [...document.querySelectorAll('[id^="uikit-chat-message-content-"]')].map(e => e.textContent.trim()) }))])));
  for (const [p, page] of Object.entries(chatPages)) {
    if (p === 'phone') await page.locator('[id$="-popper-close-button"]').first().click({ force: true, timeout: 5000 }).catch(() => {});
    else await page.locator('#uikit-footer-chat-button').first().click({ force: true, timeout: 5000 }).catch(() => {});
  }
  pass('S5. a chat message reading exactly « No other participants » or « Cancel » stays as written in the sender\'s and the receivers\' chat lists (never « En attente des autres participants… » or « Annuler »)',
    Object.values(lists).every(l => l.list && WRITTEN.every(t => l.messages.includes(t)) && !l.messages.some(t => t === 'En attente des autres participants…' || t === 'Annuler')),
    Object.fromEntries(Object.entries(lists).map(([p, l]) => [p, { list: l.list, last: l.messages.slice(-4) }])));
}

try {
  if (PART === 'all' || PART === 'prejoin') await prejoinCheck();
  if (PART === 'prejoin') throw Object.assign(new Error('prejoin part only'), { partOnly: true });
  const teacher = await open('teacher', 'host', { viewport: LAPTOP });
  const learner = await open('learner', 'participant', { viewport: LAPTOP });
  const phone = await open('phone', 'participant', PHONE);
  const pages = { teacher, learner, phone };
  await teacher.waitForTimeout(3000);
  await layoutCheck('L1. after joining, gallery view', { teacher, learner, phone });
  if (PART === 'all' || PART === 'whiteboard') await whiteboardHalf(pages);
  else if (PART === 'groups' || PART === 'hands') pages.phone2 = await open('phone2', 'participant', PHONE);
  if (PART === 'all' || PART === 'groups') await groupsHalf(pages);
  if (PART === 'all' || PART === 'media') await mediaPart({ teacher, learner, phone });
  if (PART === 'all' || PART === 'hands') await handsPart(pages);
  if (PART === 'all' || PART === 'polish') await polishPart(pages);

  // 1. Over the whole run.
  await teacher.waitForTimeout(2000);
  const joined = Object.keys(report.people);
  pass('2. the toolkit never prints the decoded join token to the console, and every participant traces once per join that the groups timer correction is on',
    joined.every(p => report.people[p].jwtLines === 0 && report.people[p].trace.filter(l => l.startsWith('groups timer')).length >= 1 && report.people[p].trace.filter(l => l.startsWith('groups timer')).every(l => l === 'groups timer correction=on')),
    Object.fromEntries(joined.map(p => [p, { jwtLines: report.people[p].jwtLines, timerTrace: report.people[p].trace.filter(l => l.startsWith('groups timer')) }])));
  pass('1. no Content-Security-Policy refusal other than the named one (script-src, eval, from the approved whiteboard path) for any participant over the whole run',
    joined.every(p => report.people[p].csp.length === 0),
    Object.fromEntries(joined.map(p => [p, { unexpected: report.people[p].csp.length, first: report.people[p].csp.slice(0, 4), namedRefusals: report.people[p].expectedRefusals.length }])));
  report.namedRefusal = { rule: 'directive script-src, blocked value eval, source under an approved whiteboard source', seen: joined.some(p => report.people[p].expectedRefusals.length > 0),
    examples: joined.flatMap(p => report.people[p].expectedRefusals.slice(0, 3).map(e => ({ who: p, ...e }))).slice(0, 6) };
  console.log(`NOTE named refusal (${EXPECTED_CSP_REFUSAL}) ${report.namedRefusal.seen ? 'seen' : 'not seen in this run'}: ${JSON.stringify(Object.fromEntries(joined.map(p => [p, report.people[p].expectedRefusals.length])))}`);
  await teacher.evaluate(() => window.zmClient?.leave?.(true)).catch(() => {});
  await learner.waitForTimeout(2000);
} catch (error) {
  if (error?.partOnly) { /* a repair run of L0 alone: nobody joined */ } else {
  if (process.env.OL_CLASSROOM_SHOTS) for (const [i, context] of contexts.entries()) await context.pages()[0]?.screenshot({ path: `${process.env.OL_CLASSROOM_SHOTS}/fail-${Object.keys(report.people)[i] || i}.png` }).catch(() => {});
  pass('the run completed', false, { error: String(error?.message || error).slice(0, 1200) });
  }
} finally {
  for (const context of contexts) await context.close().catch(() => {});
  await browser.close();
  await teacherBrowser.close();
  await new Promise(resolve => server.close(resolve));
  report.part = PART;
  report.verdict = process.exitCode ? 'FAIL' : (PART === 'all' ? 'PASS' : `PARTIAL (${PART} part only, not a proof)`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`${report.verdict} zoom classroom (${PART === 'all' ? 'whiteboard, groups, media and hands' : PART + ' part'}) at ${report.head}${report.workingTreeClean ? '' : ' + uncommitted changes'}; report written to ${reportPath}`);
}
