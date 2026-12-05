// Online room round 4 (P0 of the investigation of the 2026-11-30 test,
// docs/audits/online-test-2026-11-30.md, PR #250) against Zoom Video SDK, with the real UI
// Toolkit and the room path's headers exactly as next.config.mjs ships them in Production.
// Local only, never in CI: it needs the Zoom development credentials in the git-ignored
// .env.local (read, never printed; OL_ENV_FILE points elsewhere, e.g. from a worktree) and a
// network path to Zoom. Installed Chrome. Touches no database.
//
// The checks that disturb a session, kept out of the classroom script (which proves the
// chooser, the banner and the pen hint, R4-1 and R4-2). A teacher (host, computer), a learner
// (computer, 1366 × 768) and two phone-shaped participants (390 × 844 and 430 × 932, touch,
// Android user agent) join one throw-away session; the teacher opens the whiteboard. It passes
// when:
//   R4-3a the learner draws with the pen shortcut « p » right after the board opens: the
//         teacher's canvas changes;
//   R4-4  each phone in portrait, the whiteboard shown as a share: « Voir en grand » is
//         offered; the picture takes the room's full height, at least 60 % of the screen's
//         height, and a finger pans it sideways (a swipe moves it); « Fermer » brings back
//         the toolkit's own size; in landscape, and on the learner's computer, the button is
//         not offered;
//   R4-3b after 200 s without any input the learner draws with « p » again: the teacher's
//         canvas changes;
//   R4-7  (#251 review B1) the learner's network is cut for 30 s with the board open (Zoom
//         reconnects the learner's page): the learner gets neither the teacher's card nor the
//         closed line, and still sees the board; the teacher's board stays open;
//   R4-5  the teacher's network is cut for 31 s (Zoom reconnects the page as a new
//         participant and closes the whiteboard): the teacher gets the card « La connexion
//         a été perdue… » with « Rouvrir le tableau blanc »; the learner and the phones get
//         « Le tableau blanc a été fermé. » (shown, then gone by itself); « Rouvrir » opens
//         the whiteboard again for the teacher and the learner, and the card goes;
//   R4-6  the teacher then closes the whiteboard normally: nobody gets the closed line or
//         the card.
// OL_ROUND4_IDLE_MS changes the 200 s wait (for repairs only: the report says so and the run
// is not a proof). OL_ROUND4_SHOTS=<directory> saves screenshots (session name masked).
// Writes a JSON report (OL_ZOOM_ROUND4_REPORT, default scripts/.zoom-round4-report.json,
// git-ignored). A failed assertion blocks the merge.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { buildRoomHarness, serveRoomHarness } from './lib/online-room-harness.mjs';
import { createZoomVideoProvider } from '../src/lib/online/provider/zoom-video.mjs';
import { BOARD_LOST_TEXT, BOARD_CLOSED_TEXT, BIG_VIEW_TEXT, NOTICE_MS } from '../src/lib/online/room-notice.mjs';
import { BOARD_CHECK_MS, BOARD_CLOSE_GRACE_MS } from '../src/lib/online/zoom-room-session.mjs';

process.env.NODE_ENV = 'production';
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
const { default: nextConfig } = await import('../next.config.mjs');

const envFile = process.env.OL_ENV_FILE || '.env.local';
const file = existsSync(envFile) ? Object.fromEntries(readFileSync(envFile, 'utf8').split('\n').flatMap(line => {
  const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  return m ? [[m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
})) : {};
const env = { ONLINE_VIDEO_PROVIDER_API_KEY: process.env.ONLINE_VIDEO_PROVIDER_API_KEY || file.ONLINE_VIDEO_PROVIDER_API_KEY,
  ONLINE_VIDEO_PROVIDER_API_SECRET: process.env.ONLINE_VIDEO_PROVIDER_API_SECRET || file.ONLINE_VIDEO_PROVIDER_API_SECRET };
if (!env.ONLINE_VIDEO_PROVIDER_API_KEY || !env.ONLINE_VIDEO_PROVIDER_API_SECRET) {
  console.error('SKIP zoom round 4: set ONLINE_VIDEO_PROVIDER_API_KEY and ONLINE_VIDEO_PROVIDER_API_SECRET in .env.local');
  process.exit(2);
}
const reportPath = process.env.OL_ZOOM_ROUND4_REPORT || 'scripts/.zoom-round4-report.json';
const SHOTS = process.env.OL_ROUND4_SHOTS || null;
const IDLE_MS = Number(process.env.OL_ROUND4_IDLE_MS) || 200_000;
setTimeout(() => { console.error('FAIL zoom round 4 stalled'); finish().finally(() => process.exit(1)); }, 25 * 60_000).unref();

const git = args => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return null; } };
const zoom = createZoomVideoProvider(env);
const run = `ehtest-${randomBytes(6).toString('hex')}`;
const LABEL = { teacher: 'Test P.', learner: 'Test D.', phone: 'Test T.', phone2: 'Test U.' };
const ref = () => `00000000-0000-4000-8000-${randomBytes(6).toString('hex')}`;
const embed = async query => (await zoom.mintJoinToken({ roomRef: run, displayName: LABEL[query.person] || LABEL.learner, role: query.role === 'host' ? 'host' : 'participant',
  expiresAt: new Date(Date.now() + 40 * 60000).toISOString(), participantRef: ref(), lessonRef: query.lesson })).embed;

const roomHeaders = Object.entries(Object.fromEntries((await nextConfig.headers())
  .filter(rule => rule.source === '/(.*)' || rule.source === '/online/room/:path*').flatMap(rule => rule.headers.map(h => [h.key, h.value]))))
  .filter(([key]) => ['Content-Security-Policy', 'Permissions-Policy'].includes(key)).map(([key, value]) => ({ key, value }));
assert.equal(roomHeaders.length, 2, 'room CSP and Permissions-Policy found');
assert.ok(!roomHeaders.find(h => h.key === 'Content-Security-Policy').value.includes("'unsafe-eval'"), 'the Production policy, not the development one');

const report = { run: new Date().toISOString(), head: git(['rev-parse', 'HEAD']), workingTreeClean: git(['status', '--porcelain']) === '',
  toolkit: JSON.parse(readFileSync('node_modules/@zoom/videosdk-ui-toolkit/package.json', 'utf8')).version, idleMs: IDLE_MS, proof: IDLE_MS >= 200_000, results: {}, people: {} };
const pass = (name, ok, detail = {}) => { report.results[name] = { ok, ...detail }; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(detail)); if (!ok) process.exitCode = 1; };

const harness = await buildRoomHarness({ fake: false });
const { server, origin } = await serveRoomHarness({ ...harness, embed, headers: roomHeaders });
const channel = process.env.OL_BROWSER_CHANNEL === 'chromium' ? undefined : (process.env.OL_BROWSER_CHANNEL || 'chrome');
const browser = await chromium.launch({ headless: true, channel, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const phoneOf = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true, userAgent: ANDROID });
const SIZES = { teacher: { viewport: { width: 1440, height: 900 } }, learner: { viewport: { width: 1366, height: 768 } }, phone: phoneOf(390, 844), phone2: phoneOf(430, 932) };
const everyone = ['teacher', 'learner', 'phone', 'phone2'];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const BOARD = '#uikit-whiteboard-container';

async function finish() {
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  await browser.close().catch(() => {});
  server.close();
}

// What the room shows, logged by the page itself when it appears and goes (a MutationObserver,
// on this script's clock): the teacher's card, the closed line, the pen hint, the big view.
const WATCHED = { lost: '[data-testid="room-board-lost"]', closed: '[data-testid="room-notice-board-closed"]', pen: '[data-testid="room-whiteboard-pen"]', big: '[data-testid="room-big-open"]' };
async function open(label, role) {
  const seen = report.people[label] = { trace: [], connection: [], shown: [] };
  const context = await browser.newContext({ permissions: ['camera', 'microphone'], ...SIZES[label] });
  await context.exposeFunction('__shown', (what, on) => seen.shown.push({ what, on, at: Date.now() }));
  await context.addInitScript(watched => {
    const last = {};
    new MutationObserver(() => {
      for (const [what, selector] of Object.entries(watched)) {
        const now = !!document.querySelector(selector);
        if (now !== !!last[what]) { last[what] = now; window.__shown(what, now); }
      }
    }).observe(document, { childList: true, subtree: true });
  }, WATCHED);
  const page = await context.newPage();
  page.on('console', message => {
    const line = message.text().match(/^\[online room\] \S+ (.*)$/)?.[1];
    if (!line) return;
    const state = line.match(/^connection state=(\w+)(?: code=(\S+))?(?: reason=(.*))?/);
    if (state) seen.connection.push({ state: state[1], reason: state[3], at: Date.now() });
    if (/^(whiteboard|big view|connection lost|room (left|failed|closed))/.test(line)) seen.trace.push(line);
  });
  await page.goto(`${origin}/?lesson=l1&person=${label}&role=${role}`);
  const join = page.getByRole('button', { name: 'Rejoindre le cours' });
  await join.waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  await join.click();
  await page.waitForFunction(() => window.zmClient?.getSessionInfo?.().isInMeeting === true, null, { timeout: 90000 });
  return page;
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, mask: [page.getByText(/ehtest-/)] }).catch(() => {}); };
const status = page => page.evaluate(() => window.zmClient?.getWhiteboardClient?.()?.getWhiteboardStatus?.());
const untilStatus = async (page, want, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await status(page) === want) return true; await page.waitForTimeout(500); } return false; };
const shownSince = (label, what, since) => report.people[label].shown.filter(e => e.what === what && e.at >= since);
// Appeared at or after `since`, and (for a timed line) went by itself about NOTICE_MS later.
const timedSince = (label, what, since) => {
  const on = shownSince(label, what, since).find(e => e.on), off = on && shownSince(label, what, on.at).find(e => !e.on);
  return { appeared: !!on, seconds: on && off ? (off.at - on.at) / 1000 : null, timed: !!(on && off && off.at - on.at >= NOTICE_MS - 1000 && off.at - on.at <= NOTICE_MS + 3000) };
};

// A learner's pen stroke (the whiteboard's own shortcut « p », then a drag), seen on the teacher's canvas.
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
async function penStroke(learner, teacher, yFraction) {
  await snapshot(teacher);
  const box = await learner.locator(`${BOARD} canvas.upper-canvas, ${BOARD} canvas`).last().boundingBox({ timeout: 15000 }).catch(() => null);
  if (!box) return { canvas: false, changed: -1 };
  await learner.mouse.click(box.x + box.width * 0.9, box.y + box.height * (yFraction - 0.1));
  await learner.keyboard.press('p');
  await learner.waitForTimeout(500);
  const y = box.y + box.height * yFraction, x0 = box.x + box.width * 0.35, x1 = box.x + box.width * 0.7;
  await learner.mouse.move(x0, y);
  await learner.mouse.down();
  for (let step = 1; step <= 24; step++) await learner.mouse.move(x0 + (x1 - x0) * step / 24, y + Math.sin(step / 3) * 18);
  await learner.mouse.up();
  let changed = 0;
  for (const end = Date.now() + 20000; Date.now() < end;) { changed = await changedPixels(teacher); if (changed > 150) break; await teacher.waitForTimeout(500); }
  await learner.keyboard.press('Escape');
  return { canvas: true, changed };
}

// The picture the phone shows of the share: the toolkit's own box, measured on screen.
const pictureOf = page => page.evaluate(() => {
  const el = document.querySelector('[data-testid="zoom-room"] .uikit-main-content div.bg-black video-player-container > div');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { width: Math.round(r.width), height: Math.round(r.height), screenHeight: innerHeight, screenWidth: innerWidth, share: Math.round(r.height / innerHeight * 100) / 100 };
});
const bigOffered = page => page.locator(WATCHED.big).isVisible().catch(() => false);
async function bigView(page, label) {
  const offered = await (async () => { for (const end = Date.now() + 20000; Date.now() < end;) { if (await bigOffered(page)) return true; await page.waitForTimeout(500); } return false; })();
  const before = await pictureOf(page);
  await shot(page, `R4-4-${label}-before`);
  if (!offered) return { offered, before };
  const text = (await page.locator(WATCHED.big).textContent()).trim();
  await page.locator(WATCHED.big).click();
  await page.waitForTimeout(2500);
  const big = await pictureOf(page);
  // A finger swipe to the left on the picture pans it.
  const pan = await (async () => {
    const box = await page.locator('[data-testid="zoom-room"][data-big="on"] .uikit-main-content div.bg-black').first().boundingBox().catch(() => null);
    if (!box) return null;
    const scroller = () => page.evaluate(() => { const el = document.querySelector('[data-testid="zoom-room"][data-big="on"] .uikit-main-content div.bg-black:has(> div.react-draggable > video-player-container)'); return el ? { left: Math.round(el.scrollLeft), wide: el.scrollWidth, shown: el.clientWidth } : null; });
    const before = await scroller();
    const client = await page.context().newCDPSession(page);
    const y = box.y + box.height / 2, x0 = box.x + box.width * 0.8, x1 = box.x + box.width * 0.2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let step = 1; step <= 10; step++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * step / 10, y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(1500);
    const after = await scroller();
    await client.detach().catch(() => {});
    return { before, after, moved: !!(before && after && after.left > before.left) };
  })();
  await shot(page, `R4-4-${label}-panned`);
  const closeText = (await page.locator('[data-testid="room-big-close"]').textContent().catch(() => '')).trim();
  await shot(page, `R4-4-${label}-big`);
  await page.locator('[data-testid="room-big-close"]').click();
  await page.waitForTimeout(1500);
  const after = await pictureOf(page);
  // Landscape: the toolkit's own layout, never the button.
  const { width, height } = SIZES[label].viewport;
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(2500);
  const landscape = await bigOffered(page);
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(2000);
  return { offered, text, closeText, before, big, pan, after, landscapeOffered: landscape, trace: report.people[label].trace.filter(l => l.startsWith('big view')) };
}

try {
  const pages = {};
  pages.teacher = await open('teacher', 'host');
  pages.learner = await open('learner', 'participant');
  pages.phone = await open('phone', 'participant');
  pages.phone2 = await open('phone2', 'participant');
  const { teacher, learner } = pages;
  await teacher.waitForTimeout(3000);
  for (const label of everyone) await pages[label].getByRole('button', { name: 'Plus tard' }).click({ timeout: 2000 }).catch(() => {});

  await teacher.getByRole('button', { name: 'Ouvrir le tableau blanc' }).first().click({ timeout: 15000 });
  const opened = { teacher: await untilStatus(teacher, 2), learner: await untilStatus(learner, 2) };
  assert.ok(opened.teacher && opened.learner, `the whiteboard did not open: ${JSON.stringify(opened)}`);
  await teacher.waitForTimeout(5000);
  await shot(teacher, 'R4-teacher-board-open');
  await shot(learner, 'R4-learner-board-open');

  // R4-3a.
  const first = await penStroke(learner, teacher, 0.5);
  pass('R4-3a. the learner draws with « p » right after the whiteboard opens; the teacher\'s canvas changes', first.changed > 150, first);

  // R4-4.
  const big = { phone: await bigView(pages.phone, 'phone'), phone2: await bigView(pages.phone2, 'phone2') };
  const laptopOffered = await bigOffered(learner) || await bigOffered(teacher);
  const bigGood = b => b.offered && b.text === BIG_VIEW_TEXT.open && b.closeText === BIG_VIEW_TEXT.close && b.big && b.big.share >= 0.6 && b.big.height > (b.before?.height || 0) && b.pan?.moved
    && b.after && Math.abs(b.after.height - b.before.height) <= 2 && !b.landscapeOffered;
  pass('R4-4. « Voir en grand » on a phone in portrait fills ≥ 60 % of the screen height (390 × 844 and 430 × 932) and pans with a finger; « Fermer » restores; none in landscape or on a computer',
    bigGood(big.phone) && bigGood(big.phone2) && !laptopOffered, { ...big, laptopOffered });

  // R4-3b.
  await learner.waitForTimeout(IDLE_MS);
  const second = await penStroke(learner, teacher, 0.72);
  pass(`R4-3b. after ${Math.round(IDLE_MS / 1000)} s idle the learner draws with « p » again; the teacher's canvas changes`, second.changed > 150, { ...second, idleMs: IDLE_MS });

  // R4-7: the learner's own reconnection with the teacher's board open.
  const learnerCutAt = Date.now();
  await learner.context().setOffline(true);
  await learner.waitForTimeout(30000);
  await learner.context().setOffline(false);
  const learnerBack = await (async () => { for (const end = Date.now() + 90000; Date.now() < end;) { if (report.people.learner.connection.some(c => c.at >= learnerCutAt && c.state === 'Connected')) return true; await pause(500); } return false; })();
  await pause(BOARD_CHECK_MS + BOARD_CLOSE_GRACE_MS + 8000);
  const learnerSees = await untilStatus(learner, 2, 30000);
  await shot(learner, 'R4-7-learner-after-reconnection');
  const learnerAlarms = { card: shownSince('learner', 'lost', learnerCutAt).filter(e => e.on).length, closed: shownSince('learner', 'closed', learnerCutAt).filter(e => e.on).length };
  const teacherAlarms = { card: shownSince('teacher', 'lost', learnerCutAt).filter(e => e.on).length, closed: shownSince('teacher', 'closed', learnerCutAt).filter(e => e.on).length };
  pass('R4-7. a laptop learner offline 30 s with the board open gets no card and no closed line, and still sees the board',
    learnerBack && learnerSees && learnerAlarms.card === 0 && learnerAlarms.closed === 0 && teacherAlarms.card === 0 && await status(teacher) === 2,
    { learnerBack, learnerSees, learnerAlarms, teacherAlarms, connection: report.people.learner.connection.filter(c => c.at >= learnerCutAt).map(c => `${c.state}${c.reason ? `:${c.reason}` : ''}`),
      trace: report.people.learner.trace.filter(l => /after reconnection|lost|connection lost/.test(l)) });

  // R4-5.
  const cutAt = Date.now();
  await teacher.context().setOffline(true);
  await teacher.waitForTimeout(31000);
  await teacher.context().setOffline(false);
  const cardShown = await teacher.locator(WATCHED.lost).waitFor({ timeout: 60000 }).then(() => true, () => false);
  const cardText = cardShown ? (await teacher.locator(WATCHED.lost).textContent()).trim() : null;
  await shot(teacher, 'R4-5-teacher-card');
  await pause(NOTICE_MS + 4000);
  const viewers = ['learner', 'phone', 'phone2'];
  const closedLines = Object.fromEntries(viewers.map(label => [label, timedSince(label, 'closed', cutAt)]));
  const closedText = await learner.locator(WATCHED.closed).textContent().catch(() => null);
  const reconnected = report.people.teacher.connection.filter(c => c.at >= cutAt).map(c => `${c.state}${c.reason ? `:${c.reason}` : ''}`);
  const reopenAt = Date.now();
  if (cardShown) await teacher.locator('[data-testid="room-board-reopen"]').click();
  const reopened = { teacher: await untilStatus(teacher, 2, 60000), learner: await untilStatus(learner, 2, 60000) };
  await teacher.waitForTimeout(3000);
  const cardAfter = await teacher.locator(WATCHED.lost).count();
  await shot(teacher, 'R4-5-teacher-reopened');
  pass('R4-5a. after a teacher reconnection the teacher gets the card with « Rouvrir le tableau blanc »',
    cardShown && cardText.includes(BOARD_LOST_TEXT.title) && cardText.includes(BOARD_LOST_TEXT.reopen) && !shownSince('teacher', 'closed', cutAt).some(e => e.on),
    { cardShown, cardText, connection: reconnected, trace: report.people.teacher.trace.filter(l => /after reconnection|lost|reopen/.test(l)) });
  pass('R4-5b. the learner and both phones get « Le tableau blanc a été fermé. », gone by itself after about 8 s',
    viewers.every(label => closedLines[label].appeared && closedLines[label].timed) && (closedText === null || closedText.trim() === BOARD_CLOSED_TEXT),
    { closedLines, traces: Object.fromEntries(viewers.map(label => [label, report.people[label].trace.filter(l => l.startsWith('whiteboard lost'))])) });
  pass('R4-5c. « Rouvrir le tableau blanc » opens the whiteboard again for the teacher and the learner; the card goes',
    reopened.teacher && reopened.learner && cardAfter === 0, { reopened, cardAfter, seconds: (Date.now() - reopenAt) / 1000 });

  // R4-6.
  const closeAt = Date.now();
  await teacher.getByRole('button', { name: 'Fermer le tableau blanc' }).first().click({ timeout: 10000 });
  await teacher.getByRole('button', { name: /Fermer sans exporter|Fermer$/ }).first().click({ timeout: 5000 }).catch(() => {});
  const closed = { teacher: await untilStatus(teacher, 0, 30000), learner: await untilStatus(learner, 0, 30000) };
  await pause(6000);
  const falseAlarms = Object.fromEntries(everyone.map(label => [label, shownSince(label, 'closed', closeAt).length + shownSince(label, 'lost', closeAt).filter(e => e.on).length]));
  pass('R4-6. a normal close by the teacher shows nobody the closed line or the card', closed.teacher && closed.learner && Object.values(falseAlarms).every(n => n === 0), { closed, falseAlarms });
} catch (error) {
  pass('the run completed', false, { error: String(error?.message || error).replace(new RegExp(run, 'g'), '<session>').slice(0, 400) });
} finally {
  await finish();
}
if (!report.proof) { console.log(`PARTIAL zoom round 4: idle ${IDLE_MS} ms is shorter than 200 s; not a proof`); }
console.log(process.exitCode ? 'FAIL zoom round 4' : 'PASS zoom round 4');
