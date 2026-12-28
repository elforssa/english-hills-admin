// A teacher or a room booked twice (owner decision 2026-12-28): the group form's rule.
//   node scripts/test-schedule-conflicts.mjs
// Invented names only.
import assert from 'node:assert/strict';
import { coursePeriod, findScheduleConflicts, formatMinutes, normalizeRoom, parseHoraire, scheduleConflictText } from '../src/lib/academic/scheduleConflicts.mjs';

// 1. Hours read from the free text.
assert.deepEqual(parseHoraire('18h – 19h30'), { start: 1080, end: 1170 });
assert.deepEqual(parseHoraire('18h30-20h'), { start: 1110, end: 1200 });
assert.deepEqual(parseHoraire('18:30 à 20:00'), { start: 1110, end: 1200 });
assert.deepEqual(parseHoraire('de 9h à 10h30'), { start: 540, end: 630 });
assert.deepEqual(parseHoraire(' 18 h 30 — 20 h '), { start: 1110, end: 1200 });
assert.deepEqual(parseHoraire('18H00 au 19H30'), { start: 1080, end: 1170 });
for (const unreadable of [null, '', 'soir', '18h', '20h – 18h', '18h – 18h', '25h – 26h', '18h60 – 19h', 'Lun 18:00–19:00, Mer 18:00–19:00', '18h – 19h30 et 20h – 21h']) {
  assert.equal(parseHoraire(unreadable), null, `unreadable ${JSON.stringify(unreadable)}`);
}
assert.equal(formatMinutes(1080), '18h');
assert.equal(formatMinutes(1110), '18h30');
assert.equal(formatMinutes(545), '9h05');
assert.equal(normalizeRoom('  Salle   B2 '), 'salle b2');
assert.equal(normalizeRoom(null), '');
console.log('PASS hours and rooms read');

// 2. Course periods.
assert.deepEqual(coursePeriod({ annee: '2026-2027' }), { from: '2026-09-01', to: '2027-08-31' });
assert.deepEqual(coursePeriod({ annee: '2026-2027', date_debut: '2027-07-01' }), { from: '2027-07-01', to: '2027-08-31' });
assert.deepEqual(coursePeriod({ annee: '', date_fin: '2027-06-30' }), { from: '', to: '2027-06-30' });
assert.deepEqual(coursePeriod({ annee: 'abc' }), { from: '', to: '' });
console.log('PASS course periods');

// 3. Conflicts.
const T1 = 'teacher-1', T2 = 'teacher-2';
const base = { id: 'g-existing', name: 'B1 Adultes soir', session_type: 'Annuel', teacher_id: T1, salle: 'Salle 2', class_days: [1, 3], jours: 'Lun, Mer',
  horaire: '18h30 – 20h', annee: '2026-2027', date_debut: '2026-09-15', date_fin: '2027-06-15' };
const form = { name: 'Nouveau', session_type: 'Annuel', teacher_id: T1, salle: 'Salle 2', class_days: [1, 3], horaire: '18h30 – 20h',
  annee: '2026-2027', date_debut: '2026-10-01', date_fin: '2027-05-31' };
const one = (candidate, groups = [base]) => findScheduleConflicts(candidate, groups);

// The case seen in the demonstration: same teacher, same room, Mon and Wed, same hours, overlapping dates.
let found = one(form);
assert.equal(found.length, 1);
assert.deepEqual({ teacher: found[0].teacher, room: found[0].room, days: found[0].days, start: found[0].start, end: found[0].end },
  { teacher: true, room: true, days: [1, 3], start: 1110, end: 1200 });
assert.equal(scheduleConflictText(found[0], 'Karim Exemple'),
  'Groupe « B1 Adultes soir » : l’enseignant Karim Exemple et la salle « Salle 2 » sont déjà pris le lundi et le mercredi, de 18h30 à 20h.');

// Teacher only, room only, names in the text.
found = one({ ...form, salle: 'Salle 5' });
assert.equal(found.length, 1); assert.ok(found[0].teacher && !found[0].room);
assert.equal(scheduleConflictText(found[0], 'Karim Exemple'), 'Groupe « B1 Adultes soir » : l’enseignant Karim Exemple est déjà pris le lundi et le mercredi, de 18h30 à 20h.');
found = one({ ...form, teacher_id: T2, salle: '  salle   2 ' });
assert.equal(found.length, 1, 'rooms compared without case or extra spaces'); assert.ok(!found[0].teacher && found[0].room);
assert.equal(scheduleConflictText(found[0]), 'Groupe « B1 Adultes soir » : la salle « Salle 2 » est déjà prise le lundi et le mercredi, de 18h30 à 20h.');
assert.equal(one({ ...form, teacher_id: T2, salle: 'Salle 3' }).length, 0, 'neither teacher nor room shared');
assert.equal(one({ ...form, teacher_id: '', salle: '' }).length, 0, 'nothing to share');
assert.equal(one({ ...form, teacher_id: T2, salle: '' }, [{ ...base, salle: '' }]).length, 0, 'two empty rooms are not the same room');

// Days: one shared day is enough; none shared is no conflict; « jours » text when no ticked days.
found = one({ ...form, class_days: [3, 5] });
assert.deepEqual(found[0].days, [3]);
assert.match(scheduleConflictText(found[0], 'Karim Exemple'), /pris le mercredi, de/);
assert.equal(one({ ...form, class_days: [2, 4] }).length, 0, 'no shared day');
assert.equal(one({ ...form, class_days: [] , jours: 'Mardi et Jeudi' }).length, 0);
assert.equal(one({ ...form, class_days: [], jours: 'Lundi' }).length, 1, 'the « jours » text is read');
assert.equal(one({ ...form, class_days: [], jours: 'Lun-Ven' }).length, 0, 'unreadable days: no conflict invented');
assert.equal(one(form, [{ ...base, class_days: null, jours: 'en semaine' }]).length, 0, 'the other group’s days unreadable');

// Hours: overlap, back-to-back, unreadable.
found = one({ ...form, horaire: '19h – 21h' });
assert.equal(found.length, 1); assert.equal(found[0].start, 1140); assert.equal(found[0].end, 1200);
assert.equal(one({ ...form, horaire: '20h – 21h30' }).length, 0, 'starts when the other ends');
assert.equal(one({ ...form, horaire: '17h – 18h30' }).length, 0, 'ends when the other starts');
assert.equal(one({ ...form, horaire: '17h – 18h31' }).length, 1, 'one minute of overlap');
assert.equal(one({ ...form, horaire: 'le soir' }).length, 0, 'unreadable hours: no conflict');
assert.equal(one({ ...form, horaire: '' }).length, 0);
assert.equal(one(form, [{ ...base, horaire: 'à définir' }]).length, 0, 'the other group’s hours unreadable');

// Periods.
assert.equal(one({ ...form, date_debut: '2027-06-16', date_fin: '2027-07-31' }).length, 0, 'after the other course ends');
assert.equal(one({ ...form, date_debut: '2027-06-15', date_fin: '2027-07-31' }).length, 1, 'the last day is shared');
assert.equal(one({ ...form, date_debut: '', date_fin: '' }).length, 1, 'no dates: the school year');
assert.equal(one({ ...form, annee: '2027-2028', date_debut: '', date_fin: '' }, [{ ...base, date_debut: '', date_fin: '' }]).length, 0,
  'two groups without dates of different school years');
assert.equal(one({ ...form, annee: '2026-2027', date_debut: '', date_fin: '' }, [{ ...base, date_debut: '', date_fin: '' }]).length, 1,
  'two groups without dates of the same school year');
assert.equal(one({ ...form, annee: '2026-2027', date_debut: '2027-07-01', date_fin: '2027-07-31' }, [{ ...base, annee: '2026-2027', date_debut: '', date_fin: '' }]).length, 1,
  'a summer course within an undated annual group’s school year');
assert.equal(one({ ...form, annee: '2027-2028', date_debut: '2027-07-01', date_fin: '2027-07-31' }, [{ ...base, annee: '2026-2027', date_debut: '', date_fin: '' }]).length, 1,
  'a dated course of the next school year that falls in the summer of the other’s');
assert.equal(one({ ...form, annee: '', date_debut: '', date_fin: '' }, [{ ...base, annee: '', date_debut: '', date_fin: '' }]).length, 1,
  'no year and no dates: the periods can overlap');

// Never itself, never a closed group, never an online group.
assert.equal(one({ ...form, id: 'g-existing' }).length, 0, 'an edit is not compared with itself');
assert.equal(one({ ...form, id: 'g-other' }).length, 1, 'an edit is compared with the others');
assert.equal(one(form, [{ ...base, closed_at: '2026-12-01T10:00:00Z' }]).length, 0, 'closed group left out');
assert.equal(one(form, [{ ...base, session_type: 'Online' }]).length, 0, 'online group left out');
assert.equal(one({ ...form, session_type: 'Online' }).length, 0, 'an online group is not checked');

// Several conflicts, each named once.
found = one(form, [base, { ...base, id: 'g-2', name: 'A2 Ados', teacher_id: T2, salle: 'SALLE 2', class_days: [3], horaire: '19h – 20h' }, { ...base, id: 'g-3', name: 'C1', teacher_id: T2, salle: 'Salle 9' }]);
assert.deepEqual(found.map(c => c.group.name), ['B1 Adultes soir', 'A2 Ados']);
assert.equal(scheduleConflictText(found[1]), 'Groupe « A2 Ados » : la salle « SALLE 2 » est déjà prise le mercredi, de 19h à 20h.');
console.log('PASS conflicts: teacher, room, days, hours, back-to-back, periods, self, closed, online');
