// The centre's lists (plan EDL-r2, ADR-024): programmes with their levels and properties, age
// bands and terms, as public.get_centre_lists() returns them (migration 149). Pure helpers: each
// takes the lists as its first argument and holds no programme, level, band or term value of
// its own. The only values written here are the application's own lines (D8): the free line,
// the history line, the two online programmes, and the history level.
//
// A lists object: { status: 'loading' | 'loaded' | 'unavailable', programmes, historyLevels,
// ageBands, terms }. While loading or unavailable every list is empty: pickers offer nothing
// and the forms refuse to save (listsRefusal()).

export const FREE_LINE = 'Other';
export const HISTORY_LINE = 'Legacy';
export const ONLINE_LINES = ['Online', 'Online One-to-One'];
export const HISTORY_LEVEL = 'CECRL';
// The system lines' names when the lists are not at hand (the two online pages, which are not
// edited, import programmeName() with one argument).
export const SYSTEM_LINE_NAMES = { Other: 'Autre programme', Legacy: 'Ancien solde', Online: 'Cours en ligne', 'Online One-to-One': 'Cours individuel en ligne' };

export const LISTS_LOADING_MESSAGE = 'Listes du centre en cours de chargement. Patientez un instant.';
export const LISTS_UNAVAILABLE_MESSAGE = 'Listes du centre indisponibles : rien n’a été enregistré. Rechargez la page puis réessayez.';

const EMPTY = { programmes: [], historyLevels: [], ageBands: [], terms: [] };
export const LOADING_LISTS = Object.freeze({ status: 'loading', ...EMPTY });
export const UNAVAILABLE_LISTS = Object.freeze({ status: 'unavailable', ...EMPTY });

const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

/** get_centre_lists()'s answer (or the test fixture, whose levels are plain names) → a lists object. */
export function listsFromAnswer(answer, status = 'loaded') {
  if (!answer || !Array.isArray(answer.programmes)) return UNAVAILABLE_LISTS;
  const programmes = answer.programmes.map(p => ({
    code: p.code, label: p.label ?? p.label_fr ?? p.code, audience: p.audience ?? 'tous', crm_selectable: p.crm_selectable === true,
    enrollable: p.enrollable !== false, active: p.active !== false, sort_order: p.sort_order ?? 0, dates_required: p.dates_required === true,
    individual: p.individual === true, is_default: p.is_default === true, system_line: p.system_line ?? null, version: p.version ?? null,
    levels: (p.levels || []).map((l, i) => (typeof l === 'string'
      ? { level: l, active: true, sort_order: (i + 1) * 10 }
      : { level: l.level, active: l.active !== false, sort_order: l.sort_order ?? (i + 1) * 10, min_age: l.min_age ?? null, max_age: l.max_age ?? null }))
      .sort(bySort),
  })).sort(bySort);
  return Object.freeze({
    status,
    programmes,
    historyLevels: [...(answer.history_levels || [])],
    ageBands: (answer.age_bands || []).map(b => ({ code: b.code, label: b.label ?? b.label_fr ?? b.code, min_age: b.min_age, max_age: b.max_age,
      is_child: b.is_child === true, active: b.active !== false, sort_order: b.sort_order ?? 0 })).sort(bySort),
    terms: (answer.terms || []).map(t => ({ name: t.name, active: t.active !== false, is_current: t.is_current === true, sort_order: t.sort_order ?? 0 })).sort(bySort),
  });
}

export const listsLoaded = lists => lists?.status === 'loaded';
/** → null when a form may save, else the French reason (loading or unreadable lists). */
export function listsRefusal(lists) {
  if (listsLoaded(lists)) return null;
  return lists?.status === 'unavailable' ? LISTS_UNAVAILABLE_MESSAGE : LISTS_LOADING_MESSAGE;
}

// ── Programmes ──────────────────────────────────────────────────────────────
export const isOnlineLine = code => ONLINE_LINES.includes(code);
export const programme = (lists, code) => (lists?.programmes || []).find(p => p.code === code) || null;
const offered = p => p.active && p.system_line !== 'history';

/** The name on screen of a stored programme code; the system lines' own name when the lists are not
 *  at hand; any other value as stored. */
export function programmeName(lists, code) {
  return programme(lists, code)?.label || SYSTEM_LINE_NAMES[code] || code || '';
}
/** The name of a programme of the catalogue (the history line excluded), else undefined: the CRM's
 *  and the receipts list's former label map, whose callers keep their own fallback. */
export const catalogueName = (lists, code) => { const p = programme(lists, code); return p && p.system_line !== 'history' ? p.label : undefined; };
export const programmeKnown = (lists, code) => Boolean(programme(lists, code) || SYSTEM_LINE_NAMES[code]);

/** A stored « Programme · 2026/2027 » service line read with the programme's current name. */
export function serviceLine(lists, text) {
  const value = String(text || '');
  const [head, ...rest] = value.split(' · ');
  return programmeKnown(lists, head) ? [programmeName(lists, head), ...rest].join(' · ') : value;
}

const keepCurrent = (codes, current) => (current && !codes.includes(current) ? [current, ...codes] : codes);

/** The programmes a staff picker offers: every offered programme in the list's order, the online
 *  lines last; a current value no longer offered stays shown so an edit never drops it. */
export function sessionTypes(lists, current = '') {
  const list = (lists?.programmes || []).filter(offered);
  const codes = [...list.filter(p => !isOnlineLine(p.code)), ...list.filter(p => isOnlineLine(p.code))].map(p => p.code);
  return keepCurrent(codes, current);
}
export const sessionOptions = (lists, current = '') => sessionTypes(lists, current).map(code => ({ value: code, label: programmeName(lists, code) }));
/** Programmes an enrollment may name (the free line never becomes an enrollment). */
export const enrollableTypes = (lists, current = '') => keepCurrent(sessionTypes(lists).filter(code => programme(lists, code)?.enrollable), current);
/** The CRM's programmes (marketing filter): every programme except the history and online lines, retired ones included. */
export const crmProgrammes = lists => (lists?.programmes || []).filter(p => p.system_line !== 'history' && !isOnlineLine(p.code)).map(p => p.code);
/** A Meta form mapping's programmes: the offered CRM programmes. */
export const intakeSessionTypes = (lists, current = '') => keepCurrent((lists?.programmes || []).filter(p => offered(p) && !isOnlineLine(p.code)).map(p => p.code), current);
/** The programmes proposed to prospects while get_catalogue() has not answered: the lists' own choice. */
export const prospectDefaults = lists => (lists?.programmes || []).filter(p => offered(p) && p.crm_selectable).map(p => p.code);

/** The default programme (a file or a group with none chosen); '' when the lists are not loaded. */
export const defaultProgramme = lists => (lists?.programmes || []).find(p => p.is_default)?.code || '';
export const courseDatesRequired = (lists, code) => programme(lists, code)?.dates_required === true;
export const isIndividualProgramme = (lists, code) => programme(lists, code)?.individual === true;
export const programmeAudience = (lists, code) => programme(lists, code)?.audience || null;
export const programmesWithDates = lists => (lists?.programmes || []).filter(p => p.dates_required).map(p => p.code);

// ── Levels ──────────────────────────────────────────────────────────────────
const offeredLevels = p => p.levels.filter(l => l.active).map(l => l.level);
/** The levels a picker offers for a programme: its offered levels in order; for an empty or unknown
 *  programme or the history line (which has none), those of the free line; a current value outside
 *  them stays shown. */
export function levelsFor(lists, code, current = '') {
  const found = programme(lists, code);
  const p = found && found.system_line !== 'history' ? found : programme(lists, FREE_LINE);
  return keepCurrent(p ? offeredLevels(p) : [], current);
}
/** Every offered level once, in the programmes' order (filters, a level test without a programme). */
export function allLevels(lists) {
  return [...new Set((lists?.programmes || []).filter(offered).flatMap(offeredLevels))];
}
/** The « Tous les niveaux » filter (groups and learners lists, no programme chosen): the levels of the
 *  centre's own programmes, the free line excluded, in the programmes' order. The free line carries a level
 *  list of its own (English Hills' A1–C2 are also those of its real programmes), so its levels stay
 *  filterable by choosing « Autre programme » in the session filter. When the free line is the only
 *  programme with levels, its levels are offered. */
export function filterLevels(lists) {
  const own = [...new Set((lists?.programmes || []).filter(p => offered(p) && p.system_line !== 'free').flatMap(offeredLevels))];
  const free = programme(lists, FREE_LINE);
  return own.length ? own : (free && offered(free) ? offeredLevels(free) : []);
}
/** The receipt form's « Niveau (facultatif) »: no list before a session is chosen (only a current value
 *  stays shown), then the session's levels exactly as levelsFor(). */
export const receiptLevels = (lists, session, current = '') => (session ? levelsFor(lists, session, current) : keepCurrent([], current));
/** A teacher's saved levels that no section offers (a retired level, another programme's old level): shown
 *  apart so they stay visible and can be removed, never dropped on save. */
export function savedLevelsOutsideSections(lists, saved = []) {
  const shown = new Set(teacherLevelSections(lists).flatMap(([, levels]) => levels));
  return [...new Set((saved || []).filter(level => level && !shown.has(level)))];
}
/** A teacher's allowed levels, in sections: a programme whose levels are its own is a section named by its
 *  readable name (programmeName); programmes sharing the same levels are one section, « Autres programmes ». */
export function teacherLevelSections(lists) {
  const groups = [];
  for (const p of (lists?.programmes || []).filter(offered)) {
    const levels = offeredLevels(p);
    if (!levels.length) continue;
    const key = levels.join('\u0000');
    const same = groups.find(g => g.key === key);
    if (same) same.codes.push(p.code); else groups.push({ key, codes: [p.code], levels });
  }
  return groups.map(g => [g.codes.length === 1 ? programmeName(lists, g.codes[0]) : 'Autres programmes', g.levels]);
}

/** True when no other offered programme has the same levels (the teacher form's own sections). */
export function hasOwnLevels(lists, code) {
  const p = programme(lists, code);
  if (!p || !offeredLevels(p).length) return false;
  const key = offeredLevels(p).join('\u0000');
  return !(lists?.programmes || []).some(o => o.code !== code && offered(o) && offeredLevels(o).join('\u0000') === key);
}
/** The group category a new programme choice proposes (plan GCI-r1): « Particulier » for an individual
 *  course; for an adult programme with its own levels, the first offered band that is not « enfant » and
 *  starts at 18 or more (stored by its code); else null (the category is left as it is). */
export function proposedGroupCategory(lists, code) {
  if (isIndividualProgramme(lists, code)) return 'Particulier';
  if (programmeAudience(lists, code) === 'adultes' && hasOwnLevels(lists, code)) {
    return (lists?.ageBands || []).find(b => b.active && !b.is_child && b.min_age >= 18)?.code || null;
  }
  return null;
}

// ── Group category (plan GCI-r1, migration 152) ─────────────────────────────
// groups.categorie holds no value, one of the six historic words, or the code of one of the centre's age
// bands (the database checks it). The picker offers the offered bands, shown by name and stored by code,
// then the three kinds of course; the three age words (Enfants, Ados, Adultes) are no longer offered and
// stay shown on the groups that carry them.
export const GROUP_COURSE_KINDS = Object.freeze(['Business', 'Particulier', 'Préparation aux examens']);
export const HISTORIC_GROUP_CATEGORIES = Object.freeze(['Enfants', 'Ados', 'Adultes', ...GROUP_COURSE_KINDS]);
/** The name on screen of a stored category: a band's name for a band's code, any other value as stored. */
export const groupCategoryLabel = (lists, value) => ageBand(lists, value)?.label || value || '';
/** The picker's options [{ value, label }]: the offered bands in their order, then the three kinds of
 *  course (a word that is also a band's code is listed once, as the band); a current value no longer
 *  offered (an old word, a retired band) stays shown first, so an edit never drops it. */
export function groupCategoryOptions(lists, current = '') {
  const bands = (lists?.ageBands || []).filter(b => b.active).map(b => ({ value: b.code, label: b.label }));
  const codes = new Set(bands.map(b => b.value));
  const options = [...bands, ...GROUP_COURSE_KINDS.filter(k => !codes.has(k)).map(k => ({ value: k, label: k }))];
  return current && !options.some(o => o.value === current) ? [{ value: current, label: groupCategoryLabel(lists, current) }, ...options] : options;
}
/** A new group's category: the first line of the picker. */
export const defaultGroupCategory = lists => groupCategoryOptions(lists)[0]?.value || '';
/** A new group's category: a value already chosen is kept; otherwise none while the lists are not loaded,
 *  then the first line of the loaded picker (GCI-r1, review finding 1). */
export const newGroupCategory = (lists, current = '') => current || (listsLoaded(lists) ? defaultGroupCategory(lists) : '');
/** A new group form opened before the lists arrived, once they are read (plans EDL-r2, GCI-r1): the default
 *  programme, its first level, the current term and the category, keeping a term or category already chosen.
 *  An existing group, a form already on a programme, or lists not loaded: the form as it is. */
export function newGroupOnListsRead(form, lists) {
  if (form.id || form.session_type || !listsLoaded(lists)) return form;
  const code = defaultProgramme(lists);
  return { ...form, session_type: code, niveau: levelsFor(lists, code)[0] || '', terme: form.terme || currentTerm(lists), categorie: newGroupCategory(lists, form.categorie) };
}

// ── Age bands ───────────────────────────────────────────────────────────────
export const ageBand = (lists, code) => (lists?.ageBands || []).find(b => b.code === code) || null;
/** The bands a picker offers, in order; a current value no longer offered stays shown. */
export const ageBandCodes = (lists, current = '') => keepCurrent((lists?.ageBands || []).filter(b => b.active).map(b => b.code), current);
export const ageBandLabel = (lists, code) => ageBand(lists, code)?.label || code || '—';
export const ageBandAges = (lists, code) => { const b = ageBand(lists, code); return b ? [b.min_age, b.max_age] : null; };
/** The « enfant » bands: no account of their own, the dismissal list, the parent notice. */
export const childBands = lists => (lists?.ageBands || []).filter(b => b.is_child).map(b => b.code);
export const isChildBand = (lists, code) => Boolean(code) && childBands(lists).includes(code);

// ── Terms ───────────────────────────────────────────────────────────────────
export const termNames = (lists, current = '') => keepCurrent((lists?.terms || []).filter(t => t.active).map(t => t.name), current);
export const currentTerm = lists => (lists?.terms || []).find(t => t.is_current)?.name || '';
