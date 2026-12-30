// The timetable's display rules (walk-through findings 19 and 9, 2026-12-28). Pure: the node
// tests run it. The hours are read with the parser of the group form's booking warning
// (scheduleConflicts.mjs, PR #280); there is no second parser.
import { parseHoraire } from './scheduleConflicts.mjs';

/** « Salle Verte » for a room named « Verte », and « Salle Verte » too when the name already says « Salle ». */
export function roomLabel(salle) {
  const name = String(salle ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return '';
  return /^salle(\s|$)/i.test(name) ? name : `Salle ${name}`;
}

/** A day's groups in time order: readable hours first by start then end, then the others; ties by name. */
export function sortByHoraire(groups) {
  const byName = (a, b) => String(a?.name ?? '').localeCompare(String(b?.name ?? ''), 'fr', { sensitivity: 'base', numeric: true });
  return [...(Array.isArray(groups) ? groups : [])].map((group) => ({ group, hours: parseHoraire(group?.horaire) }))
    .sort((a, b) => {
      if (a.hours && b.hours) return a.hours.start - b.hours.start || a.hours.end - b.hours.end || byName(a.group, b.group);
      if (a.hours || b.hours) return a.hours ? -1 : 1;
      return byName(a.group, b.group);
    })
    .map(({ group }) => group);
}
