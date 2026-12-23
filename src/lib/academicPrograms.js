export { ONLINE_SESSION_TYPES, isOnlineSessionType, programmeName } from './programCatalog.mjs';

// A group or a file without a programme belongs to the centre's default programme
// (defaultProgramme(lists), the column default of migration 149).
export function groupMatchesSelection(group, sessionType, level, defaultSession = '') {
  if (!group) return false;
  const groupSession = group.session_type || defaultSession;
  return (!sessionType || groupSession === sessionType)
    && (!level || group.niveau === level);
}

export function groupMatchesEnrollment(group, enrollment, student, defaultSession = '') {
  const sessionType = enrollment?.session_type || student?.session_type || defaultSession;
  // A paid enrollment with no level can be placed in any group for its session.
  // Only legacy enrollments without a session fall back to the student level.
  const level = enrollment?.level || (enrollment?.session_type ? '' : student?.niveau_cefr || '');
  return groupMatchesSelection(group, sessionType, level, defaultSession);
}
