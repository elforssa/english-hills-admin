// The toolkit facts the online room depends on, as one named list (plan
// online-room-reliability.md, ORR-r2, section 4, « static, every pull request »). Each fact
// names the module that depends on it and is read as text in the installed toolkit bundle
// (@zoom/videosdk-ui-toolkit, which carries the SDK inside it) or in the typings of
// @zoom/videosdk. The list stays owned by the online classroom tools plan; the
// reliability PR adds `userKey` (the token's user_key, B1), the deprecation of
// `userIdentity`, `removeUser` (behind the toolkit's « Retirer »; the platform never calls
// it, D15) and the three `ClosedReason` values. The room-size fix (2026-11-22) adds how the
// toolkit sizes itself: from its container's height, or from the window; its follow-up,
// the markup of the pre-join card and of the phone header. Round 4 (2026-12-02) adds the
// footer whiteboard button and getWhiteboardStatus.
//
//   node scripts/check-zoom-toolkit-facts.mjs                 the installed packages (npm test)
//   node scripts/check-zoom-toolkit-facts.mjs 2.6.10-1        a packed tarball of that toolkit
//   node scripts/check-zoom-toolkit-facts.mjs 2.6.10-1 2.7.0  … and of that @zoom/videosdk
// With a version, the tarballs are fetched with `npm pack` into a temporary folder and read
// without installing anything: the first step of any toolkit upgrade. Every fact is
// printed with PASS or FAIL; the exit code is 1 when one fails. Nothing here prints a
// key, a secret or a token: the packages hold none.
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const [toolkitVersion, sdkVersion] = process.argv.slice(2);

function packed(name, version) {
  const dir = mkdtempSync(join(tmpdir(), 'zoom-facts-'));
  const file = execFileSync('npm', ['pack', `${name}@${version}`, '--silent', '--pack-destination', dir], { encoding: 'utf8' }).trim().split('\n').at(-1);
  execFileSync('tar', ['-xzf', join(dir, file), '-C', dir]);
  return { dir: join(dir, 'package'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const cleanups = [];
let toolkitDir = new URL('node_modules/@zoom/videosdk-ui-toolkit/', root).pathname;
let sdkDir = new URL('node_modules/@zoom/videosdk/', root).pathname;
if (toolkitVersion) { const p = packed('@zoom/videosdk-ui-toolkit', toolkitVersion); toolkitDir = p.dir; cleanups.push(p.cleanup); }
if (sdkVersion) { const p = packed('@zoom/videosdk', sdkVersion); sdkDir = p.dir; cleanups.push(p.cleanup); }

const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const bundleName = readdirSync(join(toolkitDir, 'dist')).find(name => /\.min\.esm\.js$/.test(name));
const bundle = read(toolkitDir, `dist/${bundleName}`);
const toolkitPkg = JSON.parse(read(toolkitDir, 'package.json'));
const sdkPkg = JSON.parse(read(sdkDir, 'package.json'));
const common = read(sdkDir, 'dist/types/common.d.ts');
const client = read(sdkDir, 'dist/types/videoclient.d.ts');
const events = read(sdkDir, 'dist/types/event-callback.d.ts');
const count = (text, needle) => text.split(needle).length - 1;

// [name, dependent module, check]
export const FACTS = [
  // The pin itself (installed run only).
  ['toolkit version is the pinned 2.5.0-1', 'package.json', () => toolkitVersion ? true : toolkitPkg.version === '2.5.0-1'],
  // Lifecycle (zoom-room-session.mjs).
  ['the toolkit exposes the SDK client as window.zmClient', 'zoom-room-session.mjs, zoom-hands.mjs, zoom-whiteboard.mjs', () => bundle.includes('window.zmClient = ')],
  ['connection states Connected, Reconnecting, Closed, Fail', 'zoom-room-session.mjs', () => /e\.Connected = "Connected", e\.Reconnecting = "Reconnecting", e\.Closed = "Closed", e\.Fail = "Fail"/.test(bundle)],
  ['the join rejects with « Timed out waiting for session to join »', 'zoom-room-session.mjs', () => bundle.includes('"Timed out waiting for session to join"')],
  ['the SDK leaves on page unload only when leaveOnPageUnload is set', 'ZoomRoom.jsx', () => bundle.includes('leaveOnPageUnload')],
  ['participant events user-added, user-removed, user-updated', 'zoom-room-session.mjs, zoom-hands.mjs', () => ['"user-added"', '"user-removed"', '"user-updated"'].every(event => bundle.includes(event))],
  ['getAllUser entries carry userId, isHost and isManager', 'zoom-hands.mjs, zoom-room-session.mjs', () => /userId: number;/.test(common) && /isHost: boolean;/.test(common) && /isManager: boolean;/.test(common)],
  ['getCurrentUserInfo exists', 'zoom-hands.mjs', () => /function getCurrentUserInfo\(\)/.test(client)],
  // Reliability PR (section 1, point 7; B1).
  ['the server field userIdentity reaches the participant as userKey', 'test-online-zoom-reliability.mjs (T-R1), zoom-video.mjs (user_key = pass id)', () => count(bundle, '{ from: "userIdentity", to: "userKey" }') >= 1],
  ['userKey is the token\'s user_key', 'test-online-zoom-reliability.mjs (T-R1), zoom-video.mjs (user_key = pass id)', () => /The `user_key` from the JWT payload\.\s*\*\/\s*userKey\?: string;/.test(common)],
  ['userIdentity is deprecated in favour of userKey (never read)', 'test-online-zoom-reliability.mjs (T-R1)', () => /@deprecated use `userKey` instead\s*\*\/\s*userIdentity\?: string;/.test(common)],
  ['removeUser(userId) exists, host or manager only (« Retirer »; the platform never calls it, D15)', 'teacher-portal/online « Guide de la salle », test-online-zoom-reliability.mjs (T-R7)', () => /Only the \*\*host\*\* or \*\*manager\*\* can remove others\.[\s\S]{0,80}function removeUser\(userId: number\): ExecutedResult;/.test(client) && bundle.includes('removeUser(')],
  ['ClosedReason is exactly kicked by host | ended by host | expeled by host', 'zoom-room-session.mjs (closedKind)', () => /type ClosedReason = 'kicked by host' \| 'ended by host' \| 'expeled by host';/.test(events)],
  ['the bundle sends the three closed reasons', 'zoom-room-session.mjs (closedKind)', () => ['"kicked by host"', '"ended by host"', '"expeled by host"'].every(reason => bundle.includes(reason))],
  // Command channel (whiteboard markers, raise hand, the newer-device marker).
  ['command channel events command-channel-message and command-channel-status', 'zoom-room-session.mjs, zoom-hands.mjs', () => ['"command-channel-message"', '"command-channel-status"'].every(event => bundle.includes(event))],
  ['getCommandClient exists', 'zoom-room-session.mjs, zoom-hands.mjs', () => bundle.includes('getCommandClient')],
  // Whiteboard (online classroom tools, PR A).
  ['whiteboard key with its two export options in the default configuration', 'ZoomRoom.jsx', () => /whiteboard:\s*\{\s*enable:\s*!0,\s*enableExport:\s*!0,\s*enableViewerUserExport:\s*!0\s*\}/.test(bundle)],
  ['the toolkit reads whiteboard.enable and whiteboard.enableExport', 'ZoomRoom.jsx', () => /featuresOptions\?\.whiteboard\?\.enable(?![\w$])/.test(bundle) && /featuresOptions\?\.whiteboard\?\.enableExport(?![\w$])/.test(bundle)],
  ['whiteboard events whiteboard-status-change and peer-whiteboard-state-change', 'zoom-room-session.mjs', () => ['"whiteboard-status-change"', '"peer-whiteboard-state-change"'].every(event => bundle.includes(event))],
  ['the canvas device rule: more than two cores, not Android or iOS', 'zoom-whiteboard.mjs', () => /navigator\.hardwareConcurrency\s*>\s*2\s*&&\s*![\w$]+\)/.test(bundle)],
  // Groups (PR B).
  ['the groups window passes the typed timer as a string', 'zoom-groups.mjs', () => /onChange: \(\w+\) => \w+\("timerDuration", \w+\.target\.value\)/.test(bundle)],
  ['Zoom counts down only when isTimerEnabled is true', 'zoom-groups.mjs', () => /\.isTimerEnabled && \w+\.timerDuration > 0/.test(bundle)],
  ['the toolkit opens the groups with openSubsessions(list, options)', 'zoom-groups.mjs', () => /await \w+\.openSubsessions\(\w+, \{\s*\.\.\.\w+,\s*waitSeconds:/.test(bundle)],
  ['group status values « in room » and « joining »', 'zoom-hands.mjs', () => bundle.includes('e.InRoom = "in room"') && bundle.includes('e.Joining = "joining"')],
  // Toolkit messages (classroom polish).
  ['the decoded token payload is written by exactly one console.log call', 'zoom-toolkit-messages.mjs', () => count(bundle, 'console.log("[JWT] participant decoded payload:", ') === 1],
  ['the camera message is the key followed by the error', 'zoom-toolkit-messages.mjs', () => /\w+\(\w+\("preview\.error_start_camera"\) \+ \w+, \{ variant: "error" \}\)/.test(bundle)],
  ['the « start devices » message is the key followed by the error', 'zoom-toolkit-messages.mjs', () => /\w+\(\w+\("preview\.error_start_devices"\) \+ [\w$]+, \{ variant: "error" \}\)/.test(bundle)],
  // Media chunks (blob: loader).
  ['the media library loads js_media.min.js from source.zoom.us', 'zoom-media-chunks.mjs', () => /"https:\/\/source\.zoom\.us\/videosdk\/"\.concat\(([\w$]+), "\/lib"\)/.test(bundle) && /const [\w$]+ = "js_media\.min\.js"/.test(bundle)],
  // Room size (the squeezed whiteboard, owner, Production, 2026-11-22).
  ['the app box fills its container with h-full, else falls back to min-h-[300px]', 'RoomFrame.jsx, ZoomRoom.jsx', () => /flex flex-col min-w-\[\$\{[\w$]+\}px\] min-h-\[300px\] h-full w-full/.test(bundle)],
  ['the video area takes its height from the app box, measured on a window resize only', 'ZoomRoom.jsx (size observer)', () => /const ([\w$]+) = [\w$]+\.current\.clientHeight - [\w$]+, [\w$]+ = [\w$]+\.current\.clientWidth;\s*[\w$]+\(\1\), [\w$]+\.current\.style\.height = `\$\{\1\}px`[\s\S]{0,200}?return [\w$]+\(\), window\.addEventListener\("resize", [\w$]+\)/.test(bundle)
    && /\$\([\w$]+\.current\.clientHeight\), [\w$]+\([\w$]+\.current\.clientWidth\)\);\s*\};\s*return [\w$]+\(\), window\.addEventListener\("resize", [\w$]+\)/.test(bundle)],
  ['the whiteboard box is 75 % of the video area', 'ZoomRoom.jsx (ROOM_STYLE)', () => /id: [\w$]+,\s*className: "whiteboard-container [^"]*",\s*style: \{ visibility: [\w$]+ \? "visible" : "hidden", height: [\w$]+ \? "75%" : 0 \}/.test(bundle) && bundle.includes('= "uikit-whiteboard-container"')],
  ['the phone layout is sized 100svh × 100vw', 'ZoomRoom.jsx (ROOM_STYLE)', () => bundle.includes('style: { position: "relative", height: "100svh", width: "100vw" }') && bundle.includes('style: { height: "100svh", overflowY: "hidden" }')],
  ['the pre-join screen is min-h-[100dvh] max-h-[100dvh]', 'ZoomRoom.jsx (ROOM_STYLE: SCREEN)', () => bundle.includes('flex flex-col items-center justify-center w-full min-h-[100dvh] max-h-[100dvh] overflow-y-auto')],
  // Before joining and the phone header (review of #210: N1, N2, item 7, N5).
  ['the pre-join card is the parent of #uikit-preview-title, and the screen the parent of the card', 'ZoomRoom.jsx (SCREEN, CARD)', () => /max-h-\[100dvh\] overflow-y-auto`,\s*children: \[\s*\/\* @__PURE__ \*\/ [\w$]+\.jsxs\(\s*"div",\s*\{\s*className: `rounded-lg shadow-lg py-4 px-6 w-full [^`]*max-h-\[100dvh\] overflow-y-auto my-auto [^`]*`,\s*children: \[\s*\/\* @__PURE__ \*\/ [\w$]+\.jsx\("h2", \{ className: "[^"]*", id: "uikit-preview-title"/.test(bundle)],
  ['the camera preview is a 16:9 box across the card, 190 px wide and 3:4 on a phone, around a video-player-container', 'ZoomRoom.jsx (PREVIEW)', () => /className: `mb-4 relative aspect-video rounded-lg border overflow-hidden items-center justify-center \$\{[\w$]+\}`,\s*style: \{\s*width: [\w$]+ \? "190px" : "100%",\s*aspectRatio: [\w$]+ \? "3\/4" : "16\/9"\s*\},\s*ref: [\w$]+,\s*children: \[\s*\/\* @__PURE__ \*\/ [\w$]+\.jsxs\("video-player-container"/.test(bundle)],
  ['the join button is #uikit-preview-join-button, in the card\'s last row', 'ZoomRoom.jsx (CARD), test-online-zoom-classroom.mjs (L0)', () => /className: "flex justify-center items-center py-4 mb-2", children: [\s\S]{0,700}?id: "uikit-preview-join-button"/.test(bundle)],
  ['the pre-join name, device choices and preview buttons keep their ids', 'test-online-zoom-classroom.mjs (L0)', () => ['"uikit-preview-name-input"', '"uikit-preview-speaker-select"', '"uikit-preview-mic-select"', '"uikit-preview-camera-select"', '"uikit-preview-mic-button"', '"uikit-preview-camera-button"'].every(id => bundle.includes(`id: ${id}`))],
  ['the phone header prints the session topic in an h1 and a group\'s name in a titled div around span.truncate', 'ZoomRoom.jsx (HEADER, GROUP_NAME)', () => /className: `uikit-mobile-header /.test(bundle) && /"h1", \{ className: "text-lg font-semibold truncate max-w-\[180px\]", title: [\w$]+\?\.sessionInfo\?\.topic/.test(bundle)
    && /"div", \{ className: "flex items-center space-x-1 max-w-\[100px\]", title: ([\w$]+)\.subsessionName, children: \[\s*"\(",\s*\/\* @__PURE__ \*\/ [\w$]+\.jsx\("span", \{ className: "truncate", children: \1\.subsessionName \}\),\s*"\)"/.test(bundle)],
  ['the phone header\'s leave button is button.bg-red-500, after the names', 'test-online-zoom-classroom.mjs (L6)', () => /"button",\s*\{\s*className: "text-theme-text-button bg-red-500 p-2 rounded-full"/.test(bundle)],
  ['a received share is a 16:9 box at most 80 % of the video area wide', 'test-online-zoom-classroom.mjs (L3 threshold)', () => /Math\.min\([\w$]+ \* 0\.8, [\w$]+ \* 0\.8 \/ 16 \* 9\)/.test(bundle)],
  ['both footers are <footer> elements (uikit-footer, uikit-footer-mobile)', 'test-online-zoom-classroom.mjs (L1–L5)', () => /"footer",\s*\{\s*className: `uikit-footer \$/.test(bundle) && /"footer",\s*\{\s*className: `uikit-footer-mobile /.test(bundle)],
  ['the phone layout hides its controls 7 s after the last touch', 'test-online-zoom-classroom.mjs (L1–L5 tap)', () => /setTimeout\(\(\) => \{\s*[\w$]+\([\w$]+\(!1\)\), [\w$]+\([\w$]+\(!1\)\);\s*\}, 7e3\)/.test(bundle)],
  // Step 2 of the UI/UX audit (2026-11-29): pre-join device rows, the phone's leave, three texts.
  ['each pre-join device choice is a <select> inside div.relative, after an icon div, in a w-1/3 column with its test button', 'ZoomRoom.jsx (DEVICES, DEVICE)', () => /"div", \{ className: `w-1\/3 \$\{[\w$]+\} px-1`, children: [\s\S]{0,200}?"div", \{ className: "relative", children: \[\s*\/\* @__PURE__ \*\/ [\w$]+\.jsx\("div", \{ className: "absolute left-2\.5 top-1\/2 -translate-y-1\/2 pointer-events-none z-10"[\s\S]{0,200}?"select",/.test(bundle)
    && /id: `uikit-preview-\$\{[\w$]+\}`,\s*children: [\w$]+\s*\}/.test(bundle)],
  ['the preview\'s two buttons are #uikit-preview-mic-button and #uikit-preview-camera-button, icon only', 'ZoomRoom.jsx (PREVIEW_CAPTIONS)', () => /id: "uikit-preview-mic-button",[\s\S]{0,300}?className: "text-white bg-red-500\/100 hover:bg-red-600\/100"/.test(bundle) && /id: "uikit-preview-camera-button",[\s\S]{0,300}?className: "text-white bg-red-500\/100 hover:bg-red-600\/100"/.test(bundle)],
  ['the phone header\'s red button is the only control that opens the phone\'s leave windows', 'ZoomRoom.jsx (HEADER leave hidden below lg)', () => {
    const toggle = bundle.match(/className: "text-theme-text-button bg-red-500 p-2 rounded-full",\s*onClick: \(\) => \{\s*([\w$]+)\(!([\w$]+)\);/);
    return !!toggle && bundle.split(`${toggle[1]}(!${toggle[2]})`).length === 2 && bundle.split(`${toggle[1]}(!0)`).length === 1 && /title: [\w$]+\.isHost \? "End\/Leave Subsession" : "Leave Subsession"/.test(bundle) && /title: [\w$]+\.isHost \? "End\/Leave Session" : "Leave Session"/.test(bundle);
  }],
  ['the phone\'s « To Main » calls leaveSubsession() and shows only with the return allowed or for a host or manager', 'zoom-groups.mjs (groupState, leaveGroup)', () => /\(([\w$]+) \|\| ([\w$]+)\) && \/\* @__PURE__ \*\/ [\w$]+\.jsx\(\s*[\w$]+,\s*\{\s*variant: "primary",\s*onClick: \(\) => \{\s*([\w$]+)\(\);\s*\},\s*title: [\w$]+\("subsession\.go_back_main_session"\),\s*children: "To Main"/.test(bundle)
    && /subsessionOptions: \{ isSubsessionSelectionEnabled: [\w$]+, isBackToMainSessionEnabled: [\w$]+ \}/.test(bundle) && /[\w$]+ = \(\) => \{\s*[\w$]+\.leaveSubsession\(\), [\w$]+\(!1\);/.test(bundle)],
  ['the SDK refuses a return (7505) unless allowed, closing, invited back, or host / manager', 'zoom-groups.mjs (groupState)', () => /if \(!\([\w$]+\.isBackToMainSessionEnabled \|\| [\w$]+ === [\w$]+\.Closing \|\| [\w$]+ \|\| [\w$]+\)\) return Promise\.reject\(\{ type: [\w$]+, reason: "Can not return main session during the breakout room", errorCode: [\w$]+\.SUBSESSION_EXIT_RESTRICTED \}\)/.test(bundle)
    && /SUBSESSION_EXIT_RESTRICTED = 7505/.test(read(sdkDir, 'dist/types/exception-code.d.ts')) && /InSubsession = 'in room'/.test(read(sdkDir, 'dist/types/subsession.d.ts')) && /InProgress = 2,[\s\S]{0,120}Closing = 3/.test(read(sdkDir, 'dist/types/common.d.ts'))],
  ['the pre-join choices list the default device as the literal « Same as System »; only the footer translates it', 'zoom-toolkit-messages.mjs (watchToolkitTexts)', () => /, ([\w$]+) = "Same as System";/.test(bundle) && bundle.split('=== "Same as System" ? ').length === 3],
  ['both « stop the share for the whiteboard » questions draw their dismiss button with common.close', 'zoom-toolkit-messages.mjs (watchToolkitTexts)', () => (bundle.match(/onClose: \(\) => [\w$]+\(!1\),\s*onConfirm: [\w$]+,\s*title: [\w$]+\("share\.stop_screen_share_title"\),\s*message: [\w$]+\("whiteboard\.stop_screen_share_confirm"\),\s*confirmText: [\w$]+\("whiteboard\.start_button"\),\s*cancelText: [\w$]+\("common\.cancel"\)\s*\}/g) || []).length === 2
    && /ye = [\w$]+ \?\? [\w$]+\("common\.close", \{ defaultValue: "Close" \}\)/.test(bundle) && /i && we && /.test(bundle)],
  ['the teacher\'s help-request window (#uikit-subsession-ask-for-help-confirm) takes the invitation\'s title subsession.join_room', 'zoom-toolkit-messages.mjs (watchToolkitTexts)', () => /id: "uikit-subsession-ask-for-help-confirm",[\s\S]{0,400}?title: [\w$]+\.inviterSubsessionId \? [\w$]+\("subsession\.join_room"\) : [\w$]+\("subsession\.ask_for_help"\)/.test(bundle)
    && /"h2", \{ className: "text-2xl font-bold tracking-tight text-theme-text mb-2 leading-tight", children: [\w$]+ \}/.test(bundle) && /"div",\s*\{\s*className: "rounded-2xl shadow-2xl p-8 w-full max-w-lg/.test(bundle)],
  // UI/UX audit step 3 (polish): the toolkit's own markup and words the room replaces or holds.
  ['the laptop leave menu: toggle #leave-button, items #end-for-all-button (« Terminer le cours »), #reclaim-host-button (the co-host window)', 'zoom-room-session.mjs (END_FOR_ALL, LEAVE_TOGGLE)', () => ['leave-button', 'end-for-all-button', 'reclaim-host-button', 'leave-meeting-button'].every(id => bundle.includes(`id: "${id}"`))],
  ['the phone self-view: a draggable 143 × 254 px (254 × 143 px landscape) box with a video-player-container and the literal label « You »', 'ZoomRoom.jsx (SELF_VIEW), zoom-toolkit-messages.mjs (SELF_VIEW_LABEL)', () => /className: "absolute rounded-lg overflow-hidden shadow-lg cursor-move",\s*style: \{\s*visibility: [\w$]+ && ![\w$]+ \? "visible" : "hidden",\s*width: [\w$]+\(\) \? "143px" : "254px"/.test(bundle)
    && /className: "absolute bottom-2 left-2 bg-black bg-opacity-50 text-theme-text-button px-2 py-1 text-sm rounded", children: \[\s*"You",/.test(bundle) && /[\w$]+\(\) \? [\w$]+\(\{ x: [\w$]+ - 153, y: 80 \}\) : [\w$]+\(\{ x: [\w$]+ - 264, y: 80 \}\)/.test(bundle)],
  ['the share label is two spans: « NAME\'s » (or « \'s (myself) ») and the literal « content »', 'zoom-toolkit-messages.mjs (SHARE_LABEL)', () => (bundle.match(/`\$\{[\w$]+\}'s \(myself\)` : `\$\{[\w$]+\}'s`/g) || []).length === 2
    && (bundle.match(/\{ className: "text-theme-text-button px-2", children: "content" \}/g) || []).length === 2],
  ['the share-over-whiteboard questions are literals (« Cancel », « Start Screen Share », « OK » and their messages)', 'zoom-toolkit-messages.mjs (BUTTON_TEXTS, MESSAGE_TEXTS)', () => bundle.includes('Starting screen share will stop the current whiteboard session. Do you want to continue?') && bundle.includes('Other are sharing with whiteboard. Please ask the host to stop whiteboard.') && bundle.includes('"Start Screen Share"')],
  ['the group invitation is the generic dialog #uikit-subsession-join-subsession-confirm (icon first, then the title)', 'ZoomRoom.jsx (INVITATION)', () => bundle.includes('id: "uikit-subsession-join-subsession-confirm"') && /className: "flex items-start mb-6", children: \[/.test(bundle)],
  ['the phone panels (chat, participants) have the .uikit-mobile-popper-header with a bare close button; the mobile footer is .uikit-footer-mobile', 'ZoomRoom.jsx (CHAT_CONTROLS, SELF_VIEW)', () => /className: "uikit-mobile-popper-header py-4 px-4 flex items-center justify-between border-b border-gray-200", children: \[\s*[\w$]+ === "left" && \/\* @__PURE__ \*\/ [\w$]+\.jsx\("button", \{ onClick: [\w$]+, className: ""/.test(bundle) && bundle.includes('uikit-footer-mobile')],
  ['the chat: #uikit-chat-message-input, #uikit-chat-file-select, #uikit-chat-send-message, .uikit-chat-option-dropdown; names in text-[#007AFF]', 'ZoomRoom.jsx (CHAT_CONTROLS, P1-12), zoom-room-session.mjs (CHAT_INPUT)', () => ['uikit-chat-message-input', 'uikit-chat-file-select', 'uikit-chat-send-message'].every(id => bundle.includes(`id: "${id}"`)) && bundle.includes('uikit-chat-option-dropdown') && bundle.includes('text-[#007AFF]')],
  ['the SDK events the room listens to: subsession-countdown, closing-subsession-countdown, chat-on-message; ReconnectReason.Failover is « failover »', 'zoom-room-session.mjs (P1-7, P1-8, P1-4)', () => { const client = read(sdkDir, 'dist/types/videoclient.d.ts'); return ["'subsession-countdown'", "'closing-subsession-countdown'", "'chat-on-message'"].every(event => client.includes(`event: ${event}`)) && /Failover = 'failover'/.test(read(sdkDir, 'dist/types/common.d.ts')); }],
  ['the subsession options carry waitSeconds (the closing buffer)', 'zoom-groups.mjs (groupWaitSeconds)', () => /waitSeconds/.test(read(sdkDir, 'dist/types/subsession.d.ts'))],
  // Round 4 (P0 of the 2026-11-30 test): « Rouvrir le tableau blanc » and the check after a reconnection.
  ['the footer whiteboard button is #uikit-footer-whiteboard, its onClick the toolkit\'s handleWhiteboardToggle', 'zoom-room-session.mjs (BOARD_BUTTON, reopenBoard)', () => /handleWhiteboardToggle: ([\w$]+),[\s\S]{0,1800}?id: "uikit-footer-whiteboard",\s*icon: [\s\S]{0,120}?onClick: \1,/.test(bundle)
    && /\.startWhiteboardScreen\(document\.getElementById\([\w$]+\), \{/.test(bundle)],
  ['getWhiteboardStatus() returns WhiteboardStatus Closed = 0, Pending = 1, InProgress = 2', 'zoom-room-session.mjs (checkBoardAfterCut)', () => { const board = read(sdkDir, 'dist/types/whiteboard.d.ts'); return /function getWhiteboardStatus\(\): WhiteboardStatus;/.test(board) && /Closed = 0,[\s\S]{0,80}Pending = 1,[\s\S]{0,80}InProgress = 2,/.test(board); }],
  ['the whiteboard program draws inside #uikit-whiteboard-container (its chooser and banner are Zoom-served, checked live by test-online-zoom-classroom.mjs « round4 »)', 'zoom-whiteboard.mjs (BOARD_CONTAINER)', () => bundle.includes('= "uikit-whiteboard-container"')],
  // French interface.
  ['the en-US resource table is inline', 'zoom-fr-FR.json', () => /"en-US":\s*\{\s*translation:\s*[\w$]+\s*\}/.test(bundle)],
];

let failed = 0;
const label = toolkitVersion ? `toolkit ${toolkitPkg.version} (packed)` : `toolkit ${toolkitPkg.version} (installed)`;
console.log(`Zoom toolkit facts — ${label}, @zoom/videosdk ${sdkPkg.version}${sdkVersion ? ' (packed)' : ''}`);
for (const [name, module, check] of FACTS) {
  let ok = false;
  try { ok = check() === true; } catch { ok = false; }
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${module}`);
}
for (const cleanup of cleanups) cleanup();
if (failed) { console.error(`FAIL zoom toolkit facts: ${failed} of ${FACTS.length} no longer hold; re-read the dependent modules before any upgrade`); process.exit(1); }
console.log(`PASS zoom toolkit facts: ${FACTS.length} facts hold`);
