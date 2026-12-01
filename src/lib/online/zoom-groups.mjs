// Groups (« Groupes », Zoom's subsessions) helpers for the room (plan
// online-classroom-tools.md, OCT-r3, PR B).
//
// Facts read in the pinned toolkit bundle (@zoom/videosdk-ui-toolkit 2.5.0-1) and
// observed with Zoom on 2026-11-16:
//   - the toolkit's groups window opens the groups with the SDK call
//     `getSubsessionClient().openSubsessions(list, options)`; the client object is the
//     same one for the whole session, and the toolkit reaches it through the SDK client
//     it exposes as `window.zmClient` (undocumented);
//   - its settings row « Fermer automatiquement les groupes après … minutes » is broken:
//     ticking it only sets `isTimerAutoEnabled`, never `isTimerEnabled`, and Zoom counts
//     down only when `isTimerEnabled` is true, so the groups never close by themselves;
//     and a value typed in the field is passed on as a string, which Zoom does not
//     answer: the open call times out after 10 s, the toolkit swallows the error and its
//     window says « en cours » while nobody was invited. The same code is in 2.6.10-1;
//   - Zoom's timer works when it gets `isTimerEnabled: true` and `timerDuration` as a
//     number of seconds (observed: groups closed at the second asked for).
// Owner decision of 2026-11-16 (OWNER_DECISIONS): the room corrects the options on their
// way to Zoom, so that the D4 rule « always a timer » can be followed. Nothing else of
// the call is touched: not the list of groups, not who is in them, not another option.

// Zoom's own default, in seconds; the toolkit shows it in the field until somebody types.
export const GROUP_TIMER_DEFAULT_SECONDS = 1800;
const MAX_MINUTES = 24 * 60;

// The duration in seconds. A string is what the teacher typed in the field, which the
// toolkit labels « minutes »; a number is a value that came from Zoom, in seconds (its
// default, or what an earlier open of this lesson set). Anything unusable is Zoom's
// default, so a ticked box always gives a timer.
// Never below one second: Zoom reads 0 as « no timer » (review N5 of #195).
export function groupTimerSeconds(value) {
  if (typeof value === 'string') {
    const minutes = Number(value.trim().replace(',', '.'));
    return Number.isFinite(minutes) && minutes > 0 ? Math.max(1, Math.round(Math.min(minutes, MAX_MINUTES) * 60)) : GROUP_TIMER_DEFAULT_SECONDS;
  }
  return Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value)) : GROUP_TIMER_DEFAULT_SECONDS;
}

// The options as Zoom needs them: the duration always a number of seconds, and the timer
// switched on exactly when the teacher ticked « Fermer automatiquement … ».
export function groupOpenOptions(options) {
  if (!options || typeof options !== 'object') return options;
  return { ...options, timerDuration: groupTimerSeconds(options.timerDuration), isTimerEnabled: options.isTimerAutoEnabled === true };
}

const CORRECTED = Symbol.for('eh.online.groups.corrected');

// Puts the correction on the SDK's subsession client, once per client object. Returns
// true when the client carries it, false when it could not be put there (no client
// exposed, no such call, or a client that refuses the assignment): the room then traces
// `groups timer correction=off` and the toolkit's window behaves as Zoom ships it. It
// never throws (review N2 of #195). `onOpen` gets the timer in seconds, or 0 without one.
export function correctGroupTimer(win, onOpen) {
  try {
    const client = win?.zmClient?.getSubsessionClient?.() || null;
    if (!client || typeof client.openSubsessions !== 'function') return false;
    if (client[CORRECTED]) return true;
    const open = client.openSubsessions;
    const corrected = function openSubsessions(list, options, ...rest) {
      const fixed = groupOpenOptions(options);
      try { onOpen?.(fixed?.isTimerEnabled ? fixed.timerDuration : 0); } catch { /* the trace never breaks the call */ }
      return open.call(this, list, fixed, ...rest);
    };
    client.openSubsessions = corrected;
    if (client.openSubsessions !== corrected) return false;
    client[CORRECTED] = true;
    return client[CORRECTED] === true;
  } catch {
    return false;
  }
}

// Coming back from a group on a phone (UI/UX audit of 2026-11-29, step 2, P0-4). The
// toolkit's phone header has a red leave button whose window is English and whose
// highlighted « Leave » leaves the whole lesson; the room hides that button below `lg`
// and its own bar offers « Quitter » and, inside a group, « Revenir à la salle
// principale ». Facts read in the pinned toolkit bundle (2.5.0-1) and the SDK typings:
//   - the toolkit's « To Main » calls `getSubsessionClient().leaveSubsession()`, and it
//     shows it only when the groups' option `isBackToMainSessionEnabled` is on or the
//     participant is the host or a manager;
//   - the SDK refuses `leaveSubsession()` (code 7505, SUBSESSION_EXIT_RESTRICTED) unless
//     that option is on, the groups are closing, the host is inviting everybody back, or
//     the participant is the host or a manager;
//   - inside a group `getUserStatus()` is 'in room' and `getSubsessionStatus()` is 2
//     (in progress) or 3 (closing).
// Nothing is decided here that Zoom does not decide: the button is offered when Zoom
// would accept the call, and a refusal only puts the button back.
export const GROUP_STATUS = Object.freeze({ inProgress: 2, closing: 3 });
// Zoom's events for a change of the groups' status and of this participant's own group.
export const GROUP_EVENTS = Object.freeze(['subsession-state-change', 'subsession-user-update']);
export const GROUP_TEXT = Object.freeze({ back: 'Revenir à la salle principale' });

// { inGroup, canReturn } for this participant, read from the SDK client the toolkit
// exposes. Anything unreadable counts as « not in a group » (no button).
export function groupState(win) {
  try {
    const client = win?.zmClient;
    const sub = client?.getSubsessionClient?.();
    const status = sub?.getSubsessionStatus?.();
    const inGroup = sub?.getUserStatus?.() === 'in room' && (status === GROUP_STATUS.inProgress || status === GROUP_STATUS.closing);
    if (!inGroup) return { inGroup: false, canReturn: false };
    const self = client.getCurrentUserInfo?.() || {};
    const options = sub.getSubsessionOptions?.() || {};
    return { inGroup: true, canReturn: options.isBackToMainSessionEnabled === true || status === GROUP_STATUS.closing || !!(self.isHost || self.isManager) };
  } catch {
    return { inGroup: false, canReturn: false };
  }
}

// The return to the main room: the SDK's public call, as the toolkit's « To Main » makes
// it. Resolves to { ok: true } or { ok: false, code } (never throws).
export async function leaveGroup(win) {
  try {
    const sub = win?.zmClient?.getSubsessionClient?.();
    if (typeof sub?.leaveSubsession !== 'function') return { ok: false, code: 'unavailable' };
    await sub.leaveSubsession();
    return { ok: true };
  } catch (error) {
    return { ok: false, code: error?.errorCode ?? error?.type ?? 'error' };
  }
}

// The closing buffer Zoom adds when the groups' timer ends (the groups' option
// `waitSeconds`, in seconds; 0 when it cannot be read). The room adds it to Zoom's countdown
// to tell learners when they will be back in the main room (UI/UX audit step 3, P1-8).
export function groupWaitSeconds(win) {
  try {
    const seconds = Number(win?.zmClient?.getSubsessionClient?.()?.getSubsessionOptions?.()?.waitSeconds);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  } catch {
    return 0;
  }
}
