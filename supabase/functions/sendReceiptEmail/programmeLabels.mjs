// The e-mail reads a receipt's stored programme code with the programme's name in the centre's
// list (plan EDL-r2): index.ts reads public.get_centre_lists() with the service key at each send
// and passes its answer here. No name is written in this file; only the system lines' own names
// (D8) stand in when a code is not in the answer, as the application does
// (src/lib/lists/centreLists.mjs).
const SYSTEM_LINE_NAMES = { Other: 'Autre programme', Legacy: 'Ancien solde', Online: 'Cours en ligne', 'Online One-to-One': 'Cours individuel en ligne' };

/** get_centre_lists()'s answer → { code: name }; throws when the answer carries no programme list. */
export function programmeLabelsFrom(answer) {
  if (!answer || typeof answer !== 'object' || !Array.isArray(answer.programmes)) throw new Error('Centre lists read returned no programme list');
  const labels = {};
  for (const p of answer.programmes) if (p && typeof p.code === 'string') labels[p.code] = typeof p.label === 'string' && p.label ? p.label : p.code;
  return labels;
}

/** The two readers receiptEmail() takes, bound to the centre's names. */
export function programmeReaders(labels) {
  const known = (code) => Object.prototype.hasOwnProperty.call(labels, code) ? labels[code] : SYSTEM_LINE_NAMES[code];
  const programmeName = (code) => known(code) || code || '';
  // A stored « Programme · 2026/2027 » service line, read with the programme's name.
  const serviceLine = (text) => {
    const value = String(text || '');
    const [head, ...rest] = value.split(' · ');
    return known(head) ? [known(head), ...rest].join(' · ') : value;
  };
  return { programmeName, serviceLine };
}
