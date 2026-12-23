// The programme vocabulary the code itself owns (plan EDL-r2, D8): the application's four lines
// (the free line « Other », the history line « Legacy », the two online programmes) and the rules
// written for them. Every other programme, level, age band and term is the centre's own and is
// read from the database lists (src/lib/lists/centreLists.mjs, public.get_centre_lists()).
import { FREE_LINE, ONLINE_LINES, SYSTEM_LINE_NAMES } from './lists/centreLists.mjs';

// Online courses are enrolled by reception only (owner decision Q15 = A).
export const ONLINE_SESSION_TYPES = ONLINE_LINES;

export function isOnlineSessionType(sessionType) {
  return ONLINE_SESSION_TYPES.includes(sessionType);
}

// The name of a system line without the lists (the two online pages import this one-argument
// form and are not edited). Any other value is shown as stored: screens that show a centre's
// programme use programmeName(lists, code) from src/lib/lists/centreLists.mjs.
export function programmeName(code) {
  return SYSTEM_LINE_NAMES[code] || code || '';
}

// CDC (OA5, Q17 = A): every programme uses groups except the free line, which a payment never
// turns into an enrollment; « Inscrits — groupe à affecter » counts only these.
export const PROGRAMMES_WITHOUT_GROUPS = [FREE_LINE];
export function programmeUsesGroups(sessionType) {
  return Boolean(sessionType) && !PROGRAMMES_WITHOUT_GROUPS.includes(sessionType);
}
