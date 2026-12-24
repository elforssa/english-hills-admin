// The director's list cards (plan EDL-r2, PR 3, « The three cards »): pure helpers shared by
// « Catalogue », « Tranches d'âge » and « Termes ». No list value is written here: the cards read
// get_centre_lists() and get_centre_list_usage() (migration 149) and change the lists only through
// its director commands. Every refusal shows the server's French reason; the few database errors
// that carry no French text (a unique index, a link) get one here.
import { isRecordConflict } from '../../lib/conflictErrors.mjs';
import { actionErrorMessage } from '../../lib/crm/presentation.mjs';

export const AUDIENCES = [
  { value: 'enfants', label: 'Enfants' },
  { value: 'ados', label: 'Adolescents' },
  { value: 'adultes', label: 'Adultes' },
  { value: 'tous', label: 'Tous publics' },
];
export const audienceLabel = value => AUDIENCES.find(a => a.value === value)?.label || value || '—';

// What uses an item, from get_centre_list_usage() or a refusal's detail: kinds → French words.
const KINDS = {
  students: ['apprenant', 'apprenants'], groups: ['groupe', 'groupes'], enrollments: ['inscription', 'inscriptions'],
  prospects: ['prospect', 'prospects'], charges: ['montant dû', 'montants dus'], receipts: ['reçu', 'reçus'],
  form_mappings: ['formulaire Meta', 'formulaires Meta'], prices: ['prix', 'prix'], assessments: ['note', 'notes'],
  placement_tests: ['test de niveau', 'tests de niveau'], portfolios: ['portfolio', 'portfolios'],
  certificates: ['certificat', 'certificats'], teachers: ['enseignant', 'enseignants'],
};
const ORDER = Object.keys(KINDS);

/** { students: 3, groups: 1 } → « 3 apprenants, 1 groupe »; '' when nothing uses the item. */
export function usageText(usage) {
  if (!usage || typeof usage !== 'object') return '';
  return Object.entries(usage)
    .filter(([, n]) => Number(n) > 0)
    .sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99))
    .map(([kind, n]) => `${n} ${(KINDS[kind] || [kind, kind])[Number(n) === 1 ? 0 : 1]}`)
    .join(', ');
}
export const isUsed = usage => usageText(usage) !== '';

// « none » means « no programme » in the marketing report's filter (crm_get_marketing_cohort), so a
// programme is never named or coded so. The database does not refuse it (that would need a
// migration): the card does.
const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
export const RESERVED_PROGRAMME_NAME = '« none » est réservé : il désigne « sans programme » dans les rapports. Choisissez un autre nom.';
export function programmeNameRefusal(name) {
  return fold(name) === 'none' ? RESERVED_PROGRAMME_NAME : null;
}

export const CONCURRENT_CHOICE_MESSAGE = 'Un autre directeur vient de faire ce choix en même temps : les listes ont été relues. Vérifiez puis réessayez.';
export const JUST_USED_MESSAGE = 'Cet élément vient d’être utilisé : il ne se supprime plus. Retirez-le à la place ; les listes ont été relues.';
export const STALE_LIST_MESSAGE = 'Cet élément a été modifié entre-temps : les listes ont été relues. Vérifiez puis réessayez.';

/** Does this refusal mean the lists on screen are out of date (re-read them)? */
export const needsReread = error => isRecordConflict(error) || error?.code === '23505' || error?.code === '23503';

/** The French sentence a card shows for a refused change. */
export function listErrorMessage(error) {
  if (error instanceof Error && !error.code) return error.message; // the card's own checks
  if (error?.hint === 'catalogue.in_use') {
    let counts = '';
    try { counts = usageText(JSON.parse(error.details ?? error.detail ?? '{}')); } catch { counts = ''; }
    return counts ? `${error.message} (${counts})` : error.message;
  }
  // The default programme and the term « en cours » are each unique by an index: when two
  // directors choose at the same moment, the second one meets that index (23505), not a sentence.
  if (error?.code === '23505') return CONCURRENT_CHOICE_MESSAGE;
  // A link refused a delete: the item was first used while it was being deleted.
  if (error?.code === '23503') return JUST_USED_MESSAGE;
  if (isRecordConflict(error)) return error?.message && /rechargez/.test(error.message) ? `${error.message.replace(/ ?; rechargez\.?$/, '')} : les listes ont été relues. Vérifiez puis réessayez.` : STALE_LIST_MESSAGE;
  if (error?.code === '42501') return 'Réservé au directeur.';
  if (typeof error?.hint === 'string' && error.hint.startsWith('catalogue.') && error.message) return error.message;
  return actionErrorMessage(error);
}

/** Moving item `index` of `items` one step up (-1) or down (+1): the sort_order changes to send,
 *  as [item, newSortOrder] pairs (two when the orders differ, one when they are equal). */
export function moveChanges(items, index, direction) {
  const other = items[index + direction];
  const item = items[index];
  if (!item || !other) return [];
  if (item.sort_order !== other.sort_order) return [[item, other.sort_order], [other, item.sort_order]];
  return [[item, Math.max(0, other.sort_order + direction)]];
}
