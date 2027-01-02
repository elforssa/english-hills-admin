// The student import example (« Charger un exemple », /students/import) for any centre: every row
// passes the page's own checks and the database's age rule (student.category_level: the age band
// overlaps the ages of the chosen level, when the centre gave them), and names only the centre's
// own programmes, levels and bands. English Hills' example stays as recorded.
//   node scripts/test-import-sample.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importSampleCsv, categoryProblem } from '../src/lib/studentImport.mjs';
import { FREE_LINE, ageBandCodes, allLevels, levelsFor, listsFromAnswer, sessionTypes } from '../src/lib/lists/centreLists.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SEED = JSON.parse(read('scripts/fixtures/english-hills-lists.json'));
const BASE = JSON.parse(read('scripts/fixtures/lists-baseline.json'));

/** The rows of the example as objects. */
const rows = csv => {
  const [head, ...lines] = csv.trim().split('\n');
  const keys = head.split(',');
  return lines.map(line => Object.fromEntries(line.split(',').map((v, i) => [keys[i], v])));
};

/** The database rule of migration 149 (academic_security.student_rules), on the lists. */
function databaseRefuses(row, lists) {
  if (!row.age_category || !row.session_type) return false;
  const band = lists.ageBands.find(b => b.code === row.age_category);
  const levels = lists.programmes.find(p => p.code === row.session_type)?.levels.filter(l => !row.niveau_cefr || l.level === row.niveau_cefr) || [];
  if (!band || !levels.length) return false;
  const lo = Math.min(...levels.map(l => l.min_age ?? 0)), hi = Math.max(...levels.map(l => l.max_age ?? 120));
  return !(band.min_age <= hi && lo <= band.max_age);
}

/** What the import page checks for a row (its zod schema and the category rule). */
function pageProblems(row, lists) {
  const problems = [];
  if (row.session_type && !sessionTypes(lists).includes(row.session_type)) problems.push('session_type');
  if (row.age_category && !ageBandCodes(lists).includes(row.age_category)) problems.push('age_category');
  if (row.niveau_cefr && ![...allLevels(lists), ...levelsFor(lists, FREE_LINE)].includes(row.niveau_cefr)) problems.push('niveau_cefr');
  if (row.niveau_cefr && !levelsFor(lists, row.session_type).includes(row.niveau_cefr)) problems.push('level of programme');
  if (categoryProblem(row, lists)) problems.push('category');
  return problems;
}

// 1. English Hills: as recorded in scripts/fixtures/lists-baseline.json.
assert.deepEqual(importSampleCsv(listsFromAnswer(SEED)).trim().split('\n'), BASE.pickers['import.sample']);

// 2. A centre whose levels carry ages: its default programme's levels are for children, its bands are
// « Petits » (child) and « Grands » (16 and over). A band chosen without the level's ages is refused.
const KIDS_AGES = listsFromAnswer({
  programmes: [
    { code: 'Club', label: 'Club des petits', audience: 'tous', enrollable: true, active: true, sort_order: 10, is_default: true,
      levels: ['Étoile 1', 'Étoile 2', 'Étoile 3'].map((level, i) => ({ level, active: true, sort_order: (i + 1) * 10, min_age: 6, max_age: 11 })) },
    { code: 'Soir', label: 'Cours du soir', audience: 'adultes', enrollable: true, active: true, sort_order: 20,
      levels: ['Marche 1', 'Marche 2'].map((level, i) => ({ level, active: true, sort_order: (i + 1) * 10, min_age: 18, max_age: 120 })) },
    { code: 'Libre', label: 'Autre programme', audience: 'tous', enrollable: false, active: true, sort_order: 100, system_line: 'free', levels: ['Libre'] },
  ],
  history_levels: [],
  age_bands: [
    { code: 'Petits', label: 'Petits (6-11 ans)', min_age: 6, max_age: 11, is_child: true, active: true, sort_order: 10 },
    { code: 'Grands', label: 'Grands (16 ans et plus)', min_age: 16, max_age: 120, is_child: false, active: true, sort_order: 20 },
  ],
  terms: [],
});
// 3. A centre whose listed default programme is not offered any more: the example names no programme it would refuse.
const RETIRED_DEFAULT = listsFromAnswer({
  programmes: [
    { code: 'Ancien', label: 'Ancien programme', audience: 'tous', enrollable: true, active: false, sort_order: 10, is_default: true, levels: ['Vieux 1'] },
    { code: 'Soir', label: 'Cours du soir', audience: 'adultes', enrollable: true, active: true, sort_order: 20, levels: ['Marche 1', 'Marche 2'] },
  ],
  history_levels: [],
  age_bands: [{ code: 'Grands', label: 'Grands', min_age: 16, max_age: 120, is_child: false, active: true, sort_order: 20 }],
  terms: [],
});

for (const [label, lists] of [['English Hills', listsFromAnswer(SEED)], ['levels with ages', KIDS_AGES], ['retired default', RETIRED_DEFAULT]]) {
  const example = rows(importSampleCsv(lists));
  assert.equal(example.length, 2, `${label}: two learners`);
  for (const row of example) {
    assert.deepEqual(pageProblems(row, lists), [], `${label}: « ${row.full_name} » passes the page's checks`);
    assert.equal(databaseRefuses(row, lists), false, `${label}: « ${row.full_name} » (${row.session_type}, ${row.niveau_cefr}, ${row.age_category}) passes the database's age rule`);
  }
}
assert.deepEqual(rows(importSampleCsv(KIDS_AGES)).map(r => [r.session_type, r.niveau_cefr, r.age_category]),
  [['Club', 'Étoile 3', 'Petits'], ['Soir', 'Marche 2', 'Grands']], 'levels with ages: the bands that fit the levels');
assert.deepEqual(rows(importSampleCsv(RETIRED_DEFAULT)).map(r => r.session_type), ['', 'Soir'], 'a programme no longer offered is not named');

console.log('PASS import example: English Hills as recorded; for other centres every row passes the page and the database age rule, with only the centre\'s own values');
