// A learner just added from « Ajouter un apprenant » (walk-through finding 20, 2026-12-28).
// The management path still returns to the list, which opens on « Dossiers actifs », where a
// learner without an enrolment is not shown. The form leaves a one-time note in this tab's
// session storage; the list reads it once and says where the learner is, with a link to the
// file. Nothing goes in the address. Display only; pure apart from the storage it is given.

export const CREATED_LEARNER_KEY = 'hills.created-learner';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_AGE_MS = 10 * 60 * 1000;

/** Stores { id, name, placed } for the list; a storage failure only loses the notice. */
export function rememberCreatedLearner(storage, { id, name, placed }, now = Date.now()) {
  if (!storage || !UUID.test(String(id || ''))) return;
  try {
    storage.setItem(CREATED_LEARNER_KEY, JSON.stringify({ id, name: String(name || '').slice(0, 200), placed: Boolean(placed), at: now }));
  } catch { /* the notice is optional */ }
}

/** Reads and removes the note: a well-formed, recent one, else null. */
export function takeCreatedLearner(storage, now = Date.now()) {
  if (!storage) return null;
  let raw = null;
  try {
    raw = storage.getItem(CREATED_LEARNER_KEY);
    storage.removeItem(CREATED_LEARNER_KEY);
  } catch { return null; }
  try {
    const note = JSON.parse(raw);
    if (!note || !UUID.test(String(note.id || '')) || typeof note.at !== 'number' || now - note.at > MAX_AGE_MS || note.at > now + 60_000) return null;
    return { id: note.id, name: typeof note.name === 'string' && note.name.trim() ? note.name.trim() : 'L’apprenant', placed: note.placed === true };
  } catch { return null; }
}

/** The list's sentence (the learner's name is shown as text by the page, never as markup). */
export function createdLearnerText(note) {
  if (!note) return '';
  return note.placed
    ? 'a été créé et affecté à son groupe : il figure dans « Dossiers actifs ».'
    : 'a été créé sans inscription : il n’apparaît pas dans « Dossiers actifs » tant qu’aucune inscription n’est confirmée. Retrouvez-le avec le statut « Sans inscription » ou ouvrez sa fiche.';
}
