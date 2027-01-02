// The help guide (« Aide ») and the « Cours en ligne » switch: with the module off no passage
// describes an online course; with it on, the three passages read as English Hills' guide always did.
//   node scripts/test-helpdesk-online.mjs
import assert from 'node:assert/strict';
import { guideRenderer, englishHills, linkProblems, secondCentre } from './test-helpdesk-centre.mjs';

const render = await guideRenderer(process.env.HELPDESK_GUIDE_DIR || undefined);
const PASSAGES = [
  'Un cours en ligne n’en a pas ici : ses dates se modifient sur sa page Cours en ligne.',
  'une inscription finie (fin de parcours, départ, clôture de l’année, d’un cours terminé ou d’un cours en ligne)',
  'La clôture de l’année scolaire, d’un cours terminé ou d’un cours en ligne, faite par la direction',
];
const WITHOUT = [
  'facultatives pour Parcours de l’année. Les dates restent dans l’année scolaire du groupe',
  'une inscription finie (fin de parcours, départ, clôture de l’année ou d’un cours terminé)',
  'La clôture de l’année scolaire ou d’un cours terminé, faite par la direction',
];

// 1. English Hills (every switch on): the three passages, word for word.
{
  const { flat } = render(englishHills());
  for (const p of PASSAGES) assert(flat.includes(p), `English Hills keeps « ${p} »`);
}

// 2. A centre with the online module off, and English Hills with only that switch off.
for (const [label, sources] of [['second centre', secondCentre()], ['English Hills, online off', { ...englishHills(), modules: { ...englishHills().modules, online: false } }]]) {
  const { html, flat } = render(sources);
  assert.deepEqual(linkProblems(html), [], `${label}: broken in-page links`);
  assert.equal(/en ligne/i.test(flat), false, `${label}: an online course is still described: ${flat.match(/.{60}en ligne.{20}/i)?.[0]}`);
  for (const p of WITHOUT.slice(label === 'second centre' ? 0 : 1)) assert(flat.includes(p), `${label}: « ${p} »`);
}

// 3. The second centre with only the online module on: the passages come back.
{
  const { flat } = render({ ...secondCentre(), modules: { ...secondCentre().modules, online: true } });
  for (const p of PASSAGES) assert(flat.includes(p), `second centre with online on: « ${p} »`);
}

console.log('PASS helpdesk online switch: online off, no online course described; online on, the three passages as before');
