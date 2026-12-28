#!/usr/bin/env node
// centres status — read-only report on every centre (plan NCS-r3, U0, U7, « Version drift », security
// point 10; review note 3). It writes nothing in any centre. The only file it writes is a centre's first
// state record (`baseline`), in the private state folder, and the digests of a local reference stack
// (`digests`), where the operator asks.
//
//   node scripts/centres/status.mjs [--centre <key> ...] (--reference local:<stack> | --reference-file <file>)
//   node scripts/centres/status.mjs digests --target local:<stack> --out <file>
//   node scripts/centres/status.mjs baseline --centre <key> (--reference local:<stack> | --reference-file <file>)
//
// Environment: CENTRES_REGISTER (the register), CENTRES_STATE_DIR (state records), HILLS_LOCAL_STACK and
// CENTRES_LOCAL_ROOTS (local stacks), SUPABASE_ACCESS_TOKEN (one token limited to the projects of the
// centres given), CENTRES_HOSTING_TOKEN_<KEY> (one hosting token per centre, limited to its project).
//
// Per centre it reads: the mark; the migration ledger (against the repository, file by file, and against
// the state record); for a live centre, its online add-on against its register line (plan CRF-r2: the two
// online programmes at any ceiling, the « online » switch from 151 on); the nine catalogue digests (against a clean build: a private local stack at the same
// ceiling, or a digests file taken from one); the scheduled jobs; for a hosted centre, the receipt
// function's version and the Auth templates (platform reads), the hosting's settings names and
// environments, deployments and branch rule (hosting reads), and the public address (anonymous reads).
// Exit 0: no drift. Exit 4: drift (reported). Exit 3: refused before reading.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPrivatePath, CENTRES_DIR, CentresRefusal, centreByKey, insideGitCheckout, loadRegister, refuse, REPO_ROOT } from './lib/register.mjs';
import { compareTriggers, entriesAgree, knownAllowed, knownLine, UNGUARDED_SQL } from './lib/known-differences.mjs';
import { DIGEST_NAMES, readState, stateDifferences, stateDir, writeState } from './lib/state.mjs';
import { assertTokenReach, MARK_SQL, parseMark, parseTarget } from './lib/target.mjs';
import { databaseTransport, gitHead, hostingTokenName, hostingTransport, platformTransport, webTransport } from './lib/transport.mjs';

// ── The repository and the catalogue ──────────────────────────────────────────
export const MIGRATIONS_DIR = join(REPO_ROOT, 'supabase', 'migrations');
const md5 = text => createHash('md5').update(text).digest('hex');

export function repoMigrations(dir = MIGRATIONS_DIR) {
  return readdirSync(dir).filter(f => /^\d{3,14}_[a-z0-9_]+\.sql$/.test(f)).sort().map(file => {
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file);
    return { version, name, file: join(dir, file), md5: md5(readFileSync(join(dir, file))) };
  });
}

const DIGEST_DIR = join(CENTRES_DIR, 'digests');
export const DIGEST_FILES = Object.freeze(Object.fromEntries(readdirSync(DIGEST_DIR).filter(f => /^\d\d_[a-z_]+\.sql$/.test(f)).sort()
  .map(f => [f.replace(/^\d\d_/, '').replace(/\.sql$/, ''), join(DIGEST_DIR, f)])));
if (JSON.stringify(Object.keys(DIGEST_FILES)) !== JSON.stringify(DIGEST_NAMES)) throw new Error('scripts/centres/digests must hold exactly the nine digest files');
// The search path every digest runs under (the files set it for their transaction; the wrapper sets it
// around the embedded queries), so that the names the catalogue functions print never depend on the session.
export const DIGEST_PATH = 'pg_catalog, pg_temp';
const DIGEST_OPENING = [/^set transaction read only;$/i, new RegExp(`^set local search_path = ${DIGEST_PATH};$`, 'i')];
// The query of one digest without its comments, its two opening statements and its closing semicolon:
// the form the release wrapper embeds.
export function digestQuery(name) {
  const code = readFileSync(DIGEST_FILES[name], 'utf8').split('\n').filter(line => !/^\s*--/.test(line));
  const [first, second, ...rest] = code;
  if (!DIGEST_OPENING[0].test(first?.trim() ?? '') || !DIGEST_OPENING[1].test(second?.trim() ?? '')) throw new Error(`digest ${name}: the first statement is « set transaction read only; », the second fixes the search path`);
  return rest.join('\n').trim().replace(/;\s*$/, '');
}
// The nine digests as selects inside an open transaction (a rolled-back test, the post-image of a
// migration): the path is set for the transaction first, as in the files.
export const digestSelects = () => `select set_config('search_path', '${DIGEST_PATH}', true);\n${DIGEST_NAMES.map(n => `select (${digestQuery(n)})::text;`).join('\n')}`;

export const LEDGER_SQL = `set transaction read only;
select coalesce(json_agg(json_build_object('version', version, 'name', name, 'md5', md5(array_to_string(statements, '')),
  'parts', coalesce(array_length(statements, 1), 0)) order by version), '[]'::json)::text from supabase_migrations.schema_migrations;`;
export const JOBS_SQL = `set transaction read only;
select case when to_regclass('cron.job') is null then '[]' else
  (xpath('/row/j/text()', query_to_xml('select coalesce(json_agg(json_build_object(''name'', jobname, ''active'', active) order by jobname), ''[]''::json)::text as j from cron.job', false, true, '')))[1]::text end;`;

// The online add-on as the database holds it (plan CRF-r2): the programmes of the system line « online »,
// how many are offered (programmes.active; never crm_selectable), and the « online » switch row, or null
// (a database before 151 has none). Counts and booleans only.
export const ONLINE_SQL = `set transaction read only;
select json_build_object(
  'programmes', (select count(*) from public.programmes p where p.system_line = 'online'),
  'offered', (select count(*) from public.programmes p where p.system_line = 'online' and p.active),
  'row', (select json_build_object('available', m.available, 'enabled', m.enabled) from public.center_modules m where m.module_key = 'online'))::text;`;
export const ONLINE_SWITCH_VERSION = '151';

// A live centre's add-on against its register line: (a) at any ceiling, both online programmes offered
// when the register says « online », both retired otherwise; (b) only when the ledger holds 151, the
// switch row's `available` equals the register's « online ». A centre in set-up is not compared (its
// programmes stay offered until N4).
export function onlineDifferences(online, centre, ledger) {
  const out = [];
  const wanted = centre.online === true;
  if (online.programmes !== 2) out.push(`online add-on: ${online.programmes} programme(s) of the system line online, expected 2`);
  else if (online.offered !== (wanted ? 2 : 0)) {
    out.push(`online add-on: ${online.offered} of the 2 online programmes offered, the register line says ${wanted ? 'online (both offered)' : 'no add-on (both retired)'}`);
  }
  if (ledger.some(r => r.version === ONLINE_SWITCH_VERSION)) {
    if (!online.row) out.push('online add-on: the ledger holds 151 and the « online » switch row is missing');
    else if (online.row.available !== wanted) out.push(`online add-on: the « online » switch is ${online.row.available ? '' : 'not '}available, the register line says ${wanted ? 'online' : 'no add-on'}`);
  }
  return out;
}

export function readDigests(db) {
  const out = {};
  for (const name of DIGEST_NAMES) {
    const d = JSON.parse(db.read(readFileSync(DIGEST_FILES[name], 'utf8')));
    if (d.digest !== name) refuse('digest-form', `digest ${name} answered as ${d.digest}`);
    if (d.path !== DIGEST_PATH) refuse('digest-path', `digest ${name} ran under the search path « ${d.path} », not « ${DIGEST_PATH} »`);
    out[name] = { count: d.count, md5: d.md5, keys: d.keys };
    // The trigger digest also prints its entries (lib/known-differences.mjs): they must be exactly what its
    // count and MD5 were taken over.
    if (name === 'triggers') {
      if (!entriesAgree(d)) refuse('digest-form', 'digest triggers: its entries do not agree with its count and MD5');
      out[name].entries = d.entries;
    }
  }
  return out;
}
export function observeDatabase(db) {
  const mark = parseMark(db.read(MARK_SQL));
  const rows = JSON.parse(db.read(LEDGER_SQL));
  const ledger = rows.map(r => ({ version: r.version, name: r.name, md5: r.md5, parts: r.parts }));
  const jobs = JSON.parse(db.read(JOBS_SQL) || '[]');
  const unguarded = JSON.parse(db.read(UNGUARDED_SQL));
  return { mark, ledger, ceiling: ledger.at(-1)?.version ?? null, digests: readDigests(db), jobs, unguarded };
}

// ── Reference (a clean build) ─────────────────────────────────────────────────
export function referenceFromStack(ref, { env = process.env, inspect } = {}) {
  const target = parseTarget(ref);
  if (target.kind !== 'local') refuse('reference-not-local', 'a reference is a clean build on a private local stack');
  const db = databaseTransport(ref, { env, inspect });
  const o = observeDatabase(db);
  const repo = repoMigrations();
  const upTo = repo.filter(m => Number(m.version) <= Number(o.ceiling));
  if (o.ledger.length !== upTo.length || o.ledger.some((r, i) => r.version !== upTo[i].version || r.name !== upTo[i].name)) {
    refuse('reference-ledger', `the reference stack's ledger is not an exact beginning of the repository`);
  }
  return { version: 1, source: target.label, ceiling: o.ceiling, digests: o.digests };
}
export function loadReference(args, { env, inspect } = {}) {
  if (args.reference && args.referenceFile) refuse('usage', 'give --reference or --reference-file, not both');
  if (args.reference) return referenceFromStack(args.reference, { env, inspect });
  if (!args.referenceFile) refuse('reference-missing', 'a clean build is needed: --reference local:<stack> or --reference-file <file>');
  const ref = JSON.parse(readFileSync(resolve(args.referenceFile), 'utf8'));
  if (ref.version !== 1 || !/^\d{3,14}$/.test(String(ref.ceiling)) || DIGEST_NAMES.some(n => !ref.digests?.[n]?.md5)) refuse('reference-form', 'the reference file does not have the expected form');
  return ref;
}

// ── One centre ────────────────────────────────────────────────────────────────
const REQUIRED_HOSTING = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'RESEND_FROM_ADDRESS'];
const FORBIDDEN_HOSTING = [/^CRM_/, /^ONLINE_/];
const SECURITY_HEADERS = ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy'];
const CRM_SCHEDULERS = ['/api/cron/crm-intake', '/api/cron/crm-lifecycle', '/api/cron/crm-insights'];

// The nine digests against a clean build. `allowKnown` (the centre's kind, knownAllowed) lets the trigger
// digest hold the known difference of lib/known-differences.mjs, and only that; `known` says it does.
export function compareDigests(observed, reference, { allowKnown = false } = {}) {
  const drift = [];
  let known = false;
  for (const name of DIGEST_NAMES) {
    const a = observed[name], b = reference[name];
    if (a.count === b.count && a.md5 === b.md5) continue;
    let note = null;
    if (name === 'triggers') {
      const t = compareTriggers(a, b, { allowKnown });
      if (t.equal) { known = t.known; continue; }
      note = t.note ?? null;
    }
    const added = b.keys ? a.keys.filter(k => !b.keys.includes(k)) : [];
    const removed = b.keys ? b.keys.filter(k => !a.keys.includes(k)) : [];
    const detail = added.length || removed.length
      ? `${added.length} added (${added.slice(0, 3).join(', ')}), ${removed.length} removed (${removed.slice(0, 3).join(', ')})`
      : 'same objects, a definition differs';
    drift.push(`digest ${name} differs from the clean build: ${a.count} vs ${b.count}; ${detail}${note ? `; ${note}` : ''}`);
  }
  return { drift, known };
}
export const digestDifferences = (observed, reference, options) => compareDigests(observed, reference, options).drift;

export function ledgerDifferences(ledger, expectedCeiling, repo = repoMigrations()) {
  const out = [];
  const expected = repo.filter(m => Number(m.version) <= Number(expectedCeiling));
  const ceiling = ledger.at(-1)?.version ?? null;
  if (ceiling === null) return ['the ledger is empty'];
  if (Number(ceiling) < Number(expectedCeiling)) out.push(`behind: ledger at ${ceiling}, the fleet's ceiling is ${expectedCeiling}`);
  if (Number(ceiling) > Number(expectedCeiling)) out.push(`ahead: ledger at ${ceiling}, the fleet's ceiling is ${expectedCeiling}`);
  const byVersion = new Map(ledger.map(r => [r.version, r]));
  for (const m of expected) {
    const row = byVersion.get(m.version);
    if (!row) { if (Number(m.version) <= Number(ceiling)) out.push(`ledger row ${m.version} is missing`); continue; }
    // The text is not compared here: a row applied by the CLI holds the file split into statements (one
    // part for a one-statement file), a row written by a wrapper holds the whole file. The state record
    // keeps every row's fingerprint, and the wrapper checks the previous row's text itself.
    if (row.name !== m.name) out.push(`ledger row ${m.version} is named ${row.name}, the repository's file ${m.name}`);
  }
  for (const row of ledger) if (!repo.some(m => m.version === row.version)) out.push(`ledger row ${row.version} has no file in the repository`);
  return out;
}

export async function checkCentre(centre, { db, platform = null, hosting = null, web = null, reference, expectedCeiling, state, expectState }) {
  const drift = [], lines = [], observed = observeDatabase(db);
  const markState = expectState || (centre.state === 'setup' ? 'setup' : 'live');
  if (!observed.mark) drift.push('the database has no mark (migration 150)');
  else if (observed.mark.centre_key !== centre.key) drift.push(`the mark names ${observed.mark.centre_key === null ? 'no centre' : 'another centre'}`);
  else if (observed.mark.state !== markState) drift.push(`the mark is ${observed.mark.state}, expected ${markState}`);
  else lines.push(`mark ${centre.key} ${observed.mark.state}`);
  const ledgerDrift = ledgerDifferences(observed.ledger, expectedCeiling);
  drift.push(...ledgerDrift);
  if (!ledgerDrift.length) {
    const whole = new Set(repoMigrations().map(m => `${m.version}:${m.md5}`));
    const held = observed.ledger.filter(r => whole.has(`${r.version}:${r.md5}`)).length;
    lines.push(`ledger 001–${observed.ceiling} equals the repository by version and name (${held} row(s) hold their whole file, as a wrapper writes it)`);
  }
  if (reference.ceiling !== expectedCeiling) refuse('reference-ceiling', `the clean build is at ${reference.ceiling}, the expected ceiling is ${expectedCeiling}`);
  const cd = compareDigests(observed.digests, reference.digests, { allowKnown: knownAllowed(centre) });
  drift.push(...cd.drift);
  if (!cd.drift.length) lines.push(`nine digests equal the clean build at ${reference.ceiling}${cd.known ? ', apart from the known difference (its own line)' : ''} (functions ${observed.digests.functions.md5.slice(0, 8)}…/${observed.digests.functions.count})`);
  const known = cd.known ? [knownLine()] : [];
  for (const table of observed.unguarded) drift.push(`authenticated holds TRUNCATE on ${table} and no enabled receptionist_no_truncate trigger guards it (migration 077)`);
  if (markState === 'live') {
    const online = JSON.parse(db.read(ONLINE_SQL));
    const od = onlineDifferences(online, centre, observed.ledger);
    drift.push(...od);
    if (!od.length) lines.push(`online add-on ${centre.online ? 'on' : 'off'}: ${online.offered} of ${online.programmes} online programmes offered${online.row ? `, switch available ${online.row.available}` : ', no switch row before 151'}, as the register line says`);
  }

  if (platform) {
    observed.function = await platform.functionVersion('sendReceiptEmail');
    if (observed.function.verify_jwt) drift.push('the receipt function checks the JWT; it is deployed with « no JWT check »');
    observed.auth_templates_sha256 = await platform.authTemplatesSha256();
    lines.push(`receipt function version ${observed.function.version}; Auth templates ${observed.auth_templates_sha256.slice(0, 8)}…`);
  } else lines.push('platform: not read (local stack)');

  if (hosting) {
    const reach = await hosting.listProjects();
    if (reach.length !== 1 || reach[0] !== centre.hosting_project) refuse('hosting-token-reach', `the hosting token of ${centre.key} reaches another project than its own`);
    const project = await hosting.project();
    observed.hosting_env = await hosting.envNames();
    if (centre.kind !== 'home') {
      const missing = REQUIRED_HOSTING.filter(k => !observed.hosting_env.some(e => e.key === k));
      if (missing.length) drift.push(`hosting: required settings missing: ${missing.join(', ')}`);
      const notProd = observed.hosting_env.filter(e => e.targets.some(t => t !== 'production'));
      if (notProd.length) drift.push(`hosting: ${notProd.length} setting(s) exist for an environment other than Production`);
      const forbidden = observed.hosting_env.filter(e => FORBIDDEN_HOSTING.some(re => re.test(e.key)));
      if (forbidden.length) drift.push(`hosting: ${forbidden.length} forbidden setting(s) (CRM_*, ONLINE_*)`);
      const previews = await hosting.deployments(project.id, 'preview');
      if (previews.length) drift.push(`hosting: ${previews.length} preview deployment(s)`);
      if (project.productionBranch !== 'main') drift.push('hosting: the production branch is not main');
      if (!project.ignoreCommandSet) drift.push('hosting: no rule stops other branches from building');
    }
    lines.push(`hosting: ${observed.hosting_env.length} setting names read`);
  } else lines.push('hosting: not read');

  if (web) {
    const login = await web.get('/login');
    if (login.status !== 200) drift.push(`web: /login answered ${login.status}`);
    const missing = SECURITY_HEADERS.filter(h => !login.headers[h]);
    if (missing.length) drift.push(`web: security headers missing: ${missing.join(', ')}`);
    const guarded = await web.get('/dashboard');
    const to = new URL(guarded.headers.location || '/', 'https://x.invalid').pathname;
    if (!(guarded.status >= 300 && guarded.status < 400 && to === '/login')) drift.push('web: a protected page does not redirect to /login');
    if (centre.kind !== 'home') {
      for (const path of CRM_SCHEDULERS) {
        const r = await web.get(path);
        let body = null;
        try { body = JSON.parse(r.text); } catch { /* not JSON */ }
        if (r.status !== 200 || body?.skipped !== true || body?.reason !== 'module_off') drift.push(`web: ${path} does not answer « skipped, module off »`);
      }
    }
    lines.push('web: anonymous checks read');
  } else lines.push('web: not read');

  if (state === undefined) { /* baseline: no comparison */ } else {
    const sd = stateDifferences(state, observed);
    drift.push(...sd);
    if (!sd.length) lines.push('equal to the state record');
  }
  return { key: centre.key, drift, lines, known, observed };
}

export function stateRecordFrom(centre, observed, step, commit = gitHead()) {
  return {
    version: 1, centre: centre.key, updated_at: new Date().toISOString(), commit, step,
    ceiling: observed.ceiling,
    ledger: observed.ledger.map(r => ({ version: r.version, name: r.name, md5: r.md5 })),
    digests: Object.fromEntries(DIGEST_NAMES.map(n => [n, { count: observed.digests[n].count, md5: observed.digests[n].md5 }])),
    jobs: observed.jobs,
    function: observed.function ?? null,
    auth_templates_sha256: observed.auth_templates_sha256 ?? null,
    hosting_env: observed.hosting_env ?? null,
  };
}

// What each command requires and reads for a hosted centre (review note 3; review round 1, I1). The
// guide's table « Credentials, per command » is checked against this list by test-centres-tools. Every
// command but `rehearse` builds the centre's transports with defaultTransports, which refuses without the
// hosting token (`token-missing`); `function` builds them and sends no hosting request.
export const COMMAND_CREDENTIALS = Object.freeze({
  status: { supabase: 'required and read', hosting: 'required and read' },
  check: { supabase: 'required and read', hosting: 'required and read' },
  apply: { supabase: 'required and read', hosting: 'required and read' },
  verify: { supabase: 'required and read', hosting: 'required and read' },
  'after-merge': { supabase: 'required and read', hosting: 'required and read' },
  function: { supabase: 'required and read', hosting: 'required, not read' },
  rehearse: { supabase: 'none', hosting: 'none' },
  // NCS-r3 pull request 3 (review note 3): `centres new` reads the hosting at N8, N10, N11 and the seal;
  // `centres repair` builds the same transports (refused without the hosting token) and sends no hosting request.
  new: { supabase: 'required and read', hosting: 'required and read' },
  repair: { supabase: 'required and read', hosting: 'required, not read' },
});
// The transports of one centre. A local stack has no platform, hosting or web part.
export function defaultTransports(centre, { env = process.env } = {}) {
  const target = parseTarget(centre.supabase_ref);
  const db = databaseTransport(centre.supabase_ref, { env });
  if (target.kind === 'local') return { db, platform: null, hosting: null, web: null };
  const token = env[hostingTokenName(centre.key)];
  return {
    db,
    platform: platformTransport(centre.supabase_ref, { env }),
    hosting: centre.hosting_project ? hostingTransport(centre.hosting_project, { token }) : null,
    web: centre.url ? webTransport(centre.url) : null,
  };
}

// The Supabase token must reach the projects of the centres given, and no other (review note 3).
export async function checkSupabaseReach(centres, makeTransports, what = 'the centres given') {
  const remote = centres.filter(c => parseTarget(c.supabase_ref).kind === 'remote');
  if (!remote.length) return;
  const { platform } = makeTransports(remote[0]);
  assertTokenReach(await platform.listProjects(), remote.map(c => c.supabase_ref), what);
}

// ── Command line ──────────────────────────────────────────────────────────────
export function parseArgs(argv) {
  const args = { centres: [] };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith('--')) args.command = rest.shift();
  while (rest.length) {
    const flag = rest.shift();
    const value = rest.shift();
    if (value === undefined || value.startsWith('--')) refuse('usage', `option ${flag} needs a value`);
    if (flag === '--centre') args.centres.push(value);
    else if (flag === '--reference') args.reference = value;
    else if (flag === '--reference-file') args.referenceFile = value;
    else if (flag === '--target') args.target = value;
    else if (flag === '--out') args.out = value;
    else refuse('usage', `unknown option ${flag}`);
  }
  return args;
}

export async function main(argv, { env = process.env, io = console, makeTransports = c => defaultTransports(c, { env }), inspect } = {}) {
  const args = parseArgs(argv);
  if (args.command === 'digests') {
    if (!args.target || !args.out) refuse('usage', 'digests --target local:<stack> --out <file>');
    const ref = referenceFromStack(args.target, { env, inspect });
    if (insideGitCheckout(args.out)) refuse('private-path-in-git', 'the digests file goes to the private folder');
    writeFileSync(resolve(args.out), `${JSON.stringify(ref, null, 2)}\n`, { mode: 0o600 });
    io.log(`digests of ${ref.source} at ${ref.ceiling} written`);
    return 0;
  }
  if (args.command && args.command !== 'baseline') refuse('usage', `unknown command ${args.command}`);
  const register = loadRegister(env.CENTRES_REGISTER);
  const dir = stateDir(env.CENTRES_STATE_DIR);
  const reference = loadReference(args, { env, inspect });
  const centres = args.centres.length ? args.centres.map(k => centreByKey(register, k)) : register.centres.filter(c => ['live', 'setup'].includes(c.state));
  if (args.command === 'baseline' && centres.length !== 1) refuse('usage', 'baseline names exactly one centre');
  await checkSupabaseReach(centres, makeTransports);
  let drifted = 0;
  for (const centre of centres) {
    const state = readState(dir, centre.key);
    if (args.command === 'baseline' && state) refuse('baseline-exists', `${centre.key} already has a state record`);
    const result = await checkCentre(centre, { ...makeTransports(centre), reference, expectedCeiling: reference.ceiling, state: args.command === 'baseline' ? undefined : state });
    for (const line of result.lines) io.log(`OK    ${centre.key}: ${line}`);
    for (const line of result.known) io.log(`KNOWN ${centre.key}: ${line}`);
    for (const line of result.drift) io.log(`DRIFT ${centre.key}: ${line}`);
    if (result.drift.length) drifted++;
    if (args.command === 'baseline') {
      if (result.drift.length) refuse('baseline-drift', `${centre.key} differs from the clean build; no state record written`);
      writeState(dir, stateRecordFrom(centre, result.observed, 'baseline'));
      io.log(`state record of ${centre.key} written (baseline)`);
    }
  }
  io.log(drifted ? `DRIFT on ${drifted} centre(s) of ${centres.length}` : `no drift on ${centres.length} centre(s)`);
  return drifted ? 4 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => process.exit(code), error => {
    console.error(error instanceof CentresRefusal ? error.message : `centres status: ${error.message}`);
    process.exit(error instanceof CentresRefusal ? 3 : 1);
  });
}
export { assertPrivatePath };
