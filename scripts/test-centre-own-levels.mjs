// A centre's own levels (rehearsal finding 5, client only): the « Tous les niveaux » filters of the groups
// and learners lists, the receipt form's « Niveau (facultatif) » before a session is chosen, and the
// teacher form's « Niveaux autorisés ».
//   - English Hills (seed lists): the filters offer exactly the levels recorded from the base commit
//     (scripts/fixtures/lists-baseline.json), in the same order; the receipt form, once a session is
//     chosen, offers exactly what it offered before.
//   - A centre with its own programmes and no CEFR levels: the filters offer only its programmes'
//     levels, never the free line's A1–C2; the free line's levels stay filterable through the session filter.
//   - Saved values: a teacher's saved level that no section offers stays shown; nothing is dropped.
//   node scripts/test-centre-own-levels.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FREE_LINE, LOADING_LISTS, UNAVAILABLE_LISTS, allLevels, filterLevels, levelsFor, listsFromAnswer, receiptLevels,
  savedLevelsOutsideSections, sessionTypes, teacherLevelSections,
} from '../src/lib/lists/centreLists.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const BASE = JSON.parse(read('scripts/fixtures/lists-baseline.json'));
const EH = listsFromAnswer(JSON.parse(read('scripts/fixtures/english-hills-lists.json')));
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// ── English Hills: nothing changes in the filters or the receipt form after a session ──
assert.deepEqual(filterLevels(EH), BASE.pickers['groups.filter.level.none'], 'English Hills: the groups filter equals the base commit');
assert.deepEqual(filterLevels(EH), BASE.pickers['students.filter.level.none'], 'English Hills: the learners filter equals the base commit');
assert.deepEqual(filterLevels(EH), allLevels(EH), 'English Hills: the free line adds no level of its own');
for (const code of sessionTypes(EH)) {
  assert.deepEqual(receiptLevels(EH, code), levelsFor(EH, code), `English Hills receipt, ${code}: unchanged after a session`);
  assert.deepEqual(receiptLevels(EH, code, 'Niveau ancien'), levelsFor(EH, code, 'Niveau ancien'), `English Hills receipt, ${code}: a stored level stays shown`);
}
assert.deepEqual(receiptLevels(EH, ''), [], 'English Hills receipt: no level list before a session');
assert.deepEqual(receiptLevels(EH, '', 'A1'), ['A1'], 'a level already on the form stays shown before a session');
assert.deepEqual(savedLevelsOutsideSections(EH, ['A1', 'Junior 6', 'Beginning 1']), [], 'English Hills: every seed level has its section');
console.log('PASS English Hills: both level filters equal the base commit; the receipt form after a session is unchanged; no level before it');

// ── A centre with its own programmes and no CEFR levels (synthetic) ──
const ATLAS = listsFromAnswer({
  programmes: [
    { code: 'ATL-GEN', label: 'Anglais général Atlas', audience: 'tous', active: true, sort_order: 10, is_default: true,
      levels: [{ level: 'Étape 1', active: true, sort_order: 10 }, { level: 'Étape 2', active: true, sort_order: 20 }, { level: 'Étape retirée', active: false, sort_order: 30 }] },
    { code: 'ATL-KIDS', label: 'Atlas Enfants', audience: 'enfants', active: true, sort_order: 20, levels: [{ level: 'Petits 1', active: true, sort_order: 10 }] },
    { code: 'ATL-OLD', label: 'Ancien cursus', audience: 'tous', active: false, sort_order: 30, levels: [{ level: 'Vieux niveau', active: true, sort_order: 10 }] },
    { code: 'Online', label: 'Cours en ligne', audience: 'tous', active: true, sort_order: 80, system_line: 'online', levels: [{ level: 'Étape 1', active: true, sort_order: 10 }] },
    { code: FREE_LINE, label: 'Autre programme', audience: 'tous', enrollable: false, active: true, sort_order: 90, system_line: 'free',
      levels: CEFR.map((level, i) => ({ level, active: true, sort_order: (i + 1) * 10 })) },
    { code: 'Legacy', label: 'Ancien solde', audience: 'tous', enrollable: false, active: false, sort_order: 100, system_line: 'history', levels: [] },
  ],
  history_levels: ['CECRL'], age_bands: [], terms: [],
});
assert.deepEqual(allLevels(ATLAS), ['Étape 1', 'Étape 2', 'Petits 1', ...CEFR], 'before: the free line brought A1–C2 into « Tous les niveaux »');
assert.deepEqual(filterLevels(ATLAS), ['Étape 1', 'Étape 2', 'Petits 1'], 'the filter offers only the centre\'s own programmes\' levels');
assert.deepEqual(levelsFor(ATLAS, FREE_LINE), CEFR, 'the free line\'s levels stay filterable after choosing « Autre programme »');
assert.deepEqual(receiptLevels(ATLAS, ''), [], 'receipt: no level before a session');
assert.deepEqual(receiptLevels(ATLAS, 'ATL-GEN'), ['Étape 1', 'Étape 2'], 'receipt: the session\'s own levels after it is chosen');
assert.deepEqual(receiptLevels(ATLAS, FREE_LINE), CEFR, 'receipt: the free line keeps its levels once chosen');
// Only the free line carries levels: those are offered rather than an empty filter.
const FREE_ONLY = listsFromAnswer({ programmes: [{ code: FREE_LINE, label: 'Autre programme', active: true, system_line: 'free', levels: ['Libre 1', 'Libre 2'] }] });
assert.deepEqual(filterLevels(FREE_ONLY), ['Libre 1', 'Libre 2'], 'a centre whose only levels are the free line\'s still has a filter');
for (const lists of [LOADING_LISTS, UNAVAILABLE_LISTS]) {
  assert.deepEqual(filterLevels(lists), [], `${lists.status}: no level offered`);
  assert.deepEqual(receiptLevels(lists, 'ATL-GEN'), [], `${lists.status}: no receipt level`);
}
console.log('PASS another centre: « Tous les niveaux » offers only its programmes\' levels (no A1–C2 from the free line); the receipt waits for the session');

// ── A teacher's saved levels ──
const saved = ['Étape 2', 'A1', 'Vieux niveau', 'Étape retirée', '', 'Vieux niveau'];
const shown = teacherLevelSections(ATLAS).flatMap(([, levels]) => levels);
assert.deepEqual(savedLevelsOutsideSections(ATLAS, saved), ['Vieux niveau', 'Étape retirée'], 'saved levels no section offers are kept, once each, in order');
for (const level of saved.filter(Boolean)) assert.ok(shown.includes(level) || savedLevelsOutsideSections(ATLAS, saved).includes(level), `« ${level} » stays visible`);
// Section titles: the programme's readable name, never its code (owner « Allow it », 2027-01-01).
assert.deepEqual(teacherLevelSections(EH).map(([title]) => title), ['Programme annuel', 'Adultes', 'Autres programmes'], 'English Hills: section titles are the programmes\' names');
assert.deepEqual(teacherLevelSections(EH), BASE.pickers['teacherForm.levelSections'], 'English Hills: titles and levels equal the pinned value');
assert.deepEqual(teacherLevelSections(ATLAS).map(([title]) => title), ['Anglais général Atlas', 'Atlas Enfants', 'Cours en ligne', 'Autre programme'],
  'another centre: each section is named by its programme; the free line with its own levels shows « Autre programme »');
assert.ok(!teacherLevelSections(ATLAS).some(([title]) => ['ATL-GEN', 'ATL-KIDS', 'Online', FREE_LINE].includes(title)), 'no section is titled by a code (« Other » included)');
const form = read('src/components/teachers/TeacherForm.jsx');
assert.match(form, /savedLevelsOutsideSections\(lists, \[\.\.\.loadedLevels, \.\.\.form\.niveaux_autorises\]\)/, 'the form shows the levels saved when it opened, even once unticked');
assert.match(form, /niveaux_autorises: form\.niveaux_autorises/, 'the form saves every ticked level, kept ones included');
assert.ok(form.includes("const CERTS = ['CELTA','DELTA','TKT','Licence','Master','Autre'];"), 'certifications are unchanged');
console.log('PASS teacher levels: sections named by the programme (never a code); a saved level outside the lists stays shown and is saved as ticked; certifications untouched');

// ── The screens use these helpers ──
for (const file of ['src/app/(admin)/groups/page.jsx', 'src/app/(admin)/students/page.jsx']) {
  const text = read(file);
  assert.match(text, /filterSession \? levelsFor\(lists, filterSession\) : filterLevels\(lists\)/, `${file}: « Tous les niveaux » reads filterLevels`);
  assert.doesNotMatch(text, /allLevels\(/, `${file}: no filter built from allLevels`);
}
const receipt = read('src/components/receipts/ReceiptForm.jsx');
assert.match(receipt, /receiptLevels\(lists, form\.session_type, form\.level\)/, 'the receipt form reads receiptLevels');
assert.match(receipt, /<option value="">Non renseigné<\/option>/, 'the receipt form keeps « Non renseigné »');
console.log('PASS centre own levels');
