// The director's list cards (plan EDL-r2, PR 3): the pure helpers of src/components/settings/listCards.mjs.
// The cards themselves are walked in scripts/test-lists-cards-browser.mjs.
//   node scripts/test-list-cards.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONCURRENT_CHOICE_MESSAGE, JUST_USED_MESSAGE, RESERVED_PROGRAMME_NAME, STALE_LIST_MESSAGE,
  audienceLabel, listErrorMessage, moveChanges, needsReread, programmeNameRefusal, usageText,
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
console.log('PASS list cards helpers (EDL-r2 PR 3): « none » refused, usage in French, refusals in French (23505, 23503, PT409), moves, commands only');
