// CSV import without duplicates (plan NRC-r2, REL-4). Each parsed row gets a
// deterministic learner id from the exact file text and its CSV line, so choosing
// the same file again (even after a reload mid-import) re-sends the same ids and
// rows that already went in are replays. Any edit to the file changes every id.
// Pure: the import page holds the state, the node tests exercise these rules.
import { STUDENT_MESSAGES, categoryFits } from './academic/learnerRules.mjs';
import { ageBandLabel, defaultProgramme } from './lists/centreLists.mjs';
import { DOSSIER_LABELS } from './ui/presentation.mjs';
export const IMPORT_NAMESPACE = 'english-hills/student-import/v1';
export const IDENTICAL_FILE_WARNING = 'Seul un fichier identique est reconnu : si le fichier est modifié, même d’un caractère, les lignes déjà importées seront créées une seconde fois.';
export const IMPORT_FINISHED = 'Import terminé';

const encoder = new TextEncoder();
const sha256 = async text => new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(text)));
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

export async function fileDigest(text) {
  return hex(await sha256(text));
}

// UUID in the version-5 layout over SHA-256(namespace, file digest, line).
export async function importRowId(digest, line) {
  const bytes = (await sha256(`${IMPORT_NAMESPACE}\n${digest}\n${line}`)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = hex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// The CSV line of a parsed data row (line 1 is the header), as the preview shows it.
export const csvLine = row => row.idx + 2;

export async function rowIdentities(text, rows) {
  const digest = await fileDigest(text);
  return Object.fromEntries(await Promise.all(rows.map(async row => [csvLine(row), await importRowId(digest, csvLine(row))])));
}

// Per-row status: absent = pending, { state: 'imported' } or { state: 'failed', reason }.
export function rowsToSend(rows, statuses) {
  return rows.filter(row => row.ok && statuses[csvLine(row)]?.state !== 'imported');
}

export function importFinished(rows, statuses) {
  const valid = rows.filter(row => row.ok);
  return valid.length > 0 && valid.every(row => statuses[csvLine(row)]?.state === 'imported');
}

export function failedLines(statuses) {
  return Object.entries(statuses).filter(([, s]) => s.state === 'failed').map(([line, s]) => ({ line: Number(line), reason: s.reason }))
    .sort((a, b) => a.line - b.line);
}

// Safe, fixed reasons only: never raw database text.
export function importFailureReason(error) {
  // RWR-r5 C2 (141): the learner-file rules name their refusal (category, birth date).
  if (STUDENT_MESSAGES[error?.hint]) return STUDENT_MESSAGES[error.hint];
  if (error?.code === '42501') return 'Accès refusé';
  if (error?.code === '23505') return 'Doublon refusé par la base';
  if (typeof error?.code === 'string' && /^(22|23)[0-9A-Z]{3}$/.test(error.code)) return 'Données refusées par la base';
  return 'Envoi non confirmé : réessayez';
}

// RWR-r5 §6.4 (141): a row whose age category does not fit its programme (the column
// default, the centre's default programme, when the file names none) is a row error before
// anything is sent; the database refuses it anyway (student.category_level).
export function categoryProblem(data, lists) {
  return data.age_category && !categoryFits(data.age_category, data.session_type || defaultProgramme(lists), lists)
    ? `age_category: ${STUDENT_MESSAGES['student.category_level']}` : null;
}

// Outcome of createStudentOnce for one row.
export function rowStatus(outcome) {
  if (outcome.status === 'deleted') return { state: 'failed', reason: 'Créé puis supprimé : demandez à l’administration de le restaurer' };
  return { state: 'imported', replayed: outcome.status !== 'created' };
}

// Plan EDL-r2: a programme or an age band in the file is its stored value or its name on screen
// (case and accents ignored); the row keeps the stored value. Any other value is kept as written
// and refused by the row check.
const fold = value => String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function importListValue(lists, field, value) {
  const text = String(value ?? '').trim();
  if (!text) return text;
  const choices = field === 'session_type' ? (lists?.programmes || []).filter(p => p.system_line !== 'history').map(p => [p.code, p.label])
    : field === 'age_category' ? (lists?.ageBands || []).map(b => [b.code, b.label]) : null;
  if (!choices) return text;
  const exact = choices.find(([code]) => code === text);
  if (exact) return exact[0];
  const named = choices.find(([code, label]) => fold(code) === fold(text) || fold(label) === fold(text));
  return named ? named[0] : text;
}

// The example file, built from the centre's lists: a learner of the default programme (its tenth
// level, or its last, and the first band that fits it apart from the « enfant » ones), then an adult
// learner of the first adult programme (its second level, the first band that fits it).
// A band fits when it fits the programme (categoryFits) and the chosen level's ages when the centre
// gave them (the database rule student.category_level), so no example row is refused. With no such
// band apart from the « enfant » ones, the first learner takes an « enfant » band that fits.
export function importSampleCsv(lists) {
  const programmes = (lists?.programmes || []).filter(p => p.active && p.system_line == null);
  const listed = defaultProgramme(lists);
  const def = programmes.some(p => p.code === listed) ? listed : '';
  const adult = programmes.find(p => p.audience === 'adultes' && p.code !== def)?.code || def;
  const offered = code => (programmes.find(p => p.code === code)?.levels || []).filter(l => l.active);
  const fitsLevel = (b, level) => !level || ((b.min_age ?? 0) <= (level.max_age ?? 120) && (level.min_age ?? 0) <= (b.max_age ?? 120));
  const band = (code, level, childToo) => {
    const fitting = (lists?.ageBands || []).filter(b => b.active && categoryFits(b.code, code, lists) && fitsLevel(b, level));
    return (fitting.find(b => childToo || !b.is_child) || fitting[0])?.code || '';
  };
  const first = offered(def), second = offered(adult);
  const firstLevel = first[Math.min(9, first.length - 1)], secondLevel = second[Math.min(1, second.length - 1)];
  return 'full_name,email,parent_email,telephone,session_type,niveau_cefr,age_category,status\n'
    + `Amal El Idrissi,amal@example.com,parent@example.com,+212612345670,${def},${firstLevel?.level || ''},${band(def, firstLevel, false)},Enrolled\n`
    + `Yassine Bennani,,parent2@example.com,+212612345671,${adult},${secondLevel?.level || ''},${band(adult, secondLevel, true)},Trial\n`;
}

// Walk-through finding 18 (2026-12-28): the screen names the columns and the statuses in French.
// The file headers already accepted stay accepted (the page's header map); these are the names shown.
export const IMPORT_COLUMNS = Object.freeze([
  { field: 'full_name', label: 'Nom complet', headers: ['full_name', 'Nom'], required: true },
  { field: 'email', label: 'Email apprenant', headers: ['email'] },
  { field: 'parent_email', label: 'Email parent', headers: ['parent_email', 'Email parent'] },
  { field: 'telephone', label: 'Téléphone', headers: ['telephone', 'Téléphone'] },
  { field: 'date_naissance', label: 'Date de naissance (AAAA-MM-JJ)', headers: ['date_naissance', 'Date de naissance'] },
  { field: 'session_type', label: 'Programme', headers: ['session_type', 'Programme'] },
  { field: 'niveau_cefr', label: 'Niveau (selon le programme)', headers: ['niveau_cefr', 'Niveau'] },
  { field: 'age_category', label: 'Catégorie d’âge', headers: ['age_category', 'Catégorie d’âge'] },
  { field: 'status', label: 'Statut', headers: ['status', 'Statut'] },
  { field: 'notes', label: 'Notes', headers: ['notes'] },
]);

// Accepted header spellings (keys normalised: lowercase, no accents, letters and digits only), so a
// spreadsheet works without renaming its columns. The French names shown on screen are accepted too.
export const IMPORT_HEADER_MAP = Object.freeze({
  nom: 'full_name', name: 'full_name', fullname: 'full_name', nomprenom: 'full_name', nomcomplet: 'full_name',
  email: 'email', emailapprenant: 'email',
  parentemail: 'parent_email', emailparent: 'parent_email',
  telephone: 'telephone', phone: 'telephone', tel: 'telephone',
  datenaissance: 'date_naissance', birthdate: 'date_naissance', datedenaissance: 'date_naissance',
  niveau: 'niveau_cefr', level: 'niveau_cefr', cefr: 'niveau_cefr',
  niveaucefr: 'niveau_cefr', // the template's own header (« niveau_cefr »)
  categorie: 'age_category', category: 'age_category', agecategorie: 'age_category',
  agecategory: 'age_category', // the template's own header (« age_category »)
  categoriedage: 'age_category',
  session: 'session_type', sessiontype: 'session_type', programme: 'session_type',
  statut: 'status', status: 'status',
  notes: 'notes',
});

export function normaliseImportHeader(header) {
  return String(header ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}

/** The learner field a file header names, or undefined (the column is ignored and listed). */
export function importHeaderField(header) {
  return IMPORT_HEADER_MAP[normaliseImportHeader(header)];
}

// A status in the file is its stored value or its French name (case and accents ignored), as the
// programme and age band columns already are; any other value is kept as written and refused by the
// row check. `statuses` is the page's list of accepted stored values. Which status a learner really
// gets is unchanged (importedStudentStatus decides it after this).
export function importStatusValue(value, statuses) {
  const text = String(value ?? '').trim();
  if (!text) return text;
  const named = (statuses || []).find((code) => fold(code) === fold(text) || fold(DOSSIER_LABELS[code]) === fold(text));
  return named || text;
}

// An age band on the accepted-values line: its name, with the code the file may also use when the
// code differs from the name (« Petits (4-10) » once, never « Petits (4-10) (Petits (4-10)) »).
export function importBandText(code, lists) {
  const label = ageBandLabel(lists, code);
  return !label || fold(label) === fold(code) ? String(code) : `${code} (${label})`;
}
