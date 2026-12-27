// Database reads of `centres new` and `centres repair`, the one transport that carries a secret, and the
// build (N2). Plan NCS-r3, « The build (N2) », « Secrets », security point 4, stop condition 6.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { refuse } from '../lib/register.mjs';
import { confirmKey, parseTarget, resolveLocal } from '../lib/target.mjs';
import { databaseMessage, PLATFORM_API, writeProblem } from '../lib/transport.mjs';
import { migrationBody } from '../make-wrapper.mjs';
import { compareDigests, readDigests, repoMigrations } from '../status.mjs';
import { knownLine } from '../lib/known-differences.mjs';
import { resetLocalDatabase } from '../../lib/local-stack.mjs';
import { buildFile, stopName } from './sql.mjs';

// ── Reads ─────────────────────────────────────────────────────────────────────
// A true/false answer in either form: psql prints t/f, the hosted interface a typed true/false (lastValue
// in lib/transport.mjs gives « true »/« false »). Anything else is not true.
export const isTrue = value => ['t', 'true'].includes(String(value).trim());
const exists = (db, regclass) => isTrue(db.read(`set transaction read only;\nselect to_regclass('${regclass}') is not null;`));

// The whole mark, or null when its table does not exist yet.
export function readMark(db) {
  if (!exists(db, 'centre_security.deployment')) return null;
  const raw = db.read(`set transaction read only;
select coalesce((select json_build_object('centre_key', centre_key, 'state', state, 'sheet_sha256', sheet_sha256, 'steps', steps)::text from centre_security.deployment), 'null');`);
  const mark = JSON.parse(raw);
  if (mark && !Array.isArray(mark.steps)) refuse('mark-unreadable', 'the mark could not be read');
  return mark;
}
export const stepNames = mark => (mark?.steps || []).map(s => s.name);

// The ledger as « version:name:md5 of the single statement » (or « parts »), empty when absent.
export function readLedgerRows(db) {
  if (!exists(db, 'supabase_migrations.schema_migrations')) return [];
  const raw = db.read(`set transaction read only;
select coalesce(json_agg(version || ':' || coalesce(name, '') || ':' || case when array_length(statements, 1) = 1 then md5(statements[1]) else 'parts' end order by version), '[]'::json)::text from supabase_migrations.schema_migrations;`);
  return JSON.parse(raw);
}
export const accountCount = db => Number(db.read('set transaction read only;\nselect count(*) from auth.users;'));
export const ledgerCeiling = db => (exists(db, 'supabase_migrations.schema_migrations') ? db.read('set transaction read only;\nselect coalesce(max(version), \'\') from supabase_migrations.schema_migrations;') : '') || null;

// ── The repository's chain ────────────────────────────────────────────────────
export function chain(dir) {
  return repoMigrations(dir).map(m => {
    const text = readFileSync(m.file, 'utf8');
    return { ...m, text, row: `${m.version}:${m.name}:${m.md5}` };
  });
}
export const markVersion = files => {
  const f = files.find(m => m.name === 'centre_deployment_mark');
  if (!f) refuse('mark-migration-missing', 'the repository holds no migration that creates the mark');
  return f.version;
};

// ── The one transport that carries a secret ───────────────────────────────────
// The SQL holding the call token never goes to a file or a command line: on psql's standard input for a
// local stack, in the body of one HTTPS request to the platform's query interface (the interface
// `supabase db query --linked` uses) for a hosted project. Only the name of the check that stopped it
// is returned, never the text.
// The dry run's sentinel alone, « DRYRUN_OK <label>; centre=<key> » (fixed text: never a value of the file,
// which holds a secret), so that the caller matches the label and the key as dryOk does (review note 2).
export const sentinelOf = out => /DRYRUN_OK [A-Z0-9_ ]{1,40}; centre=[a-z][a-z0-9]{1,15}(?![a-z0-9])/.exec(String(out))?.[0] ?? null;
export async function runSecretSql(ref, sql, { env = process.env, inspect, fetchImpl = globalThis.fetch } = {}) {
  const target = parseTarget(ref);
  if (target.kind === 'local') {
    const stack = resolveLocal(target, { env, inspect });
    const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', stack.dbPort, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
      { input: sql, encoding: 'utf8', env: { ...env, PGPASSWORD: 'postgres', PGOPTIONS: '' }, maxBuffer: 16 * 1024 * 1024, timeout: 300000 });
    return { status: r.status, stop: r.status === 0 ? null : stopName(`${r.stdout}\n${r.stderr}`), sentinel: sentinelOf(`${r.stdout}\n${r.stderr}`) };
  }
  if (!env.SUPABASE_ACCESS_TOKEN) refuse('token-missing', 'SUPABASE_ACCESS_TOKEN is not set for the hosted project');
  let res;
  try {
    res = await fetchImpl(`${PLATFORM_API}/v1/projects/${target.ref}/database/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: sql }),
      // A redirect is never followed (as the request process, lib/platform-request.mjs): the token and the
      // file go to the platform's query address only; a redirect answer is a failure, the outcome unknown.
      redirect: 'error',
    });
  } catch { refuse('platform-unreachable', 'the platform could not be reached, or its answer was lost: the outcome is unknown; read the state before anything else, the file is never sent again'); }
  let text;
  try { text = await res.text(); } catch { text = null; }
  // Success only on 201 with a list of rows (writeProblem). A database error gives the check's name
  // (stopName); any other failure gives its cause (key refused, permission missing, not found, rate or
  // server error, an unreadable or interrupted answer: the outcome unknown), never the answer's body.
  const problem = writeProblem(text === null ? { failure: 'lost', status: res.status, detail: 'answer interrupted' } : { status: res.status, text });
  const stop = problem === null ? null : text !== null && databaseMessage(text) !== null ? stopName(text) : problem;
  return { status: problem === null ? 0 : 1, stop, sentinel: sentinelOf(text ?? '') };
}

// ── N2: the build ─────────────────────────────────────────────────────────────
// The reference is a private local stack (never a centre) that the build resets through the local stack
// guard to the version it must compare with: the file before a resumption, the ceiling at the end.
export function referenceDigests(refName, version, { env = process.env, inspect, databaseTransport } = {}) {
  const target = parseTarget(refName);
  if (target.kind !== 'local') refuse('reference-not-local', 'the clean build is a private local stack');
  const stack = resolveLocal(target, { env, inspect });
  const db = databaseTransport(refName, { env, inspect });
  if (ledgerCeiling(db) !== version) {
    resetLocalDatabase(['--version', version, '--no-seed'], { root: stack.root, stdio: 'pipe', env: { ...env, HILLS_LOCAL_STACK: target.stack, HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' }, ...(inspect ? { inspect } : {}) });
  }
  if (ledgerCeiling(db) !== version) refuse('reference-ledger', `the clean build could not be brought to ${version}`);
  return readDigests(db);
}

// allowKnown: the known difference of lib/known-differences.mjs (knownAllowed of the centre's kind). On a
// platform that grants TRUNCATE on storage the three guards appear from 077 on: before it the comparison at
// a stopped ceiling is plain equality on both sides; from it, the clean build plus exactly the three.
export async function build({ db, files, io, referenceAt, ceiling, key, allowKnown = false }) {
  const mv = markVersion(files);
  const upTo = files.filter(f => Number(f.version) <= Number(ceiling));
  if (!upTo.length || upTo.at(-1).version !== ceiling) refuse('ceiling', `the repository holds no migration ${ceiling}`);
  if (accountCount(db) !== 0) refuse('blank-account', 'the database holds an account; it is not blank');
  const rows = readLedgerRows(db);
  const k = rows.length;
  if (rows.some((r, i) => r !== upTo[i]?.row)) refuse('blank-ledger', 'the ledger is not an exact beginning of the repository (another shape, a foreign or missing row, or a row that is not its file)');
  if (k > 0 && k < upTo.length) {
    const rc = compareDigests(readDigests(db), referenceAt(upTo[k - 1].version), { allowKnown });
    if (rc.drift.length) refuse('blank-resume-digests', `the database stopped at ${upTo[k - 1].version} differs from a clean build stopped there: ${rc.drift[0]}`);
    io.log(`N2 resumes after ${upTo[k - 1].version}: the ledger is an exact beginning and the nine digests equal a clean build stopped there`);
    if (rc.known) io.log(`KNOWN ${key}: ${knownLine()}`);
  }
  // Rule 5 of « How a script chooses and checks its target »: the operator types the centre's key, once per
  // run, after every blank and resumption check and before the first file is sent. Nothing left to apply,
  // nothing is written: no question.
  if (k < upTo.length) await confirmKey(io, key, `the build (N2): ${upTo.length - k} migration(s), ${upTo[k].version} to ${ceiling}`);
  let applied = 0;
  for (let i = k; i < upTo.length; i++) {
    const f = upTo[i];
    const body = migrationBody(f.text);
    const r = db.run(buildFile({ version: f.version, name: f.name, text: f.text, body, expected: upTo.slice(0, i).map(x => x.row), markAllowed: Number(f.version) > Number(mv) }));
    if (r.status !== 0) refuse('build-file', `migration ${f.version}_${f.name} did not apply (${stopName(r.stderr)}); stop condition 1: report it`);
    applied++;
  }
  const after = readLedgerRows(db);
  if (after.length !== upTo.length || after.some((r, i) => r !== upTo[i].row)) refuse('build-ledger', 'after the build the ledger does not equal the repository file by file');
  const fc = compareDigests(readDigests(db), referenceAt(ceiling), { allowKnown });
  if (fc.drift.length) refuse('build-digests', `the nine digests differ from a clean build at ${ceiling}: ${fc.drift.join('; ')} (stop condition 2)`);
  io.log(`N2 build: ${applied} migration(s) applied (${k} already there); ledger 001–${ceiling} equals the repository file by file; nine digests equal a clean build`);
  if (fc.known) io.log(`KNOWN ${key}: ${knownLine()}`);
  return { applied, already: k };
}
