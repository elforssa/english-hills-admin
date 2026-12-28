// A teacher or a room booked twice (owner decision 2026-12-28): the group form warns,
// and never refuses, when an in-person group shares its teacher or its room with
// another open group on a shared class day, at overlapping hours, within course
// periods that can overlap. Pure: the form passes the groups it already has.
//
// The rule:
// - Online groups are left out on both sides: their teacher and weekly schedule live
//   on the online course page (migration 117), not in the group's columns.
// - A closed course (closed_at) is left out; a group is never compared with itself.
// - Same teacher: the same teacher_id. Same room: the same « salle » once trimmed,
//   with runs of spaces made one and case ignored. An empty room never matches.
// - Class days: the ticked days (class_days), else what « jours » reads as. A group
//   whose days cannot be read is not compared (no conflict is invented).
// - Hours: one range read from « horaire » (« 18h – 19h30 », « 18h30-20h », « 18:30 à
//   20:00 »). Hours that cannot be read, or several ranges, are not compared. Back-to-
//   back classes (one ends when the next starts) do not overlap.
// - Course period: date_debut to date_fin. A missing date is replaced by the edge of
//   the group's school year (1 September to 31 August of « annee », the school year of
//   H5); with no readable school year either, that side is open. So two groups without
//   dates compare only within the same school year, and a group with dates is compared
//   with any group whose period can reach those dates, whatever its school year.

import { CLASS_DAYS, normalizeClassDays, parseClassDays } from './classDays.mjs';
import { isOnlineSessionType } from '../programCatalog.mjs';

const TIME = String.raw`(\d{1,2})\s*(?:h|H|:)\s*(\d{2})?`;
const RANGE = new RegExp(String.raw`^\s*(?:de\s+)?${TIME}\s*(?:-|–|—|à|a|au|jusqu['’]?à)\s*${TIME}\s*$`, 'i');

// { start, end } in minutes since midnight, or null when « horaire » cannot be read as one range.
export function parseHoraire(text) {
  const match = RANGE.exec(String(text ?? ''));
  if (!match) return null;
  const minutes = (h, m) => {
    const hours = Number(h), mins = Number(m || 0);
    return hours <= 24 && mins < 60 ? hours * 60 + mins : NaN;
  };
  const start = minutes(match[1], match[2]), end = minutes(match[3], match[4]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end > 24 * 60) return null;
  return { start, end };
}

// « 18h », « 18h30 ».
export function formatMinutes(total) {
  const h = Math.floor(total / 60), m = total % 60;
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

export function normalizeRoom(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
}

function groupDays(group) {
  return normalizeClassDays(group?.class_days) || normalizeClassDays(parseClassDays(group?.jours)) || [];
}

const DATE = /^\d{4}-\d{2}-\d{2}/;
// { from, to } as 'YYYY-MM-DD' strings ('' = open on that side).
export function coursePeriod(group) {
  const match = /^(\d{4})[-/](\d{4})$/.exec(String(group?.annee || '').trim());
  const year = match && Number(match[2]) === Number(match[1]) + 1 ? { from: `${match[1]}-09-01`, to: `${match[2]}-08-31` } : null;
  const start = DATE.test(String(group?.date_debut || '')) ? String(group.date_debut).slice(0, 10) : '';
  const end = DATE.test(String(group?.date_fin || '')) ? String(group.date_fin).slice(0, 10) : '';
  return { from: start || year?.from || '', to: end || year?.to || '' };
}

function periodsOverlap(a, b) {
  return (!a.from || !b.to || a.from <= b.to) && (!b.from || !a.to || b.from <= a.to);
}

// The conflicts of `candidate` (the form's values) with `groups`: one entry per other
// group, { group, teacher, room, days, start, end } — `teacher`/`room` say which is
// shared, `days` the shared ISO weekdays, start/end the overlapping minutes.
export function findScheduleConflicts(candidate, groups) {
  if (!candidate || isOnlineSessionType(candidate.session_type) || candidate.closed_at) return [];
  const hours = parseHoraire(candidate.horaire);
  const days = groupDays(candidate);
  const teacher = candidate.teacher_id || '';
  const room = normalizeRoom(candidate.salle);
  if (!hours || !days.length || (!teacher && !room)) return [];
  const period = coursePeriod(candidate);
  const out = [];
  for (const other of groups || []) {
    if (!other || (candidate.id && other.id === candidate.id)) continue;
    if (other.closed_at || isOnlineSessionType(other.session_type)) continue;
    const sameTeacher = Boolean(teacher) && other.teacher_id === teacher;
    const sameRoom = Boolean(room) && normalizeRoom(other.salle) === room;
    if (!sameTeacher && !sameRoom) continue;
    const otherHours = parseHoraire(other.horaire);
    if (!otherHours || !(hours.start < otherHours.end && otherHours.start < hours.end)) continue;
    const shared = groupDays(other).filter(d => days.includes(d));
    if (!shared.length || !periodsOverlap(period, coursePeriod(other))) continue;
    out.push({ group: other, teacher: sameTeacher, room: sameRoom, days: shared,
      start: Math.max(hours.start, otherHours.start), end: Math.min(hours.end, otherHours.end) });
  }
  return out;
}

function list(words) {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} et ${words[words.length - 1]}`;
}

// « Groupe « B1 Adultes » : l’enseignant Karim Exemple et la salle « Salle 2 » sont déjà pris
// le lundi et le mercredi, de 18h30 à 19h30. »
export function scheduleConflictText(conflict, teacherName = '') {
  const what = [];
  if (conflict.teacher) what.push(teacherName ? `l’enseignant ${teacherName}` : 'l’enseignant');
  if (conflict.room) what.push(`la salle « ${String(conflict.group.salle || '').trim()} »`);
  const verb = what.length > 1 ? 'sont déjà pris' : what[0].startsWith('la salle') ? 'est déjà prise' : 'est déjà pris';
  const days = list(conflict.days.map(d => `le ${CLASS_DAYS[d - 1].long.toLowerCase()}`));
  return `Groupe « ${conflict.group.name || 'sans nom'} » : ${list(what)} ${verb} ${days}, de ${formatMinutes(conflict.start)} à ${formatMinutes(conflict.end)}.`;
}
