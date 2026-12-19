// The receipt settings (migration 148, plan RTP-r1): the number prefix and the two lines under the
// logo. Read with get_receipt_settings(), changed with set_receipt_settings() (director only).
// Validation mirrors the database's checks so the card answers before it saves; the database
// stays the authority. No React here: the pages wrap fetchReceiptSettings() in useQuery.
import { IDENTITY_LOADING_MESSAGE, IDENTITY_UNAVAILABLE_MESSAGE, identityRefusal } from './centre/documents.mjs';
import { RECEIPT_LINE_MAX, pdfPrintable, receiptBranding } from './receiptTemplate.mjs';

export const RECEIPT_SETTINGS_QUERY_KEY = Object.freeze(['receipt-settings']);
export const PREFIX_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/;
export const PREFIX_LOCKED_MESSAGE = 'Le préfixe ne change plus après le premier reçu.';
// The card's format hint is built from the centre's own prefix; with no prefix yet it shows a
// neutral placeholder, never English Hills' prefix (review note 2 of PR 1).
export const PREFIX_PLACEHOLDER = 'PRÉFIXE';
export const prefixFormatHint = (prefix) => `${String(prefix ?? '').trim() || PREFIX_PLACEHOLDER}-AAAA-00001`;

/** The row of get_receipt_settings() → the settings object, or null. */
export function settingsFromRows(data) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object' || typeof row.number_prefix !== 'string') return null;
  return {
    number_prefix: row.number_prefix,
    header_line1: typeof row.header_line1 === 'string' ? row.header_line1 : '',
    header_line2: typeof row.header_line2 === 'string' ? row.header_line2 : '',
    prefix_locked: row.prefix_locked === true,
    updated_at: row.updated_at ?? null,
  };
}

/** For useQuery: reads the settings through the browser client; throws when they cannot be read. */
export async function fetchReceiptSettings(client) {
  const { data, error } = await client.rpc('get_receipt_settings');
  if (error) throw new Error(error.message || 'Receipt settings unavailable');
  const settings = settingsFromRows(data);
  if (!settings) throw new Error('Receipt settings unavailable');
  return settings;
}

/** The query options the pages and the card share (kept five minutes by the query client). */
export const receiptSettingsQuery = (client) => ({ queryKey: RECEIPT_SETTINGS_QUERY_KEY, queryFn: () => fetchReceiptSettings(client) });

/** Spaces and tabs at both ends removed, as set_receipt_settings() trims them. */
export const trimLine = (value) => String(value ?? '').replace(/^[ \t]+|[ \t]+$/g, '');

/** → the French error for one field, or null (same rules as the table and the command). */
export function settingsFieldError(key, value) {
  const v = trimLine(value);
  if (key === 'number_prefix') return PREFIX_PATTERN.test(v) ? null : '2 à 6 caractères : une majuscule, puis des majuscules ou des chiffres.';
  if (key === 'header_line1' || key === 'header_line2') {
    if (v.length > RECEIPT_LINE_MAX) return `${RECEIPT_LINE_MAX} caractères au plus.`;
    if (!pdfPrintable(v)) return 'Caractère que le PDF ne peut pas imprimer.';
    return null;
  }
  return 'Champ inconnu.';
}

/** The changed fields of a form against the loaded settings → { changes, errors }. */
export function settingsChanges(loaded, form) {
  const changes = {}; const errors = {};
  for (const key of ['number_prefix', 'header_line1', 'header_line2']) {
    if (key === 'number_prefix' && loaded?.prefix_locked) continue;
    const value = trimLine(form?.[key]);
    if (value === (loaded?.[key] ?? '')) continue;
    const error = settingsFieldError(key, value);
    if (error) errors[key] = error; else changes[key] = value;
  }
  return { changes, errors };
}

/** D10 = A: the identity's values that the PDF cannot print, for the card's warning. */
export function unprintableIdentityFields(identity) {
  const labels = { name: 'nom', short_name: 'nom court', tagline: 'slogan', city: 'ville' };
  return Object.keys(labels).filter(key => !pdfPrintable(identity?.[key] ?? '')).map(key => labels[key]);
}

/** The settings query's state: 'loading' | 'loaded' | 'unavailable'. */
export function settingsStatus(query) {
  if (query?.data && settingsFromRows(query.data)) return 'loaded';
  if (query?.isError || query?.error) return 'unavailable';
  return 'loading';
}

/**
 * → null when a receipt may be printed, else the French message (invariant 6): the identity's
 * refusal first, then the settings' (the same two messages as the other documents).
 */
export function receiptRefusal(identity, settingsQuery) {
  const identityMessage = identityRefusal(identity);
  if (identityMessage) return identityMessage;
  const status = settingsStatus(settingsQuery);
  if (status === 'loading') return IDENTITY_LOADING_MESSAGE;
  if (status === 'unavailable') return IDENTITY_UNAVAILABLE_MESSAGE;
  return null;
}

/** The branding for the PDF and the page, or null while either source is not loaded. */
export function brandingFrom(identity, settingsQuery) {
  return receiptRefusal(identity, settingsQuery) ? null : receiptBranding(identity, settingsQuery.data);
}
