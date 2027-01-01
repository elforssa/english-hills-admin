// Editable lists (plan EDL-r2, PR 2): the application reads programmes, levels, age bands and terms
// from the centre's lists. This test rebuilds every recording of scripts/fixtures/lists-baseline.json
// (made from the base commit's typed code by scripts/record-lists-baseline.mjs) from the new code fed
// with the seed lists (scripts/fixtures/english-hills-lists.json), and compares, key by key:
//   - Invariant 1 (English Hills identical): every picker (values, names, order), default, helper
//     answer, receipt line and report row equals its recording. The plan names no difference for
//     these outputs (its named differences are database refusals and D9–D11, which are PR 3).
//   - Invariant 11: while the lists load, or when they cannot be read, every picker is empty, no
//     programme name is invented, forms refuse to save and the receipt PDF actions refuse to draw.
//   - Invariant 7 (second centre): with another centre's lists, the helpers and a receipt PDF show
//     only that centre's programmes, levels, bands and terms.
//   node scripts/test-lists-client.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FREE_LINE, LISTS_LOADING_MESSAGE, LISTS_UNAVAILABLE_MESSAGE, LOADING_LISTS, UNAVAILABLE_LISTS,
  ageBandAges, ageBandCodes, ageBandLabel, allLevels, catalogueName, childBands, crmProgrammes, currentTerm, defaultProgramme,
  enrollableTypes, intakeSessionTypes, levelsFor, listsFromAnswer, listsRefusal, programmeName, programmesWithDates, serviceLine,
  sessionTypes, teacherLevelSections, termNames,
} from '../src/lib/lists/centreLists.mjs';
import { isOnlineSessionType, programmeUsesGroups, programmeName as systemName } from '../src/lib/programCatalog.mjs';
import { groupMatchesEnrollment, groupMatchesSelection } from '../src/lib/academicPrograms.js';
import { categoryFits, isAdultsProgramme, programmeAllowsAge } from '../src/lib/academic/learnerRules.mjs';
import { levelsForTest } from '../src/lib/academic/placement.mjs';
import { courseDatesRequired, programmeBreakdown, capacityAfterProgrammeChange, oneToOneGroupName } from '../src/lib/academic/courseClose.mjs';
import { ageCategoryLabel, programmeLabel } from '../src/lib/ui/presentation.mjs';
import { learnerLine } from '../src/lib/crm/presentation.mjs';
import { crmProgrammes as funnelProgrammes } from '../src/lib/crm/funnel.mjs';
import { buildPublishPayload, sessionTypes as intakeAdminSessionTypes } from '../src/lib/crm/intakeAdmin.mjs';
import { normalizeForm } from '../src/lib/crm/intake/form.mjs';
import { buildServiceDescription, receiptServiceDescription, receiptServiceSummary } from '../src/lib/receiptPresentation.js';
import { financeExportRow } from '../src/lib/receiptFinance.js';
import { balanceLine, duplicateLine } from '../src/lib/finance/paymentPanel.mjs';
import { academicOperationsData } from '../src/lib/reportData.mjs';
import { categoryProblem, importListValue, importSampleCsv } from '../src/lib/studentImport.mjs';
import { fileAwaitsGroup, studentNeedsGroup } from '../src/lib/enrollmentWorkflow.mjs';
import { enrollmentSuccess } from '../src/lib/crm/enrollmentActions.mjs';
import { proposedGroupCategory } from '../src/lib/lists/centreLists.mjs';
import { ROOT, SHAPES, installBrowserGlobals, installRecordingPDF, loadBundle } from './record-receipt-template-baseline.mjs';
import { receiptBranding } from '../src/lib/receiptTemplate.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const BASE = JSON.parse(read('scripts/fixtures/lists-baseline.json'));
const SEED = JSON.parse(read('scripts/fixtures/english-hills-lists.json'));
const L = listsFromAnswer(SEED);
assert.equal(L.status, 'loaded');
const { prospectProgrammes } = await (async () => {
  // src/lib/useCatalogue.js is a client module: its pure function is evaluated from its text.
  const text = read('src/lib/useCatalogue.js');
  const body = text.slice(text.indexOf('export function prospectProgrammes'));
  return { prospectProgrammes: new Function('prospectDefaults', `${body.replace('export function', 'function')}\nreturn prospectProgrammes;`)(
    (await import('../src/lib/lists/centreLists.mjs')).prospectDefaults) };
})();

const def = defaultProgramme(L);
const option = (code) => ({ value: code, label: programmeName(L, code) });
// The values the recorder fed (the codes, the history line, an unknown code, the empty value).
const PROGRAMME_VALUES = Object.keys(BASE.helpers.programmeName);
const CHILD_AGES = [null, 3, 5, 6, 9, 12, 13, 15, 17, 18, 25, 40, 70];
const SAMPLE_LEVELS = ['', 'A1', 'C2', 'Pre-Child', 'Child 3', 'Junior 6', 'Beginning 1', 'Advanced 5', 'CECRL', 'Niveau inconnu'];
const AGE_VALUES = Object.keys(BASE.helpers.categoryFits);
const catalogueRows = L.programmes.filter((p) => p.system_line !== 'history');

// ── 1. English Hills: every recording, rebuilt from the lists ──────────────────────
const sessions = sessionTypes(L);
const pickers = {
  'groups.form.session.staff': sessions.map(option),
  'groups.form.session.receptionist': sessions.filter((s) => !isOnlineSessionType(s)).map(option),
  'groups.form.session.receptionist.onlineGroup': sessions.filter((s) => !isOnlineSessionType(s) || s === 'Online').map(option),
  'groups.filter.session': sessions.map(option),
  'groups.filter.level.none': allLevels(L),
  'students.filter.session': sessions.map((s) => ({ value: s, label: programmeLabel(s, L) })),
  'students.filter.level.none': allLevels(L),
  'students.inline.session': sessions,
  'students.filter.ageCategory': ageBandCodes(L).map((c) => ({ value: c, label: ageCategoryLabel(c, L) })),
  'studentForm.session': sessions.map(option),
  'studentForm.ageCategory.byProgramme': Object.fromEntries(PROGRAMME_VALUES.map((code) => [code,
    ageBandCodes(L).filter((c) => categoryFits(c, code || def, L)).map((c) => ({ value: c, label: ageBandLabel(L, c) }))])),
  'import.ageCategory.text': ageBandCodes(L).map((c) => `${c} (${ageCategoryLabel(c, L)})`).join(' / '),
  'import.session.text': `${sessions.join(' / ')} (défaut : ${def})`,
  'import.enum.session': sessions,
  'import.enum.level': [...new Set([...allLevels(L), ...levelsFor(L, FREE_LINE)])],
  'import.enum.ageCategory': ageBandCodes(L),
  'import.sample': importSampleCsv(L).trim().split('\n'),
  'receiptForm.session': sessions.map(option),
  'crmEnrollment.session': enrollableTypes(L).map((s) => ({ value: s, label: catalogueName(L, s) })),
  'prospect.session.loading': prospectProgrammes(undefined, '', L).map(option),
  'prospect.session.seed': prospectProgrammes({ programmes: catalogueRows.map((p) => ({ code: p.code, active: true, crm_selectable: p.crm_selectable })) }, '', L).map(option),
  'prospect.session.seed.withRetiredCurrent': prospectProgrammes({ programmes: catalogueRows.map((p) => ({ code: p.code, active: true, crm_selectable: p.code !== 'Adults' })) }, 'Adults', L).map(option),
  'marketing.programme': funnelProgrammes(L).map(option),
  'intake.session': intakeAdminSessionTypes(L).map(option),
  'report.session': sessions.map(option),
  'levels.byProgramme': Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, levelsFor(L, code)])),
  'levels.withCurrent': Object.fromEntries(PROGRAMME_VALUES.flatMap((code) => SAMPLE_LEVELS.map((cur) => [`${code}|${cur}`, levelsFor(L, code, cur)]))),
  'levels.all': allLevels(L),
  'placement.levels.noProspect': allLevels(L),
  'teacherForm.levelSections': teacherLevelSections(L),
  'terms': termNames(L),
  'terms.default': currentTerm(L),
};
// The term screens: each screen that typed the terms now reads them (and its new-record default) from the lists.
for (const file of Object.keys(BASE.pickers['terms.screens'])) {
  const text = read(file);
  assert.match(text, /termNames\(lists/, `${file}: the terms come from the lists`);
  assert.doesNotMatch(text, /Sept–Déc|Jan–Mar|Avr–Juin/, `${file}: no typed term`);
}
for (const file of Object.keys(BASE.pickers['terms.default.screens'])) assert.match(read(file), /currentTerm\(lists\)/, `${file}: the default term is the current one`);
const defaults = {
  'groups.new': { session_type: def, niveau: levelsFor(L, def)[0], terme: currentTerm(L) },
  'groups.firstLevel': Object.fromEntries(sessions.map((code) => [code, levelsFor(L, code)[0]])),
  'studentForm.new.session': def,
  'crmEnrollment.session': Object.fromEntries([...PROGRAMME_VALUES, null].map((code) => [String(code), code && enrollableTypes(L).includes(code) ? code : def])),
};
const SERVICE_LINES = Object.keys(BASE.helpers.serviceLine);
const helpers = {
  programmeName: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, programmeName(L, code)])),
  programmeName_null: programmeName(L, null),
  programmeLabel: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, programmeLabel(code, L)])),
  programmeLabel_null: programmeLabel(null, L),
  serviceLine: Object.fromEntries(SERVICE_LINES.map((t) => [t, serviceLine(L, t)])),
  courseDatesRequired: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, courseDatesRequired(code, L)])),
  courseDatePrograms: programmesWithDates(L),
  programmeUsesGroups: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, programmeUsesGroups(code)])),
  isOnlineSessionType: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, isOnlineSessionType(code)])),
  isAdultsProgramme: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, isAdultsProgramme(code, L)])),
  programmeAllowsAge: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, CHILD_AGES.map((age) => programmeAllowsAge(code, age, L))])),
  categoryFits: Object.fromEntries(AGE_VALUES.map((cat) => [cat, Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, categoryFits(cat, code, L)]))])),
  categoryAges: Object.fromEntries(ageBandCodes(L).map((c) => [c, ageBandAges(L, c)])),
  ageCategoryLabel: Object.fromEntries(Object.keys(BASE.helpers.ageCategoryLabel).map((c) => [c, ageCategoryLabel(c, L)])),
  childCategories: childBands(L),
  levelsForTest: Object.fromEntries(PROGRAMME_VALUES.flatMap((code) => [null, 9, 15, 18, 40].flatMap((age) =>
    ['', 'Beginning 1', 'A1'].map((cur) => [`${code}|${age}|${cur}`, levelsForTest(code, age, cur, L)])))),
  learnerLine: Object.fromEntries(PROGRAMME_VALUES.flatMap((program) => [[`${program}|named`, learnerLine({ learner_name: 'Apprenant', learner_age: 30, program }, L)],
    [`${program}|unnamed`, learnerLine({ learner_name: null, learner_age: 30, program }, L)]])),
  groupMatchesSelection: Object.fromEntries([
    ['no session, Yearly', groupMatchesSelection({ niveau: 'Child 1' }, 'Yearly', 'Child 1', def)],
    ['no session, Adults', groupMatchesSelection({ niveau: 'Child 1' }, 'Adults', '', def)],
    ['Adults group, Adults', groupMatchesSelection({ session_type: 'Adults', niveau: 'Beginning 1' }, 'Adults', 'Beginning 1', def)]]),
  groupMatchesEnrollment: Object.fromEntries([
    ['nothing, Yearly group', groupMatchesEnrollment({ session_type: 'Yearly', niveau: 'Child 1' }, {}, {}, def)],
    ['nothing, group without programme', groupMatchesEnrollment({ niveau: 'Child 1' }, {}, {}, def)],
    ['student Adults, Yearly group', groupMatchesEnrollment({ session_type: 'Yearly', niveau: 'Child 1' }, {}, { session_type: 'Adults' }, def)],
    ['enrollment Adults no level', groupMatchesEnrollment({ session_type: 'Adults', niveau: 'Beginning 2' }, { session_type: 'Adults' }, { niveau_cefr: 'Child 1' }, def)]]),
  categoryProblem: Object.fromEntries(PROGRAMME_VALUES.flatMap((code) => ageBandCodes(L).map((cat) => [`${cat}|${code}`, categoryProblem({ age_category: cat, session_type: code }, L)]))),
  studentNeedsGroup: Object.fromEntries([['', 'Yearly', 'Adults'].map((filter) => [filter,
    studentNeedsGroup({ id: 's', status: 'Enrolled' }, [{ student_id: 's', status: 'Confirmed', group_id: null }], filter, def)])][0]),
  fileAwaitsGroup: Object.fromEntries(['', 'Yearly', 'Adults'].map((filter) => [filter,
    fileAwaitsGroup({ id: 's', status: 'Enrolled' }, [{ student_id: 's', status: 'Confirmed', group_id: null }], filter)])),
  programmeBreakdown: programmeBreakdown({ 'Mise à niveau': 3, 'Summer Camp': 1, Online: 2, Yearly: 0, 'Code inconnu': 1 }, L),
  crmProgrammeLabels: Object.fromEntries(catalogueRows.map((p) => [p.code, catalogueName(L, p.code)])),
  intakeSession: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, normalizeForm([{ name: 'type', values: [code || 'x'] }],
    { field_map: { session_type: 'type' }, default_session_type: 'Adults' }, intakeSessionTypes(L)).core_fields.session_type])),
};
const receipts = {
  buildServiceDescription: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, buildServiceDescription({ sessionType: code, schoolYear: '2026/2027', serviceDetail: 'Examen' })])),
  receiptServiceSummary: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, receiptServiceSummary({ session_type: code || null, school_year_snapshot: '2026/2027' }, L)])),
  receiptServiceDescription: Object.fromEntries(SERVICE_LINES.map((t) => [t, receiptServiceDescription({ service_description: t, legacy: !t }, L)])),
  financeExportRow: PROGRAMME_VALUES.map((code) => {
    const row = financeExportRow({ receipt_number: 'EH-2026-00001', nom_prenom: 'Apprenant Synthétique', date: '2026-10-05', session_type: code || null,
      school_year_snapshot: '2026/2027', service_description: code ? `${code} · 2026/2027` : null, niveau: 'A1', gross_amount_snapshot: 1000,
      discount_amount_snapshot: 0, net_amount_snapshot: 1000, paid_before_snapshot: 0, montant_paye: 500, balance_after_snapshot: 500,
      mode_paiement: 'Espèces', statut_paiement: 'Acompte versé' }, 'Valide', L);
    return { Session: row.Session, Service: row.Service };
  }),
  balanceLine: Object.fromEntries(PROGRAMME_VALUES.map((code) => [code, balanceLine({ session_type: code || null, school_year: '2026/2027', balance: 1200 }, L)])),
  duplicateLine: duplicateLine({ receipt_number: 'EH-2026-00002', date: '2026-10-05', amount: 300, service_description: 'Adults · 2026/2027' }, L),
};
// The recorder's synthetic data set (scripts/record-lists-baseline.mjs, « 5. The academic report »), copied unchanged.
const reportSet = {
  students: [
    { id: 's1', full_name: 'Apprenant Un', status: 'Enrolled', session_type: 'Yearly', groupe_id: 'g1' },
    { id: 's2', full_name: 'Apprenant Deux', status: 'Enrolled', session_type: 'Adults', groupe_id: null },
    { id: 's3', full_name: 'Apprenant Trois', status: 'Enrolled', session_type: null, groupe_id: null },
    { id: 's4', full_name: 'Apprenant Quatre', status: 'Enrolled', session_type: 'One-to-One', groupe_id: 'g3' },
    { id: 's5', full_name: 'Apprenant Cinq', status: 'Enrolled', session_type: 'Online', groupe_id: null },
    { id: 's6', full_name: 'Apprenant Six', status: 'Inactive', session_type: 'Summer Camp', groupe_id: null },
  ],
  teachers: [{ id: 't1', full_name: 'Enseignant Synthétique' }],
  groups: [
    { id: 'g1', name: 'Groupe A', session_type: 'Yearly', niveau: 'Child 1', teacher_id: 't1', capacite_max: 12 },
    { id: 'g2', name: 'Groupe B', session_type: null, niveau: 'Child 2', teacher_id: null, capacite_max: 10 },
    { id: 'g3', name: 'Groupe C', session_type: 'One-to-One', niveau: 'B1', teacher_id: null, capacite_max: 1 },
    { id: 'g4', name: 'Groupe D', session_type: 'Adults', niveau: 'Beginning 1', teacher_id: 't1', capacite_max: 14 },
  ],
  enrollments: [
    { id: 'e1', student_id: 's1', group_id: 'g1', status: 'Validated', session_type: 'Yearly', school_year: '2026/2027' },
    { id: 'e2', student_id: 's2', group_id: null, status: 'Confirmed', session_type: 'Adults', school_year: '2026/2027' },
    { id: 'e3', student_id: 's3', group_id: null, status: 'Confirmed', session_type: null, school_year: '2026/2027' },
    { id: 'e4', student_id: 's4', group_id: 'g3', status: 'Validated', session_type: 'One-to-One', school_year: '2026/2027' },
    { id: 'e5', student_id: 's5', group_id: null, status: 'Confirmed', session_type: 'Online', school_year: '2026/2027' },
  ],
};
const report = Object.fromEntries(['', 'Yearly', 'Adults', 'One-to-One'].map((sessionFilter) => [sessionFilter || 'all',
  academicOperationsData({ ...reportSet, sessionFilter, sessionTypes: sessions, lists: L })]));

let compared = 0;
const differences = [];
for (const [section, got] of Object.entries({ pickers, defaults, helpers, receipts, report })) {
  const want = BASE[section];
  const keys = section === 'pickers' ? Object.keys(want).filter((k) => !['terms.screens', 'terms.default.screens'].includes(k)) : Object.keys(want);
  assert.deepEqual(Object.keys(got).filter((k) => keys.includes(k)).sort(), [...keys].sort(), `${section}: every recorded key is rebuilt`);
  for (const key of keys) {
    compared += 1;
    // The programmes with course dates are a set (COURSE_DATE_PROGRAMMES was only read with includes()); no screen shows its order.
    const [a, b] = section === 'helpers' && key === 'courseDatePrograms' ? [[...got[key]].sort(), [...want[key]].sort()] : [got[key], want[key]];
    try { assert.deepStrictEqual(a, b); } catch { differences.push(`${section}.${key}`); }
  }
}
for (const name of differences) {
  const [section, ...rest] = name.split('.'); const key = rest.join('.');
  console.error(`DIFFERENCE ${name}\n  recorded: ${JSON.stringify(BASE[section][key]).slice(0, 600)}\n  now:      ${JSON.stringify(({ pickers, defaults, helpers, receipts, report })[section][key]).slice(0, 600)}`);
}
assert.deepEqual(differences, [], 'no difference from the recordings (the plan names none for these outputs)');
console.log(`PASS English Hills identical: ${compared} recorded pickers, defaults, helper answers, receipt lines and report rows equal the base commit (0 differences)`);

// Rules written for the lists' properties reproduce the base answers.
assert.equal(capacityAfterProgrammeChange({ from: 'Yearly', to: 'One-to-One', capacity: 12, lists: L }), 1, 'an individual course has capacity 1');
assert.equal(capacityAfterProgrammeChange({ from: 'One-to-One', to: 'Adults', capacity: 1, savedCapacity: 9, savedProgramme: 'Adults', lists: L }), 9);
assert.equal(capacityAfterProgrammeChange({ from: 'One-to-One', to: 'Adults', capacity: 1, lists: L }), 12);
assert.equal(capacityAfterProgrammeChange({ from: 'Yearly', to: 'Adults', capacity: 7, lists: L }), 7);
assert.equal(oneToOneGroupName('B1', '2026-09-01', programmeName(L, 'One-to-One')), 'Cours individuel · B1 · 01/09/2026', 'the neutral name of an individual course');
assert.deepEqual(Object.fromEntries(sessions.map((code) => [code, proposedGroupCategory(L, code)])),
  Object.fromEntries(sessions.map((code) => [code, code === 'Adults' ? 'Adults (18+)' : code === 'One-to-One' ? 'Particulier' : null])),
  'a programme change proposes the adult age band\'s code for the adult programme (GCI-r1 D1, owner « Accept all three », 2027-01-01) and otherwise the base code\'s category');
assert.equal(importListValue(L, 'session_type', 'programme annuel'), 'Yearly', 'the import accepts a programme\'s name');
assert.equal(importListValue(L, 'session_type', 'Yearly'), 'Yearly');
assert.equal(importListValue(L, 'age_category', 'Adolescents (13-17 ans)'), 'Teens (13-17)', 'the import accepts an age band\'s name');
assert.equal(importListValue(L, 'session_type', 'Inconnu'), 'Inconnu', 'any other value is kept and refused by the row check');
assert.equal(enrollmentSuccess({ enrollment: { student_name: 'A', session_type: 'Yearly', school_year: '2026/2027', status: 'Confirmed' }, lead: { status: 'CONVERTED' } }, 'discovered', { lists: L }).learner,
  'A · Programme annuel · 2026/2027');
assert.equal(systemName('Online'), 'Cours en ligne', 'the online pages keep the system line names without the lists');
console.log('PASS rules on the lists\' properties: individual capacity and name, the group category, the import by name, the CRM success line');

// ── 2. Loading and unreadable lists (invariant 11) ────────────────────────────────
for (const [label, lists, message] of [['loading', LOADING_LISTS, LISTS_LOADING_MESSAGE], ['unavailable', UNAVAILABLE_LISTS, LISTS_UNAVAILABLE_MESSAGE]]) {
  assert.equal(listsRefusal(lists), message, `${label}: the forms say so in French`);
  assert.deepEqual([sessionTypes(lists), allLevels(lists), ageBandCodes(lists), termNames(lists), enrollableTypes(lists), crmProgrammes(lists)], [[], [], [], [], [], []], `${label}: every picker is empty`);
  assert.deepEqual(levelsFor(lists, 'Yearly'), [], `${label}: no level`);
  assert.equal(defaultProgramme(lists), '', `${label}: no default programme`);
  assert.equal(currentTerm(lists), '', `${label}: no default term`);
  assert.equal(programmeName(lists, 'Yearly'), 'Yearly', `${label}: a stored code is shown as stored, never a typed name`);
  assert.equal(importSampleCsv(lists).split('\n').length, 4, `${label}: the example has no list value`);
  assert.ok(!importSampleCsv(lists).includes('Yearly'));
}
assert.equal(listsRefusal(L), null, 'loaded: forms may save');
assert.equal(listsFromAnswer(null).status, 'unavailable');
assert.equal(listsFromAnswer({ age_bands: [] }).status, 'unavailable', 'an answer without programmes is unreadable');
{
  installBrowserGlobals();
  const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  const identity = { ...JSON.parse(read('scripts/fixtures/centre-identity-seed.json')), status: 'loaded', available: true, logo: null };
  const settings = { data: { number_prefix: 'EH', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca', prefix_locked: true }, isSuccess: true, isLoading: false, isError: false, status: 'success' };
  for (const lists of [LOADING_LISTS, UNAVAILABLE_LISTS]) {
    const actions = lib.receiptPdfActions(identity, settings, lists);
    if (!actions.refusal) { console.error(actions); }
    assert.equal(actions.refusal, listsRefusal(lists), `${lists.status}: the receipt PDF actions refuse before any window opens`);
    await assert.rejects(actions.downloadReceiptPDF(SHAPES.full), { message: listsRefusal(lists) });
  }
}
console.log('PASS loading and unreadable lists: pickers empty, no invented name, forms and receipt PDFs refuse with the French message');

// ── 3. A second centre (invariant 7) ──────────────────────────────────────────────
const ATLAS = listsFromAnswer({
  programmes: [
    { code: 'ATL-GEN', label: 'Atlas General English', audience: 'tous', crm_selectable: true, enrollable: true, active: true, sort_order: 10, is_default: true,
      levels: [{ level: 'Niveau Atlas 1', active: true, sort_order: 10 }, { level: 'Niveau Atlas 2', active: true, sort_order: 20 }] },
    { code: 'ATL-KIDS', label: 'Atlas Kids', audience: 'enfants', crm_selectable: false, enrollable: true, active: true, sort_order: 20, dates_required: true,
      levels: [{ level: 'Kids Atlas', active: true, sort_order: 10 }] },
    { code: 'Other', label: 'Autre programme', audience: 'tous', enrollable: false, active: true, sort_order: 90, system_line: 'free', levels: [{ level: 'Libre', active: true, sort_order: 10 }] },
    { code: 'Legacy', label: 'Ancien solde', audience: 'tous', enrollable: false, active: false, sort_order: 100, system_line: 'history', levels: [] },
  ],
  history_levels: ['CECRL'],
  age_bands: [{ code: 'atlas-petits', label: 'Petits Atlas', min_age: 4, max_age: 10, is_child: true, active: true, sort_order: 10 },
    { code: 'atlas-grands', label: 'Grands Atlas', min_age: 18, max_age: 120, is_child: false, active: true, sort_order: 20 }],
  terms: [{ name: 'Trimestre Atlas 1', active: true, is_current: false, sort_order: 10 }, { name: 'Trimestre Atlas 2', active: true, is_current: true, sort_order: 20 }],
});
const EH_VALUES = [...SEED.programmes.filter((p) => !['Other', 'Legacy', 'Online', 'Online One-to-One'].includes(p.code)).flatMap((p) => [p.code, p.label]),
  ...new Set(SEED.programmes.flatMap((p) => p.levels || [])), ...SEED.age_bands.flatMap((b) => [b.code, b.label]), ...SEED.terms.map((t) => t.name)];
const atlasOut = JSON.stringify({
  sessions: sessionTypes(ATLAS).map((c) => [c, programmeName(ATLAS, c)]), levels: allLevels(ATLAS), free: levelsFor(ATLAS, ''), bands: ageBandCodes(ATLAS).map((c) => ageBandLabel(ATLAS, c)),
  terms: termNames(ATLAS), current: currentTerm(ATLAS), def: defaultProgramme(ATLAS), sections: teacherLevelSections(ATLAS), children: childBands(ATLAS), sample: importSampleCsv(ATLAS),
  enrollable: enrollableTypes(ATLAS), crm: crmProgrammes(ATLAS), dates: programmesWithDates(ATLAS), summary: receiptServiceSummary({ session_type: 'ATL-GEN', school_year_snapshot: '2026/2027' }, ATLAS),
});
for (const value of EH_VALUES.filter((v) => !['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(v))) assert.ok(!atlasOut.includes(`"${value}"`) && !atlasOut.includes(`${value} ·`), `second centre: no « ${value} »`);
assert.deepEqual(sessionTypes(ATLAS), ['ATL-GEN', 'ATL-KIDS', 'Other']);
assert.deepEqual(levelsFor(ATLAS, 'Legacy'), ['Libre'], 'the history line offers the free line\'s levels');
assert.equal(defaultProgramme(ATLAS), 'ATL-GEN'); assert.equal(currentTerm(ATLAS), 'Trimestre Atlas 2');
assert.deepEqual(childBands(ATLAS), ['atlas-petits']);
assert.equal(categoryFits('atlas-petits', 'ATL-KIDS', ATLAS), true); assert.equal(categoryFits('atlas-grands', 'ATL-KIDS', ATLAS), false);
assert.equal(courseDatesRequired('ATL-KIDS', ATLAS), true); assert.equal(courseDatesRequired('ATL-GEN', ATLAS), false);
assert.equal(buildPublishPayload({ id: 'c', provider: 'meta' }, { form_key: '1', default_session_type: 'Yearly', learner_policy: 'required', question_labels: {}, option_labels: {}, effective_from: new Date(Date.now() + 864e5).toISOString() }, [], Date.now(), ATLAS).errors?.includes('Type de session invalide.'), true,
  'a mapping naming another centre\'s programme is refused');
assert.equal(normalizeForm([{ name: 'type', values: ['Yearly'] }], { field_map: { session_type: 'type' }, default_session_type: 'ATL-GEN' }, intakeSessionTypes(ATLAS)).core_fields.session_type, 'ATL-GEN');
{
  installBrowserGlobals();
  const saved = installRecordingPDF();
  const lib = await loadBundle(ROOT, 'src/lib/receiptPdf.js');
  const identity = { ...JSON.parse(read('scripts/fixtures/centre-identity-seed.json')), name: 'Institut Synthetique Atlas', short_name: 'Atlas', status: 'loaded', available: true, logo: null };
  const branding = receiptBranding(identity, { number_prefix: 'ATL', header_line1: '', header_line2: 'Rabat' });
  await lib.downloadReceiptPDF({ ...SHAPES.full, receipt_number: 'ATL-2026-00001', session_type: 'ATL-GEN', service_description: 'ATL-GEN · 2026/2027', niveau: 'Niveau Atlas 1' }, branding, ATLAS);
  const texts = saved[0].calls.filter((c) => c[0] === 'text').map((c) => (Array.isArray(c[1]) ? c[1].join(' ') : String(c[1]))).join('\n');
  assert.ok(texts.includes('Atlas General English'), 'the receipt shows the second centre\'s programme name');
  assert.ok(texts.includes('Atlas General English · 2026/2027'), 'and its service line');
  for (const value of SEED.programmes.filter((p) => !['Other', 'Legacy', 'Online', 'Online One-to-One'].includes(p.code)).map((p) => p.label)) assert.ok(!texts.includes(value), `second centre receipt: no « ${value} »`);
}
console.log('PASS second centre: helpers, pickers, the import example, the intake and a receipt PDF show only its own programmes, levels, bands and terms');
console.log('PASS lists client (EDL-r2 PR 2)');
