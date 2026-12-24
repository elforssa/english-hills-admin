// State records (plan NCS-r3, « The parts »): one private file per centre, written by the scripts after
// each verified step: ledger fingerprints, the nine digests, the scheduled jobs, the receipt function's
// version, the fingerprint of the Auth templates and the names of the hosting settings. No secret, no
// personal data. The folder comes from CENTRES_STATE_DIR: private (700), outside every git checkout.
// Rehearsal records (U3) live in the same folder, under rehearsals/.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPrivatePath, CENTRE_KEY, loadSchema, refuse, validateSchema } from './register.mjs';

export const DIGEST_NAMES = Object.freeze(['schemas', 'functions', 'relations', 'columns', 'constraints', 'indexes', 'policies', 'triggers', 'default_acl']);

export function stateDir(dir = process.env.CENTRES_STATE_DIR) {
  return assertPrivatePath(dir, 'the state folder (CENTRES_STATE_DIR)', { directory: true });
}

export function validateState(record) {
  const errors = validateSchema(loadSchema('state.schema.json'), record);
  if (errors.length) refuse('state-form', `the state record does not have the expected form: ${errors.slice(0, 5).join('; ')}`);
  return record;
}

const fileOf = (dir, key) => {
  if (!CENTRE_KEY.test(String(key))) refuse('centre-key-form', `${JSON.stringify(key)} is not a centre key`);
  return join(dir, `${key}.state.json`);
};

export function readState(dir, key) {
  const file = fileOf(dir, key);
  if (!existsSync(file)) return null;
  assertPrivatePath(file, `the state record of ${key}`);
  let record;
  try { record = JSON.parse(readFileSync(file, 'utf8')); } catch { refuse('state-form', `the state record of ${key} is not valid JSON`); }
  validateState(record);
  if (record.centre !== key) refuse('state-form', `the state record of ${key} names another centre`);
  return record;
}

function writePrivate(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}

export function writeState(dir, record) {
  validateState(record);
  writePrivate(fileOf(dir, record.centre), record);
  return record;
}

// What differs between a centre as read now and its state record, field by field (names only).
export function stateDifferences(record, observed) {
  const out = [];
  if (!record) return ["no state record for this centre: its ledger rows' text, jobs and settings were NOT compared (not a pass; take its baseline first)"];
  if (record.ceiling !== observed.ceiling) out.push(`ceiling ${observed.ceiling}, state record ${record.ceiling}`);
  const before = new Map(record.ledger.map(r => [r.version, r]));
  for (const row of observed.ledger) {
    const old = before.get(row.version);
    if (!old) { if (Number(row.version) <= Number(record.ceiling)) out.push(`ledger row ${row.version} is not in the state record`); continue; }
    if (old.name !== row.name || old.md5 !== row.md5) out.push(`ledger row ${row.version} differs from the state record`);
  }
  for (const version of before.keys()) if (!observed.ledger.some(r => r.version === version)) out.push(`ledger row ${version} of the state record is missing`);
  for (const name of DIGEST_NAMES) {
    const a = record.digests[name], b = observed.digests?.[name];
    if (b && (a.count !== b.count || a.md5 !== b.md5)) out.push(`digest ${name} differs from the state record`);
  }
  const jobs = list => JSON.stringify([...list].sort((x, y) => x.name.localeCompare(y.name)));
  if (observed.jobs && jobs(record.jobs) !== jobs(observed.jobs)) out.push('scheduled jobs differ from the state record');
  if (observed.function !== undefined && observed.function !== null && record.function
      && (record.function.version !== observed.function.version || record.function.verify_jwt !== observed.function.verify_jwt || record.function.slug !== observed.function.slug)) {
    out.push('receipt function version differs from the state record');
  }
  if (observed.auth_templates_sha256 && record.auth_templates_sha256 && observed.auth_templates_sha256 !== record.auth_templates_sha256) out.push('Auth templates differ from the state record');
  const env = list => JSON.stringify([...list].map(e => ({ key: e.key, targets: [...e.targets].sort() })).sort((x, y) => x.key.localeCompare(y.key)));
  if (observed.hosting_env && record.hosting_env && env(observed.hosting_env) !== env(record.hosting_env)) out.push('hosting settings differ from the state record');
  return out;
}

// ── Rehearsal records (U3) ────────────────────────────────────────────────────
export function writeRehearsal(dir, rehearsal) {
  if (!/^[0-9a-f]{64}$/.test(rehearsal.wrapper_sha256)) refuse('state-form', 'a rehearsal names the wrapper pair by its SHA-256');
  const folder = join(dir, 'rehearsals');
  if (!existsSync(folder)) mkdirSync(folder, { mode: 0o700 });
  writePrivate(join(folder, `${rehearsal.wrapper_sha256}.json`), rehearsal);
}
export function readRehearsal(dir, wrapperSha) {
  const file = join(dir, 'rehearsals', `${wrapperSha}.json`);
  if (!existsSync(file)) return null;
  assertPrivatePath(file, 'the rehearsal record');
  return JSON.parse(readFileSync(file, 'utf8'));
}
