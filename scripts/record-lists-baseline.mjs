// Editable lists (plan EDL-r2, PR 2, prerequisite 4 « Recordings first »): the recordings of the
// base commit's own code, made before any reader changes. For every picker of the application
// inventory: its options (stored value, name on screen, order), per role where the screen
// differs by role; the answers of the helpers that carry a programme, level, age-band or term
// rule; and the rows of the academic report on a synthetic data set (no personal data).
//
//   node scripts/record-lists-baseline.mjs            writes scripts/fixtures/lists-baseline.json
//   node scripts/record-lists-baseline.mjs --check    compares with the fixture, writes nothing
//
// It imports the typed lists of the base code (src/lib/programCatalog.mjs and its readers), so it
// runs only at the base commit (0430f79f684b65ef3087a786ec7eb50dacdde45f) or on a checkout of it:
//   git worktree add /tmp/base 0430f79f684b65ef3087a786ec7eb50dacdde45f && cp scripts/record-lists-baseline.mjs /tmp/base/scripts/
//   (cd /tmp/base && npm ci && node scripts/record-lists-baseline.mjs --check)
// Where the base code builds a picker inside a screen's JSX, the expression is copied here
// verbatim with its file and line; scripts/test-lists-client.mjs rebuilds every entry from the
// new code fed with the seed (scripts/fixtures/english-hills-lists.json) and compares.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const FIXTURE = new URL('./fixtures/lists-baseline.json', import.meta.url);
export const BASE_COMMIT = '0430f79f684b65ef3087a786ec7eb50dacdde45f';

const catalog = await import('../src/lib/programCatalog.mjs');
if (!catalog.SESSION_TYPES || !catalog.LEVELS_BY_SESSION) {
  console.error(`record-lists-baseline: the typed lists are gone from this checkout; run it at the base commit ${BASE_COMMIT}.`);
  process.exit(2);
}
const {
  SESSION_TYPES, PROGRAMMES, LEVELS_BY_SESSION, ALL_LEVELS, LEGACY_LEVELS, YEARLY_LEVELS, ADULT_LEVELS, COURSE_DATE_PROGRAMMES,
  programmeName, serviceLine, getLevelsForSession, programmeUsesGroups, isOnlineSessionType,
} = catalog;
const { groupMatchesEnrollment, groupMatchesSelection } = await import('../src/lib/academicPrograms.js');
const { CATEGORY_AGES, categoryFits, programmeAllowsAge, isAdultsProgramme } = await import('../src/lib/academic/learnerRules.mjs');
const { levelsForTest } = await import('../src/lib/academic/placement.mjs');
const { courseDatesRequired, programmeBreakdown } = await import('../src/lib/academic/courseClose.mjs');
const { programmeLabel, AGE_CATEGORY_LABELS, ageCategoryLabel } = await import('../src/lib/ui/presentation.mjs');
const { learnerLine } = await import('../src/lib/crm/presentation.mjs');
const { PROGRAMS: CRM_PROGRAMME_LABELS } = await import('../src/lib/crm/enrollment.mjs');
const { PROGRAMS: FUNNEL_PROGRAMMES } = await import('../src/lib/crm/funnel.mjs');
const { SESSION_TYPES: INTAKE_SESSION_TYPES } = await import('../src/lib/crm/intakeAdmin.mjs');
const { normalizeForm } = await import('../src/lib/crm/intake/form.mjs');
const { buildServiceDescription, receiptServiceSummary, receiptServiceDescription } = await import('../src/lib/receiptPresentation.js');
const { financeExportRow } = await import('../src/lib/receiptFinance.js');
const { balanceLine, duplicateLine } = await import('../src/lib/finance/paymentPanel.mjs');
const { academicOperationsData } = await import('../src/lib/reportData.mjs');
const { categoryProblem } = await import('../src/lib/studentImport.mjs');
const { fileAwaitsGroup, studentNeedsGroup } = await import('../src/lib/enrollmentWorkflow.mjs');
const { prospectProgrammes } = await (async () => {
  // src/lib/useCatalogue.js is a client module ('use client', '@/' import): its pure function is
  // evaluated from its text, with the typed catalogue it imports.
  const text = readFileSync(new URL('../src/lib/useCatalogue.js', import.meta.url), 'utf8');
  const body = text.slice(text.indexOf('export function prospectProgrammes'));
  return { prospectProgrammes: new Function('PROGRAMMES', `${body.replace('export function', 'function')}\nreturn prospectProgrammes;`)(PROGRAMMES) };
})();

const text = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const option = code => ({ value: code, label: programmeName(code) });

// Every stored programme value a screen can meet: the ten codes, the history line, an unknown
// code and the empty value.
const PROGRAMME_VALUES = [...SESSION_TYPES, 'Legacy', 'Code inconnu', ''];
const CHILD_AGES = [null, 3, 5, 6, 9, 12, 13, 15, 17, 18, 25, 40, 70];
const SAMPLE_LEVELS = ['', 'A1', 'C2', 'Pre-Child', 'Child 3', 'Junior 6', 'Beginning 1', 'Advanced 5', 'CECRL', 'Niveau inconnu'];

// ── 1. Pickers ──────────────────────────────────────────────────────────────
// The terms: the same four values are typed in every screen below (one recording, checked equal).
const TERM_SOURCES = {
  'src/app/(admin)/assessments/page.jsx': /\['Sept–Déc','Jan–Mar','Avr–Juin','Été'\]/g,
  'src/app/(admin)/teacher-portal/page.jsx': /\['Sept–Déc','Jan–Mar','Avr–Juin','Été'\]/g,
  'src/app/(admin)/groups/page.jsx': /\['Sept–Déc','Jan–Mar','Avr–Juin','Été'\]/g,
  'src/app/(admin)/timetable/page.jsx': /\['Sept–Déc','Jan–Mar','Avr–Juin','Été'\]/g,
  'src/app/(admin)/portfolios/page.jsx': /const TERMES = \['Sept–Déc', 'Jan–Mar', 'Avr–Juin', 'Été'\];/g,
  'src/app/(admin)/certificates/page.jsx': /const TERMES = \['Sept–Déc', 'Jan–Mar', 'Avr–Juin', 'Été'\];/g,
};
const TERMS = ['Sept–Déc', 'Jan–Mar', 'Avr–Juin', 'Été'];
const termScreens = {};
for (const [file, pattern] of Object.entries(TERM_SOURCES)) {
  const found = text(file).match(pattern) || [];
  assert.ok(found.length >= 1, `${file}: the typed terms`);
  termScreens[file] = found.length;
}
const defaultTermScreens = {};
for (const file of ['src/app/(admin)/assessments/page.jsx', 'src/app/(admin)/teacher-portal/page.jsx', 'src/app/(admin)/groups/page.jsx',
  'src/app/(admin)/portfolios/page.jsx', 'src/app/(admin)/certificates/page.jsx']) {
  defaultTermScreens[file] = (text(file).match(/terme: 'Sept–Déc'/g) || []).length;
  assert.ok(defaultTermScreens[file] >= 1, `${file}: the default term of a new record`);
}
// The age categories typed in two screens (src/app/(admin)/students/page.jsx:130, import/page.jsx:39,
// src/components/students/StudentForm.jsx:39): the same four, checked equal.
const AGE_CATEGORIES = ['Young Learners (6-12)', 'Teens (13-17)', 'Adults (18+)', 'Corporate'];
for (const file of ['src/app/(admin)/students/page.jsx', 'src/components/students/StudentForm.jsx']) {
  assert.ok(text(file).includes("const AGE_CATEGORIES = ['Young Learners (6-12)', 'Teens (13-17)', 'Adults (18+)', 'Corporate'];"), file);
}
assert.ok(text('src/app/(admin)/students/import/page.jsx').includes("const CATEGORIES = ['Young Learners (6-12)','Teens (13-17)','Adults (18+)','Corporate'];"));
assert.deepEqual(Object.keys(CATEGORY_AGES), AGE_CATEGORIES);
// TeacherForm's level sections (src/components/teachers/TeacherForm.jsx:27–31).
const teacherForm = text('src/components/teachers/TeacherForm.jsx');
assert.ok(teacherForm.includes("['Yearly', YEARLY_LEVELS],\n  ['Adults', ADULT_LEVELS],\n  ['Autres programmes', LEGACY_LEVELS],"));
assert.ok(teacherForm.includes('{levels.map(level =>') || teacherForm.includes('LEVEL_SECTIONS.map'), 'TeacherForm shows the sections');

const levelsByProgramme = Object.fromEntries(PROGRAMME_VALUES.map(code => [code, getLevelsForSession(code)]));
const levelsWithCurrent = {};
for (const code of PROGRAMME_VALUES) for (const current of SAMPLE_LEVELS) levelsWithCurrent[`${code}|${current}`] = getLevelsForSession(code, current);

const pickers = {
  // src/app/(admin)/groups/page.jsx:138 (form, director/admin: every programme).
  'groups.form.session.staff': SESSION_TYPES.map(option),
  // src/app/(admin)/groups/page.jsx:138 (form, reception: no online programme, unless it is the group's own).
  'groups.form.session.receptionist': SESSION_TYPES.filter(session => !isOnlineSessionType(session)).map(option),
  'groups.form.session.receptionist.onlineGroup': SESSION_TYPES.filter(session => !isOnlineSessionType(session) || session === 'Online').map(option),
  // src/app/(admin)/groups/page.jsx:339, 343 (filters).
  'groups.filter.session': SESSION_TYPES.map(option),
  'groups.filter.level.none': ALL_LEVELS,
  // src/app/(admin)/students/page.jsx:383 (filter, programmeLabel), 387, 457, 469; 375 (age category filter).
  'students.filter.session': SESSION_TYPES.map(s => ({ value: s, label: programmeLabel(s) })),
  'students.filter.level.none': ALL_LEVELS,
  'students.inline.session': SESSION_TYPES,
  'students.filter.ageCategory': AGE_CATEGORIES.map(c => ({ value: c, label: ageCategoryLabel(c) })),
  // src/components/students/StudentForm.jsx:442 (categories that fit the programme, by programme), 449 (session).
  'studentForm.session': SESSION_TYPES.map(option),
  'studentForm.ageCategory.byProgramme': Object.fromEntries(PROGRAMME_VALUES.map(code => [code,
    AGE_CATEGORIES.filter(c => categoryFits(c, code || 'Yearly')).map(c => ({ value: c, label: AGE_CATEGORY_LABELS[c] }))])),
  // src/app/(admin)/students/import/page.jsx:310–311 (accepted columns) and the zod enums 87–89.
  'import.ageCategory.text': AGE_CATEGORIES.map(c => `${c} (${ageCategoryLabel(c)})`).join(' / '),
  'import.session.text': `${SESSION_TYPES.join(' / ')} (défaut : Yearly)`,
  'import.enum.session': SESSION_TYPES,
  'import.enum.level': ALL_LEVELS,
  'import.enum.ageCategory': AGE_CATEGORIES,
  'import.sample': text('src/app/(admin)/students/import/page.jsx').match(/const SAMPLE_CSV =\n([\s\S]*?);\n/)[1]
    .split('\n').map(line => line.trim().replace(/^'|' \+$|'$/g, '').replace(/\\n$/, '')),
  // src/components/receipts/ReceiptForm.jsx:414 (session), 264 (levels: getLevelsForSession(session, level)).
  'receiptForm.session': SESSION_TYPES.map(option),
  // src/components/crm/CrmEnrollmentDialog.jsx:30, 282 (no « Autre », the CRM labels).
  'crmEnrollment.session': SESSION_TYPES.filter(s => s !== 'Other').map(s => ({ value: s, label: CRM_PROGRAMME_LABELS[s] })),
  // src/components/crm/CrmActionDialog.jsx:311 and ProspectEditDialog.jsx:92: prospectProgrammes() before the
  // catalogue has loaded and with the seed catalogue (every programme proposed); labels programmeName.
  'prospect.session.loading': prospectProgrammes(undefined).map(option),
  'prospect.session.seed': prospectProgrammes({ programmes: PROGRAMMES.map(p => ({ code: p.code, active: true, crm_selectable: p.crmSelectable })) }).map(option),
  'prospect.session.seed.withRetiredCurrent': prospectProgrammes({ programmes: PROGRAMMES.map(p => ({ code: p.code, active: true, crm_selectable: p.code !== 'Adults' })) }, 'Adults').map(option),
  // src/components/crm/MarketingAnalytics.jsx:74 (director); LeadIntakePanel.jsx:178 (director).
  'marketing.programme': FUNNEL_PROGRAMMES.map(option),
  'intake.session': INTAKE_SESSION_TYPES.map(option),
  // src/components/reports/AcademicOperationsReport.jsx:88.
  'report.session': SESSION_TYPES.map(option),
  // Levels: every screen calls getLevelsForSession(programme, current) (groups, students, StudentForm,
  // EnrollmentModal, ReceiptForm, CrmEnrollmentDialog, assessments, teacher portal, portfolios,
  // certificates, import), or ALL_LEVELS (filters, PlacementTestModal without a prospect).
  'levels.byProgramme': levelsByProgramme,
  'levels.withCurrent': levelsWithCurrent,
  'levels.all': ALL_LEVELS,
  'placement.levels.noProspect': ALL_LEVELS,
  // Section titles: the programmes' readable names since PR #285 (owner « Allow it », 2027-01-01); the base code showed the codes Yearly and Adults.
  'teacherForm.levelSections': [['Programme annuel', YEARLY_LEVELS], ['Adultes', ADULT_LEVELS], ['Autres programmes', LEGACY_LEVELS]],
  // Terms (one list in every screen) and the default term of a new group, note, portfolio, certificate.
  'terms': TERMS,
  'terms.screens': termScreens,
  'terms.default': 'Sept–Déc',
  'terms.default.screens': defaultTermScreens,
};

// ── 2. Defaults (« Yearly » when nothing is chosen) ─────────────────────────
const groupsPage = text('src/app/(admin)/groups/page.jsx');
assert.ok(groupsPage.includes("session_type: 'Yearly', niveau: 'Pre-Child', categorie: 'Enfants'"), 'groups: the new group');
const defaults = {
  // src/app/(admin)/groups/page.jsx:49 (a new group) and 70 (the first level after a programme change).
  'groups.new': { session_type: 'Yearly', niveau: 'Pre-Child', terme: 'Sept–Déc' },
  'groups.firstLevel': Object.fromEntries(SESSION_TYPES.map(code => [code, getLevelsForSession(code)[0]])),
  // src/components/students/StudentForm.jsx:91 (a new file).
  'studentForm.new.session': 'Yearly',
  // src/components/crm/CrmEnrollmentDialog.jsx:59.
  'crmEnrollment.session': Object.fromEntries([...PROGRAMME_VALUES, null].map(code => [String(code),
    code && SESSION_TYPES.filter(s => s !== 'Other').includes(code) ? code : 'Yearly'])),
};

// ── 3. Helpers' answers ─────────────────────────────────────────────────────
const SERVICE_LINES = ['Yearly · 2026/2027', 'Summer Camp · 2025/2026', 'Online One-to-One · 2026/2027', 'Other · 2026/2027',
  'Autre · Examen Cambridge · 2026/2027', 'Legacy · 2024/2025', 'Code inconnu · 2026/2027', 'Mise à niveau', '', 'Texte libre sans séparateur'];
const helpers = {
  programmeName: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, programmeName(code)])),
  programmeName_null: programmeName(null),
  programmeLabel: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, programmeLabel(code)])),
  programmeLabel_null: programmeLabel(null),
  serviceLine: Object.fromEntries(SERVICE_LINES.map(t => [t, serviceLine(t)])),
  courseDatesRequired: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, courseDatesRequired(code)])),
  courseDatePrograms: COURSE_DATE_PROGRAMMES,
  programmeUsesGroups: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, programmeUsesGroups(code)])),
  isOnlineSessionType: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, isOnlineSessionType(code)])),
  isAdultsProgramme: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, isAdultsProgramme(code)])),
  programmeAllowsAge: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, CHILD_AGES.map(age => programmeAllowsAge(code, age))])),
  categoryFits: Object.fromEntries([...AGE_CATEGORIES, '', 'Catégorie inconnue'].map(cat => [cat, Object.fromEntries(PROGRAMME_VALUES.map(code => [code, categoryFits(cat, code)]))])),
  categoryAges: CATEGORY_AGES,
  ageCategoryLabel: Object.fromEntries([...AGE_CATEGORIES, 'Catégorie inconnue', ''].map(c => [c, ageCategoryLabel(c)])),
  // The « enfant » band: the dismissal list, the parent notice, the family panel and the portal rule
  // test this one category (dismissal/page.jsx:39, parent-portal/page.jsx:187, FamilyLinksPanel.jsx:15, portal.js:99).
  childCategories: ['Young Learners (6-12)'],
  levelsForTest: Object.fromEntries(PROGRAMME_VALUES.flatMap(code => [null, 9, 15, 18, 40].flatMap(age =>
    ['', 'Beginning 1', 'A1'].map(current => [`${code}|${age}|${current}`, levelsForTest(code, age, current)])))),
  learnerLine: Object.fromEntries(PROGRAMME_VALUES.flatMap(program => [[`${program}|named`, learnerLine({ learner_name: 'Apprenant', learner_age: 30, program })],
    [`${program}|unnamed`, learnerLine({ learner_name: null, learner_age: 30, program })]])),
  groupMatchesSelection: Object.fromEntries([
    ['no session, Yearly', groupMatchesSelection({ niveau: 'Child 1' }, 'Yearly', 'Child 1')],
    ['no session, Adults', groupMatchesSelection({ niveau: 'Child 1' }, 'Adults', '')],
    ['Adults group, Adults', groupMatchesSelection({ session_type: 'Adults', niveau: 'Beginning 1' }, 'Adults', 'Beginning 1')]]),
  groupMatchesEnrollment: Object.fromEntries([
    ['nothing, Yearly group', groupMatchesEnrollment({ session_type: 'Yearly', niveau: 'Child 1' }, {}, {})],
    ['nothing, group without programme', groupMatchesEnrollment({ niveau: 'Child 1' }, {}, {})],
    ['student Adults, Yearly group', groupMatchesEnrollment({ session_type: 'Yearly', niveau: 'Child 1' }, {}, { session_type: 'Adults' })],
    ['enrollment Adults no level', groupMatchesEnrollment({ session_type: 'Adults', niveau: 'Beginning 2' }, { session_type: 'Adults' }, { niveau_cefr: 'Child 1' })]]),
  categoryProblem: Object.fromEntries(PROGRAMME_VALUES.flatMap(code => AGE_CATEGORIES.map(cat => [`${cat}|${code}`, categoryProblem({ age_category: cat, session_type: code })]))),
  studentNeedsGroup: Object.fromEntries([['', 'Yearly', 'Adults'].map(filter => [filter,
    studentNeedsGroup({ id: 's', status: 'Enrolled' }, [{ student_id: 's', status: 'Confirmed', group_id: null }], filter)])][0]),
  fileAwaitsGroup: Object.fromEntries(['', 'Yearly', 'Adults'].map(filter => [filter,
    fileAwaitsGroup({ id: 's', status: 'Enrolled' }, [{ student_id: 's', status: 'Confirmed', group_id: null }], filter)])),
  programmeBreakdown: programmeBreakdown({ 'Mise à niveau': 3, 'Summer Camp': 1, Online: 2, Yearly: 0, 'Code inconnu': 1 }),
  crmProgrammeLabels: CRM_PROGRAMME_LABELS,
  intakeSession: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, normalizeForm([{ name: 'type', values: [code || 'x'] }],
    { field_map: { session_type: 'type' }, default_session_type: 'Adults' }).core_fields.session_type])),
};

// ── 4. Receipts and finance lines (the receipt PDF, page and e-mail: scripts/fixtures/receipt-template-baseline.json) ──
const receipts = {
  buildServiceDescription: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, buildServiceDescription({ sessionType: code, schoolYear: '2026/2027', serviceDetail: 'Examen' })])),
  receiptServiceSummary: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, receiptServiceSummary({ session_type: code || null, school_year_snapshot: '2026/2027' })])),
  receiptServiceDescription: Object.fromEntries(SERVICE_LINES.map(t => [t, receiptServiceDescription({ service_description: t, legacy: !t })])),
  financeExportRow: PROGRAMME_VALUES.map(code => {
    const row = financeExportRow({ receipt_number: 'EH-2026-00001', nom_prenom: 'Apprenant Synthétique', date: '2026-10-05', session_type: code || null,
      school_year_snapshot: '2026/2027', service_description: code ? `${code} · 2026/2027` : null, niveau: 'A1', gross_amount_snapshot: 1000,
      discount_amount_snapshot: 0, net_amount_snapshot: 1000, paid_before_snapshot: 0, montant_paye: 500, balance_after_snapshot: 500,
      mode_paiement: 'Espèces', statut_paiement: 'Acompte versé' }, 'Valide');
    return { Session: row.Session, Service: row.Service };
  }),
  balanceLine: Object.fromEntries(PROGRAMME_VALUES.map(code => [code, balanceLine({ session_type: code || null, school_year: '2026/2027', balance: 1200 })])),
  duplicateLine: duplicateLine({ receipt_number: 'EH-2026-00002', date: '2026-10-05', amount: 300, service_description: 'Adults · 2026/2027' }),
};

// ── 5. The academic report on a synthetic data set ──────────────────────────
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
const report = Object.fromEntries(['', 'Yearly', 'Adults', 'One-to-One'].map(sessionFilter => [sessionFilter || 'all',
  academicOperationsData({ ...reportSet, sessionFilter, sessionTypes: SESSION_TYPES })]));

// ── 6. Who sees which picker ────────────────────────────────────────────────
const screens = {
  'Groupes (formulaire)': { director: 'groups.form.session.staff', admin: 'groups.form.session.staff', receptionist: 'groups.form.session.receptionist' },
  'Groupes (filtres)': { all: ['groups.filter.session', 'groups.filter.level.none', 'levels.byProgramme', 'terms'] },
  'Apprenants (filtres, modification en ligne)': { all: ['students.filter.session', 'students.filter.level.none', 'students.filter.ageCategory', 'students.inline.session', 'levels.withCurrent'] },
  'Fiche apprenant': { all: ['studentForm.session', 'studentForm.ageCategory.byProgramme', 'levels.withCurrent', 'studentForm.new.session'] },
  'Import CSV': { director: ['import.*'], admin: ['import.*'] },
  'Inscription (EnrollmentModal)': { all: ['levels.withCurrent'] },
  'Encaissement (ReceiptForm)': { director: 'receiptForm.session', admin: 'receiptForm.session', receptionist: 'receiptForm.session' },
  'CRM « Inscrire et encaisser »': { director: 'crmEnrollment.session', admin: 'crmEnrollment.session', receptionist: 'crmEnrollment.session' },
  'CRM fiche et nouveau prospect': { director: 'prospect.session.*', admin: 'prospect.session.*', receptionist: 'prospect.session.*' },
  'Analyse marketing, formulaires Meta': { director: ['marketing.programme', 'intake.session'] },
  'Rapports': { director: 'report.session', admin: 'report.session' },
  'Notes, portail enseignant, portfolios, certificats, emploi du temps': { all: ['terms', 'terms.default', 'levels.withCurrent'] },
  'Enseignants': { director: 'teacherForm.levelSections', admin: 'teacherForm.levelSections', receptionist: 'teacherForm.levelSections' },
  'Tests de niveau': { all: ['placement.levels.noProspect', 'levelsForTest'] },
};

const record = { description: `Recordings of the base commit ${BASE_COMMIT} (plan EDL-r2, PR 2, « Recordings first »). Made by scripts/record-lists-baseline.mjs; compared by scripts/test-lists-client.mjs.`,
  base_commit: BASE_COMMIT, screens, pickers, defaults, helpers, receipts, report };
const json = `${JSON.stringify(record, null, 2)}\n`;
if (process.argv.includes('--check')) {
  assert.equal(json, readFileSync(FIXTURE, 'utf8'), 'the recordings equal scripts/fixtures/lists-baseline.json');
  console.log('PASS the base code reproduces scripts/fixtures/lists-baseline.json');
} else {
  writeFileSync(FIXTURE, json);
  console.log(`wrote ${FIXTURE.pathname} (${Object.keys(pickers).length} pickers, ${Object.keys(helpers).length} helpers)`);
}
