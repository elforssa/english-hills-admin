// The known trigger difference (plan NCS-r3, « Implementation record — known trigger difference »,
// 2026-12-27; lib/known-differences.mjs). Synthetic digests and a recorded database only: no network, no stack.
//   K1 the rule: the clean build exactly, or (a centre of any known kind) the clean build plus exactly the
//      three storage TRUNCATE guards, exact and enabled; anything else is a difference, named, on every kind;
//      a missing or unknown kind is refused
//   K2 status: the known difference on its own line, on home, client and demo; refused for an unknown kind;
//      a loss or disabling after the state record is a drift on every kind; a table where authenticated holds TRUNCATE with no guard is a drift; entries that do not
//      agree with the digest are refused
//   K3 centres update: the form before the release is kept (a release that adds, removes or alters the three
//      is caught); the « upgraded » completion computes the record before from the pre-image's entries
//   K4 the wrapper: the same rule rendered in R2_PRE_DIGEST and R2_POST_DIGEST; the form found before is
//      required after
//   node scripts/test-centres-known.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CentresRefusal } from './centres/lib/register.mjs';
import { compareTriggers, KNOWN_LINES, KNOWN_TRIGGERS, knownAllowed, UNGUARDED_SQL, withKnown, withoutKnown } from './centres/lib/known-differences.mjs';
import { DIGEST_NAMES, stateDifferences } from './centres/lib/state.mjs';
import { MARK_SQL } from './centres/lib/target.mjs';
import { makeWrapper } from './centres/make-wrapper.mjs';
import { checkCentre, compareDigests, DIGEST_FILES, JOBS_SQL, LEDGER_SQL, ONLINE_SQL, readDigests, repoMigrations, stateRecordFrom } from './centres/status.mjs';
import { sameAs } from './centres/update.mjs';

const md5 = text => createHash('md5').update(text).digest('hex');
const key = l => l.slice(0, l.indexOf('='));
const sortLines = lines => [...lines].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
const digestOf = lines => { const e = sortLines(lines); return { count: e.length, md5: md5(e.join('\n')), keys: e.map(key), entries: e }; };
const line = (k, def, enabled = 'O') => `${k}=${md5(def)}|${enabled}`;
const def = t => `CREATE TRIGGER receptionist_no_truncate BEFORE TRUNCATE ON ${t} FOR EACH STATEMENT EXECUTE FUNCTION role_security.block_receptionist_truncate()`;
const CLEAN = [
  line('public.students.receptionist_no_truncate', def('public.students')),
  line('public.app_config.receptionist_no_truncate', def('public.app_config')),
  line('auth.users.on_auth_user_created', 'CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user()'),
  line('rule public.app_config.x', 'CREATE RULE x AS ON DELETE TO public.app_config DO INSTEAD NOTHING;'),
];
const HOME = { key: 'home', kind: 'home', online: true }, CLIENT = { key: 'c03', kind: 'client', online: false }, DEMO = { key: 'demo', kind: 'demo', online: false };
const UNKNOWN = { key: 'x01', kind: 'partner' }, NO_KIND = { key: 'x02' };
const KINDS = [HOME, CLIENT, DEMO];
const ref = digestOf(CLEAN);
const plain = ({ entries, ...rest }) => rest; // a reference file need not hold entries

// ── K1 the rule ───────────────────────────────────────────────────────────────
{
  // The three definitions are exactly what pg_get_triggerdef printed on a private local stack (2026-12-27).
  assert.deepEqual(KNOWN_LINES, [
    'storage.buckets.receptionist_no_truncate=41fe956ff74ddb6ea786e8ee51caef0a|O',
    'storage.buckets_analytics.receptionist_no_truncate=f79078641c90759440809c017597010f|O',
    'storage.objects.receptionist_no_truncate=3cef7f1633f2a05f600f4aab82e2c73c|O',
  ]);
  assert.deepEqual(KNOWN_TRIGGERS.kinds, ['home', 'demo', 'client']);
  assert.ok(knownAllowed(HOME) && knownAllowed(CLIENT) && knownAllowed(DEMO));
  assert.ok(!knownAllowed(UNKNOWN) && !knownAllowed(NO_KIND) && !knownAllowed(undefined) && !knownAllowed({ key: 'x03', kind: '' }) && !knownAllowed({ key: 'x04', kind: 'Home' }));
  // The same cases on every kind: accepted whole and exact, every other form refused and named.
  const cases = [
    ['the clean build', CLEAN, { equal: true, known: false }],
    ['the clean build plus the three', [...CLEAN, ...KNOWN_LINES], { equal: true, known: true }],
    ['two of the three', [...CLEAN, ...KNOWN_LINES.slice(0, 2)], { equal: false, note: /2 of the three .* present, 2 exact/ }],
    ['one of them', [...CLEAN, KNOWN_LINES[1]], { equal: false, note: /1 of the three .* present, 1 exact/ }],
    ['one of them disabled', [...CLEAN, ...KNOWN_LINES.slice(0, 2), KNOWN_LINES[2].replace(/\|O$/, '|D')], { equal: false, note: /3 of the three .* present, 2 exact/ }],
    ['one of them altered', [...CLEAN, ...KNOWN_LINES.slice(1), line('storage.buckets.receptionist_no_truncate', def('storage.buckets').replace('BEFORE', 'AFTER'))], { equal: false, note: /3 of the three .* present, 2 exact/ }],
    ['the three and a fourth storage table', [...CLEAN, ...KNOWN_LINES, line('storage.prefixes.receptionist_no_truncate', def('storage.prefixes'))], { equal: false, note: /3 of the three .* present, 3 exact/ }],
    ['the three and another trigger', [...CLEAN, ...KNOWN_LINES, line('public.x.t', 'CREATE TRIGGER t …')], { equal: false, note: /3 of the three .* present, 3 exact/ }],
    ['the three, and a clean-build trigger missing', [...CLEAN.slice(1), ...KNOWN_LINES], { equal: false }],
    ['another trigger only', [...CLEAN, line('public.x.t', 'CREATE TRIGGER t …')], { equal: false, noNote: true }],
  ];
  for (const centre of KINDS) {
    for (const [label, lines, want] of cases) {
      const got = compareTriggers(digestOf(lines), plain(ref), { allowKnown: knownAllowed(centre) });
      assert.equal(got.equal, want.equal, `${label} (${centre.kind})`);
      if (want.known !== undefined) assert.equal(got.known, want.known, `${label} (${centre.kind})`);
      if (want.note) assert.match(got.note ?? '', want.note, `${label} (${centre.kind})`);
      if (want.noNote) assert.equal(got.note, undefined, `${label} (${centre.kind})`);
    }
  }
  // A missing or unknown kind: the three refused, named.
  for (const centre of [UNKNOWN, NO_KIND]) {
    const got = compareTriggers(digestOf([...CLEAN, ...KNOWN_LINES]), plain(ref), { allowKnown: knownAllowed(centre) });
    assert.equal(got.equal, false);
    assert.match(got.note, /accepted only for a centre of a known kind \(home, demo, client\)$/);
    assert.equal(compareTriggers(digestOf(CLEAN), plain(ref), { allowKnown: knownAllowed(centre) }).equal, true, 'the clean build is the clean build whatever the kind');
  }
  // Every other digest is compared exactly: the known difference never hides another digest's difference.
  const nine = (triggers, functionsMd5 = 'a'.repeat(32)) => Object.fromEntries(DIGEST_NAMES.map(n => [n, n === 'triggers' ? triggers : { count: 1, md5: n === 'functions' ? functionsMd5 : 'b'.repeat(32), keys: [] }]));
  const cleanNine = nine(plain(ref));
  assert.deepEqual(compareDigests(nine(digestOf([...CLEAN, ...KNOWN_LINES])), cleanNine, { allowKnown: true }), { drift: [], known: true });
  const other = compareDigests(nine(digestOf([...CLEAN, ...KNOWN_LINES]), 'c'.repeat(32)), cleanNine, { allowKnown: true });
  assert.equal(other.drift.length, 1);
  assert.match(other.drift[0], /^digest functions differs from the clean build/);
  const unknownKind = compareDigests(nine(digestOf([...CLEAN, ...KNOWN_LINES])), cleanNine, { allowKnown: false });
  assert.match(unknownKind.drift[0], /^digest triggers differs from the clean build: 7 vs 4; 3 added \(storage\.buckets\.receptionist_no_truncate, storage\.buckets_analytics\.receptionist_no_truncate, storage\.objects\.receptionist_no_truncate\), 0 removed \(\); it holds the three storage TRUNCATE guards of migration 077, a known difference accepted only for a centre of a known kind \(home, demo, client\)$/);
  // A clean build that itself holds the three: only plain equality counts.
  const refWith = digestOf([...CLEAN, ...KNOWN_LINES]);
  assert.equal(compareTriggers(digestOf(CLEAN), refWith, { allowKnown: true }).equal, false);
  assert.deepEqual(compareTriggers(digestOf([...CLEAN, ...KNOWN_LINES]), refWith, { allowKnown: true }), { equal: true, known: false });
  assert.equal(withoutKnown(digestOf(CLEAN)), null);
  console.log('PASS K1 the rule on home, client and demo: the clean build, or exactly the three guards, exact and enabled; one or two of them, one disabled or altered, a fourth table, one more trigger, another digest: a named difference; an unknown or missing kind refused');
}

// ── K2 status ─────────────────────────────────────────────────────────────────
const repo = repoMigrations();
const CEIL = repo.at(-1).version;
const ledger = JSON.stringify(repo.map(m => ({ version: m.version, name: m.name, md5: m.md5, parts: 1 })));
const OTHER = Object.fromEntries(DIGEST_NAMES.map(n => [n, { count: 2, md5: md5(n), keys: [] }]));
const digestJson = (name, d) => JSON.stringify({ digest: name, path: 'pg_catalog, pg_temp', count: d.count, md5: d.md5, keys: d.keys, ...(name === 'triggers' ? { entries: d.entries } : {}) });
function recordedDb({ triggers, unguarded = [], key: markKey = 'home', online = markKey === 'home' }) {
  const files = Object.fromEntries(DIGEST_NAMES.map(n => [readFileSync(DIGEST_FILES[n], 'utf8'), n]));
  return {
    read(sql) {
      if (sql === MARK_SQL) return `${markKey}|live`;
      if (sql === LEDGER_SQL) return ledger;
      if (sql === JOBS_SQL) return '[]';
      if (sql === UNGUARDED_SQL) return JSON.stringify(unguarded);
      // CRF-r2: the online add-on as the register line says (home: offered and on; others: retired and off).
      if (sql === ONLINE_SQL) return JSON.stringify({ programmes: 2, offered: online ? 2 : 0, row: { available: online, enabled: online } });
      const n = files[sql];
      if (n) return digestJson(n, n === 'triggers' ? triggers : OTHER[n]);
      throw new Error(`no recorded answer for ${sql.slice(0, 60)}`);
    },
  };
}
const reference = { version: 1, ceiling: CEIL, digests: { ...OTHER, triggers: plain(ref) } };
const check = (centre, db, state) => checkCentre(centre, { db, reference, expectedCeiling: CEIL, state });
{
  const withThree = digestOf([...CLEAN, ...KNOWN_LINES]);
  const KNOWN_TEXT = 'digest triggers holds the three storage TRUNCATE guards of migration 077 (storage.buckets, storage.buckets_analytics, storage.objects), each exact and enabled: a known difference (owner, 2026-12-27); everything else equals the clean build';
  for (const kind of KINDS) {
    const centre = { ...kind, state: 'live' };
    const db = triggers => recordedDb({ triggers, key: centre.key });
    const first = await check(centre, db(withThree), undefined);
    assert.deepEqual(first.drift, [], `${kind.kind} with the three: no drift`);
    assert.deepEqual(first.known, [KNOWN_TEXT], `${kind.kind}: the known difference on its own line`);
    assert.ok(first.lines.some(l => /^nine digests equal the clean build at \d+, apart from the known difference \(its own line\)/.test(l)));
    const plainClean = await check(centre, db(digestOf(CLEAN)), undefined);
    assert.deepEqual([plainClean.drift, plainClean.known], [[], []], `${kind.kind} without the three: the clean build, no KNOWN line`);
    // A state record taken with the three (baseline or seal), then the three lost: a drift against the record.
    const record = stateRecordFrom(centre, first.observed, 'baseline', 'a'.repeat(40));
    const lost = await check(centre, db(digestOf(CLEAN)), record);
    assert.deepEqual(lost.drift, ['digest triggers differs from the state record'], `${kind.kind}: lost after the record`);
    assert.deepEqual(lost.known, []);
    assert.deepEqual((await check(centre, db(withThree), record)).drift, [], `${kind.kind}: kept`);
    // One of the three disabled, or altered, after the record: a drift against the clean build and the record.
    for (const [what, lines] of [
      ['disabled', [...CLEAN, ...KNOWN_LINES.slice(0, 2), KNOWN_LINES[2].replace(/\|O$/, '|D')]],
      ['altered', [...CLEAN, ...KNOWN_LINES.slice(1), line('storage.buckets.receptionist_no_truncate', def('storage.buckets').replace('BEFORE', 'AFTER'))]],
    ]) {
      const r = await check(centre, db(digestOf(lines)), record);
      assert.equal(r.drift.length, 2, `${kind.kind}: ${what}`);
      assert.match(r.drift[0], /^digest triggers differs from the clean build: 7 vs 4; .*; 3 of the three storage TRUNCATE guards present, 2 exact/);
      assert.equal(r.drift[1], 'digest triggers differs from the state record');
    }
    // A table on which authenticated holds TRUNCATE with no enabled guard (what 077 protects): a drift.
    const open = await check(centre, recordedDb({ triggers: withThree, unguarded: ['storage.prefixes'], key: centre.key }), record);
    assert.deepEqual(open.drift, ['authenticated holds TRUNCATE on storage.prefixes and no enabled receptionist_no_truncate trigger guards it (migration 077)']);
  }
  // A centre whose kind the rule does not know: the three are a difference, named.
  const unknown = await check({ ...UNKNOWN, state: 'live' }, recordedDb({ triggers: withThree, key: UNKNOWN.key }), undefined);
  assert.equal(unknown.drift.length, 1);
  assert.match(unknown.drift[0], /accepted only for a centre of a known kind \(home, demo, client\)$/);
  assert.deepEqual(unknown.known, []);
  // Entries that are not what the count and MD5 were taken over: refused.
  const forged = { ...withThree, entries: [...withThree.entries.slice(1), KNOWN_LINES[0]] };
  try { readDigests(recordedDb({ triggers: forged })); assert.fail('expected digest-form'); } catch (error) {
    assert.ok(error instanceof CentresRefusal && error.code === 'digest-form', error.message);
  }
  console.log('PASS K2 status on home, client and demo: the known difference on its own line, the clean build without it; lost, disabled or altered after the record, an unguarded table: drifts; an unknown kind refused; forged entries refused');
}

// ── K3 centres update ─────────────────────────────────────────────────────────
{
  const at = (lines, ceiling = CEIL) => ({ ceiling, digests: { ...OTHER, triggers: digestOf(lines) } });
  const clean = reference.digests;
  assert.equal(sameAs(at(CLEAN), CEIL, clean, false), true, 'no known difference before, none after');
  assert.equal(sameAs(at([...CLEAN, ...KNOWN_LINES]), CEIL, clean, true), true, 'the known difference before and after');
  assert.equal(sameAs(at(CLEAN), CEIL, clean, true), false, 'a release that removes the three is caught');
  assert.equal(sameAs(at([...CLEAN, ...KNOWN_LINES]), CEIL, clean, false), false, 'a release that adds the three is caught');
  assert.equal(sameAs(at([...CLEAN, ...KNOWN_LINES.slice(1), KNOWN_LINES[0].replace(/\|O$/, '|D')]), CEIL, clean, true), false, 'a release that disables one is caught');
  assert.equal(sameAs(at([...CLEAN, ...KNOWN_LINES]), '149', clean, true), false, 'the ceiling still counts');
  // The record before a stopped apply, for a centre holding the three: the clean build at the previous
  // ceiling plus the three, from the pre-image's entries (a pre-image file without entries is refused there).
  const pre = digestOf(CLEAN);
  assert.deepEqual(withKnown(pre), { count: 7, md5: digestOf([...CLEAN, ...KNOWN_LINES]).md5 });
  assert.equal(withKnown(plain(pre)), null);
  console.log('PASS K3 centres update: the form before the release is required after (added, removed or disabled guards caught); the record before a stopped apply is computed with the three');
}

// ── K4 the wrapper ────────────────────────────────────────────────────────────
{
  const m150 = repo.find(m => m.version === '150');
  const fake = (ceiling, triggerKeys = []) => ({ version: 1, ceiling, digests: Object.fromEntries(DIGEST_NAMES.map(n => [n, { count: 5, md5: md5(`${n}${ceiling}`), keys: n === 'triggers' ? triggerKeys : [] }])) });
  const w = makeWrapper({ migrationFile: m150.file, pre: fake('149'), post: fake('150') });
  const pre = w.dryrun.slice(w.dryrun.indexOf('do $centres_pre$'), w.dryrun.indexOf('end $centres_pre$'));
  const post = w.dryrun.slice(w.dryrun.indexOf('do $centres_post$'), w.dryrun.indexOf('end $centres_post$'));
  for (const [block, code] of [[pre, 'R2_PRE_DIGEST'], [post, 'R2_POST_DIGEST']]) {
    for (const l of KNOWN_LINES) assert.ok(block.includes(`'${l}'`), `${code}: the known entry ${l.slice(0, 40)}…`);
    assert.match(block, /v_known := \(select count\(\*\) from jsonb_array_elements_text\(v_digest->'entries'\) e where e = any\(array\[[^\]]+\]::text\[\]\)\) = 3;/);
    assert.match(block, new RegExp(`'count', \\(v_digest->>'count'\\)::bigint - 3[\\s\\S]{0,1200}if v_digest->>'md5' <> '${md5(`triggers${code === 'R2_PRE_DIGEST' ? '149' : '150'}`)}'`), `${code}: the digest is compared without the three, then exactly`);
    assert.equal((block.match(/v_known :=/g) || []).length, 1, `${code}: only the trigger digest takes the rule`);
  }
  assert.match(pre, /perform set_config\('centres\.known_triggers', v_known::text, true\);/);
  assert.match(post, /if current_setting\('centres\.known_triggers', true\) is distinct from v_known::text then\s+raise exception 'R2_POST_DIGEST: digest triggers: the known difference is not in the form it had before the migration'/);
  assert.equal(w.apply.slice(0, w.apply.indexOf('-- §7')), w.dryrun.slice(0, w.dryrun.indexOf('-- §7')).replace('(dry run)', '(apply)'));
  // A clean build that holds the three itself: no rule rendered, plain comparison.
  const w2 = makeWrapper({ migrationFile: m150.file, pre: fake('149', ['storage.objects.receptionist_no_truncate']), post: fake('150', ['storage.objects.receptionist_no_truncate']) });
  assert.ok(!KNOWN_LINES.some(l => w2.dryrun.includes(l)));
  assert.equal((w2.dryrun.match(/v_known := false;/g) || []).length, 2);
  console.log('PASS K4 the wrapper: the rule rendered from the same module in R2_PRE_DIGEST and R2_POST_DIGEST; the form found before is required after');
}
console.log('test-centres-known: all passed');
