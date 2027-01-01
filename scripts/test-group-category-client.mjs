// The group « Catégorie » from the centre's own age bands (plan GCI-r1, PR 1, migration 152): unit cases
// for the picker, the first value of a new group, the proposal when the programme changes and the name on
// screen, with English Hills' lists (scripts/fixtures/english-hills-lists.json) and with an invented
// centre's lists. The screens use these helpers and keep no list of their own.
//   node scripts/test-group-category-client.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GROUP_COURSE_KINDS, HISTORIC_GROUP_CATEGORIES, LOADING_LISTS, UNAVAILABLE_LISTS, defaultGroupCategory, defaultProgramme, groupCategoryLabel,
  groupCategoryOptions, listsFromAnswer, listsRefusal, newGroupCategory, newGroupOnListsRead, proposedGroupCategory,
} from '../src/lib/lists/centreLists.mjs';

const EH = listsFromAnswer(JSON.parse(readFileSync('scripts/fixtures/english-hills-lists.json', 'utf8')));
const pairs = options => options.map(o => [o.value, o.label]);

assert.deepEqual([...HISTORIC_GROUP_CATEGORIES], ['Enfants', 'Ados', 'Adultes', 'Business', 'Particulier', 'Préparation aux examens'],
  'the six historic words, as migration 001 and 152 list them');
assert.deepEqual([...GROUP_COURSE_KINDS], ['Business', 'Particulier', 'Préparation aux examens'], 'the three kinds of course');

// ── English Hills: four bands, then three words ──────────────────────────────
assert.deepEqual(pairs(groupCategoryOptions(EH)), [
  ['Young Learners (6-12)', 'Enfants (6-12 ans)'], ['Teens (13-17)', 'Adolescents (13-17 ans)'], ['Adults (18+)', 'Adultes (18 ans et plus)'],
  ['Corporate', 'Entreprise'], ['Business', 'Business'], ['Particulier', 'Particulier'], ['Préparation aux examens', 'Préparation aux examens'],
], 'English Hills: the four offered bands (by name, stored by code), then Business, Particulier, Préparation aux examens');
assert.equal(defaultGroupCategory(EH), 'Young Learners (6-12)', 'English Hills: a new group starts on the first line (« Enfants (6-12 ans) »)');
// An old word stays shown, first, on the group that carries it; the others are not offered.
for (const word of ['Enfants', 'Ados', 'Adultes']) {
  const options = groupCategoryOptions(EH, word);
  assert.deepEqual(options[0], { value: word, label: word }, `an old group keeps « ${word} », shown as it is`);
  assert.equal(options.length, 8, `« ${word} »: the seven lines plus the group's own value`);
  assert.ok(!groupCategoryOptions(EH).some(o => o.value === word), `« ${word} » is not offered to a new group`);
}
for (const word of GROUP_COURSE_KINDS) assert.equal(groupCategoryOptions(EH, word).length, 7, `« ${word} » is offered: listed once`);
assert.equal(groupCategoryOptions(EH, 'Adults (18+)').length, 7, 'an offered band is listed once');
// A retired band stays shown, by its name, on the group that carries it.
const EH_RETIRED = listsFromAnswer({ ...JSON.parse(readFileSync('scripts/fixtures/english-hills-lists.json', 'utf8')),
  age_bands: JSON.parse(readFileSync('scripts/fixtures/english-hills-lists.json', 'utf8')).age_bands.map(b => (b.code === 'Teens (13-17)' ? { ...b, active: false } : b)) });
assert.ok(!groupCategoryOptions(EH_RETIRED).some(o => o.value === 'Teens (13-17)'), 'a retired band is not offered');
assert.deepEqual(groupCategoryOptions(EH_RETIRED, 'Teens (13-17)')[0], { value: 'Teens (13-17)', label: 'Adolescents (13-17 ans)' },
  'a retired band stays shown by its name on its group');
// The name on screen: a band's name for its code, any other value as stored.
assert.equal(groupCategoryLabel(EH, 'Adults (18+)'), 'Adultes (18 ans et plus)');
assert.equal(groupCategoryLabel(EH, 'Corporate'), 'Entreprise');
assert.equal(groupCategoryLabel(EH, 'Enfants'), 'Enfants', 'an old word is shown as it is');
assert.equal(groupCategoryLabel(EH, 'Business'), 'Business');
assert.equal(groupCategoryLabel(EH, null), '', 'no value: nothing');
assert.equal(groupCategoryLabel(EH, 'Valeur inconnue'), 'Valeur inconnue', 'an unknown value is shown as stored');
// The proposal when the programme changes.
assert.equal(proposedGroupCategory(EH, 'One-to-One'), 'Particulier', 'an individual programme proposes « Particulier », as today');
assert.equal(proposedGroupCategory(EH, 'Adults'), 'Adults (18+)', 'an adult programme with its own levels proposes the adult band (« Adultes (18 ans et plus) »)');
for (const code of ['Yearly', 'Summer Camp', 'Communication Junior', 'Communication Adult', 'Mise à niveau', 'Online', 'Online One-to-One', 'Other']) {
  assert.equal(proposedGroupCategory(EH, code), null, `${code}: no proposal, the category is left as it is`);
}
console.log('PASS English Hills: four bands then three words; a new group on « Enfants (6-12 ans) »; old words and a retired band stay shown on their group; names on screen; proposals');

// ── An invented centre with its own bands ───────────────────────────────────
const ATLAS = listsFromAnswer({
  programmes: [
    { code: 'ATL-GEN', label: 'Anglais général Atlas', audience: 'tous', active: true, sort_order: 10, is_default: true, levels: ['Étape 1', 'Étape 2'] },
    { code: 'ATL-PRO', label: 'Anglais des affaires', audience: 'adultes', active: true, sort_order: 20, levels: ['Pro 1', 'Pro 2'] },
    { code: 'ATL-SOLO', label: 'Cours particulier', audience: 'tous', individual: true, active: true, sort_order: 30, levels: ['Étape 1', 'Étape 2'] },
  ],
  age_bands: [
    { code: 'Petits (4-10)', label: 'Petits (4-10)', min_age: 4, max_age: 10, is_child: true, active: true, sort_order: 10 },
    { code: 'Business', label: 'Business', min_age: 20, max_age: 99, is_child: false, active: true, sort_order: 20 },
    { code: 'Grands (11-99)', label: 'Grands (11-99)', min_age: 11, max_age: 99, is_child: false, active: true, sort_order: 30 },
    { code: 'Seniors (60+)', label: 'Seniors (60 ans et plus)', min_age: 60, max_age: 120, is_child: false, active: false, sort_order: 40 },
  ],
  terms: [],
});
assert.deepEqual(pairs(groupCategoryOptions(ATLAS)), [
  ['Petits (4-10)', 'Petits (4-10)'], ['Business', 'Business'], ['Grands (11-99)', 'Grands (11-99)'],
  ['Particulier', 'Particulier'], ['Préparation aux examens', 'Préparation aux examens'],
], 'an invented centre: its own offered bands (never English Hills\'), then the words; « Business », also a band\'s code, listed once');
assert.equal(defaultGroupCategory(ATLAS), 'Petits (4-10)', 'its new group starts on its own first band');
assert.equal(proposedGroupCategory(ATLAS, 'ATL-PRO'), 'Business', 'its adult programme proposes its first offered non-child band starting at 18 or more');
assert.equal(proposedGroupCategory(ATLAS, 'ATL-SOLO'), 'Particulier');
assert.equal(proposedGroupCategory(ATLAS, 'ATL-GEN'), null);
assert.equal(groupCategoryLabel(ATLAS, 'Seniors (60+)'), 'Seniors (60 ans et plus)', 'a retired band is named');
assert.ok(!groupCategoryOptions(ATLAS).some(o => /\(6-12\)|Enfants|Adolescents|Entreprise/.test(o.label)), 'no English Hills band appears');
// No band at or above 18: no proposal for an adult programme.
const YOUNG = listsFromAnswer({ programmes: ATLAS.programmes, age_bands: [{ code: 'Petits (4-10)', label: 'Petits (4-10)', min_age: 4, max_age: 10, is_child: true, active: true, sort_order: 10 }] });
assert.equal(proposedGroupCategory(YOUNG, 'ATL-PRO'), null, 'no adult band: no proposal');
console.log('PASS an invented centre: its own bands, a word that is also a band listed once, its first band for a new group, its adult band proposed');

// ── No band offered; lists loading or unreadable ────────────────────────────
const NONE = listsFromAnswer({ programmes: ATLAS.programmes, age_bands: [{ code: 'Tous', label: 'Tous', min_age: 0, max_age: 120, is_child: false, active: false, sort_order: 10 }] });
assert.deepEqual(groupCategoryOptions(NONE).map(o => o.value), [...GROUP_COURSE_KINDS], 'no band offered: the three words only');
assert.equal(defaultGroupCategory(NONE), 'Business');
for (const lists of [LOADING_LISTS, UNAVAILABLE_LISTS]) {
  assert.deepEqual(groupCategoryOptions(lists).map(o => o.value), [...GROUP_COURSE_KINDS], `${lists.status}: the three words only (the form refuses to save)`);
  assert.equal(groupCategoryLabel(lists, 'Adults (18+)'), 'Adults (18+)', `${lists.status}: a code shown as stored`);
}
console.log('PASS no band offered: the three words; lists loading or unreadable: the three words and stored values');

// ── A new group's category in every timing (review finding 1) ───────────────
// The form's first value is newGroupCategory(lists); once the lists are read it becomes newGroupOnListsRead(form, lists).
const newForm = lists => ({ name: '', session_type: defaultProgramme(lists), niveau: '', categorie: newGroupCategory(lists), terme: '' });
// Lists not loaded, then loaded: no category while loading, then the first line of the loaded picker.
for (const before of [LOADING_LISTS, UNAVAILABLE_LISTS]) {
  const opened = newForm(before);
  assert.equal(opened.categorie, '', `${before.status}: a new group has no category yet`);
  assert.equal(newGroupOnListsRead(opened, before), opened, `${before.status}: nothing changes until the lists are read`);
  const read = newGroupOnListsRead(opened, EH);
  assert.equal(read.categorie, 'Young Learners (6-12)', `${before.status} then loaded: the first line of the loaded picker (« Enfants (6-12 ans) »)`);
  assert.equal(read.session_type, 'Yearly', `${before.status} then loaded: the default programme, as before`);
  assert.equal(newGroupOnListsRead(newForm(before), ATLAS).categorie, 'Petits (4-10)', `${before.status} then an invented centre's lists: its own first band`);
}
// Loaded from the start: the first line, and reading the lists again changes nothing.
const loadedForm = newForm(EH);
assert.equal(loadedForm.categorie, 'Young Learners (6-12)', 'loaded from the start: the first line of the picker');
assert.equal(newGroupOnListsRead(loadedForm, EH), loadedForm, 'loaded from the start: the lists read again leave the form as it is');
// The user's own choice is kept when the lists arrive, and when they are read again.
const chosen = { ...newForm(LOADING_LISTS), categorie: 'Particulier' };
assert.equal(newGroupOnListsRead(chosen, EH).categorie, 'Particulier', 'a category chosen before the lists arrive is kept');
const chosenAfter = { ...loadedForm, categorie: 'Corporate' };
assert.equal(newGroupOnListsRead(chosenAfter, EH).categorie, 'Corporate', 'a category chosen after the lists arrived is kept when they are read again');
assert.equal(newGroupCategory(EH, 'Business'), 'Business', 'a value already set is never replaced');
// An existing group keeps its stored category in every timing, even an old word, none, or no programme.
for (const stored of ['Enfants', 'Teens (13-17)', null, '']) {
  const existing = { id: 'g-1', name: 'Groupe inventé', session_type: '', niveau: '', categorie: stored, terme: '' };
  for (const lists of [LOADING_LISTS, UNAVAILABLE_LISTS, EH, ATLAS]) {
    assert.equal(newGroupOnListsRead(existing, lists), existing, `an existing group (${stored}) with ${lists.status} lists: kept as stored`);
  }
}
// Lists that fail to load: still no category, and saving stays refused.
assert.ok(listsRefusal(UNAVAILABLE_LISTS), 'lists unreadable: saving is refused, as today');
assert.ok(listsRefusal(LOADING_LISTS), 'lists loading: saving is refused, as today');
assert.equal(listsRefusal(EH), null, 'lists loaded: saving is allowed');
console.log('PASS a new group: no category until the lists are read, then the first line; a chosen category and an existing group kept; unreadable lists refuse saving');

// ── The screens use the helpers and keep no list of their own ───────────────
const page = readFileSync('src/app/(admin)/groups/page.jsx', 'utf8');
const detail = readFileSync('src/app/(admin)/groups/[id]/page.jsx', 'utf8');
assert.ok(!/'Enfants'|'Ados'|'Adultes'|'Préparation aux examens'/.test(page), 'the group form holds none of the six words');
assert.match(page, /groupCategoryOptions\(lists, group\?\.categorie \|\| ''\)/, 'the picker: the centre\'s options, the group\'s own value kept');
// The new group's category in every timing is the behaviour case above (newGroupCategory, newGroupOnListsRead);
// the form calls them for its first value and once the lists are read, and draws no chosen line while they are not.
assert.match(page, /categorie: newGroupCategory\(lists\), teacher_id/, 'a new group: its first category from newGroupCategory');
assert.match(page, /if \(group\) return;\s*setForm\(f => newGroupOnListsRead\(f, lists\)\);/, 'a new group form: newGroupOnListsRead once the lists are read');
assert.match(page, /\{!form\.categorie && !listsLoaded\(lists\) && <option value="" \/>\}/, 'lists not loaded and no category: a blank line, no value shown as chosen');
assert.equal((page.match(/groupCategoryLabel\(lists, g\.categorie\)/g) || []).length, 2, 'the group list (cards and table) shows the name');
assert.match(detail, /\['Catégorie', groupCategoryLabel\(lists, group\.categorie\)\]/, 'the group page shows the name');
assert.ok(!/\{g\.categorie\}|group\.categorie\]/.test(page + detail), 'no raw category left on screen');
console.log('PASS the group form, list and page use the helpers');
console.log('PASS group category client (GCI-r1 PR 1)');
