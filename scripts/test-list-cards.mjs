// The director's list cards (plan EDL-r2, PR 3): the pure helpers of src/components/settings/listCards.mjs.
// The cards themselves are walked in scripts/test-lists-browser.mjs.
//   node scripts/test-list-cards.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AGE_EMPTY_MESSAGE, AGE_INVALID_MESSAGE, CONCURRENT_CHOICE_MESSAGE, JUST_USED_MESSAGE, RESERVED_PROGRAMME_NAME, STALE_LIST_MESSAGE,
  USAGE_LOADING_MESSAGE, USAGE_UNAVAILABLE_MESSAGE,
  audienceLabel, listErrorMessage, moveChanges, needsReread, programmeNameRefusal, readAges, runListCommands, usageNotice, usageState, usageText,
} from '../src/components/settings/listCards.mjs';

// « none » is the marketing report's « no programme » (crm_get_marketing_cohort): refused by the card.
for (const name of ['none', 'None', ' NONE ', 'nöne']) assert.equal(programmeNameRefusal(name), RESERVED_PROGRAMME_NAME, name);
for (const name of ['Nonetheless', 'no ne', 'Programme annuel', '']) assert.equal(programmeNameRefusal(name), null, name);
assert.match(RESERVED_PROGRAMME_NAME, /réservé/);

// What uses an item, in French, singular and plural, in a fixed order; empty when unused.
assert.equal(usageText({ groups: 1, students: 3 }), '3 apprenants, 1 groupe');
assert.equal(usageText({ charges: 2, receipts: 1, prices: 1 }), '2 montants dus, 1 reçu, 1 prix');
assert.equal(usageText({ teachers: 1, placement_tests: 2 }), '2 tests de niveau, 1 enseignant');
assert.equal(usageText({}), '');
assert.equal(usageText(null), '');
assert.equal(usageText({ students: 0 }), '');

// Refusals: the server's French sentence; the counts of an « in use » refusal; a French sentence for
// the two database errors that carry none (unique index 23505, link 23503); stale versions.
assert.equal(listErrorMessage({ code: '23503', hint: 'catalogue.in_use', message: 'Ce programme est utilisé ; retirez-le au lieu de le supprimer.', details: '{"groups": 2, "students": 5}' }),
  'Ce programme est utilisé ; retirez-le au lieu de le supprimer. (5 apprenants, 2 groupes)');
assert.equal(listErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "programmes_one_default"' }), CONCURRENT_CHOICE_MESSAGE);
assert.equal(listErrorMessage({ code: '23503', message: 'update or delete on table "terms" violates foreign key constraint' }), JUST_USED_MESSAGE);
assert.equal(listErrorMessage({ code: 'PT409', hint: 'catalogue.programme_stale', message: 'Le programme a changé ; rechargez.' }),
  'Le programme a changé : les listes ont été relues. Vérifiez puis réessayez.');
assert.equal(listErrorMessage({ code: 'PT409', message: 'stale' }), STALE_LIST_MESSAGE);
assert.equal(listErrorMessage({ code: '22023', hint: 'catalogue.default_retire', message: 'Le programme par défaut ne se retire pas : choisissez d’abord un autre programme par défaut.' }),
  'Le programme par défaut ne se retire pas : choisissez d’abord un autre programme par défaut.');
assert.equal(listErrorMessage({ code: '22023', hint: 'catalogue.system_line', message: 'Cette ligne du système ne se modifie pas ainsi.' }), 'Cette ligne du système ne se modifie pas ainsi.');
assert.equal(listErrorMessage({ code: '42501', message: 'Forbidden' }), 'Réservé au directeur.');
assert.equal(listErrorMessage(new Error('Choisissez le public du programme.')), 'Choisissez le public du programme.');
for (const e of [{ code: 'PT409' }, { code: '23505' }, { code: '23503' }]) assert.equal(needsReread(e), true, e.code);
for (const e of [{ code: '22023' }, { code: '42501' }, new Error('x')]) assert.equal(needsReread(e), false, e.code || 'own');

// Moving: swap two different orders; equal orders give the moved item one step past its neighbour.
const items = [{ id: 'a', sort_order: 10 }, { id: 'b', sort_order: 20 }, { id: 'c', sort_order: 20 }];
assert.deepEqual(moveChanges(items, 1, -1).map(([i, o]) => [i.id, o]), [['b', 10], ['a', 20]]);
assert.deepEqual(moveChanges(items, 2, -1).map(([i, o]) => [i.id, o]), [['c', 19]]);
assert.deepEqual(moveChanges(items, 1, 1).map(([i, o]) => [i.id, o]), [['b', 21]]);
assert.deepEqual(moveChanges(items, 0, -1), []);
assert.deepEqual(moveChanges(items, 2, 1), []);

assert.equal(audienceLabel('adultes'), 'Adultes');
assert.equal(audienceLabel('tous'), 'Tous publics');

// The cards call only the director commands of migration 149 and its two reads; never a table.
const sources = ['CatalogueCard.jsx', 'AgeBandsCard.jsx', 'TermsCard.jsx', 'ListCardParts.jsx']
  .map(f => readFileSync(new URL(`../src/components/settings/${f}`, import.meta.url), 'utf8')).join('\n');
const called = [...new Set([...sources.matchAll(/\['(catalogue_[a-z_]+|get_centre_[a-z_]+)'/g)].map(m => m[1]))].sort();
assert.deepEqual(called, ['catalogue_add_age_band', 'catalogue_add_level', 'catalogue_add_programme', 'catalogue_add_term', 'catalogue_delete_age_band',
  'catalogue_delete_programme', 'catalogue_delete_term', 'catalogue_remove_level', 'catalogue_save_age_band', 'catalogue_save_level',
  'catalogue_save_programme', 'catalogue_save_term', 'catalogue_set_price'].sort());
assert.ok(!/\.from\(/.test(sources), 'no direct table access from the cards');
assert.match(sources, /CENTRE_LISTS_KEY, 'cards'/, 'the cards read the lists under the provider key');
assert.match(sources, /CENTRE_LISTS_KEY, 'usage'/, 'the usage read sits under the provider key');
assert.match(sources, /refreshLists\(\), refreshCrm\(\)/, 'every change re-reads the provider lists and get_catalogue()');
// ── Follow-up of #270's review notes ───────────────────────────────────────────────────────────
// (1) The usage read: while it is pending or has failed, nothing is presented as unused.
assert.equal(usageState({ isPending: true }), 'loading');
assert.equal(usageState({ isPending: false, isError: false, data: undefined }), 'loading', 'no answer yet is not « unused »');
assert.equal(usageState({ isPending: false, isError: true }), 'unavailable');
assert.equal(usageState({ isPending: false, isError: true, data: { programmes: {} } }), 'unavailable', 'a failed re-read is not trusted');
assert.equal(usageState({ isPending: false, isError: false, data: { programmes: {} } }), 'ready');
assert.equal(usageNotice('loading'), USAGE_LOADING_MESSAGE);
assert.equal(usageNotice('unavailable'), USAGE_UNAVAILABLE_MESSAGE);
assert.equal(usageNotice('ready'), null);
for (const m of [USAGE_LOADING_MESSAGE, USAGE_UNAVAILABLE_MESSAGE]) {
  assert.ok(!/Jamais utilisé/.test(m), m);
  assert.match(m, /rien ne se supprime/);
  assert.match(m, /règles restent verrouillées/);
}

// (2) Ages: an emptied field is refused, never sent as 0; 0 typed on purpose is kept.
assert.equal(Number(''), 0, 'the fault being guarded against');
for (const [min, max] of [['', '10'], ['3', ''], ['  ', '10'], ['', ''], [undefined, '5'], [null, '5']]) assert.deepEqual(readAges(min, max), { refusal: AGE_EMPTY_MESSAGE }, `${min}|${max}`);
for (const [min, max] of [['-1', '10'], ['2.5', '10'], ['3', '121'], ['abc', '10'], ['1e2', '10'], ['3', '1000']]) assert.deepEqual(readAges(min, max), { refusal: AGE_INVALID_MESSAGE }, `${min}|${max}`);
assert.deepEqual(readAges('0', '0'), { min_age: 0, max_age: 0 }, '0 typed on purpose stays valid');
assert.deepEqual(readAges(' 0 ', '120'), { min_age: 0, max_age: 120 });
assert.deepEqual(readAges('3', '11'), { min_age: 3, max_age: 11 });
assert.deepEqual(readAges(0, 17), { min_age: 0, max_age: 17 }, 'stored numbers as well as typed text');
assert.match(AGE_EMPTY_MESSAGE, /vide/);

// (3) A 22023 refusal that means the screen is out of date: its own sentence, and the lists re-read.
const staleScreen = [
  { code: '22023', hint: 'catalogue.rules_locked', message: 'Ce programme est utilisé : son public et ses règles ne changent plus.' },
  { code: '22023', hint: 'catalogue.name_locked', message: 'Ce niveau est utilisé : retirez-le et ajoutez-en un nouveau.' },
  { code: '22023', hint: 'catalogue.default_retire', message: 'Le programme par défaut ne se retire pas : choisissez d’abord un autre programme par défaut.' },
  { code: '22023', hint: 'catalogue.current_term_retire', message: 'Le terme en cours ne se supprime pas.' },
];
for (const e of staleScreen) {
  assert.equal(needsReread(e), true, e.hint);
  assert.equal(listErrorMessage(e), e.message, e.hint);
}
for (const e of [{ code: '22023', hint: 'catalogue.value_invalid', message: 'Âge minimum supérieur au maximum.' }, { code: '22023', hint: 'catalogue.system_line' },
  { code: '42501', hint: 'catalogue.rules_locked' }]) assert.equal(needsReread(e), false, `${e.code} ${e.hint}`);

// The runner: re-read after a success, after an out-of-date refusal, and after any refusal once a
// command was applied (half a move); not after a plain refusal of a single command.
function fakeRpc(failAt, error) {
  const sent = [];
  return { sent, rpc: async (name, args) => { sent.push([name, args]); if (sent.length === failAt) throw error; return null; } };
}
{
  const ok = fakeRpc(0);
  assert.deepEqual(await runListCommands([['catalogue_save_term', { p_name: 'A' }]], ok.rpc), { ok: true, error: null, reread: true });
  const invalid = { code: '22023', hint: 'catalogue.value_invalid', message: 'Âge minimum supérieur au maximum.' };
  const single = fakeRpc(1, invalid);
  assert.deepEqual(await runListCommands([['catalogue_save_age_band', { p_code: 'x' }]], single.rpc), { ok: false, error: invalid, reread: false });
  const locked = fakeRpc(1, staleScreen[0]);
  assert.equal((await runListCommands([['catalogue_save_programme', { p_code: 'x' }]], locked.rpc)).reread, true, 'rules_locked re-reads');
}
// A two-command move whose second command fails: the first is saved, the second refused, the lists re-read.
for (const error of [{ code: 'PT409', hint: 'catalogue.term_stale', message: 'Le terme a changé ; rechargez.' }, { code: '22023', hint: 'catalogue.value_invalid', message: 'Ordre invalide.' }, new TypeError('Failed to fetch')]) {
  const terms = [{ name: 'Automne', sort_order: 10, version: 1 }, { name: 'Hiver', sort_order: 20, version: 4 }];
  const calls = moveChanges(terms, 1, -1).map(([t, order]) => ['catalogue_save_term', { p_name: t.name, p_expected_version: t.version, p_changes: { sort_order: order } }]);
  assert.equal(calls.length, 2, 'different orders: a move is two commands');
  const half = fakeRpc(2, error);
  const result = await runListCommands(calls, half.rpc);
  assert.equal(result.ok, false);
  assert.equal(result.error, error);
  assert.equal(result.reread, true, `half a move re-reads the lists (${error.code || error.name})`);
  assert.deepEqual(half.sent.map(([, a]) => [a.p_name, a.p_changes.sort_order]), [['Hiver', 10], ['Automne', 20]], 'both commands sent, in order');
}
{ // The first command refused: the second is never sent.
  const first = fakeRpc(1, { code: 'PT409' });
  await runListCommands([['catalogue_save_term', { p_name: 'A' }], ['catalogue_save_term', { p_name: 'B' }]], first.rpc);
  assert.equal(first.sent.length, 1);
}

// (Review gap) The call boundary also catches a direct call: crmRpc('…'), .rpc('…') or read('…')
// with a name outside the thirteen commands and the two reads, or with a computed name.
const COMMANDS = ['catalogue_add_age_band', 'catalogue_add_level', 'catalogue_add_programme', 'catalogue_add_term', 'catalogue_delete_age_band',
  'catalogue_delete_programme', 'catalogue_delete_term', 'catalogue_remove_level', 'catalogue_save_age_band', 'catalogue_save_level',
  'catalogue_save_programme', 'catalogue_save_term', 'catalogue_set_price'];
const READS = ['get_centre_list_usage', 'get_centre_lists'];
function directCalls(source) {
  return [...source.matchAll(/\b(crmRpc|rpc|read)\s*\(\s*([^,)\s]*)/g)].map(m => ({ fn: m[1], arg: m[2] }));
}
function boundaryViolations(source) {
  return directCalls(source).flatMap(({ fn, arg }) => {
    const literal = /^(['"`])([^'"`]*)\1$/.exec(arg);
    if (literal) return [...COMMANDS, ...READS].includes(literal[2]) ? [] : [`${fn}(${arg})`];
    return arg === 'name' ? [] : [`${fn}(${arg})`]; // the runner's and the read's own parameter only
  });
}
assert.deepEqual(boundaryViolations("await crmRpc('something', {});"), ["crmRpc('something')"]);
assert.deepEqual(boundaryViolations('crmRpc("crm_delete_lead", { id })'), ['crmRpc("crm_delete_lead")']);
assert.deepEqual(boundaryViolations('getBrowserClient().rpc(`set_app_config`)'), ['rpc(`set_app_config`)']);
assert.deepEqual(boundaryViolations("read('get_finance_summary')"), ["read('get_finance_summary')"]);
assert.deepEqual(boundaryViolations('crmRpc(fn, args)'), ['crmRpc(fn)'], 'a computed name is caught too');
assert.deepEqual(boundaryViolations("crmRpc('catalogue_save_term', args); read('get_centre_lists'); rpc(name, args)"), []);
const allSources = ['CatalogueCard.jsx', 'AgeBandsCard.jsx', 'TermsCard.jsx', 'ListCardParts.jsx', 'listCards.mjs']
  .map(f => readFileSync(new URL(`../src/components/settings/${f}`, import.meta.url), 'utf8')).join('\n');
assert.deepEqual(boundaryViolations(allSources), [], 'the cards call nothing else directly');
assert.deepEqual([...new Set(directCalls(allSources).filter(c => c.fn === 'read' && c.arg !== 'name').map(c => c.arg.slice(1, -1)))].sort(), READS, 'the two reads');
assert.ok(directCalls(allSources).length >= 3, 'the scan sees the real calls');

// The cards: every « Supprimer » waits for the usage read; no age is read with Number() of a field.
for (const f of ['CatalogueCard.jsx', 'AgeBandsCard.jsx', 'TermsCard.jsx']) {
  const src = readFileSync(new URL(`../src/components/settings/${f}`, import.meta.url), 'utf8');
  assert.match(src, /usageState\(admin\.usage\)/, `${f} reads the usage state`);
  assert.match(src, /<UsageNotice state=\{usageStatus\} \/>/, `${f} says when the usage is loading or unavailable`);
  const deletes = [...src.matchAll(/>Supprimer/g)];
  assert.ok(deletes.length >= 1, f);
  for (const d of deletes) {
    const before = src.slice(Math.max(0, src.lastIndexOf('{', src.lastIndexOf('<button', d.index))), d.index);
    assert.match(before, /usageReady &&|!locked &&/, `${f}: « Supprimer » at ${d.index} waits for the usage read`);
  }
  assert.ok(!/Number\((rules|form)\.(min|max)_age\)/.test(src), `${f}: no Number() of an age field`);
}

console.log('PASS list cards follow-up: usage loading/unavailable, empty ages refused, out-of-date 22023 re-reads, half a move re-reads, direct calls caught');
console.log('PASS list cards helpers (EDL-r2 PR 3): « none » refused, usage in French, refusals in French (23505, 23503, PT409), moves, commands only');
