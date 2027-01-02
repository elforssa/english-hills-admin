// The help guide (« Aide », /helpdesk) for any centre: rendered with English Hills' seeded settings
// (every switch on, its lists, prefix EH) and with a second, invented centre (CRM and the other
// optional modules off, its own programmes and prefix). Fails when a centre sees another centre's
// programmes or prefix, when a switched-off module is still described, or when a link, a contents
// entry or a section number no longer matches what is shown.
//   node scripts/test-helpdesk-centre.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ALL_ON, MODULE_KEYS } from '../src/lib/modules.mjs';
import { listsFromAnswer, LOADING_LISTS, UNAVAILABLE_LISTS } from '../src/lib/lists/centreLists.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const SEED = JSON.parse(readFileSync(root + 'scripts/fixtures/english-hills-lists.json', 'utf8'));

// The sources the guide reads, set per render: switches, lists, receipt query, identity.
const stubs = {
  'next/image': "import React from 'react'; export default function Image({ unoptimized, ...props }) { return React.createElement('img', props); }",
  '@/lib/centre/CentreProvider': 'export const useCentre = () => globalThis.__guide.identity;',
  '@/context/AuthContext': 'export const useAuth = () => ({ modules: globalThis.__guide.modules });',
  '@/lib/lists/CentreListsProvider': 'export const useCentreLists = () => globalThis.__guide.lists;',
  '@/lib/supabase': 'export const getBrowserClient = () => ({});',
  '@tanstack/react-query': 'export const useQuery = () => globalThis.__guide.receipt;',
};
const stubPlugin = { name: 'helpdesk-stubs', setup(b) {
  const filter = new RegExp(`^(${Object.keys(stubs).map(k => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')})$`);
  b.onResolve({ filter }, args => ({ path: args.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'js', resolveDir: root }));
} };

/** Bundles the guide of `dir` (default: the application's) → render(sources) → { html, text, lines }. */
export async function guideRenderer(dir = root + 'src/app/(admin)/helpdesk/') {
  let withCentre = true;
  try { readFileSync(dir + 'GuideCentre.jsx'); } catch { withCentre = false; }
  const contents = [
    "import React from 'react';",
    `import GuideContent from ${JSON.stringify(dir + 'GuideContent.jsx')};`,
    `import HelpdeskNav from ${JSON.stringify(dir + 'HelpdeskNav.jsx')};`,
    withCentre ? `import GuideCentre from ${JSON.stringify(dir + 'GuideCentre.jsx')};` : 'const GuideCentre = ({ children }) => children;',
    'export const Guide = () => React.createElement(GuideCentre, null, React.createElement(HelpdeskNav), React.createElement("article", null, React.createElement(GuideContent)));',
  ].join('\n');
  const out = await build({
    stdin: { contents, resolveDir: root, sourcefile: 'helpdesk-fixture.jsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', jsx: 'automatic',
    alias: { '@': root + 'src' }, plugins: [stubPlugin], logLevel: 'silent',
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, mod, mod.exports);
  return (sources) => {
    globalThis.__guide = sources;
    const html = renderToStaticMarkup(React.createElement(mod.exports.Guide));
    const { text, lines } = textOf(html);
    // flat: no-break spaces read as spaces, for the sentence checks below.
    return { html, text, lines, flat: text.replace(/\u00a0/g, ' ') };
  };
}

const ENTITIES = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" };
/** The visible text, one line per block, plus each image's alt text as « [image] … ». */
export function textOf(html) {
  const text = html
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/g, '\n[image] $1\n')
    .replace(/<(br)\s*\/?>/g, '\n')
    .replace(/<\/(p|li|h[1-6]|td|th|tr|summary|figcaption|strong|small|div|header|section|article|ol|ul|table|nav|details|footer|a)>/g, m => (m === '</a>' ? m : `${m}\n`))
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? m);
  const lines = text.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  return { text: lines.join('\n'), lines };
}

// ── The two centres ─────────────────────────────────────────────────────────
export const englishHills = () => ({
  modules: ALL_ON,
  lists: listsFromAnswer(SEED),
  receipt: { data: { number_prefix: 'EH', header_line1: '', header_line2: '' } },
  identity: { status: 'loaded', short_name: 'Centre A' },
});

// An invented centre: two programmes of its own, one with dates, one individual; no CRM, no
// optional module; prefix « LV ». Names chosen to share nothing with the seed.
const SECOND = {
  programmes: [
    { code: 'Intensif', label: 'Stage intensif', audience: 'adultes', crm_selectable: false, enrollable: true, active: true, sort_order: 10,
      dates_required: true, individual: false, is_default: false, system_line: null, levels: ['Palier 1', 'Palier 2', 'Palier 3'] },
    { code: 'Annee', label: 'Parcours de l’année', audience: 'enfants', crm_selectable: false, enrollable: true, active: true, sort_order: 20,
      dates_required: false, individual: false, is_default: true, system_line: null, levels: ['Graine', 'Pousse', 'Tige', 'Feuille', 'Fleur', 'Fruit', 'Arbre'] },
    { code: 'Solo', label: 'Leçon particulière', audience: 'tous', crm_selectable: false, enrollable: true, active: true, sort_order: 30,
      dates_required: true, individual: true, is_default: false, system_line: null, levels: ['A1', 'A2'] },
    { code: 'Online', label: 'Cours en ligne', audience: 'tous', crm_selectable: false, enrollable: true, active: true, sort_order: 80,
      dates_required: false, individual: false, is_default: false, system_line: 'online', levels: ['A1'] },
    { code: 'Other', label: 'Autre programme', audience: 'tous', crm_selectable: false, enrollable: false, active: true, sort_order: 100,
      dates_required: false, individual: false, is_default: false, system_line: 'free', levels: ['A1'] },
  ],
  history_levels: ['CECRL'],
  age_bands: [
    { code: 'Petits', label: 'Petits (5-11 ans)', min_age: 5, max_age: 11, is_child: true, active: true, sort_order: 10 },
    { code: 'Grands', label: 'Grands (16 ans et plus)', min_age: 16, max_age: 120, is_child: false, active: true, sort_order: 20 },
  ],
  terms: [{ name: 'Saison 1', active: true, is_current: true, sort_order: 10 }],
};
export const secondCentre = () => ({
  modules: Object.freeze(Object.fromEntries(MODULE_KEYS.map(k => [k, false]))),
  lists: listsFromAnswer(SECOND),
  receipt: { data: { number_prefix: 'LV', header_line1: '', header_line2: '' } },
  identity: { status: 'loaded', short_name: 'Centre B' },
});

/** Every in-page link and contents entry of the rendered page points at a rendered id; ids are unique. */
export function linkProblems(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const problems = [];
  if (new Set(ids).size !== ids.length) problems.push('duplicate ids');
  for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(target)) problems.push(`#${target}`);
  return [...new Set(problems)];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // HELPDESK_GUIDE_DIR=<folder with an older GuideContent.jsx and HelpdeskNav.jsx> runs these checks on that guide.
  const render = await guideRenderer(process.env.HELPDESK_GUIDE_DIR || undefined);
  // The three passages about online courses, shown only while the online module is on.
  const ONLINE_PASSAGES = [
    'Un cours en ligne n’en a pas ici : ses dates se modifient sur sa page Cours en ligne.',
    'clôture de l’année, d’un cours terminé ou d’un cours en ligne)',
    'La clôture de l’année scolaire, d’un cours terminé ou d’un cours en ligne, faite par la direction',
  ];
  const seedCodes = SEED.programmes.filter(p => !p.system_line).map(p => p.code);
  const seedLabels = SEED.programmes.filter(p => !p.system_line).map(p => p.label);
  const seedLevels = [...new Set(SEED.programmes.flatMap(p => p.levels))].filter(l => !/^[ABC][12]$/.test(l));

  // 1. A second centre with every optional module off.
  {
    const { html, text, lines, flat } = render(secondCentre());
    assert.deepEqual(linkProblems(html), [], 'second centre: broken in-page links or contents entries');
    // Two known exceptions, listed for the owner: the screenshots (synthetic English Hills data, their
    // alt text describes them) and the application's own message, quoted as the screen shows it.
    const QUOTED = '«\u00a0Un cours individuel (One-to-One) a une capacité de 1.\u00a0»';
    assert(text.includes(QUOTED), 'the application message is quoted as shown');
    const scanned = lines.filter(l => !l.startsWith('[image] ')).join('\n').replace(QUOTED, '');
    for (const value of [...seedCodes, ...seedLabels, ...seedLevels, 'Communication', 'EH-']) {
      assert(!scanned.includes(value), `second centre sees English Hills' « ${value} »`);
    }
    // The CRM part, its scenarios and every reference to it are gone; the rest is numbered as one part.
    for (const crm of ['Prospects (CRM)', 'prospect', 'Opportunités', 'Tâches', 'CRM', 'Partie 1', 'Partie 2', 'deux parties', 'Noter un échange', 'Meta']) {
      const hit = lines.find(l => l.toLowerCase().includes(crm.toLowerCase())
        // A student file whose status is « Prospect » is not the CRM (the file status of the core).
        && !/\(Enrolled, Prospect…\)|«\u00a0Prospect\u00a0»|Enrolled · Prospect|Inscrit · Prospect|voir aussi les prospects|Son dossier est Prospect/.test(l));
      assert.equal(hit, undefined, `second centre still mentions « ${crm} »: ${hit}`);
    }
    assert(!/id="c\d"|id="crm"|href="#c\d"/.test(html), 'second centre: a CRM scenario or link is still rendered');
    for (let q = 1; q <= 14; q++) assert(html.includes(`id="q${q}"`) && html.includes(`href="#q${q}"`), `Q${q} keeps its place and its contents entry`);
    assert(lines.includes('Au quotidien') && lines.includes('En cas d’erreur'), 'one part, without a number, and the shared section renamed');
    assert(flat.includes('Les quatre réflexes'), 'the rules count follows the rules shown');
    assert(flat.includes('Vous arrivez sur la page Tableau de bord, votre page d’accueil.'), 'reception lands on the dashboard while the CRM is off');
    // Other switches: marks, portfolios, certificates, messages, pick-up adults, family and teacher accounts.
    for (const off of ['Notes &', 'bulletin', 'Portfolios', 'certificats', 'Messages &', 'autorisés au retrait', 'compte famille', 'ni compte ni invitation', 'compte enseignant', 'qui a un compte']) {
      const hit = lines.find(l => l.includes(off));
      assert.equal(hit, undefined, `second centre still describes a switched-off module (« ${off} »): ${hit}`);
    }
    // Its own programmes and prefix, the rules derived from each programme's properties.
    assert(flat.includes('obligatoires pour Stage intensif et Leçon particulière, facultatives pour Parcours de l’année'), 'dates rule from dates_required');
    assert(flat.includes('un programme court (Stage intensif et Leçon particulière) a besoin des deux dates'), 'short programmes named');
    assert(flat.includes('pour un cours individuel (Leçon particulière), la plateforme propose « Leçon particulière · niveau · date de début »'), 'individual programme from its property');
    assert(flat.includes('(de la forme LV-2026-…)'), 'the centre\'s own receipt prefix');
    assert(flat.includes('par exemple « Tige · Samedi après-midi »') && flat.includes('(par exemple de Feuille à Fruit)'), 'examples from the default programme\'s levels');
    assert(flat.includes('pas de catégorie « Grands (16 ans et plus) » dans un programme pour enfants'), 'age rule from the centre\'s bands');
    assert(flat.includes('Intensif, Annee, Solo, Other\nStage intensif, Parcours de l’année, Leçon particulière, Autre programme'), 'glossary of the centre\'s codes');
    assert(flat.includes('Palier 1–3, Graine, Pousse, Tige, Feuille, Fleur, Fruit, Arbre\nNoms des niveaux'), 'glossary of the centre\'s level names');
    // Online off: the guide describes no online course (the three passages follow the switch).
    assert(!/en ligne/i.test(flat), 'online off: no online course is described');
  }

  // 1b. The same centre with only the online module on: the three online passages are shown.
  {
    const { flat } = render({ ...secondCentre(), modules: { ...secondCentre().modules, online: true } });
    for (const passage of ONLINE_PASSAGES) assert(flat.includes(passage), `second centre with online on shows « ${passage} »`);
  }

  // 2. English Hills: every switch on, the seed lists, prefix EH. The whole guide stays.
  {
    const { html, text, lines, flat } = render(englishHills());
    assert.deepEqual(linkProblems(html), [], 'English Hills: broken in-page links');
    for (let c = 1; c <= 8; c++) assert(html.includes(`id="c${c}"`) && html.includes(`href="#c${c}"`), `C${c} stays`);
    for (const kept of ['Partie 1 · Prospects (CRM)', 'Partie 2 · Au quotidien', 'Dans les deux parties', 'Les six réflexes',
      'Vous arrivez sur la page Opportunités, votre page d’accueil.', '(de la forme EH-2026-…)',
      'obligatoires pour Adultes, Stage d’été, Cours individuel et Mise à niveau, facultatives pour Programme annuel, Communication junior et Communication adultes',
      'par exemple « Child 2 · Samedi après-midi »', '(par exemple de Child 3 à Child 5)', 'Cours individuel · niveau · date de début',
      'Pre-Child, Child 1–6, Junior 1–6, Beginning 1–6, Intermediate 1–6, Advanced 1–5', 'Notes & bulletins', 'adultes autorisés au retrait',
      'Un compte famille utilise cet e-mail', 'Messages & Annonces', 'Portfolios', 'Les certificats sont en lecture seule.']) {
      assert(flat.includes(kept), `English Hills keeps « ${kept} »`);
    }
    for (const passage of ONLINE_PASSAGES) assert(flat.includes(passage), `English Hills keeps « ${passage} »`);
    assert(lines.filter(l => l === 'Partie 2 · Au quotidien').length >= 3, 'part 2 is named in the contents, the title and the screens');
  }

  // 3. While the settings load, or when they cannot be read: no other centre's value, the rules without names.
  for (const [state, lists, receipt] of [['loading', LOADING_LISTS, {}], ['unavailable', UNAVAILABLE_LISTS, { isError: true, error: new Error('x') }]]) {
    const { html, text, flat } = render({ ...englishHills(), lists, receipt });
    assert.deepEqual(linkProblems(html), [], `${state}: broken links`);
    for (const value of [...seedLabels.filter(l => l !== 'Mise à niveau'), 'Child 2', 'EH-2026']) assert(!text.includes(value), `${state}: « ${value} » shown`);
    assert(flat.includes('obligatoires pour les programmes courts, facultatives pour les autres'), `${state}: dates rule without names`);
    assert(flat.includes('(le préfixe du centre, l’année, puis un numéro)'), `${state}: receipt number without prefix`);
    assert.equal(html.includes('data-guide-notice="unavailable"'), state === 'unavailable', `${state}: notice only when unreadable`);
  }

  console.log('PASS helpdesk per centre: second centre (modules off) sees only its own values and no CRM; English Hills keeps the whole guide; loading and unreadable settings show the rules without names');
}
