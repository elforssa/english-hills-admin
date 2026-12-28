#!/usr/bin/env node
// centres new — the « new center » script (plan NCS-r3, « The new center script », N1–N14, « The build
// (N2) », « Platform writes », « A centre being set up during a release »; review notes 1, 2, 3 and 6).
//
//   node scripts/centres/new.mjs <command> <centre> [options]
//
//   check           N1   the project answers, the token reaches only it, extensions and vault exist
//   build           N2   migrations 001 → the fleet's ceiling, one transaction each (--reference local:<stack>)
//   open            N3   the mark → setup with the key and the sheet's fingerprint (dry, then real)
//   operator        N4   switches, staff domain, counter 0, CRM intake job, online programmes (dry, then real)
//   platform        N5   API and Auth settings, the four templates (platform writes; target check)
//   email           N6   reads back the owner's e-mail server and limit, then records the step
//   function        N7   deploys the function, a new call token in its secrets, the vault (dry, then real)
//   hosting         N8   the hosting checks (reads with the centre's hosting token), then records the step
//   account         N9   exactly one account and one pending profile, then records the step
//   handover        N10  the handover settings in the first director's name (dry, then real), then waits
//                        until the hosting serves the centre's own name
//   served               repeats that wait (after a redeployment)
//   address         N11  the public pages answer on the centre's address, then records the step
//   proof           N12  the readiness proof (scripts/centres/proof.mjs), then records the step
//   seal            N13  the mark → live with N13's record in the same update; the register line → live
//   handed-over     N14  writes the state record of the handover (no database write)
//   next                 says which step comes next (reads only)
//   catch-up             a centre in setup behind the fleet: the release's wrapper pair with setup expected
//                        (--approval <file>)
//
// Options: --sheet <file> (the centre sheet; every step from N3 on), --reference local:<stack> (a
// private clean build; the build and the proof), --approval <file> (catch-up), --wait <seconds> (N10).
// There is no option that skips a check, a dry run or the typed key.
//
// Environment: CENTRES_REGISTER, CENTRES_STATE_DIR, SUPABASE_ACCESS_TOKEN (limited to the one new
// project), CENTRES_HOSTING_TOKEN_<KEY> (limited to the centre's hosting project, used for reads only),
// HILLS_LOCAL_STACK and CENTRES_LOCAL_ROOTS (private local stacks).
// Exit 0: done. Exit 3: refused (nothing written by the refused step). Exit 4: a check failed. Exit 5: a
// wait ended without the expected answer.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPrivatePath, CENTRE_KEY, CentresRefusal, centreByKey, loadRegister, refuse, REPO_ROOT, validateRegister, validateSchema } from './lib/register.mjs';
import { readState, stateDir, writeState } from './lib/state.mjs';
import { assertMark, assertPinnedCli, assertRegisterState, assertTokenReach, confirmKey, parseTarget, resolveLocal } from './lib/target.mjs';
import { databaseTransport, gitHead, hostingTokenName, hostingTransport, webTransport } from './lib/transport.mjs';
import { loadWrapper, renderWrapper } from './make-wrapper.mjs';
import { knownAllowed, knownLine } from './lib/known-differences.mjs';
import { compareDigests, loadReference as loadDigests, MIGRATIONS_DIR, observeDatabase, repoMigrations, stateRecordFrom } from './status.mjs';
import { assertFunctionSource, functionSource, stdinIo } from './update.mjs';
import { accountCount, build, chain, isTrue, readLedgerRows, readMark, referenceDigests, runSecretSql, stepNames } from './steps/database.mjs';
import { checkHosting, technicalAddress, waitServed } from './steps/hosting.mjs';
import { localFunctionUrl, N6_FIELDS, newCallToken, newPlatformTransport, platformTargetCheck, writePlatformSettings } from './steps/platform.mjs';
import { loadReference, loadSheet } from './steps/sheet.mjs';
import { dryOk, handoverFile, openFile, operatorFile, recordFile, sealFile, STEP_ORDER, stepRecord, stopName, vaultFile } from './steps/sql.mjs';
import { proveFactsReadable, runProof } from './proof.mjs';

// The steps a centre records, in order. A local stack has no platform, no hosting and no address: its
// steps are the database's own (plan « A whole new centre »: N2–N4, the vault write of N7, N10, N12, N13).
export const LOCAL_STEPS = Object.freeze(['N3', 'N4', 'N7', 'N9', 'N10', 'N12', 'N13']);
// A local stack driven with recorded platform, hosting and web transports (the tests) takes every step.
export const stepsFor = (centre, t) => (t?.platform ? STEP_ORDER : LOCAL_STEPS);
// What the vault address must contain: the centre's own project reference; for a local stack, its own
// never-resolving name.
export const ownNeedle = centre => {
  const target = parseTarget(centre.supabase_ref);
  return target.kind === 'local' ? `${target.stack.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.local.invalid/` : target.ref;
};

// R13 (finding 8): the old settings rows are deleted only when the application no longer reads them. The
// reference file says so (removable), and the script refuses « true » while a source file still names one.
export function oldSettingsReaders(keys, root = join(REPO_ROOT, 'src')) {
  const out = [];
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(js|jsx|ts|tsx|mjs)$/.test(e.name)) {
        const text = readFileSync(f, 'utf8');
        if (keys.some(k => text.includes(`'${k}'`) || text.includes(`"${k}"`) || text.includes(`\`${k}\``))) out.push(f.slice(REPO_ROOT.length + 1));
      }
    }
  };
  walk(root);
  return out;
}

// ── The fleet's ceiling ───────────────────────────────────────────────────────
// Every live centre of the register has a state record, and they all name the same ceiling; the
// repository checkout's last migration must be that ceiling (refusal « repository ceiling »).
export function fleetCeiling(register, dir, { migrationsDir = MIGRATIONS_DIR } = {}) {
  const live = register.centres.filter(c => c.state === 'live');
  if (!live.length) refuse('fleet-empty', 'no centre of the register is live: the fleet\'s ceiling is unknown');
  const ceilings = new Set();
  for (const c of live) {
    const s = readState(dir, c.key);
    if (!s) refuse('fleet-state-missing', `the live centre ${c.key} has no state record: the fleet's ceiling is unknown`);
    ceilings.add(s.ceiling);
  }
  if (ceilings.size !== 1) refuse('fleet-ceiling-split', `the live centres are not at one ceiling (${[...ceilings].join(', ')})`);
  const [ceiling] = ceilings;
  const repo = repoMigrations(migrationsDir);
  if (repo.at(-1)?.version !== ceiling) refuse('repo-ceiling', `this checkout's last migration is ${repo.at(-1)?.version}, the fleet is at ${ceiling}`);
  return ceiling;
}

// ── The register line ─────────────────────────────────────────────────────────
export function newCentre(register, key, { state = 'setup' } = {}) {
  const centre = centreByKey(register, key);
  if (centre.kind === 'home') refuse('register-home', `${key} is the home centre: centres new has no path for it`);
  if (!['demo', 'client'].includes(centre.kind)) refuse('register-kind', `${key} is of kind ${centre.kind}`);
  assertRegisterState(centre, state);
  return centre;
}
// The seal's one change to the register: this line's state, written atomically (private file, 600).
export function sealRegisterLine(path, key) {
  const full = assertPrivatePath(path, 'the register (CENTRES_REGISTER)');
  const register = JSON.parse(readFileSync(full, 'utf8'));
  const line = register.centres.find(c => c.key === key);
  if (!line || line.state !== 'setup') refuse('register-state', `the register line of ${key} is not setup`);
  line.state = 'live';
  validateRegister(register);
  const tmp = `${full}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(register, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, full);
}

// ── A step that writes in the database: dry, then the typed key, then real ────
// The real form is sent only after its dry form passed on the same target in this run.
async function dryThenReal({ db, io, key, label, make, what, secret = null }) {
  const run = secret ? text => secret(text) : text => {
    const r = db.run(text);
    return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
  };
  const dry = await run(make(true));
  // The vault file's output is never shown or matched whole (it holds a secret): only its sentinel.
  const passed = secret ? dryOk(dry.sentinel ?? '', label, key) : dryOk(dry.out, label, key);
  if (!passed) refuse('dry-run', `${what}: the dry run did not pass (${secret ? dry.stop : stopName(dry.out)}); nothing was written`);
  io.log(`DRY   ${key}: ${what}: DRYRUN_OK`);
  await confirmKey(io, key, what);
  const real = await run(make(false));
  if (real.status !== 0) refuse('step-failed', `${what}: the real run failed (${secret ? real.stop : stopName(real.out)})`);
  io.log(`DONE  ${key}: ${what}`);
}

// ── The context of one command ────────────────────────────────────────────────
function parseArgs(argv) {
  const [command, centre, ...rest] = argv;
  const args = { command, centre };
  const names = { '--sheet': 'sheet', '--reference': 'reference', '--approval': 'approval', '--wait': 'wait' };
  for (let i = 0; i < rest.length; i += 2) {
    if (!names[rest[i]] || rest[i + 1] === undefined || rest[i + 1].startsWith('--')) refuse('usage', `unknown or incomplete option ${rest[i]}`);
    args[names[rest[i]]] = rest[i + 1];
  }
  if (!COMMANDS[command]) refuse('usage', `new.mjs <${Object.keys(COMMANDS).join('|')}> <centre> [options]`);
  if (!CENTRE_KEY.test(String(centre ?? ''))) refuse('usage', 'name the centre by its key');
  return args;
}

export function defaultNewTransports(centre, { env = process.env, inspect } = {}) {
  const target = parseTarget(centre.supabase_ref);
  const db = databaseTransport(centre.supabase_ref, { env, inspect });
  if (target.kind === 'local') return { db, platform: null, hosting: null, web: null, secretSql: sql => runSecretSql(centre.supabase_ref, sql, { env, inspect }) };
  return {
    db,
    platform: newPlatformTransport(centre.supabase_ref, { env }),
    hosting: centre.hosting_project ? hostingTransport(centre.hosting_project, { token: env[hostingTokenName(centre.key)] }) : null,
    web: centre.url ? webTransport(centre.url) : null,
    webAt: url => webTransport(url),
    secretSql: sql => runSecretSql(centre.supabase_ref, sql, { env }),
  };
}

async function context(args, opts) {
  const { env, io } = opts;
  const register = loadRegister(env.CENTRES_REGISTER);
  // The pinned CLI is checked for a hosted centre (the CLI talks to it); a local stack uses the runner's CLI,
  // as in pull request 2's transports.
  const named = register.centres.find(c => c.key === args.centre);
  if (named && parseTarget(named.supabase_ref).kind !== 'local') assertPinnedCli(opts.cli ? { run: opts.cli } : undefined);
  const dir = stateDir(env.CENTRES_STATE_DIR);
  const ceiling = fleetCeiling(register, dir, opts);
  const reference = opts.reference || loadReference();
  if (reference.old_settings.removable) {
    const readers = oldSettingsReaders(reference.old_settings.keys, opts.srcDir);
    if (readers.length) refuse('old-settings-read', `the reference says the old settings rows may be deleted, but ${readers.length} source file(s) still read them (${readers[0]})`);
  }
  const commit = opts.commit || gitHead();
  if (!/^[0-9a-f]{40}$/.test(commit)) refuse('commit', 'the script runs from a commit');
  const now = () => (opts.now ? opts.now() : new Date()).toISOString();
  return { args, env, io, register, dir, ceiling, reference, commit, now, opts };
}

// The Supabase token reaches the one new project and no other (security point 4, review note 3). Every
// command that writes, in the database or on the platform, checks it in its own run, first (review note 1
// of #274's review); a local stack has no platform and no token.
async function supabaseReach(centre, t) {
  if (!t.platform) return;
  assertTokenReach(await t.platform.listProjects(), [centre.supabase_ref], 'the centre named');
}

// The mark of a centre in set-up, the sheet, and where the steps stand.
function setupState(ctx, centre, t, step) {
  const mark = readMark(t.db);
  if (!mark) refuse('mark-absent', 'the database has no mark: build it first');
  if (mark.state === 'live' && mark.centre_key) refuse('mark-live', `the mark is live with a key (${mark.centre_key === centre.key ? 'this centre is sealed' : 'another centre'}); centres new refuses it`);
  if (mark.state === 'live') refuse('mark-not-open', 'the mark is the starting mark: open the centre first (N3)');
  if (mark.centre_key !== centre.key) refuse('mark-other-key', 'the mark is setup with another key');
  const loaded = loadSheet(ctx.args.sheet, { centre });
  if (mark.sheet_sha256 !== loaded.sha256) refuse('sheet-fingerprint', 'the sheet\'s fingerprint differs from the one recorded at the opening');
  const order = stepsFor(centre, t);
  const done = stepNames(mark);
  const i = order.indexOf(step);
  if (i < 0) refuse('step-not-here', `step ${step} does not exist for this centre (no platform, hosting or address)`);
  if (JSON.stringify(done) !== JSON.stringify(order.slice(0, done.length))) refuse('steps-recorded', 'the steps recorded in the mark are not a beginning of the expected order');
  return { mark, loaded, done, already: done.includes(step), ready: done.length === i, next: order[done.length] ?? null, order };
}
function requireReady(s, step) {
  if (s.already) return false;
  if (!s.ready) refuse('step-order', `step ${step} comes after ${s.order[s.order.indexOf(step) - 1]}; the next step is ${s.next}`);
  return true;
}
function assertCeiling(ctx, db) {
  const rows = readLedgerRows(db);
  const max = rows.at(-1)?.split(':')[0] ?? null;
  if (max !== ctx.ceiling) refuse('not-at-ceiling', `the centre is not at the fleet's ceiling (${max} vs ${ctx.ceiling}): catch it up first (catch-up)`);
}
const recordOf = (ctx, name) => stepRecord(name, { at: ctx.now(), commit: ctx.commit });

// ── Commands ──────────────────────────────────────────────────────────────────
const COMMANDS = {
  async check(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const ext = t.db.read(`set transaction read only;
select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net', 'pgcrypto', 'supabase_vault', 'pg_trgm');`);
    if (Number(ext) !== 5) refuse('check-extensions', 'an extension the migrations need is not available');
    if (!isTrue(t.db.read("set transaction read only;\nselect to_regnamespace('vault') is not null;"))) refuse('check-vault', 'the vault does not exist');
    if (ctx.args.sheet) loadSheet(ctx.args.sheet, { centre });
    ctx.io.log(`N1 ${centre.key}: the project answers${t.platform ? ', the token reaches only it' : ''}; the extensions and the vault exist; the fleet is at ${ctx.ceiling}${ctx.args.sheet ? '; the sheet is valid' : ''}`);
    return 0;
  },

  async build(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    if (!ctx.args.reference) refuse('reference-missing', 'the build compares with a clean build: --reference local:<stack>');
    if (ctx.args.reference === centre.supabase_ref || ctx.register.centres.some(c => c.supabase_ref === ctx.args.reference)) refuse('reference-is-centre', 'the clean build is a private stack that is no centre of the register');
    const files = chain(ctx.opts.migrationsDir || MIGRATIONS_DIR);
    const refDb = ctx.opts.referenceDb || (version => referenceDigests(ctx.args.reference, version, { env: ctx.env, inspect: ctx.opts.inspect, databaseTransport }));
    await build({ db: t.db, files, io: ctx.io, referenceAt: refDb, ceiling: ctx.ceiling, key: centre.key, allowKnown: knownAllowed(centre) });
    return 0;
  },

  async open(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const mark = readMark(t.db);
    if (mark?.centre_key === centre.key && mark.state === 'setup') {
      const s = setupState(ctx, centre, t, 'N3');
      if (s.already) { ctx.io.log(`N3 ${centre.key}: already open`); return 0; }
    }
    if (!mark) refuse('mark-absent', 'the database has no mark: build it first');
    if (mark.state === 'live' && mark.centre_key) refuse('mark-live', 'the mark is live with a key; centres new refuses it');
    if (mark.state === 'setup') refuse('mark-other-key', 'the mark is setup with another key');
    const { loaded } = { loaded: loadSheet(ctx.args.sheet, { centre }) };
    const files = chain(ctx.opts.migrationsDir || MIGRATIONS_DIR).filter(f => Number(f.version) <= Number(ctx.ceiling));
    if (accountCount(t.db) !== 0) refuse('blank-account', 'the database holds an account; it is not empty');
    const rows = readLedgerRows(t.db);
    if (rows.length !== files.length || rows.some((r, i) => r !== files[i].row)) refuse('blank-ledger', 'the ledger is not the repository up to the fleet\'s ceiling, file by file');
    const record = recordOf(ctx, 'N3');
    await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: 'N3', what: 'N3 open',
      make: dry => openFile({ key: centre.key, sheetSha256: loaded.sha256, expected: files.map(f => f.row), record, dry }) });
    return 0;
  },

  async operator(ctx, centre, t) {
    return simpleStep(ctx, centre, t, 'N4', (s, record, dry) => operatorFile({ ...base(ctx, centre, s), record, dry, sheet: s.loaded.sheet, reference: ctx.reference }));
  },

  async platform(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    if (!t.platform) refuse('platform-local', `${centre.key}: a local stack has no platform; step N5 does not exist for it`);
    const s = setupState(ctx, centre, t, 'N5');
    if (!requireReady(s, 'N5')) { ctx.io.log(`N5 ${centre.key}: already recorded`); return 0; }
    assertCeiling(ctx, t.db);
    await platformTargetCheck({ centre, state: 'setup', db: t.db, platform: t.platform, allowed: [centre.supabase_ref], io: ctx.io, what: 'the platform settings (N5)' });
    const back = await writePlatformSettings({ centre, sheet: s.loaded.sheet, reference: ctx.reference, platform: t.platform });
    ctx.io.log(`N5 ${centre.key}: API and Auth settings read back equal; templates ${back.templates_sha256.slice(0, 8)}…`);
    return recordStep(ctx, centre, t, s, 'N5');
  },

  async email(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    if (!t.platform) refuse('platform-local', `${centre.key}: a local stack has no platform; step N6 does not exist for it`);
    const s = setupState(ctx, centre, t, 'N6');
    if (!requireReady(s, 'N6')) { ctx.io.log(`N6 ${centre.key}: already recorded`); return 0; }
    const a = await t.platform.authSettings(N6_FIELDS);
    if (!a.smtp_host || !a.smtp_admin_email) refuse('n6-smtp', 'no custom e-mail server is set in the Auth settings yet (N6 is the owner\'s)');
    if (a.rate_limit_email_sent !== ctx.reference.auth.rate_limit_email_sent) refuse('n6-limit', `the hourly e-mail limit is ${a.rate_limit_email_sent}, the reference is ${ctx.reference.auth.rate_limit_email_sent}`);
    ctx.io.log(`N6 ${centre.key}: a custom e-mail server is set; the hourly limit is ${a.rate_limit_email_sent}`);
    return recordStep(ctx, centre, t, s, 'N6');
  },

  async function(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    // Before any platform request, as pull request 2's `function` command: the checkout holds exactly the
    // function's source at the commit this run records, nothing changed, added or ignored in it.
    if (t.platform) {
      const slug = ctx.reference.function.slug;
      const source = assertFunctionSource({ slug, commit: ctx.commit, source_sha256: functionSource(slug, { commit: ctx.commit }).sha256 });
      ctx.io.log(`N7 source of ${slug}: ${source.files.length} file(s), fingerprint ${source.sha256.slice(0, 12)}… = commit ${ctx.commit.slice(0, 12)}`);
      // The pinned CLI and a token of the form it accepts, before any write (follow-up of #275).
      t.platform.deployCheck();
    }
    await supabaseReach(centre, t);
    const s = setupState(ctx, centre, t, 'N7');
    if (!requireReady(s, 'N7')) { ctx.io.log(`N7 ${centre.key}: already recorded`); return 0; }
    assertCeiling(ctx, t.db);
    // The proof (N12) reads the vault this step writes: the vault form proved first (review I2 of #275).
    ctx.io.log(`N7 ${centre.key}: ${proveFactsReadable(t.db, { reference: ctx.reference, vaultNeedle: ownNeedle(centre) }).line}`);
    const token = newCallToken(ctx.reference.function.token_bytes);
    let url;
    if (t.platform) {
      const slug = ctx.reference.function.slug;
      await platformTargetCheck({ centre, state: 'setup', db: t.db, platform: t.platform, allowed: [centre.supabase_ref], io: ctx.io, what: `the deployment of ${slug} and its call token (N7)` });
      await t.platform.deployFunction(slug);
      const fn = await t.platform.functionVersion(slug);
      if (fn.verify_jwt !== ctx.reference.function.verify_jwt) refuse('platform-readback', 'the function was deployed with the JWT check on');
      // The mark again immediately before the next platform write (as centres repair does).
      assertMark(readMark(t.db), { key: centre.key, state: 'setup' });
      await t.platform.setSecrets([[ctx.reference.function.secret_names[0], token]]);
      const names = await t.platform.secretNames();
      for (const n of ctx.reference.function.secret_names) if (!names.includes(n)) refuse('platform-readback', `the function secret ${n} is not there`);
      url = await t.platform.functionUrl(ctx.reference);
      if (!url.includes(ownNeedle(centre))) refuse('platform-readback', 'the function address is not the centre\'s own');
      ctx.io.log(`N7 ${centre.key}: ${slug} version ${fn.version}, no JWT check; the call token is in its secrets`);
    } else {
      url = localFunctionUrl(parseTarget(centre.supabase_ref).stack, ctx.reference);
      ctx.io.log(`N7 ${centre.key}: a local stack has no function; the vault gets an address that never resolves`);
    }
    const record = recordOf(ctx, 'N7');
    await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: 'N7', what: 'N7 vault (function address and call token)', secret: t.secretSql,
      make: dry => vaultFile({ ...base(ctx, centre, s), state: 'setup', record, dry, url, token, reference: ctx.reference }) });
    ctx.io.log(`N7 ${centre.key}: the vault holds the function address and the call token${t.platform ? '; the owner now enters the function\'s e-mail key and sending address' : ''}`);
    return 0;
  },

  async hosting(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    if (!t.hosting) refuse('hosting-local', `${centre.key}: a local stack has no hosting; step N8 does not exist for it`);
    const s = setupState(ctx, centre, t, 'N8');
    if (!requireReady(s, 'N8')) { ctx.io.log(`N8 ${centre.key}: already recorded`); return 0; }
    const lines = await checkHosting(t.hosting, centre, { reference: ctx.reference, commit: ctx.commit });
    for (const line of lines) ctx.io.log(`N8 ${centre.key}: ${line}`);
    return recordStep(ctx, centre, t, s, 'N8');
  },

  async account(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const s = setupState(ctx, centre, t, 'N9');
    if (!requireReady(s, 'N9')) { ctx.io.log(`N9 ${centre.key}: already recorded`); return 0; }
    const counts = t.db.read(`set transaction read only;
select (select count(*) from auth.users) || ':' || (select count(*) from public.profiles) || ':' || (select count(*) from public.profiles where role = 'pending');`);
    if (counts !== '1:1:1') refuse('account-count', `there is not exactly one account and one « pending » profile (accounts:profiles:pending = ${counts})`);
    ctx.io.log(`N9 ${centre.key}: exactly one account and one pending profile`);
    return recordStep(ctx, centre, t, s, 'N9');
  },

  async handover(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const s = setupState(ctx, centre, t, 'N10');
    if (requireReady(s, 'N10')) {
      assertCeiling(ctx, t.db);
      if (accountCount(t.db) !== 1) refuse('account-count', 'more than one account exists (or none): N10 acts for the one first director');
      const record = recordOf(ctx, 'N10');
      await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: 'N10', what: 'N10 handover settings',
        make: dry => handoverFile({ ...base(ctx, centre, s), record, dry, sheet: s.loaded.sheet, logo: s.loaded.logo, reference: ctx.reference }) });
    } else ctx.io.log(`N10 ${centre.key}: already recorded`);
    return COMMANDS.served(ctx, centre, t);
  },

  async served(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    if (!t.hosting) { ctx.io.log(`N10 ${centre.key}: a local stack has no hosting to wait for`); return 0; }
    const s = setupState(ctx, centre, t, 'N10');
    if (!s.already) refuse('step-order', 'N10 has not been recorded');
    const address = await technicalAddress(t.hosting);
    const ok = await waitServed((t.webAt || webTransport)(address), s.loaded.sheet, { seconds: Number(ctx.args.wait ?? 360), sleep: ctx.opts.sleep });
    if (!ok) { ctx.io.log(`WAIT  ${centre.key}: the technical address does not show the centre's name yet; redeploy the hosting project, then run « served » again. Do NOT attach the address.`); return 5; }
    ctx.io.log(`N10 ${centre.key}: the technical address shows the centre's own name and logo; the owner may attach the address (N11)`);
    return 0;
  },

  async address(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    if (!t.web) refuse('hosting-local', `${centre.key}: a local stack has no address; step N11 does not exist for it`);
    const s = setupState(ctx, centre, t, 'N11');
    if (!requireReady(s, 'N11')) { ctx.io.log(`N11 ${centre.key}: already recorded`); return 0; }
    const ok = await waitServed(t.web, s.loaded.sheet, { seconds: 0 });
    if (!ok) refuse('n11-address', 'the sign-in page on the centre\'s address does not show the centre\'s name');
    ctx.io.log(`N11 ${centre.key}: the public pages answer on the centre's address`);
    return recordStep(ctx, centre, t, s, 'N11');
  },

  async proof(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const s = setupState(ctx, centre, t, 'N12');
    if (!requireReady(s, 'N12')) { ctx.io.log(`N12 ${centre.key}: already recorded`); return 0; }
    assertCeiling(ctx, t.db);
    const digests = ctx.opts.referenceDb ? ctx.opts.referenceDb(ctx.ceiling) : loadDigests({ reference: ctx.args.reference }, { env: ctx.env, inspect: ctx.opts.inspect }).digests;
    const result = await runProof({ centre, t, sheet: s.loaded.sheet, logo: s.loaded.logo, sheetSha256: s.loaded.sha256, reference: ctx.reference, ceiling: ctx.ceiling, digests, steps: s.done, commit: ctx.commit, needle: ownNeedle(centre) });
    for (const line of result.lines) ctx.io.log(line);
    if (result.failed.length) { ctx.io.log(`FAIL  ${centre.key}: the readiness proof failed on ${result.failed.length} line(s); nothing is recorded`); return 4; }
    return recordStep(ctx, centre, t, s, 'N12');
  },

  async seal(ctx, centre, t) {
    const line = centreByKey(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const mark = readMark(t.db);
    // Restart after an interruption between the database's seal and the register's line.
    if (mark?.centre_key === centre.key && mark.state === 'live' && stepNames(mark).at(-1) === 'N13' && line.state === 'setup') {
      newCentre(ctx.register, centre.key);
      return finishSeal(ctx, centre, t);
    }
    newCentre(ctx.register, centre.key);
    const s = setupState(ctx, centre, t, 'N13');
    requireReady(s, 'N13');
    assertCeiling(ctx, t.db);
    const proof = s.mark.steps.find(x => x.name === 'N12');
    if (proof.commit !== ctx.commit) refuse('proof-commit', 'the readiness proof was recorded from another commit than the one the seal runs from (invariant 9): run the proof again');
    const record = recordOf(ctx, 'N13');
    await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: 'N13', what: 'N13 seal',
      make: dry => sealFile({ ...base(ctx, centre, s), record, dry }) });
    return finishSeal(ctx, centre, t);
  },

  async 'handed-over'(ctx, centre, t) {
    newCentre(ctx.register, centre.key, { state: 'live' });
    assertMark(readMark(t.db), { key: centre.key, state: 'live' });
    const s = readState(ctx.dir, centre.key);
    if (!s || s.step !== 'new:N13') refuse('n14-state', s?.step === 'new:N14' ? 'N14 is already recorded' : 'the state record of the seal is missing');
    writeState(ctx.dir, { ...s, updated_at: ctx.now(), commit: ctx.commit, step: 'new:N14' });
    ctx.io.log(`N14 ${centre.key}: recorded in the state record. Revoke the two scoped tokens; the director confirms the first sign-in.`);
    return 0;
  },

  async next(ctx, centre, t) {
    const mark = readMark(t.db);
    if (!mark) { ctx.io.log(`${centre.key}: no mark: the build (N2) comes first`); return 0; }
    if (mark.state === 'live') { ctx.io.log(`${centre.key}: ${mark.centre_key === centre.key ? 'sealed' : mark.centre_key ? 'another centre' : 'built, not open: N3 comes next'}`); return 0; }
    const order = stepsFor(centre, t);
    const done = stepNames(mark);
    ctx.io.log(`${centre.key}: recorded ${done.join(' ') || 'nothing'}; next ${order[done.length] ?? 'none'}`);
    return 0;
  },

  // Review note 1: a centre in setup behind the fleet catches up with the release's own wrapper pair,
  // generated with « --expect setup », under its own approval naming the centre with the state setup.
  async 'catch-up'(ctx, centre, t) {
    newCentre(ctx.register, centre.key);
    await supabaseReach(centre, t);
    const approval = loadCatchUpApproval(ctx.args.approval, centre, ctx.opts);
    const { wrapper, pre, post } = approval;
    if (post.ceiling !== ctx.ceiling) refuse('catch-up-ceiling', `the wrapper brings a centre to ${post.ceiling}, the fleet is at ${ctx.ceiling}`);
    const mark = readMark(t.db);
    if (!mark) refuse('mark-absent', 'the database has no mark: it is not a centre being set up');
    if (mark.state === 'live' && mark.centre_key) refuse('mark-live', 'the mark is live with a key; centres new refuses it');
    if (mark.state === 'live') refuse('mark-not-open', 'the mark is the starting mark: a blank database is built, not caught up');
    if (mark.centre_key !== centre.key) refuse('mark-other-key', 'the mark is setup with another key');
    const before = observeDatabase(t.db);
    if (before.ceiling === post.ceiling) refuse('catch-up-at-ceiling', `the centre is already at ${post.ceiling}`);
    // The form of the trigger digest before (lib/known-differences.mjs) must be the form after: a catch-up
    // that adds, removes or changes the known guards is refused, as in centres update.
    const preCmp = compareDigests(before.digests, pre.digests, { allowKnown: knownAllowed(centre) });
    if (before.ceiling !== pre.ceiling || preCmp.drift.length) refuse('catch-up-pre', `the centre is not the clean build at ${pre.ceiling}`);
    if (preCmp.known) ctx.io.log(`KNOWN ${centre.key}: ${knownLine()}; it must be there, unchanged, after the catch-up`);
    const dry = t.db.run(renderWrapper(wrapper.dryrun, centre.key));
    if (!new RegExp(`DRYRUN_OK all ${wrapper.version} guards passed; centre=${centre.key}(\\b|$)`).test(`${dry.stdout}\n${dry.stderr}`)) refuse('dry-run', `catch-up: the dry run did not pass (${stopName(dry.stderr)}); nothing was written`);
    ctx.io.log(`DRY   ${centre.key}: DRYRUN_OK all ${wrapper.version} guards passed`);
    await confirmKey(ctx.io, centre.key, `the catch-up to ${wrapper.version}`);
    const apply = t.db.run(renderWrapper(wrapper.apply, centre.key));
    if (apply.status !== 0) refuse('step-failed', `catch-up: the apply failed (${stopName(apply.stderr)})`);
    const after = observeDatabase(t.db);
    const postCmp = compareDigests(after.digests, post.digests, { allowKnown: knownAllowed(centre) });
    if (after.ceiling !== post.ceiling || postCmp.drift.length || postCmp.known !== preCmp.known) refuse('catch-up-post', 'after the apply the centre is not the clean build at the new ceiling (report it)');
    ctx.io.log(`DONE  ${centre.key}: caught up to ${post.ceiling}; nine digests equal the clean build; the set-up continues`);
    return 0;
  },
};

const base = (ctx, centre, s) => ({ key: centre.key, sheetSha256: s.loaded.sha256, steps: s.done, ceiling: ctx.ceiling });

async function simpleStep(ctx, centre, t, step, make) {
  newCentre(ctx.register, centre.key);
  await supabaseReach(centre, t);
  const s = setupState(ctx, centre, t, step);
  if (!requireReady(s, step)) { ctx.io.log(`${step} ${centre.key}: already recorded`); return 0; }
  assertCeiling(ctx, t.db);
  const record = recordOf(ctx, step);
  await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: step, what: `${step}`, make: dry => make(s, record, dry) });
  return 0;
}
// A step record alone: the handshake, then the record (dry, then real).
async function recordStep(ctx, centre, t, s, step) {
  const record = recordOf(ctx, step);
  await dryThenReal({ db: t.db, io: ctx.io, key: centre.key, label: step, what: `the record of ${step}`,
    make: dry => recordFile({ ...base(ctx, centre, s), record, dry }) });
  return 0;
}

async function finishSeal(ctx, centre, t) {
  const observed = observeDatabase(t.db);
  if (t.platform) {
    observed.function = await t.platform.functionVersion(ctx.reference.function.slug);
    observed.auth_templates_sha256 = await t.platform.authTemplatesSha256();
  }
  if (t.hosting) observed.hosting_env = await t.hosting.envNames();
  // The state record first, then the register line: a run stopped between the two is resumed by « seal ».
  writeState(ctx.dir, { ...stateRecordFrom(centre, observed, 'new:N13', ctx.commit), updated_at: ctx.now() });
  sealRegisterLine(ctx.env.CENTRES_REGISTER, centre.key);
  ctx.io.log(`N13 ${centre.key}: sealed; the register line is live; state record written. Next: N14 (the owner sends the access e-mail)`);
  return 0;
}

// ── The catch-up approval ─────────────────────────────────────────────────────
const SHA = '^[0-9a-f]{64}$';
export const CATCH_UP_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['version', 'kind', 'release', 'migration_md5', 'wrapper', 'reference', 'centre'],
  properties: {
    version: { const: 1 },
    kind: { const: 'catch-up' },
    release: { type: 'string', pattern: '^[0-9]{3,14}_[a-z0-9_]+$' },
    migration_md5: { type: 'string', pattern: '^[0-9a-f]{32}$' },
    wrapper: { type: 'object', additionalProperties: false, required: ['dir', 'sha256'], properties: { dir: { type: 'string' }, sha256: { type: 'string', pattern: SHA } } },
    reference: { type: 'object', additionalProperties: false, required: ['pre', 'post'], properties: { pre: { type: 'string' }, post: { type: 'string' } } },
    centre: { type: 'object', additionalProperties: false, required: ['key', 'state'], properties: { key: { type: 'string', pattern: '^[a-z][a-z0-9]{1,15}$' }, state: { const: 'setup' } } },
  },
};
export function loadCatchUpApproval(path, centre, { migrationsDir = MIGRATIONS_DIR } = {}) {
  if (!path) refuse('usage', 'catch-up needs --approval <file>');
  const full = assertPrivatePath(path, 'the approval');
  let approval;
  try { approval = JSON.parse(readFileSync(full, 'utf8')); } catch { refuse('approval-form', 'the approval is not valid JSON'); }
  const errors = validateSchema(CATCH_UP_SCHEMA, approval);
  if (errors.length) refuse('approval-form', `the approval does not have the expected form: ${errors.slice(0, 4).join('; ')}`);
  if (approval.centre.key !== centre.key) refuse('approval-centre', `the approval names ${approval.centre.key}, not ${centre.key}`);
  const at = p => (isAbsolute(p) ? p : resolve(dirname(full), p));
  const migration = repoMigrations(migrationsDir).find(m => `${m.version}_${m.name}` === approval.release);
  if (!migration || migration.md5 !== approval.migration_md5) refuse('approval-migration', 'the migration in this checkout is not the approved file');
  if (!existsSync(at(approval.wrapper.dir))) refuse('approval-wrapper', 'the wrapper folder does not exist');
  const wrapper = loadWrapper(at(approval.wrapper.dir));
  if (wrapper.sha256 !== approval.wrapper.sha256) refuse('approval-wrapper', 'the wrapper pair is not the approved one (SHA-256)');
  if (`${wrapper.version}_${wrapper.name}` !== approval.release || wrapper.migration_md5 !== approval.migration_md5) refuse('approval-wrapper', 'the wrapper pair was generated from another migration');
  if (wrapper.expect !== 'setup') refuse('approval-wrapper', 'a catch-up applies a wrapper generated with --expect setup');
  const pre = loadDigests({ referenceFile: at(approval.reference.pre) });
  const post = loadDigests({ referenceFile: at(approval.reference.post) });
  if (pre.ceiling !== wrapper.prev || post.ceiling !== wrapper.version) refuse('approval-reference', 'the clean builds are not at the previous and the new ceiling');
  return { approval, wrapper, pre, post };
}

// ── Main ──────────────────────────────────────────────────────────────────────
export async function main(argv, opts = {}) {
  const env = opts.env || process.env;
  const io = opts.io || stdinIo();
  const args = parseArgs(argv);
  const ctx = await context(args, { ...opts, env, io });
  const centre = centreByKey(ctx.register, args.centre);
  if (centre.kind === 'home') refuse('register-home', `${centre.key} is the home centre: centres new has no path for it`);
  const t = (opts.makeTransports || (c => defaultNewTransports(c, { env, inspect: opts.inspect })))(centre);
  return COMMANDS[args.command](ctx, centre, t);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const io = stdinIo();
  main(process.argv.slice(2), { io }).then(code => { io.close(); process.exit(code); }, error => {
    io.close();
    console.error(error instanceof CentresRefusal ? `REFUSED ${error.code}: ${error.message}` : `centres new: ${error.message}`);
    process.exit(error instanceof CentresRefusal ? 3 : 1);
  });
}
export { resolveLocal };
