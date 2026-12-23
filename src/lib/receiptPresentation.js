import { centreParts } from './centreClock.mjs';
import { isRecordConflict } from './conflictErrors.mjs';
import { formatPhoneFr } from './phone.mjs';
import { FREE_LINE, programmeName, serviceLine } from './lists/centreLists.mjs';

export const SCHOOL_YEAR_START_MONTH = 9;
const schoolDateParts = centreParts();
const currentSchoolYearStart = schoolDateParts.year - (schoolDateParts.month < SCHOOL_YEAR_START_MONTH ? 1 : 0);
export const SCHOOL_YEAR_OPTIONS = [-1, 0, 1].map(offset => {
  const start = currentSchoolYearStart + offset;
  return `${start}/${start + 1}`;
});
export const DEFAULT_SCHOOL_YEAR = SCHOOL_YEAR_OPTIONS[1];
export const RECEIPT_PAPER_FORMAT = 'a5';

export function buildServiceDescription({ sessionType, schoolYear, serviceDetail }) {
  const session = String(sessionType || '').trim();
  const year = String(schoolYear || '').trim();
  if (!session || !year) return '';
  if (session === FREE_LINE) return ['Autre', String(serviceDetail || '').trim(), year].filter(Boolean).join(' · ');
  return [session, year].join(' · ');
}

// A receipt keeps the phone it was issued with (never rewritten). Since migration 139 a new
// receipt copies the learner's E.164 number; every receipt shows the French national form.
export function receiptPhone(receipt) {
  return receipt?.telephone ? formatPhoneFr(receipt.telephone) : '';
}

export function receiptSchoolYear(receipt) {
  return receipt?.school_year_snapshot || receipt?.school_year || '';
}

export function receiptServiceSummary(receipt, lists) {
  const parts = [programmeName(lists, receipt?.session_type) || 'Historique'];
  const year = receiptSchoolYear(receipt);
  if (year) parts.push(year);
  return parts.join(' · ');
}

// Any idempotency conflict (owner decision Q7) gets one receptionist-facing message.
export const PAYMENT_IDEMPOTENCY_CONFLICT_MESSAGE = "Ce paiement a peut-être déjà été enregistré. Ne le saisissez pas une deuxième fois : ouvrez la liste des reçus de l'élève et vérifiez d'abord.";

const PAYMENT_BUSY_SERVER_MESSAGE = 'Inscription ou paiement en cours. Actualisez les inscriptions puis réessayez.';
export const PAYMENT_BUSY_MESSAGE = 'Un paiement ou une inscription est en cours pour cet apprenant. Actualisez puis réessayez.';

export const PAYMENT_EMAIL_FROM_DOSSIER_MESSAGE = 'Corrigez l’e-mail depuis le dossier de l’apprenant, puis encaissez.';

export function paymentErrorMessage(error) {
  const message = String(error?.message || '');
  if (message.startsWith('Idempotency key conflict')) return PAYMENT_IDEMPOTENCY_CONFLICT_MESSAGE;
  // RPW-r2 item 3: the receipt never changes an e-mail for reception; the dossier does.
  if (message.startsWith('Contact identity cannot be changed')) return PAYMENT_EMAIL_FROM_DOSSIER_MESSAGE;
  // A record conflict (PT409, ADR-009) stored nothing: the known busy text is
  // already French; any other conflict gets the same busy guidance.
  if (isRecordConflict(error) && message !== PAYMENT_BUSY_SERVER_MESSAGE) return PAYMENT_BUSY_MESSAGE;
  return message || 'Impossible d’enregistrer le paiement.';
}

export function receiptServiceDescription(receipt, lists) {
  return serviceLine(lists, receipt?.service_description) || (receipt?.legacy || receipt?.is_legacy ? 'Reçu historique' : '');
}
