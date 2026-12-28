#!/usr/bin/env node
// centres update — one release to every centre, database first (plan NCS-r3, U0–U9, « The release rule
// for a shared codebase », D8, D13; review note 3). One approval file names the release, the migration's
// fingerprint, the wrapper pair, the window and the centres by key; the script refuses a centre that is
// not named, and every `live` centre must be named (the code is merged only when every centre has the
// new database).
//
//   node scripts/centres/update.mjs check       --approval <file>                 U0 + U1, changes nothing
//   node scripts/centres/update.mjs rehearse    --approval <file> --stack local:<s>  U3, private local stack only
//   node scripts/centres/update.mjs apply       --approval <file>                 U0–U2 again, then U4–U6
//   node scripts/centres/update.mjs verify      --approval <file>                 U7, changes nothing
//   node scripts/centres/update.mjs after-merge --approval <file> --commit <sha>  U8, reads only
//   node scripts/centres/update.mjs function    --approval <file>                 U9, platform writes
//   node scripts/centres/update.mjs source      --slug <function>                 the function's source, for the approval
//
// Environment: as status.mjs (CENTRES_REGISTER, CENTRES_STATE_DIR, HILLS_LOCAL_STACK, CENTRES_LOCAL_ROOTS,
// SUPABASE_ACCESS_TOKEN limited to the projects of the centres named in the approval,
// CENTRES_HOSTING_TOKEN_<KEY>). The operator types the centre key before each write. No option skips the
// handshake, a dry run, the target check of a platform write or the typed confirmation.
// Exit 0: done. 3: refused before any change. 4: drift. 5: a centre failed; the report says which centres
// are upgraded, which failed (and how it stands) and which were not touched.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadWrapper, renderWrapper } from './make-wrapper.mjs';
import { assertPrivatePath, centreByKey, CentresRefusal, loadRegister, refuse, REPO_ROOT, updateOrder, validateSchema } from './lib/register.mjs';
import { readRehearsal, readState, stateDifferences, stateDir, writeRehearsal, writeState } from './lib/state.mjs';
import { assertMark, assertRegisterState, assertTokenReach, confirmKey, MARK_SQL, parseMark, parseTarget } from './lib/target.mjs';
import { databaseTransport, gitHead } from './lib/transport.mjs';
import { knownAllowed, withKnown } from './lib/known-differences.mjs';
import { checkCentre, compareDigests, defaultTransports, loadReference, observeDatabase, repoMigrations, stateRecordFrom } from './status.mjs';

const sha256 = text => createHash('sha256').update(text).digest('hex');
const MD5 = '^[0-9a-f]{32}$', SHA = '^[0-9a-f]{64}$', KEY = '^[a-z][a-z0-9]{1,15}$';
export const APPROVAL_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['version', 'release', 'migration_md5', 'wrapper', 'reference', 'precheck', 'window', 'centres', 'backup', 'function'],
  properties: {
    version: { const: 1 },
    release: { type: 'string', pattern: '^[0-9]{3,14}_[a-z0-9_]+$' },
    migration_md5: { type: 'string', pattern: MD5 },
    wrapper: { type: 'object', additionalProperties: false, required: ['dir', 'sha256'], properties: { dir: { type: 'string' }, sha256: { type: 'string', pattern: SHA } } },
    reference: { type: 'object', additionalProperties: false, required: ['pre', 'post'], properties: { pre: { type: 'string' }, post: { type: 'string' } } },
    precheck: { type: ['object', 'null'], additionalProperties: false, required: ['file', 'sha256'], properties: { file: { type: 'string' }, sha256: { type: 'string', pattern: SHA } } },
    window: { type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: { type: 'string' }, to: { type: 'string' } } },
    centres: { type: 'array', minItems: 1, items: { type: 'string', pattern: KEY } },
    // « Correct and continue » after a failure at U4–U6 (review round 1, I3): the centres already upgraded.
    upgraded: { type: 'array', items: { type: 'string', pattern: KEY } },
    backup: {
      type: 'object', additionalProperties: false, required: ['kind', 'max_age_hours'],
      properties: { kind: { enum: ['export', 'full'] }, folder: { type: 'string' }, folders: { type: 'object' }, max_age_hours: { type: 'integer' } },
    },
    function: {
      type: ['object', 'null'], additionalProperties: false, required: ['slug', 'commit', 'source_sha256'],
      properties: { slug: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, commit: { type: 'string', pattern: '^[0-9a-f]{40}$' }, source_sha256: { type: 'string', pattern: SHA } },
    },
  },
};

// ── The approval ──────────────────────────────────────────────────────────────
// The first statement of a SQL text, line comments and blank lines aside, is exactly « set transaction
// read only; » (review round 1: not merely a line somewhere in the file). A block comment before it is refused.
export function firstStatementIsReadOnly(sql) {
  const code = String(sql).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'));
  return /^set transaction read only;$/i.test(code[0] || '');
}
export function loadApproval(path, { register, now = new Date(), needWindow = false }) {
  const full = assertPrivatePath(path, 'the approval');
  let approval;
  try { approval = JSON.parse(readFileSync(full, 'utf8')); } catch { refuse('approval-form', 'the approval is not valid JSON'); }
  const errors = validateSchema(APPROVAL_SCHEMA, approval);
  if (errors.length) refuse('approval-form', `the approval does not have the expected form: ${errors.slice(0, 4).join('; ')}`);
  const at = p => (isAbsolute(p) ? p : resolve(dirname(full), p));
  // The migration in this checkout is the reviewed one; the wrapper pair is the approved one.
  const migration = repoMigrations().find(m => `${m.version}_${m.name}` === approval.release);
  if (!migration) refuse('approval-migration', `migration ${approval.release} is not in this checkout`);
  if (migration.md5 !== approval.migration_md5) refuse('approval-migration', 'the migration in this checkout is not the approved file (MD5)');
  const wrapper = loadWrapper(at(approval.wrapper.dir));
  if (wrapper.sha256 !== approval.wrapper.sha256) refuse('approval-wrapper', 'the wrapper pair is not the approved one (SHA-256)');
  if (`${wrapper.version}_${wrapper.name}` !== approval.release || wrapper.migration_md5 !== approval.migration_md5) refuse('approval-wrapper', 'the wrapper pair was generated from another migration');
  if (wrapper.expect !== 'live') refuse('approval-wrapper', 'centres update applies a wrapper that expects live centres');
  const pre = loadReference({ referenceFile: at(approval.reference.pre) });
  const post = loadReference({ referenceFile: at(approval.reference.post) });
  if (pre.ceiling !== wrapper.prev || post.ceiling !== wrapper.version) refuse('approval-reference', 'the clean builds are not at the previous and the new ceiling');
  let precheck = null;
  if (approval.precheck) {
    precheck = readFileSync(at(approval.precheck.file), 'utf8');
    if (sha256(precheck) !== approval.precheck.sha256) refuse('approval-precheck', 'the pre-check file is not the approved one (SHA-256)');
    if (!firstStatementIsReadOnly(precheck)) refuse('approval-precheck', 'the pre-check\'s first statement is « set transaction read only; » (comments aside)');
  }
  const from = new Date(approval.window.from), to = new Date(approval.window.to);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) refuse('approval-form', 'the window is two times, the first before the second');
  if (needWindow && (now < from || now > to)) refuse('approval-window', 'now is outside the approved window');
  // Every centre named exists and is live; every live centre is named; no centre is named twice.
  if (new Set(approval.centres).size !== approval.centres.length) refuse('approval-form', 'a centre is named twice');
  for (const key of approval.centres) assertRegisterState(centreByKey(register, key), 'live');
  const order = updateOrder(register);
  const missing = order.filter(c => !approval.centres.includes(c.key));
  if (missing.length) refuse('approval-centres', `every live centre must be named in the approval (${missing.map(c => c.key).join(', ')} is not)`);
  const upgraded = approval.upgraded || [];
  if (new Set(upgraded).size !== upgraded.length) refuse('approval-form', 'a centre is named twice among the upgraded');
  for (const key of upgraded) if (!approval.centres.includes(key)) refuse('approval-upgraded', `${key} is named as upgraded but not among the centres of the approval`);
  if (!Number.isInteger(approval.backup.max_age_hours) || approval.backup.max_age_hours < 1 || approval.backup.max_age_hours > 720) refuse('approval-form', 'backup.max_age_hours is a whole number of hours from 1 to 720');
  return { approval, wrapper, pre, post, precheck, order, at, upgraded, setupAside: register.centres.filter(c => c.state === 'setup').map(c => c.key) };
}

// ── U2: backups as the rule says ──────────────────────────────────────────────
function verifySums(folder, what) {
  const dir = assertPrivatePath(folder, what, { directory: true });
  let sums;
  try { sums = readFileSync(join(dir, 'SHA256SUMS'), 'utf8'); } catch { refuse('backup-sums', `${what} holds no SHA256SUMS`); }
  const lines = sums.split('\n').filter(Boolean);
  if (!lines.length) refuse('backup-sums', `${what}: SHA256SUMS is empty`);
  for (const line of lines) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
    if (!m || m[2].includes('..') || isAbsolute(m[2])) refuse('backup-sums', `${what}: SHA256SUMS has a line of another form`);
    let actual;
    try { actual = sha256(readFileSync(join(dir, m[2]))); } catch { refuse('backup-sums', `${what}: a file listed in SHA256SUMS is missing`); }
    if (actual !== m[1]) refuse('backup-sums', `${what}: a file differs from SHA256SUMS`);
  }
  return lines.length;
}
// Each backup folder carries a record beside its SHA256SUMS, written and signed off by the operator
// (review round 1, I4; the release kit's own files are not changed): which centre (or, for an export, which
// clean build) it belongs to, when it was taken, that its restore was proved, and the SHA-256 of the
// SHA256SUMS it vouches for, so that the record cannot be moved to another folder or survive a change of it.
export const BACKUP_RECORD = 'BACKUP.json';
export const BACKUP_RECORD_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['version', 'kind', 'centre', 'supabase_ref', 'ceiling', 'taken_at', 'restore_proved', 'sums_sha256', 'signed_off_by'],
  properties: {
    version: { const: 1 },
    kind: { enum: ['export', 'full'] },
    centre: { type: ['string', 'null'], pattern: KEY },
    supabase_ref: { type: ['string', 'null'] },
    ceiling: { type: 'string', pattern: '^[0-9]{3,14}$' },
    taken_at: { type: 'string' },
    restore_proved: {
      type: ['object', 'null'], additionalProperties: false, required: ['at', 'how'],
      properties: { at: { type: 'string' }, how: { type: 'string', pattern: '^.{4,200}$' } },
    },
    sums_sha256: { type: 'string', pattern: SHA },
    signed_off_by: { type: 'string', pattern: '^.{2,80}$' },
  },
};
function readBackupRecord(dir, what) {
  let record;
  try { record = JSON.parse(readFileSync(join(dir, BACKUP_RECORD), 'utf8')); } catch { refuse('backup-record', `${what} holds no readable ${BACKUP_RECORD} (the operator's signed-off record beside SHA256SUMS)`); }
  const errors = validateSchema(BACKUP_RECORD_SCHEMA, record);
  if (errors.length) refuse('backup-record', `${what}: ${BACKUP_RECORD} does not have the expected form: ${errors.slice(0, 3).join('; ')}`);
  if (record.sums_sha256 !== sha256(readFileSync(join(dir, 'SHA256SUMS')))) refuse('backup-record', `${what}: ${BACKUP_RECORD} vouches for another SHA256SUMS`);
  return record;
}
function assertBackupDate(record, { now, maxAgeHours, what }) {
  const taken = new Date(record.taken_at);
  if (Number.isNaN(taken.getTime()) || taken > now) refuse('backup-date', `${what}: the date it was taken is not a past time`);
  if (now - taken > maxAgeHours * 3600 * 1000) refuse('backup-date', `${what} is older than the ${maxAgeHours} hour(s) the approval allows`);
}
export function checkBackup(loaded, { now = new Date() } = {}) {
  const { approval, order, at, pre } = loaded;
  const upgraded = new Set(loaded.upgraded || []);
  const maxAgeHours = approval.backup.max_age_hours;
  if (approval.backup.kind === 'export') {
    if (!approval.backup.folder) refuse('backup-missing', 'the export of the objects the release replaces is named by its folder');
    const dir = assertPrivatePath(at(approval.backup.folder), 'the export folder', { directory: true });
    const files = verifySums(dir, 'the export folder');
    const record = readBackupRecord(dir, 'the export folder');
    if (record.kind !== 'export' || record.centre !== null || record.supabase_ref !== null) refuse('backup-record', 'the export folder\'s record is not that of an export from the clean build');
    if (record.ceiling !== pre.ceiling) refuse('backup-record', `the export was taken from a clean build at ${record.ceiling}, not at ${pre.ceiling}`);
    assertBackupDate(record, { now, maxAgeHours, what: 'the export' });
    return [`one export from the clean build at ${record.ceiling} serves every centre: ${files} file(s) verified, taken ${record.taken_at}, signed off`];
  }
  const folders = approval.backup.folders || {};
  const out = [];
  const seen = new Map();
  for (const centre of order) {
    if (upgraded.has(centre.key)) { out.push(`${centre.key}: upgraded earlier; nothing is written to it, no backup needed`); continue; }
    if (!folders[centre.key]) {
      if (centre.kind === 'demo') { out.push(`${centre.key}: invented data, no dump`); continue; }
      refuse('backup-missing', `the full backup of ${centre.key} is not named`);
    }
    const what = `the backup folder of ${centre.key}`;
    const dir = assertPrivatePath(at(folders[centre.key]), what, { directory: true });
    const real = realpathSync(dir);
    if (seen.has(real)) refuse('backup-shared', `one folder is named for ${seen.get(real)} and ${centre.key}`);
    seen.set(real, centre.key);
    const files = verifySums(dir, what);
    const record = readBackupRecord(dir, what);
    if (record.kind !== 'full' || record.centre !== centre.key || record.supabase_ref !== centre.supabase_ref) refuse('backup-record', `${what} is recorded as belonging to another centre or project`);
    if (record.ceiling !== pre.ceiling) refuse('backup-record', `${what} was taken at ${record.ceiling}, not at ${pre.ceiling}`);
    assertBackupDate(record, { now, maxAgeHours, what });
    const proved = record.restore_proved && new Date(record.restore_proved.at);
    if (!proved || Number.isNaN(proved.getTime()) || proved < new Date(record.taken_at) || proved > now) refuse('backup-restore', `${what}: its restore is not recorded as proved after it was taken`);
    out.push(`${centre.key}: ${files} file(s) verified, taken ${record.taken_at}, restore proved ${record.restore_proved.at}, signed off`);
  }
  return out;
}

// ── U9: the reviewed source of the function (review round 1, I2) ─────────────
// Everything the deployment takes in: the function's folder (every file on disk, whatever git ignores), the
// files of supabase/functions it imports by a relative path (followed through), the import map or Deno
// file of supabase/functions if there is one, and the function's section of supabase/config.toml. The
// fingerprint is the SHA-256 of the sorted « path NUL sha256(content) » lines; it is computed from the
// working tree and from the approved commit, and both must equal the approval.
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
const CODE_RE = /\.(m?[jt]sx?|json)$/;
function treeReader(root) {
  return {
    exists: path => existsSync(join(root, path)),
    list: dir => {
      const out = [];
      const walk = d => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) (e.isDirectory() ? walk(posix.join(d, e.name)) : out.push(posix.join(d, e.name))); };
      walk(dir);
      return out;
    },
    read: path => readFileSync(join(root, path)),
  };
}
function commitReader(root, commit) {
  const git = (args, opts = {}) => spawnSync('git', args, { cwd: root, maxBuffer: 64 * 1024 * 1024, ...opts });
  return {
    exists: path => git(['cat-file', '-e', `${commit}:${path}`]).status === 0,
    list: dir => String(git(['ls-tree', '-r', '--name-only', commit, '--', `${dir}/`], { encoding: 'utf8' }).stdout).split('\n').filter(Boolean),
    read: path => { const r = git(['show', `${commit}:${path}`]); if (r.status !== 0) refuse('function-source', `${path} is not in commit ${commit.slice(0, 12)}`); return r.stdout; },
  };
}
function sourceFiles(slug, reader) {
  const folder = `supabase/functions/${slug}`;
  if (!reader.exists(folder)) refuse('function-source', `the function folder ${folder} does not exist`);
  const files = new Map();
  const queue = reader.list(folder);
  while (queue.length) {
    const path = queue.shift();
    if (files.has(path)) continue;
    files.set(path, reader.read(path));
    if (!CODE_RE.test(path)) continue;
    for (const m of String(files.get(path)).matchAll(IMPORT_RE)) {
      const target = posix.normalize(posix.join(posix.dirname(path), m[1]));
      if (!target.startsWith('supabase/functions/')) refuse('function-source', `${path} imports ${m[1]}, outside supabase/functions: the deployment's input is not known`);
      if (!reader.exists(target)) refuse('function-source', `${path} imports ${m[1]}, which does not exist`);
      if (!files.has(target)) queue.push(target);
    }
  }
  for (const shared of ['supabase/functions/import_map.json', 'supabase/functions/deno.json', 'supabase/functions/deno.jsonc']) if (reader.exists(shared)) files.set(shared, reader.read(shared));
  if (reader.exists('supabase/config.toml')) {
    const section = new RegExp(`^\\[functions\\.${slug}\\][\\s\\S]*?(?=^\\[|(?![\\s\\S]))`, 'm').exec(String(reader.read('supabase/config.toml')))?.[0];
    if (section) files.set(`supabase/config.toml#functions.${slug}`, Buffer.from(section.trim()));
  }
  return files;
}
export function sourceFingerprint(files) {
  return sha256([...files.entries()].map(([p, b]) => `${p}\0${createHash('sha256').update(b).digest('hex')}\n`).sort().join(''));
}
export function functionSource(slug, { root = REPO_ROOT, commit = null } = {}) {
  const files = sourceFiles(slug, commit ? commitReader(root, commit) : treeReader(root));
  return { files: [...files.keys()].sort(), sha256: sourceFingerprint(files) };
}
// Refuses before any platform call unless the checkout holds exactly the approved source, nothing
// changed, added or ignored in it, and the approved commit holds that same source.
export function assertFunctionSource(fn, { root = REPO_ROOT } = {}) {
  if (spawnSync('git', ['cat-file', '-e', `${fn.commit}^{commit}`], { cwd: root }).status !== 0) refuse('function-commit', `the approved commit ${fn.commit.slice(0, 12)} is not in this repository`);
  const work = functionSource(fn.slug, { root });
  const paths = [...new Set([`supabase/functions/${fn.slug}`, ...work.files.map(f => f.replace(/#.*$/, ''))])];
  const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--ignored', '--', ...paths], { cwd: root, encoding: 'utf8' }).trim();
  if (dirty) refuse('function-source-dirty', `the checkout differs from its commit in the function's source (${dirty.split('\n').length} path(s) changed, untracked or ignored)`);
  if (work.sha256 !== fn.source_sha256) refuse('function-source', 'the function\'s source in this checkout is not the approved one (fingerprint)');
  if (functionSource(fn.slug, { root, commit: fn.commit }).sha256 !== fn.source_sha256) refuse('function-commit', 'the approved commit does not hold the approved source of the function');
  return work;
}

// ── Pieces shared by the commands ─────────────────────────────────────────────
const sentinel = (out, version, key) => new RegExp(`DRYRUN_OK all ${version} guards passed; centre=${key}(\\b|$)`).test(out);
// The guard that stopped a wrapper, or the database's first error line (cut short; no values are printed by
// the wrapper's own messages).
const guardName = out => /R2_(PRE|POST)_[A-Z_]+/.exec(out)?.[0] || (String(out).split('\n').find(l => /ERROR:/.test(l)) || 'error').replace(/^.*ERROR:\s*/, '').slice(0, 160);

// At `ceiling` and equal to the clean build `digests`. `known` is the form required (lib/known-differences.mjs):
// false, the clean build exactly; true, the clean build plus exactly the known difference. A centre keeps the
// form it had before the release: a release that adds, removes or changes the known triggers is caught.
export function sameAs(observed, ceiling, digests, known = false) {
  if (observed.ceiling !== ceiling) return false;
  const c = compareDigests(observed.digests, digests, { allowKnown: known });
  return c.drift.length === 0 && c.known === known;
}

// « Correct and continue » (review round 1, I3): a centre the approval names as upgraded is proved, read
// only, to hold this release exactly: at the new ceiling, its last ledger row the approved migration's
// text, the nine digests of the clean build after, the mark unchanged, and a state record written by this
// release that agrees with all of it. It is then skipped and never written to. If it received another text
// of the migration, the case is the restore or a new migration, never a continuation.
//
// An apply stopped between its commit and its state record (owner, 2026-12-25: « Add the fix »): the
// centre holds the release, its record is still the one before. It is accepted only when the database
// proves the release (the approved text in one part, the nine digests of the clean build after, the mark
// unchanged, every other check of the centre) AND the record is exactly the old clean-build record (the
// previous ceiling, the digests of the clean build before, every other field equal to what is read now).
// Nothing is written to the centre; `apply` writes the local record it would have written, `check` only
// reports it. A missing record, or a record of another release or ceiling, stays refused.
async function proveUpgraded(centre, loaded, { dir, makeTransports }) {
  const t = makeTransports(centre);
  const observed = observeDatabase(t.db);
  const row = observed.ledger.find(r => r.version === loaded.wrapper.version);
  if (row && (row.parts !== 1 || row.md5 !== loaded.approval.migration_md5)) {
    refuse('continue-text-differs', `${centre.key} received another text of ${loaded.approval.release} than the approved one: continuing is refused (that case is the release's restore, or a new migration)`);
  }
  const state = readState(dir, centre.key);
  const step = `update:${loaded.approval.release}`;
  if (state && state.step !== step && row && state.ceiling === loaded.pre.ceiling) {
    const r = await checkCentre(centre, { ...t, reference: loaded.post, expectedCeiling: loaded.post.ceiling, state: undefined });
    // The record before, as the clean build at the previous ceiling; with the known difference when the
    // centre holds it now (its record then holds it too), computed from the pre-image's trigger entries.
    let preDigests = loaded.pre.digests;
    if (r.known.length) {
      const triggers = withKnown(loaded.pre.digests.triggers);
      if (!triggers) refuse('reference-entries', 'the pre-image digests file holds no trigger entries: take it again with status.mjs digests (2026-12-27 or later)');
      preDigests = { ...loaded.pre.digests, triggers };
    }
    const before = { ...r.observed, ceiling: loaded.pre.ceiling, ledger: r.observed.ledger.filter(l => l.version !== loaded.wrapper.version), digests: preDigests };
    const drift = [...r.drift, ...stateDifferences(state, before).map(d => `named as upgraded after a stopped apply, but its state record is not exactly the one before this release: ${d}`)];
    if (drift.length) return { drift };
    return { drift, complete: { ...stateRecordFrom(centre, r.observed, step), function: state.function ?? null, auth_templates_sha256: state.auth_templates_sha256 ?? null, hosting_env: state.hosting_env ?? null } };
  }
  const r = await checkCentre(centre, { ...t, reference: loaded.post, expectedCeiling: loaded.post.ceiling, state });
  const drift = [...r.drift];
  if (!row || observed.ceiling !== loaded.post.ceiling) drift.push(`named as upgraded, but its ledger is at ${observed.ceiling}, not ${loaded.post.ceiling}`);
  if (state && state.step !== step) drift.push(`named as upgraded, but its state record was not written by this release (${state.step})`);
  return { drift };
}

async function fleetCheck(loaded, { dir, makeTransports, io, reference, expectedCeiling, label, completions = null }) {
  let drifted = 0;
  const upgraded = new Set(reference === loaded.pre ? loaded.upgraded : []);
  for (const centre of loaded.order) {
    if (upgraded.has(centre.key)) {
      const { drift, complete } = await proveUpgraded(centre, loaded, { dir, makeTransports });
      for (const line of drift) io.log(`DRIFT ${centre.key}: ${line}`);
      if (drift.length) drifted++;
      else if (complete) {
        if (completions) completions.set(centre.key, complete);
        io.log(`OK    ${centre.key}: upgraded earlier, its apply stopped before the state record: at ${loaded.post.ceiling} with the approved text, equal to the clean build after; its record is exactly the one before this release. ${completions ? 'apply writes the record of this release' : 'check writes nothing; apply writes the record of this release'}; nothing is sent to it`);
      } else io.log(`OK    ${centre.key}: upgraded earlier: at ${loaded.post.ceiling} with the approved text, equal to the clean build after and to its state record; it is skipped`);
      continue;
    }
    const r = await checkCentre(centre, { ...makeTransports(centre), reference, expectedCeiling, state: readState(dir, centre.key) });
    for (const line of r.drift) io.log(`DRIFT ${centre.key}: ${line}`);
    if (r.drift.length) drifted++;
    else io.log(`OK    ${centre.key}: ${label}`);
    // The known difference is never silent (lib/known-differences.mjs): its own line, as status prints it.
    if (!r.drift.length) for (const line of r.known) io.log(`KNOWN ${centre.key}: ${line}`);
  }
  for (const key of loaded.setupAside) io.log(`ASIDE ${key}: being set up; left aside by this release (it catches up before its handover)`);
  return drifted;
}

function runPrechecks(loaded, { makeTransports, io }) {
  if (!loaded.precheck) { io.log('U1: the release has no data pre-check'); return true; }
  let ok = true;
  for (const centre of loaded.order) {
    if (loaded.upgraded.includes(centre.key)) { io.log(`SKIP  ${centre.key}: upgraded earlier; the pre-check is for centres still at ${loaded.pre.ceiling}`); continue; }
    const raw = makeTransports(centre).db.read(loaded.precheck);
    let result;
    try { result = JSON.parse(raw); } catch { refuse('precheck-form', `the pre-check on ${centre.key} did not print one JSON line`); }
    if (typeof result?.ok !== 'boolean' || typeof result?.counts !== 'object') refuse('precheck-form', 'a pre-check prints {"ok": boolean, "counts": {…}}');
    const counts = Object.entries(result.counts).map(([k, v]) => `${k}=${Number(v)}`).join(' ');
    io.log(`${result.ok ? 'OK   ' : 'STOP '} ${centre.key}: pre-check ${counts}`);
    if (!result.ok) ok = false;
  }
  return ok;
}

// ── Commands ──────────────────────────────────────────────────────────────────
async function cmdCheck(loaded, ctx) {
  // ctx.completions (apply only): the records of centres whose earlier apply stopped before its record.
  await assertApprovalReach(loaded, ctx);
  const drifted = await fleetCheck(loaded, { ...ctx, reference: loaded.pre, expectedCeiling: loaded.pre.ceiling, label: `at ${loaded.pre.ceiling}, equal to the clean build and to its state record` });
  if (drifted) { ctx.io.log(`STOP U0: drift on ${drifted} centre(s); nothing was changed`); return 4; }
  if (!runPrechecks(loaded, ctx)) { ctx.io.log('STOP U1: a centre fails the release\'s pre-check; nothing was changed'); return 4; }
  ctx.io.log('U0 and U1 passed on every centre; nothing was changed');
  return 0;
}

async function cmdRehearse(loaded, { args, register, dir, env, io, inspect }) {
  const target = parseTarget(args.stack);
  if (target.kind !== 'local') refuse('rehearsal-not-local', 'the rehearsal runs on a private local stack only');
  if (register.centres.some(c => c.supabase_ref === args.stack)) refuse('rehearsal-is-centre', 'the rehearsal stack is a centre of the register');
  const db = databaseTransport(args.stack, { env, inspect });
  const before = observeDatabase(db);
  if (!before.mark || before.mark.state !== 'live' || !before.mark.centre_key) refuse('rehearsal-mark', 'the rehearsal stack needs a mark live with a key');
  if (!sameAs(before, loaded.pre.ceiling, loaded.pre.digests)) refuse('rehearsal-stack', `the rehearsal stack is not a clean build at ${loaded.pre.ceiling}`);
  const key = before.mark.centre_key;
  const dry = db.run(renderWrapper(loaded.wrapper.dryrun, key));
  if (!sentinel(dry.stdout + dry.stderr, loaded.wrapper.version, key)) refuse('rehearsal-dry', `the dry run did not end in DRYRUN_OK (${guardName(dry.stderr)})`);
  if (!sameAs(observeDatabase(db), loaded.pre.ceiling, loaded.pre.digests)) refuse('rehearsal-dry', 'the dry run left a change');
  const apply = db.run(renderWrapper(loaded.wrapper.apply, key));
  if (apply.status !== 0) refuse('rehearsal-apply', `the apply failed (${guardName(apply.stderr)})`);
  if (!sameAs(observeDatabase(db), loaded.post.ceiling, loaded.post.digests)) refuse('rehearsal-apply', 'after the apply the stack is not the clean build at the new ceiling');
  const again = db.run(renderWrapper(loaded.wrapper.apply, key));
  if (again.status === 0 || !/R2_PRE_LEDGER/.test(again.stderr)) refuse('rehearsal-second-apply', 'a second apply was not refused by the ledger guard');
  if (!sameAs(observeDatabase(db), loaded.post.ceiling, loaded.post.digests)) refuse('rehearsal-second-apply', 'the refused second apply left a change');
  writeRehearsal(dir, { wrapper_sha256: loaded.wrapper.sha256, release: loaded.approval.release, stack: args.stack, at: new Date().toISOString(), commit: gitHead(), dry: 'DRYRUN_OK', apply: 'ok', second_apply: 'refused R2_PRE_LEDGER' });
  io.log(`U3 rehearsal on ${args.stack}: dry run DRYRUN_OK, apply ok, second apply refused by the ledger guard`);
  return 0;
}

// The projects the Supabase token must reach, exactly: the centres named in the approval that have a
// platform (hosted projects). The same list for every command, U9 included (review round 1).
const approvalRefs = (loaded, makeTransports) => loaded.order.filter(c => makeTransports(c).platform).map(c => c.supabase_ref);
async function assertApprovalReach(loaded, { makeTransports }) {
  const refs = approvalRefs(loaded, makeTransports);
  if (!refs.length) return;
  const first = loaded.order.find(c => c.supabase_ref === refs[0]);
  assertTokenReach(await makeTransports(first).platform.listProjects(), refs, 'approval');
}

async function cmdApply(loaded, ctx) {
  const { dir, io, makeTransports } = ctx;
  const completions = new Map();
  const code = await cmdCheck(loaded, { ...ctx, completions });
  if (code) return code;
  // Every centre upgraded earlier and at least one record to complete (the stop came on the last, or only,
  // centre): nothing is sent to any centre, so no backup or rehearsal is needed; the proven records are
  // written and the run points to verify. With nothing to complete, the refusal below stays as it was.
  if (loaded.order.every(c => loaded.upgraded.includes(c.key)) && completions.size) {
    io.log('U2–U3 not needed: every centre was upgraded earlier and nothing is sent to any of them');
    for (const centre of loaded.order) {
      io.log(`SKIP  ${centre.key}: upgraded earlier (proved at U0); nothing is sent to it`);
      if (completions.has(centre.key)) {
        writeState(dir, completions.get(centre.key));
        io.log(`RECORD ${centre.key}: its earlier apply stopped before the state record; the record of ${loaded.approval.release} is written now (local file only)`);
      }
    }
    io.log(`U4–U6: nothing applied; ${completions.size} state record(s) completed (${[...completions.keys()].join(', ')}); every centre was upgraded earlier. Next: verify (U7), then the merge as the approval says.`);
    return 0;
  }
  for (const line of checkBackup(loaded, { now: ctx.now })) io.log(`U2 ${line}`);
  if (!readRehearsal(dir, loaded.wrapper.sha256)) refuse('rehearsal-missing', 'U3: this wrapper pair has not been rehearsed on a private local stack');
  if (loaded.order.every(c => loaded.upgraded.includes(c.key))) refuse('approval-upgraded', 'every centre is named as upgraded: nothing to apply (run verify)');
  const { version } = loaded.wrapper;
  const done = [];
  for (const [i, centre] of loaded.order.entries()) {
    if (loaded.upgraded.includes(centre.key)) {
      done.push(centre.key);
      io.log(`SKIP  ${centre.key}: upgraded earlier (proved at U0); nothing is sent to it`);
      if (completions.has(centre.key)) {
        writeState(dir, completions.get(centre.key));
        io.log(`RECORD ${centre.key}: its earlier apply stopped before the state record; the record of ${loaded.approval.release} is written now (local file only)`);
      }
      continue;
    }
    const { db } = makeTransports(centre);
    const untouched = loaded.order.slice(i + 1).map(c => c.key);
    const stop = (what, standing) => {
      io.log(`FAIL  ${centre.key}: ${what}`);
      io.log(`      ${centre.key} ${standing}`);
      io.log(`      upgraded: ${done.join(', ') || 'none'}; not touched: ${untouched.join(', ') || 'none'}. The merge waits; what follows is the owner's decision.`);
      return 5;
    };
    // Target check: the mark through this centre's own reference.
    try { assertMark(parseMark(db.read(MARK_SQL)), { key: centre.key, state: 'live' }); } catch (error) {
      return stop(error.message, 'is unchanged (nothing was sent to it)');
    }
    // The form of the catalogue before the release (lib/known-differences.mjs): kept through the release.
    const known = compareDigests(observeDatabase(db).digests, loaded.pre.digests, { allowKnown: knownAllowed(centre) }).known;
    if (known) io.log(`KNOWN ${centre.key}: the known trigger difference is there before the release; it must be there, unchanged, after it`);
    const dry = db.run(renderWrapper(loaded.wrapper.dryrun, centre.key));
    const afterDry = observeDatabase(db);
    if (!sentinel(dry.stdout + dry.stderr, version, centre.key)) {
      return stop(`the dry run did not end in DRYRUN_OK (${guardName(dry.stderr)})`, sameAs(afterDry, loaded.pre.ceiling, loaded.pre.digests, known) ? 'is unchanged' : 'DIFFERS from the clean build: report it');
    }
    if (!sameAs(afterDry, loaded.pre.ceiling, loaded.pre.digests, known)) return stop('the dry run left a change', 'DIFFERS from the clean build: report it');
    io.log(`DRY   ${centre.key}: DRYRUN_OK all ${version} guards passed`);
    try { await confirmKey(io, centre.key, `the apply of ${loaded.approval.release}`); } catch (error) {
      return stop(error.message, 'is unchanged (only its dry run ran)');
    }
    const apply = db.run(renderWrapper(loaded.wrapper.apply, centre.key));
    const after = observeDatabase(db);
    if (apply.status !== 0) {
      return stop(`the apply failed (${guardName(apply.stderr)})`, sameAs(after, loaded.pre.ceiling, loaded.pre.digests, known) ? `is unchanged (at ${loaded.pre.ceiling})` : 'DIFFERS from the clean build: report it');
    }
    if (!sameAs(after, loaded.post.ceiling, loaded.post.digests, known) || after.mark?.centre_key !== centre.key || after.mark?.state !== 'live') {
      return stop('after the apply the centre is not the clean build at the new ceiling', 'was changed: report it');
    }
    const previous = readState(dir, centre.key);
    writeState(dir, { ...stateRecordFrom(centre, after, `update:${loaded.approval.release}`), function: previous?.function ?? null, auth_templates_sha256: previous?.auth_templates_sha256 ?? null, hosting_env: previous?.hosting_env ?? null });
    done.push(centre.key);
    io.log(`APPLY ${centre.key}: at ${version}, nine digests equal the clean build${known ? ' (the known trigger difference kept, unchanged)' : ''}; state record written`);
  }
  const skipped = done.filter(k => loaded.upgraded.includes(k));
  io.log(`U4–U6 done on ${done.length} centre(s): ${done.join(', ')}${skipped.length ? ` (${skipped.join(', ')} upgraded earlier, not written to)` : ''}${completions.size ? `; state record completed for ${[...completions.keys()].join(', ')}` : ''}. Next: verify (U7), then the merge as the approval says.`);
  return 0;
}

async function cmdVerify(loaded, ctx) {
  await assertApprovalReach(loaded, ctx);
  const drifted = await fleetCheck(loaded, { ...ctx, reference: loaded.post, expectedCeiling: loaded.post.ceiling, label: `at ${loaded.post.ceiling}, equal to the clean build and to its state record` });
  if (drifted) { ctx.io.log(`STOP U7: ${drifted} centre(s) not at the new ceiling or different`); return 4; }
  ctx.io.log(`U7: every centre at ${loaded.post.ceiling}, no difference`);
  return 0;
}

async function cmdAfterMerge(loaded, ctx) {
  const { args, io, makeTransports, dir } = ctx;
  if (!/^[0-9a-f]{40}$/.test(args.commit || '')) refuse('usage', 'after-merge needs --commit <40-character SHA>');
  await assertApprovalReach(loaded, ctx);
  let bad = 0;
  for (const centre of loaded.order) {
    const t = makeTransports(centre);
    if (!t.hosting) { io.log(`SKIP  ${centre.key}: no hosting to read (local stack)`); continue; }
    const project = await t.hosting.project();
    const [latest] = await t.hosting.deployments(project.id, 'production');
    if (!latest || latest.state !== 'READY' || latest.sha !== args.commit) { io.log(`STOP  ${centre.key}: the production deployment is not Ready on the merged commit`); bad++; continue; }
    const r = await checkCentre(centre, { ...t, reference: loaded.post, expectedCeiling: loaded.post.ceiling, state: readState(dir, centre.key) });
    for (const line of r.drift) io.log(`DRIFT ${centre.key}: ${line}`);
    if (r.drift.length) bad++; else io.log(`OK    ${centre.key}: Ready on the merged commit; anonymous checks pass`);
  }
  return bad ? 4 : 0;
}

// U9: the function, per centre in the same order. A platform write: no dry form; its target check is
// the register line, the mark through the centre's own reference, the token's reach, the mark again
// immediately before, and the typed key; the version is read back after (plan « Platform writes »,
// test platform-target-u9).
async function cmdFunction(loaded, ctx) {
  const { io, makeTransports, dir } = ctx;
  if (!loaded.approval.function) refuse('approval-function', 'the approval does not name a function to deploy');
  const { slug } = loaded.approval.function;
  // Before any platform call: the checkout holds exactly the reviewed source (I2).
  const source = assertFunctionSource(loaded.approval.function);
  io.log(`U9 source of ${slug}: ${source.files.length} file(s), fingerprint ${source.sha256.slice(0, 12)}… = the approval, held by commit ${loaded.approval.function.commit.slice(0, 12)}`);
  const allowed = approvalRefs(loaded, makeTransports);
  const done = [];
  for (const [i, centre] of loaded.order.entries()) {
    const t = makeTransports(centre);
    let before;
    try {
      if (!t.platform) refuse('platform-local', `${centre.key}: no platform to deploy to`);
      // The pinned CLI and a token of the form it accepts, before any request (follow-up of #275).
      t.platform.deployCheck();
      // The target checks that need no platform request come first: the register line, then the mark
      // through this centre's own database reference. A mismatch records no platform request at all.
      assertRegisterState(centre, 'live');
      assertMark(parseMark(t.db.read(MARK_SQL)), { key: centre.key, state: 'live' });
      assertTokenReach(await t.platform.listProjects(), allowed, 'approval');
      before = await t.platform.functionVersion(slug);
      // Immediately before the call: the mark again, through the same reference, and the typed key.
      assertMark(parseMark(t.db.read(MARK_SQL)), { key: centre.key, state: 'live' });
      await confirmKey(io, centre.key, `the deployment of ${slug}`);
    } catch (error) {
      if (!done.length) throw error;
      io.log(`FAIL  ${centre.key}: ${error.message}; nothing was sent to it. Upgraded: ${done.join(', ')}; not touched: ${loaded.order.slice(i + 1).map(c => c.key).join(', ') || 'none'}`);
      return 5;
    }
    try { await t.platform.deployFunction(slug); } catch (error) {
      const now = await t.platform.functionVersion(slug).catch(() => null);
      io.log(`FAIL  ${centre.key}: ${error.message}; it runs version ${now ? now.version : 'unknown'} (before: ${before.version}). Upgraded: ${done.join(', ') || 'none'}; not touched: ${loaded.order.slice(i + 1).map(c => c.key).join(', ') || 'none'}`);
      return 5;
    }
    const after = await t.platform.functionVersion(slug);
    if (after.version <= before.version || after.verify_jwt) {
      io.log(`FAIL  ${centre.key}: read back version ${after.version}${after.verify_jwt ? ' with the JWT check on' : ''} (before: ${before.version}); stop`);
      return 5;
    }
    const state = readState(dir, centre.key);
    if (state) writeState(dir, { ...state, updated_at: new Date().toISOString(), commit: gitHead(), step: `function:${slug}`, function: after });
    done.push(centre.key);
    io.log(`DEPLOY ${centre.key}: ${slug} version ${before.version} → ${after.version}, no JWT check`);
  }
  return 0;
}

// ── Command line ──────────────────────────────────────────────────────────────
export function parseArgs(argv) {
  const [command, ...rest] = argv;
  const args = { command };
  const names = { '--approval': 'approval', '--stack': 'stack', '--commit': 'commit', '--slug': 'slug' };
  for (let i = 0; i < rest.length; i += 2) {
    if (!names[rest[i]] || rest[i + 1] === undefined) refuse('usage', `unknown or incomplete option ${rest[i]}`);
    args[names[rest[i]]] = rest[i + 1];
  }
  if (command === 'source') {
    if (!args.slug || args.approval) refuse('usage', 'update.mjs source --slug <function>');
    return args;
  }
  if (!['check', 'rehearse', 'apply', 'verify', 'after-merge', 'function'].includes(command)) refuse('usage', 'update.mjs check|rehearse|apply|verify|after-merge|function --approval <file>, or source --slug <function>');
  if (!args.approval) refuse('usage', '--approval <file> is required');
  return args;
}

export function stdinIo() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  const lines = [];
  const waiting = [];
  rl.on('line', line => (waiting.length ? waiting.shift()(line) : lines.push(line)));
  rl.on('close', () => { while (waiting.length) waiting.shift()(''); });
  return {
    log: (...a) => console.log(...a),
    ask: question => { process.stdout.write(question); return lines.length ? Promise.resolve(lines.shift()) : new Promise(r => waiting.push(r)); },
    close: () => rl.close(),
  };
}

export async function main(argv, { env = process.env, io, makeTransports, now = new Date(), inspect } = {}) {
  const args = parseArgs(argv);
  if (args.command === 'source') {
    // For the approval: the commit and the fingerprint of the function's source as this checkout holds it.
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const source = assertFunctionSource({ slug: args.slug, commit: head, source_sha256: functionSource(args.slug).sha256 });
    for (const f of source.files) io.log(`  ${f}`);
    io.log(JSON.stringify({ slug: args.slug, commit: head, source_sha256: source.sha256 }));
    return 0;
  }
  const register = loadRegister(env.CENTRES_REGISTER);
  const dir = stateDir(env.CENTRES_STATE_DIR);
  const loaded = loadApproval(args.approval, { register, now, needWindow: ['apply', 'function'].includes(args.command) });
  const ctx = { args, register, dir, env, io, inspect, now, makeTransports: makeTransports || (c => defaultTransports(c, { env })) };
  io.log(`release ${loaded.approval.release}: ${loaded.order.map(c => c.key).join(' → ')}`);
  switch (args.command) {
    case 'check': return cmdCheck(loaded, ctx);
    case 'rehearse': return cmdRehearse(loaded, ctx);
    case 'apply': return cmdApply(loaded, ctx);
    case 'verify': return cmdVerify(loaded, ctx);
    case 'after-merge': return cmdAfterMerge(loaded, ctx);
    case 'function': return cmdFunction(loaded, ctx);
    default: return refuse('usage', 'unknown command');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const io = stdinIo();
  main(process.argv.slice(2), { io }).then(code => { io.close(); process.exit(code); }, error => {
    io.close();
    console.error(error instanceof CentresRefusal ? error.message : `centres update: ${error.message}`);
    process.exit(error instanceof CentresRefusal ? 3 : 1);
  });
}
