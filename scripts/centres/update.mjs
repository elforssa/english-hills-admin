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
//
// Environment: as status.mjs (CENTRES_REGISTER, CENTRES_STATE_DIR, HILLS_LOCAL_STACK, CENTRES_LOCAL_ROOTS,
// SUPABASE_ACCESS_TOKEN limited to the projects of the centres named in the approval,
// CENTRES_HOSTING_TOKEN_<KEY>). The operator types the centre key before each write. No option skips the
// handshake, a dry run, the target check of a platform write or the typed confirmation.
// Exit 0: done. 3: refused before any change. 4: drift. 5: a centre failed; the report says which centres
// are upgraded, which failed (and how it stands) and which were not touched.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadWrapper, renderWrapper } from './make-wrapper.mjs';
import { assertPrivatePath, centreByKey, CentresRefusal, loadRegister, refuse, updateOrder, validateSchema } from './lib/register.mjs';
import { readRehearsal, readState, stateDir, writeRehearsal, writeState } from './lib/state.mjs';
import { assertMark, assertRegisterState, assertTokenReach, confirmKey, MARK_SQL, parseMark, parseTarget } from './lib/target.mjs';
import { databaseTransport, gitHead } from './lib/transport.mjs';
import { checkCentre, defaultTransports, digestDifferences, loadReference, observeDatabase, repoMigrations, stateRecordFrom } from './status.mjs';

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
    backup: {
      type: 'object', additionalProperties: false, required: ['kind'],
      properties: { kind: { enum: ['export', 'full'] }, folder: { type: 'string' }, folders: { type: 'object' } },
    },
    function: { type: ['object', 'null'], additionalProperties: false, required: ['slug'], properties: { slug: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } } },
  },
};

// ── The approval ──────────────────────────────────────────────────────────────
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
    if (!/^\s*set transaction read only;/m.test(precheck)) refuse('approval-precheck', 'the pre-check file is read-only (it starts with set transaction read only)');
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
  return { approval, wrapper, pre, post, precheck, order, at, setupAside: register.centres.filter(c => c.state === 'setup').map(c => c.key) };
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
export function checkBackup(loaded) {
  const { approval, order, at } = loaded;
  if (approval.backup.kind === 'export') {
    if (!approval.backup.folder) refuse('backup-missing', 'the export of the objects the release replaces is named by its folder');
    return [`one export from the clean build serves every centre: ${verifySums(at(approval.backup.folder), 'the export folder')} file(s) verified`];
  }
  const folders = approval.backup.folders || {};
  const out = [];
  for (const centre of order) {
    if (!folders[centre.key]) {
      if (centre.kind === 'demo') { out.push(`${centre.key}: invented data, no dump`); continue; }
      refuse('backup-missing', `the full backup of ${centre.key} is not named`);
    }
    out.push(`${centre.key}: ${verifySums(at(folders[centre.key]), `the backup folder of ${centre.key}`)} file(s) verified`);
  }
  return out;
}

// ── Pieces shared by the commands ─────────────────────────────────────────────
const sentinel = (out, version, key) => new RegExp(`DRYRUN_OK all ${version} guards passed; centre=${key}(\\b|$)`).test(out);
// The guard that stopped a wrapper, or the database's first error line (cut short; no values are printed by
// the wrapper's own messages).
const guardName = out => /R2_(PRE|POST)_[A-Z_]+/.exec(out)?.[0] || (String(out).split('\n').find(l => /ERROR:/.test(l)) || 'error').replace(/^.*ERROR:\s*/, '').slice(0, 160);

function sameAs(observed, ceiling, digests) {
  return observed.ceiling === ceiling && digestDifferences(observed.digests, digests).length === 0;
}

async function fleetCheck(loaded, { dir, makeTransports, io, reference, expectedCeiling, label }) {
  let drifted = 0;
  for (const centre of loaded.order) {
    const r = await checkCentre(centre, { ...makeTransports(centre), reference, expectedCeiling, state: readState(dir, centre.key) });
    for (const line of r.drift) io.log(`DRIFT ${centre.key}: ${line}`);
    if (r.drift.length) drifted++;
    else io.log(`OK    ${centre.key}: ${label}`);
  }
  for (const key of loaded.setupAside) io.log(`ASIDE ${key}: being set up; left aside by this release (it catches up before its handover)`);
  return drifted;
}

function runPrechecks(loaded, { makeTransports, io }) {
  if (!loaded.precheck) { io.log('U1: the release has no data pre-check'); return true; }
  let ok = true;
  for (const centre of loaded.order) {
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

async function assertApprovalReach(loaded, { makeTransports }) {
  const remote = loaded.order.filter(c => parseTarget(c.supabase_ref).kind === 'remote');
  if (!remote.length) return;
  const { platform } = makeTransports(remote[0]);
  assertTokenReach(await platform.listProjects(), remote.map(c => c.supabase_ref), 'approval');
}

async function cmdApply(loaded, ctx) {
  const { dir, io, makeTransports } = ctx;
  const code = await cmdCheck(loaded, ctx);
  if (code) return code;
  for (const line of checkBackup(loaded)) io.log(`U2 ${line}`);
  if (!readRehearsal(dir, loaded.wrapper.sha256)) refuse('rehearsal-missing', 'U3: this wrapper pair has not been rehearsed on a private local stack');
  const { version } = loaded.wrapper;
  const done = [];
  for (const [i, centre] of loaded.order.entries()) {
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
    const dry = db.run(renderWrapper(loaded.wrapper.dryrun, centre.key));
    const afterDry = observeDatabase(db);
    if (!sentinel(dry.stdout + dry.stderr, version, centre.key)) {
      return stop(`the dry run did not end in DRYRUN_OK (${guardName(dry.stderr)})`, sameAs(afterDry, loaded.pre.ceiling, loaded.pre.digests) ? 'is unchanged' : 'DIFFERS from the clean build: report it');
    }
    if (!sameAs(afterDry, loaded.pre.ceiling, loaded.pre.digests)) return stop('the dry run left a change', 'DIFFERS from the clean build: report it');
    io.log(`DRY   ${centre.key}: DRYRUN_OK all ${version} guards passed`);
    try { await confirmKey(io, centre.key, `the apply of ${loaded.approval.release}`); } catch (error) {
      return stop(error.message, 'is unchanged (only its dry run ran)');
    }
    const apply = db.run(renderWrapper(loaded.wrapper.apply, centre.key));
    const after = observeDatabase(db);
    if (apply.status !== 0) {
      return stop(`the apply failed (${guardName(apply.stderr)})`, sameAs(after, loaded.pre.ceiling, loaded.pre.digests) ? `is unchanged (at ${loaded.pre.ceiling})` : 'DIFFERS from the clean build: report it');
    }
    if (!sameAs(after, loaded.post.ceiling, loaded.post.digests) || after.mark?.centre_key !== centre.key || after.mark?.state !== 'live') {
      return stop('after the apply the centre is not the clean build at the new ceiling', 'was changed: report it');
    }
    const previous = readState(dir, centre.key);
    writeState(dir, { ...stateRecordFrom(centre, after, `update:${loaded.approval.release}`), function: previous?.function ?? null, auth_templates_sha256: previous?.auth_templates_sha256 ?? null, hosting_env: previous?.hosting_env ?? null });
    done.push(centre.key);
    io.log(`APPLY ${centre.key}: at ${version}, nine digests equal the clean build; state record written`);
  }
  io.log(`U4–U6 done on ${done.length} centre(s): ${done.join(', ')}. Next: verify (U7), then the merge as the approval says.`);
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
  const allowed = loaded.order.map(c => c.supabase_ref);
  const done = [];
  for (const [i, centre] of loaded.order.entries()) {
    const t = makeTransports(centre);
    let before;
    try {
      if (!t.platform) refuse('platform-local', `${centre.key}: no platform to deploy to`);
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
  const names = { '--approval': 'approval', '--stack': 'stack', '--commit': 'commit' };
  for (let i = 0; i < rest.length; i += 2) {
    if (!names[rest[i]] || rest[i + 1] === undefined) refuse('usage', `unknown or incomplete option ${rest[i]}`);
    args[names[rest[i]]] = rest[i + 1];
  }
  if (!['check', 'rehearse', 'apply', 'verify', 'after-merge', 'function'].includes(command)) refuse('usage', 'update.mjs check|rehearse|apply|verify|after-merge|function --approval <file>');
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
  const register = loadRegister(env.CENTRES_REGISTER);
  const dir = stateDir(env.CENTRES_STATE_DIR);
  const loaded = loadApproval(args.approval, { register, now, needWindow: ['apply', 'function'].includes(args.command) });
  const ctx = { args, register, dir, env, io, inspect, makeTransports: makeTransports || (c => defaultTransports(c, { env })) };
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
