// Module on/off switches (plan MSW-r2, ADR-020): the one list of optional modules.
// The keys equal the seeds of migrations 146 and 151 (scripts/test-module-parity.mjs). The core
// (« Essentiel ») has no switch. A switch only ever removes reach: every check here runs
// after the role rules and can only close.
//
// Effective state of a module = available AND enabled. A missing row, an unknown key or an
// unread list means off (fail closed); the callers turn an unread list into the
// « Connexion impossible » page rather than guessing.

export const MODULES = Object.freeze([
  { key: 'crm', label: 'Prospects (CRM)',
    description: 'Opportunités, Tâches, analyse marketing, Meta et le formulaire du site. Les horaires du centre, le catalogue, les tests de niveau et la recherche restent.',
    routes: ['/crm'], roles: [] },
  { key: 'dismissal', label: 'Sortie des jeunes',
    description: 'La page de sortie, les adultes autorisés au retrait dans la fiche et l’onglet sortie du portail parent.',
    routes: ['/dismissal'], roles: [] },
  { key: 'teacher_portal', label: 'Comptes enseignants',
    description: 'Les enseignants ne se connectent plus ; leurs invitations sont refusées. La fiche et l’annuaire des enseignants restent.',
    routes: ['/teacher-portal'], roles: ['teacher'] },
  { key: 'family_portal', label: 'Comptes familles',
    description: 'Les parents et les élèves ne se connectent plus ; leurs invitations sont refusées.',
    routes: ['/parent-portal', '/student-portal'], roles: ['parent', 'student'] },
  { key: 'messages', label: 'Messages et annonces',
    description: 'Les pages Messages et Notifications et les onglets correspondants des portails. Le journal d’activité et les reçus par e-mail restent.',
    routes: ['/communications', '/notifications'], roles: [] },
  { key: 'assessments', label: 'Notes et bulletins',
    description: 'La page des notes, la section notes de la fiche et les onglets notes des portails.',
    routes: ['/assessments'], roles: [] },
  { key: 'certificates', label: 'Certificats',
    description: 'La page des certificats et l’e-mail de certificat.',
    routes: ['/certificates'], roles: [] },
  { key: 'portfolios', label: 'Portfolios',
    description: 'La page des portfolios, les onglets portfolio des portails et l’envoi de fichiers portfolio.',
    routes: ['/portfolios'], roles: [] },
  // Plan CRF-r2 (migration 151, item 4 D15 = A): closes the menu entries and the pages only; no online
  // file changes. Last in the list, so a path it shares (/teacher-portal/online) keeps its first owner.
  { key: 'online', label: 'Cours en ligne',
    description: 'La page Cours en ligne, les cours en ligne des espaces enseignant, parent et élève, et la salle de cours. Les cours, les séances et leurs données sont conservés.',
    routes: ['/online', '/teacher-portal/online', '/parent-portal/online', '/student-portal/online'], roles: [] },
]);

export const MODULE_KEYS = Object.freeze(MODULES.map((m) => m.key));
const byKey = new Map(MODULES.map((m) => [m.key, m]));

/** Rows of get_module_switches → frozen { key: boolean } over the registry. Unknown rows are ignored. */
export function effectiveModules(rows) {
  const out = Object.fromEntries(MODULE_KEYS.map((k) => [k, false]));
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && byKey.has(row.module_key)) out[row.module_key] = row.available === true && row.enabled === true;
    }
  }
  return Object.freeze(out);
}

export const ALL_ON = Object.freeze(Object.fromEntries(MODULE_KEYS.map((k) => [k, true])));

/** True only for a registered key whose effective state is on. */
export function isModuleOn(modules, key) {
  return Boolean(modules) && byKey.has(key) && modules[key] === true;
}

function owns(prefix, path) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Every module that owns a path, in registry order ([] for the core). Malformed paths belong to no module. */
export function modulesForPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return [];
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return MODULES.filter((m) => m.routes.some((r) => owns(r, p))).map((m) => m.key);
}

/** The first module that owns a path, or null (core). */
export function moduleForPath(path) {
  return modulesForPath(path)[0] ?? null;
}

/** The module a role exists for, or null (the role belongs to the core). */
export function moduleForRole(role) {
  for (const m of MODULES) if (m.roles.includes(role)) return m.key;
  return null;
}

/** The role's whole space is closed: the person sees « Cet espace n'est pas activé ». */
export function isRoleClosed(role, modules) {
  const key = moduleForRole(role);
  return key !== null && !isModuleOn(modules, key);
}

/** The path belongs to a module that is off: any owner off closes it (CRF-r2). */
export function isPathClosed(path, modules) {
  return modulesForPath(path).some((key) => !isModuleOn(modules, key));
}

export const NOT_ACTIVATED_PATH = '/unauthorized';
export const NOT_ACTIVATED_QUERY = '?espace=inactif';

// A page of a module that is off still goes to the role's home (walk-through finding 17,
// 2026-12-28); only this fixed marker is added to the address, so the home page can say why.
// Added by the middleware (a page opened by its address). The client guard ProtectedRoute is
// unchanged, as its tests pin its redirect; after an in-app move ModuleOffNotice shows the same
// sentence without any marker (roleAccess closedByModule).
// The page compares the whole query with this constant and shows a fixed sentence: nothing from
// the address is ever displayed.
export const MODULE_OFF_QUERY = '?module=inactif';
export const MODULE_OFF_MESSAGE = 'Cette page appartient à un module qui n’est pas activé pour le centre. Le directeur peut l’activer dans Paramètres › Modules.';

/** True only when the query is exactly the marker (a page shows MODULE_OFF_MESSAGE then). */
export function isModuleOffQuery(search) {
  return search === MODULE_OFF_QUERY;
}

// The sign-in destination only (login page and callback): the switches of a real role, or
// ALL_ON when the role is not real or the read fails. Access itself is decided by the
// middleware at the next page load, which fails closed; this only avoids an extra hop.
export async function modulesForDestination(sb, role) {
  if (!['director', 'admin', 'receptionist', 'teacher', 'parent', 'student'].includes(role)) return ALL_ON;
  try {
    const { data, error } = await sb.rpc('get_module_switches');
    return error || !Array.isArray(data) ? ALL_ON : effectiveModules(data);
  } catch { return ALL_ON; }
}
