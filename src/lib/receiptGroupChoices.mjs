// EAP (migration 127, D3): the groups the walk-in receipt form offers for the chosen
// programme, level and school year, with their free seats counted as the placement
// core does (academic_security.seats_taken, migration 120): learners not archived
// with a non-Rejected enrollment in the group, or with it as their file's main group.
// Online groups have no seat limit. The count is indicative: place_learner_in_group
// decides. The client is injected so the node tests run this code. A closed course
// (CDC D4) is never offered: in person, its closed mark; online, the online close.
import { groupMatchesSelection, isOnlineSessionType } from './academicPrograms.js';
import { groupYear, schoolYearOfGroup } from './enrollmentWorkflow.mjs';
import { FREE_LINE } from './lists/centreLists.mjs';

// `defaultSession`: the centre's default programme, for a group stored without one.
export async function loadGroupChoices(client, { sessionType, level, schoolYear, defaultSession = '' }) {
  if (!sessionType || sessionType === FREE_LINE || !level || !schoolYear) return [];
  const { data: groups, error } = await client.from('groups')
    .select('id,name,niveau,session_type,annee,capacite_max,horaire,jours,date_fin,closed_at')
    .eq('niveau', level).in('annee', [...new Set([groupYear(schoolYear), schoolYear])]).is('closed_at', null).order('name');
  if (error) throw error;
  let rows = (groups || []).filter((group) => groupMatchesSelection(group, sessionType, level, defaultSession)
    && schoolYearOfGroup(group) === schoolYear);
  if (rows.length && isOnlineSessionType(sessionType)) {
    const { data: closed, error: closedError } = await client.from('online_courses').select('group_id')
      .in('group_id', rows.map((group) => group.id)).eq('status', 'closed');
    if (closedError) throw closedError;
    const closedIds = new Set((closed || []).map((row) => row.group_id));
    rows = rows.filter((group) => !closedIds.has(group.id));
  }
  if (!rows.length) return [];
  const free = await countFreeSeats(client, rows);
  return rows.map((group) => ({ ...group, free: free.get(group.id) }));
}

// Free seats per group (RPW-r2 C1-1: the receipt form, the enrollment dialog), counted as
// academic_security.seats_taken does; null for a group without a limit or online. The
// learner being placed is not counted, as the server leaves p_student out.
export async function countFreeSeats(client, groups, { excludeStudent = null } = {}) {
  const limited = (groups || []).filter((group) => group.capacite_max != null && !isOnlineSessionType(group.session_type));
  const free = new Map((groups || []).map((group) => [group.id, null]));
  if (!limited.length) return free;
  const ids = limited.map((group) => group.id);
  const [{ data: enrolled, error: enrolledError }, { data: mainGroup, error: mainGroupError }] = await Promise.all([
    client.from('enrollments').select('student_id,group_id').in('group_id', ids).neq('status', 'Rejected'),
    client.from('students').select('id,groupe_id').in('groupe_id', ids).is('deleted_at', null),
  ]);
  if (enrolledError || mainGroupError) throw enrolledError || mainGroupError;
  const enrolledIds = [...new Set((enrolled || []).map((row) => row.student_id))];
  let live = new Set();
  if (enrolledIds.length) {
    const { data, error: liveError } = await client.from('students').select('id').in('id', enrolledIds).is('deleted_at', null);
    if (liveError) throw liveError;
    live = new Set((data || []).map((row) => row.id));
  }
  const members = new Map(ids.map((id) => [id, new Set()]));
  for (const row of enrolled || []) if (live.has(row.student_id)) members.get(row.group_id)?.add(row.student_id);
  for (const row of mainGroup || []) members.get(row.groupe_id)?.add(row.id);
  for (const group of limited) {
    const taken = [...members.get(group.id)].filter((id) => id !== excludeStudent).length;
    free.set(group.id, Math.max(0, Number(group.capacite_max) - taken));
  }
  return free;
}

// « 3 places libres », « complet » or, for an unlimited group, « places non limitées ».
export function groupSeatsLabel(free) {
  if (free === null || free === undefined) return 'places non limitées';
  if (free <= 0) return 'complet';
  return `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}`;
}
