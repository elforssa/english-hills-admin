// What the help guide (« Aide », /helpdesk) says that depends on the centre: its module switches,
// its programmes and levels (the centre's lists), its receipt number prefix. Pure: every value
// comes from the arguments; nothing here names a programme, a level, an age band or a prefix.
// While a source is loading or cannot be read, the guide says the rule without examples.
// scripts/test-helpdesk-centre.mjs renders the guide with a second centre and with the seed.
import { MODULE_KEYS, isModuleOn } from '../../../lib/modules.mjs';
import { defaultProgramme, programme } from '../../../lib/lists/centreLists.mjs';

// The CEFR scale is shared by every centre's catalogue: the glossary lists only the centre's own level names.
const CEFR = /^[ABC][12]$/;
const NUMBER_WORDS = { 1: 'un', 2: 'deux', 3: 'trois', 4: 'quatre', 5: 'cinq', 6: 'six', 7: 'sept', 8: 'huit' };

/** « A », « A et B », « A, B et C ». */
export function frenchList(items) {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} et ${list.at(-1)}`;
}

export const numberWord = (n) => NUMBER_WORDS[n] || String(n);

/** « Child 1 … Child 6 » → « Child 1–6 »; other names stay, in the order given, once each. */
export function compressLevels(names) {
  const out = [];
  const runs = new Map();
  for (const name of [...new Set(names)]) {
    const m = /^(.*\S)\s+(\d+)$/.exec(name);
    if (!m) { out.push({ name }); continue; }
    const [, base, digits] = m;
    const n = Number(digits);
    const run = runs.get(base);
    if (run && n === run.last + 1) { run.last = n; continue; }
    const entry = { base, first: n, last: n };
    runs.set(base, entry);
    out.push(entry);
  }
  return out.map(e => (e.name ?? (e.first === e.last ? `${e.base} ${e.first}` : `${e.base} ${e.first}–${e.last}`)));
}

const activeLevels = p => (p?.levels || []).filter(l => l.active).map(l => l.level);

/**
 * @param {{ modules: object|null, lists: object, receipt: { status: string, prefix?: string|null } }} sources
 * modules: the effective switches (useAuth().modules); lists: useCentreLists(); receipt: the
 * receipt settings' state and number prefix.
 */
export function guideFacts({ modules, lists, receipt } = {}) {
  const on = Object.fromEntries(MODULE_KEYS.map(key => [key, isModuleOn(modules, key)]));
  const listsLoaded = lists?.status === 'loaded';
  const programmes = listsLoaded ? lists.programmes : [];
  // The centre's own in-person programmes: offered, not one of the application's system lines
  // (free, history, the two online lines).
  const own = programmes.filter(p => p.active && !p.system_line);
  const free = programmes.find(p => p.active && p.system_line === 'free');

  const defaultCode = listsLoaded ? defaultProgramme(lists) : '';
  const defaultLevels = activeLevels(programme(lists, defaultCode));
  const n = defaultLevels.length;

  const adultBands = (listsLoaded ? lists.ageBands : []).filter(b => b.active && !b.is_child);
  const topAge = Math.max(...adultBands.map(b => b.min_age ?? 0));
  const adultBand = adultBands.find(b => (b.min_age ?? 0) === topAge) || null;
  const childProgramme = own.some(p => p.audience === 'enfants');

  const prefix = receipt?.status === 'loaded' && typeof receipt.prefix === 'string' && receipt.prefix ? receipt.prefix : null;

  return Object.freeze({
    on: Object.freeze(on),
    listsStatus: lists?.status || 'loading',
    receiptStatus: receipt?.status || 'loading',
    // Null while the lists are not loaded: the guide then states the rule without names.
    datesRequired: listsLoaded ? own.filter(p => p.dates_required).map(p => p.label) : null,
    datesOptional: listsLoaded ? own.filter(p => !p.dates_required).map(p => p.label) : null,
    individual: listsLoaded ? own.filter(p => p.individual).map(p => p.label) : null,
    glossary: listsLoaded
      ? [...own, ...(free ? [free] : [])].filter(p => p.code !== p.label).map(p => ({ code: p.code, label: p.label }))
      : [],
    levelNames: listsLoaded
      ? compressLevels([...own, ...(free ? [free] : [])].flatMap(activeLevels).filter(l => !CEFR.test(l)))
      : [],
    groupNameLevel: n ? defaultLevels[Math.min(2, n - 1)] : null,
    levelChange: n >= 6 ? [defaultLevels[3], defaultLevels[5]] : n >= 2 ? [defaultLevels[0], defaultLevels[1]] : null,
    ageRule: adultBand && childProgramme ? adultBand.label : null,
    receiptPrefix: prefix,
  });
}

/** Before any source is read: every module closed, no list, no prefix. */
const loadingLists = Object.freeze({ status: 'loading' });
export const LOADING_FACTS = guideFacts({ modules: null, lists: loadingLists, receipt: { status: 'loading' } });

// ── Sentences ───────────────────────────────────────────────────────────────

/** Q8: when a group needs its course dates → [the bold part, the rest]. */
export function datesRuleParts(facts) {
  const { datesRequired: req, datesOptional: opt } = facts;
  if (!req) return ['obligatoires pour les programmes courts', ', facultatives pour les autres'];
  if (!req.length) return ['facultatives pour tous les programmes du centre', ''];
  return [`obligatoires pour ${frenchList(req)}`, opt.length ? `, facultatives pour ${frenchList(opt)}` : ''];
}

/** The short programmes in brackets, or nothing when none can be named. */
export function shortProgrammesBracket(facts) {
  return facts.datesRequired?.length ? ` (${frenchList(facts.datesRequired)})` : '';
}

/** « (Cours individuel) » after « un cours individuel » unless the name already says it. */
export function individualBracket(facts) {
  const names = (facts.individual || []).filter(name => name.trim().toLowerCase() !== 'cours individuel');
  return names.length ? ` (${frenchList(names)})` : '';
}

/** The name the group form proposes for an individual course: the programme's name, level, start date. */
export function individualGroupName(facts) {
  return `${facts.individual?.length === 1 ? facts.individual[0] : 'nom du programme'} · niveau · date de début`;
}

/** The centre has no individual programme (lists loaded): the guide leaves its rules out. */
export const noIndividual = facts => Array.isArray(facts.individual) && facts.individual.length === 0;

export function receiptNumberText(facts) {
  return facts.receiptPrefix ? `(de la forme ${facts.receiptPrefix}-2026-…)` : '(le préfixe du centre, l’année, puis un numéro)';
}

/** Section labels: with the CRM off the guide has one part, without a number. */
export const partLabel = facts => (facts.on.crm ? 'Partie 2 · Au quotidien' : 'Au quotidien');
export const sharedLabel = facts => (facts.on.crm ? 'Dans les deux parties' : 'En cas d’erreur');
export const homePage = facts => (facts.on.crm ? 'Opportunités' : 'Tableau de bord');
