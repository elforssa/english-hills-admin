// Editable lists (plan EDL-r2, ADR-024), invariant 1 for the lists themselves:
//   1. scripts/fixtures/english-hills-lists.json equals the typed lists of the code (programmes,
//      their levels in order, the course-date and individual rules, the default programme, the
//      four age bands with their ages and labels, the four terms of the forms), so the fixture is
//      the base commit's recording while those typed lists still exist (PR 2 removes them; the
//      fixture then stays as the reference);
//   2. the starting rows of migration 149 in the local database equal the fixture, value by value
//      and in order (programmes, programme levels, the history level, age bands, terms), and
//      get_centre_lists() answers the same lists.
// Part 2 needs a local database at 149 (scripts/lib/local-stack.mjs guard);
// `--fixture-only` runs part 1 alone.
//   node scripts/test-lists-seed.mjs [--fixture-only]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/english-hills-lists.json', import.meta.url), 'utf8'));

// ── 1. The fixture equals the code's typed lists ─────────────────────────────
const typed = await (async () => {
  let catalog;
  try { catalog = await import('../src/lib/programCatalog.mjs'); } catch { return null; }
  if (!catalog.PROGRAMMES || !catalog.LEVELS_BY_SESSION) return null; // PR 2: the typed lists are gone
  const { CATEGORY_AGES } = await import('../src/lib/academic/learnerRules.mjs');
  const { AGE_CATEGORY_LABELS } = await import('../src/lib/ui/presentation.mjs');
  return { ...catalog, CATEGORY_AGES, AGE_CATEGORY_LABELS };
})();
if (typed) {
  const { PROGRAMMES, LEVELS_BY_SESSION, COURSE_DATE_PROGRAMMES, CATEGORY_AGES, AGE_CATEGORY_LABELS } = typed;
  const systemLine = { Other: 'free', Online: 'online', 'Online One-to-One': 'online' };
  const offered = fixture.programmes.filter(p => p.system_line !== 'history');
  assert.deepEqual(offered.map(p => p.code), PROGRAMMES.map(p => p.code), 'programme codes and order');
  PROGRAMMES.forEach((p, i) => {
    const f = offered[i];
    assert.deepEqual(
      [f.label, f.audience, f.crm_selectable, f.enrollable, f.active, f.sort_order, f.dates_required, f.individual, f.is_default, f.system_line],
      [p.label, p.audience, p.crmSelectable, p.enrollable, true, (i + 1) * 10, COURSE_DATE_PROGRAMMES.includes(p.code),
        p.code === 'One-to-One', p.code === 'Yearly', systemLine[p.code] ?? null], `${p.code}: properties`);
    assert.deepEqual(f.levels, LEVELS_BY_SESSION[p.code], `${p.code}: levels in order`);
  });
  const history = fixture.programmes.filter(p => p.system_line === 'history');
  assert.deepEqual(history.map(p => [p.code, p.active, p.enrollable, p.crm_selectable, p.levels.length]), [['Legacy', false, false, false, 0]],
    'one history line, Legacy, never offered');
  assert.deepEqual(fixture.history_levels, ['CECRL'], 'the history level');
  assert.deepEqual(fixture.age_bands.map(b => [b.code, b.label, b.min_age, b.max_age]),
    Object.entries(CATEGORY_AGES).map(([code, [min, max]]) => [code, AGE_CATEGORY_LABELS[code], min, max]), 'age bands, labels and ages in order');
  assert.deepEqual(fixture.age_bands.filter(b => b.is_child).map(b => b.code), ['Young Learners (6-12)'], 'one « enfant » band');
  // The four terms of the forms (typed in several screens until PR 2): all copies agree with the fixture.
  for (const file of ['src/app/(admin)/settings/page.jsx', 'src/app/(admin)/portfolios/page.jsx', 'src/app/(admin)/assessments/page.jsx']) {
    let text;
    try { text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'); } catch { continue; }
    const m = text.match(/\[\s*'Sept–Déc'\s*,[^\]]*\]/);
    if (!m) continue;
    assert.deepEqual(JSON.parse(m[0].replace(/'/g, '"')), fixture.terms.map(t => t.name), `${file}: terms`);
  }
  assert.deepEqual(fixture.terms.filter(t => t.is_current).map(t => t.name), ['Sept–Déc'], 'the term « en cours »');
  console.log('PASS fixture equals the typed lists of the code');
} else {
  console.log('SKIP typed lists absent from the code; the fixture is the reference');
}
if (process.argv.includes('--fixture-only')) process.exit(0);

// ── 2. The starting rows equal the fixture ───────────────────────────────────
const { assertLocalStack } = await import('./lib/local-stack.mjs');
const port = process.env.LISTS_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const psql = input => {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input, encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' }, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout.trim());
};
const db = psql(`set request.jwt.claims = '{"role":"service_role"}';
select jsonb_build_object(
  'programmes', (select jsonb_agg(jsonb_build_object('code', p.code, 'label', p.label_fr, 'audience', p.audience,
      'crm_selectable', p.crm_selectable, 'enrollable', p.enrollable, 'active', p.active, 'sort_order', p.sort_order,
      'dates_required', p.dates_required, 'individual', p.individual, 'is_default', p.is_default, 'system_line', p.system_line,
      'levels', (select coalesce(jsonb_agg(l.level order by l.sort_order, l.level), '[]'::jsonb) from public.programme_levels l
        where l.programme_code = p.code and l.active)) order by p.sort_order, p.code) from public.programmes p),
  'history_levels', (select jsonb_agg(name order by name) from public.levels where history),
  'level_names', (select jsonb_agg(name order by name) from public.levels where not history),
  'retired_pairs', (select count(*) from public.programme_levels where not active),
  'age_bands', (select jsonb_agg(jsonb_build_object('code', code, 'label', label_fr, 'min_age', min_age, 'max_age', max_age,
      'is_child', is_child, 'active', active, 'sort_order', sort_order) order by sort_order, code) from public.age_bands),
  'terms', (select jsonb_agg(jsonb_build_object('name', name, 'active', active, 'is_current', is_current, 'sort_order', sort_order)
      order by sort_order, name) from public.terms),
  'read', public.get_centre_lists())`);
// get_centre_lists() reads as the service role (auth.role() from the request claims set above).
const { description, ...expected } = fixture;
assert.deepEqual(db.programmes, expected.programmes, 'programmes, properties and levels in order');
assert.deepEqual(db.history_levels, expected.history_levels, 'history level');
assert.deepEqual(db.level_names, [...new Set(expected.programmes.flatMap(p => p.levels))].sort(), 'level names: exactly the levels of the programmes');
assert.equal(db.retired_pairs, 0, 'no retired programme level at the start');
assert.deepEqual(db.age_bands, expected.age_bands, 'age bands');
assert.deepEqual(db.terms, expected.terms, 'terms');
const read = db.read;
assert.deepEqual(read.programmes.map(p => p.code), expected.programmes.map(p => p.code), 'get_centre_lists(): programme order');
assert.deepEqual(read.programmes.map(p => p.levels.map(l => l.level)), expected.programmes.map(p => p.levels), 'get_centre_lists(): levels');
assert.deepEqual(read.history_levels, expected.history_levels, 'get_centre_lists(): history level');
assert.deepEqual(read.age_bands.map(b => b.code), expected.age_bands.map(b => b.code), 'get_centre_lists(): age bands');
assert.deepEqual(read.terms.map(t => t.name), expected.terms.map(t => t.name), 'get_centre_lists(): terms');
assert.ok(!JSON.stringify(read).includes('amount'), 'get_centre_lists() returns no price');
console.log('PASS starting rows of 149 equal the fixture; get_centre_lists() answers them');
