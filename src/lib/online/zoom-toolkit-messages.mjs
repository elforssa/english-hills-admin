// Messages of the pinned toolkit (@zoom/videosdk-ui-toolkit 2.5.0-1) that the room
// corrects from its own side, without touching the bundle (classroom polish, part C).
//
// 1. The camera message of the pre-join screen. Read in the bundle: when the camera
//    preview cannot start, the toolkit shows `t("preview.error_start_camera") + error`
//    in its message area. The error is often Zoom's own object `{ type, reason }`
//    (« VIDEO_CAMERA_IS_TAKEN », « VIDEO_USER_FORBIDDEN_CAPTURE », …), which a string
//    concatenation prints as « [object Object] »; sometimes it is the browser's
//    DOMException, printed in English (« NotReadableError: Could not start video
//    source »). The object never reaches the page, so the room writes a French reason in
//    place of what follows « La caméra n’a pas pu démarrer : »: from the browser's error
//    name when it is printed, otherwise from what the browser says about the camera
//    (permission refused, no camera, or most likely in use by another application).
//    Only the text after the prefix of that one message is replaced, and only on the
//    pre-join screen (the room stops looking once the participant is in).
//    The « start devices » message of the same screen (`t("preview.error_start_devices")
//    + error`, shown when the consent dialog starts the camera and the microphone
//    together) has the same flaw and gets the same treatment, with reasons that name
//    the camera or the microphone (review note of #197).
// 2. The toolkit writes the decoded payload of the participant's token to the console
//    at every join: `console.log("[JWT] participant decoded payload:", payload)`. The
//    payload carries the technical session name and the participant's reference, which
//    the room's own trace never prints (invariant 4 of the plan), and a console line can
//    travel as a monitoring breadcrumb. The room drops exactly that call: a console.log
//    whose first argument is that string. Every other console line goes through as is.
// Both rest on the bundle's text; the unit tests read it and fail when an upgrade
// changes it, so these corrections are re-read with the upgrade (PR C).

export const TOOLKIT_JWT_LOG = '[JWT] participant decoded payload:';
const JWT_FILTER = Symbol.for('eh.online.toolkit.jwt-log-filter');

// Idempotent. Restored at the room's teardown (reliability PR, plan online-room-reliability
// section 4, #197 review note): each room that installs it calls restoreToolkitJwtLog once
// when it ends (leave, error, superseded card, unmount); the original console.log comes
// back when the last room using it has ended, and only if the console still holds this
// wrapper (if something else replaced console.log since, it is left alone). Two rooms that
// overlap during a teardown therefore never leave a half-restored console. The wrapper
// drops only console.log calls whose first argument starts with TOOLKIT_JWT_LOG, which only
// the toolkit writes, and passes every other call through unchanged.
const JWT_ORIGINAL = Symbol.for('eh.online.toolkit.jwt-log-original');
const JWT_USERS = Symbol.for('eh.online.toolkit.jwt-log-users');
export function dropToolkitJwtLog(win) {
  const out = win?.console;
  if (!out || typeof out.log !== 'function') return false;
  if (out.log[JWT_FILTER]) { out.log[JWT_USERS] += 1; return true; }
  const original = out.log;
  const filtered = function log(...args) {
    if (typeof args[0] === 'string' && args[0].startsWith(TOOLKIT_JWT_LOG)) return undefined;
    return original.apply(this, args);
  };
  filtered[JWT_FILTER] = true;
  filtered[JWT_ORIGINAL] = original;
  filtered[JWT_USERS] = 1;
  try { out.log = filtered; } catch { return false; }
  return out.log === filtered;
}

// Undo one dropToolkitJwtLog. Returns true when the original console.log is back.
export function restoreToolkitJwtLog(win) {
  const out = win?.console;
  const current = out?.log;
  if (typeof current !== 'function' || !current[JWT_FILTER]) return false;
  current[JWT_USERS] = Math.max(0, (current[JWT_USERS] || 1) - 1);
  if (current[JWT_USERS] > 0) return false;
  try { out.log = current[JWT_ORIGINAL]; } catch { return false; }
  return out.log === current[JWT_ORIGINAL];
}

export const CAMERA_REASON = Object.freeze({
  blocked: 'l’accès à la caméra est bloqué pour ce site. Autorisez-le dans le navigateur (icône à gauche de l’adresse), puis rechargez la page.',
  missing: 'aucune caméra n’a été trouvée sur cet appareil. Branchez-en une ou continuez sans caméra.',
  busy: 'elle est sans doute utilisée par une autre application (Zoom, Teams, WhatsApp…). Fermez cette application, puis réessayez.',
  unsupported: 'la caméra choisie ne convient pas. Choisissez-en une autre dans la liste, ou continuez sans caméra.',
  other: 'vérifiez qu’elle est branchée, autorisée pour ce site et libre, puis réessayez.',
});
// After « Les périphériques n’ont pas pu démarrer : » (camera and microphone together).
export const DEVICES_REASON = Object.freeze({
  blocked: 'l’accès à la caméra ou au micro est bloqué pour ce site. Autorisez-le dans le navigateur (icône à gauche de l’adresse), puis rechargez la page.',
  missing: 'aucune caméra ou aucun micro n’a été trouvé sur cet appareil. Branchez-le ou continuez sans.',
  busy: 'la caméra ou le micro est sans doute utilisé par une autre application (Zoom, Teams, WhatsApp…). Fermez cette application, puis réessayez.',
  unsupported: 'l’appareil choisi ne convient pas. Choisissez-en un autre dans la liste, ou continuez sans.',
  other: 'vérifiez que la caméra et le micro sont branchés, autorisés pour ce site et libres, puis réessayez.',
});
const BY_ERROR_NAME = { NotAllowedError: 'blocked', PermissionDeniedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'missing', DevicesNotFoundError: 'missing',
  NotReadableError: 'busy', TrackStartError: 'busy', AbortError: 'busy', OverconstrainedError: 'unsupported', ConstraintNotSatisfiedError: 'unsupported',
  VIDEO_USER_FORBIDDEN_CAPTURE: 'blocked', VIDEO_CAMERA_IS_TAKEN: 'busy', CAN_NOT_FIND_CAMERA: 'missing', CAN_NOT_DETECT_CAMERA: 'missing' };
const kindOf = (reasons, reason) => Object.keys(reasons).find(key => reasons[key] === reason);

// The kind of reason from what was printed after the prefix, when it names the error.
const kindFromText = tail => BY_ERROR_NAME[String(tail || '').match(/[A-Za-z_]+/g)?.find(word => BY_ERROR_NAME[word])] || null;
export function cameraReasonFromText(tail) {
  const kind = kindFromText(tail);
  return kind ? CAMERA_REASON[kind] : null;
}
export function devicesReasonFromText(tail) {
  const kind = kindFromText(tail);
  return kind ? DEVICES_REASON[kind] : null;
}

// The reason from what the browser says about the camera. `permission` is the state of
// the camera permission (granted, denied, prompt, or unknown), `cameras` how many video
// inputs the browser lists (or null when it cannot say).
export function cameraReasonFromDevice({ permission, cameras }) {
  if (permission === 'denied') return CAMERA_REASON.blocked;
  if (cameras === 0) return CAMERA_REASON.missing;
  if (permission === 'granted' && cameras > 0) return CAMERA_REASON.busy;
  return CAMERA_REASON.other;
}
// The same for camera and microphone together: either refused is « blocked », either
// missing is « missing », both allowed and present is « busy ».
export function devicesReasonFromDevice({ permission, cameras, micPermission, mics }) {
  if (permission === 'denied' || micPermission === 'denied') return DEVICES_REASON.blocked;
  if (cameras === 0 || mics === 0) return DEVICES_REASON.missing;
  if (permission === 'granted' && micPermission === 'granted' && cameras > 0 && mics > 0) return DEVICES_REASON.busy;
  return DEVICES_REASON.other;
}

async function deviceState(win) {
  const nav = win?.navigator;
  const state = async name => { try { return (await nav.permissions.query({ name })).state || 'unknown'; } catch { return 'unknown'; } };
  let cameras = null, mics = null;
  try {
    const devices = await nav.mediaDevices.enumerateDevices();
    cameras = devices.filter(device => device.kind === 'videoinput').length;
    mics = devices.filter(device => device.kind === 'audioinput').length;
  } catch { /* not supported */ }
  return { permission: await state('camera'), micPermission: await state('microphone'), cameras, mics };
}

// The two messages of the pre-join screen, by their key in the French resources.
export const DEVICE_MESSAGES = Object.freeze([
  { key: 'preview.error_start_camera', name: 'camera', reasons: CAMERA_REASON, fromText: cameraReasonFromText, fromDevice: cameraReasonFromDevice },
  { key: 'preview.error_start_devices', name: 'devices', reasons: DEVICES_REASON, fromText: devicesReasonFromText, fromDevice: devicesReasonFromDevice },
]);

// Watches the page for the toolkit's camera and « start devices » messages and rewrites
// what follows each prefix (taken from `resources`). Returns a function that stops
// watching. `onFixed(name, kind)` gets the message ('camera' or 'devices') and the kind
// of reason.
export function watchDeviceMessages(win, resources, onFixed) {
  const doc = win?.document;
  const Observer = win?.MutationObserver;
  const messages = DEVICE_MESSAGES.map(message => ({ ...message, head: String(resources?.[message.key] || '').trim() })).filter(message => message.head);
  if (!doc?.body || typeof Observer !== 'function' || !messages.length) return () => {};
  const fix = async node => {
    const text = node.nodeValue || '';
    for (const message of messages) {
      const at = text.indexOf(message.head);
      if (at < 0) continue;
      const start = at + message.head.length;
      const tail = text.slice(start).trim();
      if (!tail || Object.values(message.reasons).includes(tail)) return;
      const reason = message.fromText(tail) || message.fromDevice(await deviceState(win));
      if (node.nodeValue !== text) return;
      node.nodeValue = `${text.slice(0, start)} ${reason}`;
      try { onFixed?.(message.name, kindOf(message.reasons, reason)); } catch { /* the trace never breaks the page */ }
      return;
    }
  };
  const visit = node => {
    if (node.nodeType === 3) { fix(node); return; }
    if (node.nodeType !== 1 || !messages.some(message => node.textContent?.includes(message.head))) return;
    const walker = doc.createTreeWalker(node, 4);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) fix(text);
  };
  const observer = new Observer(records => {
    for (const record of records) {
      if (record.type === 'characterData') visit(record.target);
      else for (const node of record.addedNodes) visit(node);
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}

// 3. Three texts of the toolkit that our French file cannot reach (UI/UX audit of
//    2026-11-29, step 2: P0-3, P2-8, P2-11). Read in the bundle of 2.5.0-1:
//    - the pre-join device choices list the system's default device under the literal
//      « Same as System » (the footer's menus translate it with `footer.same_as_system`;
//      the pre-join choices do not). Its option text becomes that French text;
//    - the question « Arrêter le partage d’écran ? » asked when the whiteboard is opened
//      during a share passes its « cancel » text to a parameter the dialog does not
//      draw, so its dismiss button shows the dialog's default `common.close`
//      (« Fermer »). In that one dialog, found by its message
//      (`whiteboard.stop_screen_share_confirm`) inside the dialog's own box
//      (`div.rounded-2xl`, nothing wider), the button becomes `common.cancel` (« Annuler »);
//    - the teacher's help-request window reuses the invitation's title
//      `subsession.join_room` (« Rejoindre le groupe »). In that one window (the toolkit's
//      id `uikit-subsession-ask-for-help-confirm`) the title becomes « Demande d’aide ».
//    Only a text that is exactly the toolkit's is replaced, so a text the toolkit
//    changes is left alone; nothing else of the markup is touched. The unit tests read the
//    bundle and fail when an upgrade changes these facts.
export const DEFAULT_DEVICE_LABEL = 'Same as System';
export const HELP_REQUEST_TITLE = 'Demande d’aide';
const PREVIEW_SELECTS = '#uikit-preview-speaker-select, #uikit-preview-mic-select, #uikit-preview-camera-select';
const HELP_DIALOG = 'div#uikit-subsession-ask-for-help-confirm';

// The replacements for one subtree; returns how many texts changed.
export function frenchToolkitTexts(root, resources) {
  let changed = 0;
  // The text node itself is changed (never the element's children), so the toolkit's own
  // renderer keeps the node it knows. A value is never written unchanged (from === to), so
  // the watcher's own write cannot wake it again with nothing to do.
  const set = (element, from, to) => {
    if (!element || !from || !to || from === to || inChat(element) || element.textContent.trim() !== from) return;
    const walker = element.ownerDocument.createTreeWalker(element, 4);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) if (text.nodeValue.trim() === from) { text.nodeValue = to; changed++; return; }
  };
  const all = selector => [...(root?.matches?.(selector) ? [root] : []), ...(root?.querySelectorAll?.(selector) || [])];
  const system = resources?.['footer.same_as_system'];
  for (const select of all(PREVIEW_SELECTS)) for (const option of select.querySelectorAll('option')) set(option, DEFAULT_DEVICE_LABEL, system);
  const stopShare = resources?.['whiteboard.stop_screen_share_confirm'], close = resources?.['common.close'], cancel = resources?.['common.cancel'];
  if (stopShare) {
    for (const message of all('p')) {
      if (message.textContent !== stopShare) continue;
      // Only the dialog's own box: a « Fermer » near it but outside stays as it is.
      const dialog = message.closest?.('div.rounded-2xl');
      if (!dialog) continue;
      for (const button of dialog.querySelectorAll('button')) set(button, close, cancel);
    }
  }
  for (const dialog of all(HELP_DIALOG)) set(dialog.querySelector('h2'), resources?.['subsession.join_room'], HELP_REQUEST_TITLE);
  changed += literalTexts(root);
  return changed;
}

// 4. Step 3 of that audit (P1-10, P1-2, P1-8): literals of the toolkit's own markup, in
//    English in 2.5.0-1 and in 2.6.10-1 (owner's check, 2026-11-30), that no key of our
//    French file reaches. Only inside the toolkit's containers (the room's box and the
//    layers the toolkit draws in <body>), and only a text that is exactly the toolkit's:
//    - the self-view's label « You » (the toolkit's mobile layout) → « Vous »;
//    - a share's label, two spans `${name}'s` and « content » → « Écran de name »
//      (one's own, `${name}'s (myself)`, → « Votre écran »);
//    - « Cancel » on a button (the phone's « Plus » sheet, the share-over-whiteboard
//      question) → « Annuler », and that question's own texts;
//    - « No other participants » (a key, already French in our file; kept for a view that
//      would print the toolkit's default);
//    - Zoom's own name for a group, « Subsession n », as a whole word in a text → « Groupe n »
//      (the header already shows it so, ROOM_STYLE).
//    None of them ever touches the chat (its message list and each message's box, CHAT):
//    a message that reads exactly one of these texts stays as its sender wrote it
//    (review B1 of #247), nor a field the participant types in (NO_REWRITE).
export const TOOLKIT_ROOTS = '[data-testid="zoom-room"], .zoom-ui-toolkit-root';
export const SELF_VIEW_LABEL = Object.freeze({ from: 'You', to: 'Vous' });
export const SHARE_LABEL = Object.freeze({ content: 'content', of: name => `Écran de ${name}`, own: 'Votre écran' });
export const BUTTON_TEXTS = Object.freeze({ Cancel: 'Annuler', 'Start Screen Share': 'Partager l’écran' });
export const MESSAGE_TEXTS = Object.freeze({
  'Starting screen share will stop the current whiteboard session. Do you want to continue?': 'Partager votre écran arrêtera le tableau blanc. Continuer ?',
  'Other are sharing with whiteboard. Please ask the host to stop whiteboard.': 'Un tableau blanc est déjà partagé. Demandez à l’enseignant de l’arrêter.',
  'No other participants': 'En attente des autres participants…',
});
const GROUP_NAME_TEXT = /\bSubsession (\d{1,3})\b/g;
// The chat: the toolkit's message list and each message's own box (ids of 2.5.0-1).
export const CHAT = '#uikit-chat-message-list, [id^="uikit-chat-message-"]';
const NO_REWRITE = `textarea, input, select, script, style, [contenteditable], ${CHAT}`;
const inChat = element => !!element?.closest?.(CHAT);
const untouchable = node => !!(node?.nodeType === 1 ? node : node?.parentElement)?.closest?.(NO_REWRITE);

// One text node: written only when its whole (trimmed) value is `from`, never unchanged.
function setText(node, from, to) {
  if (!node || node.nodeType !== 3 || from === to || node.nodeValue.trim() !== from || untouchable(node)) return 0;
  node.nodeValue = node.nodeValue.replace(from, to);
  return 1;
}
const ownText = element => [...(element?.childNodes || [])].filter(node => node.nodeType === 3);

function literalTexts(root) {
  if (!root?.ownerDocument && root?.nodeType !== 9) return 0;
  const inside = root.closest?.(TOOLKIT_ROOTS);
  const scopes = inside ? [root] : [...(root.querySelectorAll?.(TOOLKIT_ROOTS) || [])];
  let changed = 0;
  for (const scope of scopes) {
    const each = selector => [...(scope.matches?.(selector) ? [scope] : []), ...scope.querySelectorAll(selector)];
    // The self-view: a draggable box that holds the participant's own video and its label.
    for (const box of each('div.cursor-move')) {
      const children = [...(box.children || [])];
      if (!children.some(child => child.tagName === 'VIDEO-PLAYER-CONTAINER')) continue;
      for (const label of children.filter(child => child.matches?.('div.absolute'))) for (const node of ownText(label)) changed += setText(node, SELF_VIEW_LABEL.from, SELF_VIEW_LABEL.to);
    }
    // A share's label: « content » after the span with the presenter's name.
    for (const word of each('span')) {
      if (word.textContent !== SHARE_LABEL.content || untouchable(word)) continue;
      const name = word.previousElementSibling?.querySelector?.('span');
      const text = name?.textContent || '';
      const own = text.match(/^(.*)'s \(myself\)$/), other = !own && text.match(/^(.*)'s$/);
      if (!own && !other) continue;
      const node = ownText(name)[0];
      if (!node) continue;
      node.nodeValue = own ? SHARE_LABEL.own : SHARE_LABEL.of(other[1]);
      for (const rest of ownText(word)) rest.nodeValue = '';
      changed++;
    }
    for (const button of each('button')) for (const node of ownText(button)) if (BUTTON_TEXTS[node.nodeValue.trim()]) changed += setText(node, node.nodeValue.trim(), BUTTON_TEXTS[node.nodeValue.trim()]);
    for (const element of each('p, span')) for (const node of ownText(element)) if (MESSAGE_TEXTS[node.nodeValue.trim()]) changed += setText(node, node.nodeValue.trim(), MESSAGE_TEXTS[node.nodeValue.trim()]);
    const doc = scope.ownerDocument || scope;
    const walker = doc.createTreeWalker(scope, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.includes('Subsession ') || untouchable(node)) continue;
      const to = node.nodeValue.replace(GROUP_NAME_TEXT, 'Groupe $1');
      if (to !== node.nodeValue) { node.nodeValue = to; changed++; }
    }
  }
  return changed;
}

// Watches the page for those texts for the whole life of the room. Returns a function
// that stops watching.
export function watchToolkitTexts(win, resources) {
  const doc = win?.document;
  const Observer = win?.MutationObserver;
  if (!doc?.body || typeof Observer !== 'function' || !resources) return () => {};
  const visit = node => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return;
    // A changed text inside a dialog or a choice: look again from its dialog or select.
    const scope = element.closest?.(`${HELP_DIALOG}, select, div.rounded-2xl`) || element;
    frenchToolkitTexts(scope, resources);
    // A share's label is two spans, the name two levels under the label: look from there too.
    const label = element.parentElement?.parentElement;
    if (scope === element && label) literalTexts(label);
  };
  const observer = new Observer(records => {
    for (const record of records) {
      if (record.type === 'characterData') visit(record.target);
      else for (const node of record.addedNodes) visit(node);
    }
  });
  frenchToolkitTexts(doc.body, resources);
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
