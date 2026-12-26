// LOCAL proof that every read of the centre tools gives, as the platform's read-only role, exactly what
// it gives as postgres (plan NCS-r3, « Implementation record — hosted database transport », 2026-12-26).
// Synthetic data only; no hosted project, no network.
//
// The hosted read path is run end to end: the transport's request function is replaced by one that runs
// each request on this private stack as the role its form names (the read-only form as
// supabase_read_only_user, one simple query holding every statement, as the interface receives it; the
// general form as postgres) and answers in the interface's shape (201 and a list of rows, or 400 and
// « ERROR:  <SQLSTATE>: … »). What the platform's interface itself does is not proved here.
//
//   R1 the role exists as the platform documents it (pg_read_all_data, bypasses row security, starts
//      read-only) and passes the transport's role proof; postgres does not
//   R2 status's observation (mark, ledger, jobs, nine digests) through the hosted path equals the local
//      transport's, and so does every other read of the tools, also under an empty search path
//   R3 the proof's facts: refused loudly by the read-only form (the role may not decrypt the vault,
//      SQLSTATE 42501), equal through the vault form
//   R4 the dangerous case looked for on purpose: a read-all role WITHOUT row-security bypass reads a
//      database without mark, account or job and no error; the role proof stops it before any read
//
// It needs one database-only stack of this session (WORKFLOWS « Local stack guard »): either given,
//   CENTRES_TEST_ROOTS=<folder> HILLS_LOCAL_STACK=<project_id> node scripts/test-centres-read-role-local.mjs
// or started here and removed at the end (as Verify does; ports 258xx):
//   CENTRES_TEST_START_STACKS=ncsro HILLS_LOCAL_STACK=ncsro node scripts/test-centres-read-role-local.mjs
// It sets a password on the stack's supabase_read_only_user, adds two vault entries and one account, and
// creates then drops one test role. It refuses the checkout's own stack.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, readStackConfig } from './lib/local-stack.mjs';
import { CentresRefusal } from './centres/lib/register.mjs';
import { MARK_SQL } from './centres/lib/target.mjs';
import { checkReadRole, databaseTransport, ROLE_SQL } from './centres/lib/transport.mjs';
import { DIGEST_FILES, JOBS_SQL, LEDGER_SQL, observeDatabase } from './centres/status.mjs';
import { DIGEST_NAMES } from './centres/lib/state.mjs';
import { factsSql } from './centres/proof.mjs';

const REPO = resolve('.');
const START = process.env.CENTRES_TEST_START_STACKS || '';
let root;
let started = false;
const stop = () => {
  if (!started) return;
  started = false;
  const r = spawnSync('supabase', ['stop', '--no-backup', '--workdir', root], { cwd: root, stdio: 'ignore', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } });
  console.log(`stack ${START}: supabase stop --no-backup ${r.status === 0 ? 'done' : `FAILED (${r.status})`}`);
  rmSync(join(root, '..'), { recursive: true, force: true });
};
if (START) {
  root = join(mkdtempSync(join(tmpdir(), 'centres-read-role-')), START);
  mkdirSync(join(root, 'supabase', 'migrations'), { recursive: true });
  const text = readFileSync(join(REPO, 'supabase/config.toml'), 'utf8').replace(/^project_id = ".*"$/m, `project_id = "${START}"`)
    .replace(/\b5432(\d)\b/g, '2582$1').replace(/^inspector_port = \d+$/m, 'inspector_port = 25830');
  assert.ok(!/\b5432\d\b/.test(text), 'every port of the copy is its own');
  writeFileSync(join(root, 'supabase', 'config.toml'), text);
  cpSync(join(REPO, 'supabase/templates'), join(root, 'supabase/templates'), { recursive: true });
  for (const f of readdirSync(join(REPO, 'supabase/migrations')).filter(f => f.endsWith('.sql'))) cpSync(join(REPO, 'supabase/migrations', f), join(root, 'supabase/migrations', f));
  process.on('exit', stop);
  started = true;
  const r = spawnSync('supabase', ['db', 'start', '--workdir', root], { cwd: root, encoding: 'utf8', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' }, timeout: 900000 });
  if (r.status !== 0) { console.error(`db start failed: ${String(r.stderr).slice(-600)}`); process.exit(1); }
} else {
  root = resolve(process.env.CENTRES_TEST_ROOTS || '');
}
const id = readStackConfig(root).projectId;
const own = (() => { try { return readStackConfig(REPO).projectId; } catch { return null; } })();
assert.notEqual(id, own, "the checkout's own stack is never the test stack");
assert.equal(process.env.HILLS_LOCAL_STACK, id, 'HILLS_LOCAL_STACK names exactly the test stack');
const port = String(assertLocalStack({ root, env: { ...process.env, HILLS_LOCAL_STACK: id, HILLS_LOCAL_STACK_VERIFIED: '' } }).dbPort);
const env = { ...process.env, HILLS_LOCAL_STACK: id, CENTRES_LOCAL_ROOTS: root };

function psql(user, password, sql, { path = null } = {}) {
  const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql],
    { encoding: 'utf8', env: { ...process.env, PGPASSWORD: password, PGOPTIONS: path === null ? '' : `-c search_path=${path}` }, maxBuffer: 64 << 20 });
  return { status: r.status, out: String(r.stdout).trim().split('\n').at(-1) ?? '', err: String(r.stderr).split('\n').find(l => /ERROR:/.test(l)) ?? '' };
}
const admin = sql => { const r = psql('supabase_admin', 'postgres', sql); assert.equal(r.status, 0, r.err); return r.out; };
const RO_PW = `ro${randomBytes(12).toString('hex')}`;
const refusedWith = (fn, code) => {
  try { fn(); } catch (error) { assert.ok(error instanceof CentresRefusal, error.message); assert.equal(error.code, code, error.message); return error.message; }
  assert.fail(`expected refusal ${code}`);
};

// A recorded platform backed by this stack: each request runs as the role its form names.
function stackPlatform(readUser, readPassword) {
  const sent = [];
  const post = req => {
    const { query } = JSON.parse(req.body);
    const form = req.path.endsWith('/database/query/read-only') ? 'read' : 'general';
    sent.push(form);
    const r = form === 'read' ? psql(readUser, readPassword, query) : psql('postgres', 'postgres', query);
    if (r.status !== 0) return { status: 400, text: JSON.stringify({ message: `Failed to run sql query: ${r.err.replace(/^psql:[^E]*/, '')}` }) };
    return { status: 201, text: JSON.stringify([{ v: r.out }]) };
  };
  return { post, sent };
}
const REF = 'exampleclientcaaaaaa';
const hosted = (user, password) => { const p = stackPlatform(user, password); return { db: databaseTransport(REF, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic' }, post: p.post }), sent: p.sent }; };
const local = databaseTransport(`local:${id}`, { env });

try {
  // Fixture: two vault entries, one account; the mark exists from migration 150.
  admin(`alter role supabase_read_only_user password '${RO_PW}'`);
  psql('postgres', 'postgres', "select vault.create_secret('https://ncsro.example.invalid/functions/v1/sendReceiptEmail', 'receipt_webhook_url'); select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'receipt_webhook_token');");
  psql('postgres', 'postgres', "insert into auth.users (id, instance_id, aud, role, email) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'synthetic@example.invalid');");
  assert.equal(local.read('set transaction read only;\nselect count(*) from vault.secrets;'), '2');

  // ── R1 ──
  assert.equal(admin("select rolcanlogin::text || rolbypassrls::text || coalesce(array_to_string(rolconfig, ','), '') from pg_roles where rolname = 'supabase_read_only_user'"), 'truetruedefault_transaction_read_only=on');
  assert.equal(admin("select pg_has_role('supabase_read_only_user', 'pg_read_all_data', 'MEMBER')"), 't');
  checkReadRole(psql('supabase_read_only_user', RO_PW, ROLE_SQL).out);
  assert.match(refusedWith(() => checkReadRole(psql('postgres', 'postgres', ROLE_SQL).out), 'read-role'), /runs as postgres/);
  console.log('PASS R1 the read-only role is as documented and passes the role proof; postgres does not');

  // ── R2 ──
  const ro = hosted('supabase_read_only_user', RO_PW);
  const viaHosted = observeDatabase(ro.db), viaLocal = observeDatabase(local);
  assert.deepEqual(viaHosted, viaLocal, 'status: mark, ledger, jobs and the nine digests');
  assert.equal(Object.keys(viaHosted.digests).length, 9);
  assert.ok(viaHosted.jobs.length > 0 && viaHosted.ledger.length > 0 && viaHosted.mark !== null, 'the comparison is not of empty reads');
  assert.ok(ro.sent.every(f => f === 'read'), 'every read went through the read-only form');
  const reads = {
    ...Object.fromEntries(DIGEST_NAMES.map(n => [`digest ${n}`, readFileSync(DIGEST_FILES[n], 'utf8')])),
    MARK_SQL, LEDGER_SQL, JOBS_SQL,
    mark: "set transaction read only;\nselect coalesce((select json_build_object('centre_key', centre_key, 'state', state, 'sheet_sha256', sheet_sha256, 'steps', steps)::text from centre_security.deployment), 'null');",
    ledgerRows: "set transaction read only;\nselect coalesce(json_agg(version || ':' || coalesce(name, '') || ':' || case when array_length(statements, 1) = 1 then md5(statements[1]) else 'parts' end order by version), '[]'::json)::text from supabase_migrations.schema_migrations;",
    accounts: 'set transaction read only;\nselect count(*) from auth.users;',
    ceiling: "set transaction read only;\nselect coalesce(max(version), '') from supabase_migrations.schema_migrations;",
    extensions: "set transaction read only;\nselect count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net', 'pgcrypto', 'supabase_vault', 'pg_trgm');",
    vault: "set transaction read only;\nselect to_regnamespace('vault') is not null;",
    n9: "set transaction read only;\nselect (select count(*) from auth.users) || ':' || (select count(*) from public.profiles) || ':' || (select count(*) from public.profiles where role = 'pending');",
    identity: "set transaction read only;\nselect json_build_object('name', name, 'short_name', short_name, 'city', city)::text from public.centre_identity;",
    snapshot: `set transaction read only;
select json_build_object('counter', (select last_value from public.receipt_number_counters where series = 'EH'),
  'activity', (select count(*) from public.activity_log), 'queue', (select count(*) from net.http_request_queue),
  'students', (select count(*) from public.students), 'groups', (select count(*) from public.groups), 'receipts', (select count(*) from public.receipts),
  'enrollments', (select count(*) from public.enrollments), 'placement_tests', (select count(*) from public.placement_tests))::text;`,
  };
  for (const [name, sql] of Object.entries(reads)) {
    assert.equal(ro.db.read(sql), local.read(sql), `${name}: the same through the read-only form`);
    const bare = psql('supabase_read_only_user', RO_PW, sql, { path: "''" });
    assert.equal(bare.status, 0, `${name} under an empty search path: ${bare.err}`);
    assert.equal(bare.out, local.read(sql), `${name}: the same under an empty search path (every name is qualified)`);
  }
  assert.equal(ro.db.read(reads.accounts), '1');
  console.log(`PASS R2 status's observation and ${Object.keys(reads).length} reads equal through the hosted read path as the read-only role, also under an empty search path`);

  // ── R3 ──
  const facts = factsSql({ reference: JSON.parse(readFileSync('scripts/centres/reference-settings.json', 'utf8')), vaultNeedle: 'ncsro.example.invalid' });
  assert.match(refusedWith(() => ro.db.read(facts), 'read-failed'), /SQLSTATE 42501 \(permission denied for function/);
  const v = JSON.parse(ro.db.readVault(facts));
  assert.deepEqual(v, JSON.parse(local.readVault(facts)));
  assert.deepEqual(v.vault, { url_own: true, token_form: true, entries: 2 });
  assert.equal(ro.sent.at(-1), 'general');
  console.log('PASS R3 the facts: refused loudly by the read-only form (SQLSTATE 42501), equal through the vault form');

  // ── R4 ──
  const NOPW = `nr${randomBytes(12).toString('hex')}`;
  admin(`create role ncs_test_no_bypass login password '${NOPW}' in role pg_read_all_data; alter role ncs_test_no_bypass set default_transaction_read_only = on;`);
  try {
    const silent = psql('ncs_test_no_bypass', NOPW, reads.accounts);
    assert.deepEqual([silent.status, silent.out], [0, '0'], 'without the bypass, the account count reads 0 and no error');
    assert.deepEqual([psql('ncs_test_no_bypass', NOPW, reads.mark).out, psql('ncs_test_no_bypass', NOPW, JOBS_SQL).out], ['null', '[]'], 'and the mark and the jobs read as absent');
    const nb = hosted('ncs_test_no_bypass', NOPW);
    assert.match(refusedWith(() => nb.db.read(MARK_SQL), 'read-role'), /does not bypass row security/);
    assert.deepEqual(nb.sent, ['read'], 'only the role proof was sent');
  } finally { admin('drop role ncs_test_no_bypass'); }
  console.log('PASS R4 a read-all role without row-security bypass reads an empty centre without error; the role proof stops it before any read');
  console.log('test-centres-read-role-local: all passed');
} finally { stop(); }
