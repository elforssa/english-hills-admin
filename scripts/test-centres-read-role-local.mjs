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
//   R5 typed answers (review I1 of #275, 2026-12-27): a platform backed by this stack that answers in the
//      interface's typed form (the column type as psql describes it: a boolean, a number, a json object);
//      the tools' reads and `centres new check` give the same decisions as through psql
//   R6 the known trigger difference (lib/known-differences.mjs) on a real catalogue: the three storage
//      guards created exactly as 077 does are recognised on home, client and demo, refused for an unknown kind; the wrapper's R2_PRE_DIGEST and
//      R2_POST_DIGEST accept them and refuse a release that drops, disables or adds them, or two of three;
//      a loss after the state record is a drift; a table where authenticated holds TRUNCATE unguarded too
//
// It needs one database-only stack of this session (WORKFLOWS « Local stack guard »): either given,
//   CENTRES_TEST_ROOTS=<folder> HILLS_LOCAL_STACK=<project_id> node scripts/test-centres-read-role-local.mjs
// or started here and removed at the end (as Verify does; ports 258xx):
//   CENTRES_TEST_START_STACKS=ncsro HILLS_LOCAL_STACK=ncsro node scripts/test-centres-read-role-local.mjs
// It sets a password on the stack's supabase_read_only_user, adds two vault entries and one account,
// creates then drops one test role, and (R6) creates then drops the three storage guards and one grant.
// It refuses the checkout's own stack.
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
import { checkCentre, compareDigests, DIGEST_FILES, JOBS_SQL, LEDGER_SQL, observeDatabase, ONLINE_SQL, referenceFromStack, repoMigrations, stateRecordFrom } from './centres/status.mjs';
import { DIGEST_NAMES, stateDifferences, writeState } from './centres/lib/state.mjs';
import { factsSql } from './centres/proof.mjs';
import { KNOWN_LINES } from './centres/lib/known-differences.mjs';
import { digestChecks } from './centres/make-wrapper.mjs';
import { accountCount, isTrue, readMark } from './centres/steps/database.mjs';
import { main as newMain } from './centres/new.mjs';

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
    MARK_SQL, LEDGER_SQL, JOBS_SQL, ONLINE_SQL,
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
  // ── R5 ──
  // The interface's typed answer: the last statement's first column, typed as psql describes it (\gdesc).
  const describe = (user, password, sql) => {
    const r = spawnSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', user, '-d', 'postgres'], { input: `${sql.trim().replace(/;\s*$/, '')} \\gdesc\n`, encoding: 'utf8', env: { ...process.env, PGPASSWORD: password } });
    return (String(r.stdout).split('\n').find(l => l.includes('|')) || '|text').split('|').at(-1);
  };
  const typedValue = (out, type) => {
    if (out === '' && type !== 'text') return null;
    if (type === 'boolean') return { t: true, f: false }[out];
    if (['smallint', 'integer', 'bigint'].includes(type)) return Number(out);
    if (['json', 'jsonb'].includes(type)) return JSON.parse(out);
    return out;
  };
  const typedSent = [];
  const typedPost = req => {
    const { query } = JSON.parse(req.body);
    const read = req.path.endsWith('/database/query/read-only');
    typedSent.push(read ? 'read' : 'general');
    const [user, password] = read ? ['supabase_read_only_user', RO_PW] : ['postgres', 'postgres'];
    const r = psql(user, password, query);
    if (r.status !== 0) return { status: 400, text: JSON.stringify({ message: `Failed to run sql query: ${r.err.replace(/^psql:[^E]*/, '')}` }) };
    return { status: 201, text: JSON.stringify([{ v: typedValue(r.out, describe(user, password, query)) }]) };
  };
  const typedDb = databaseTransport(REF, { env: { SUPABASE_ACCESS_TOKEN: 'synthetic' }, post: typedPost });
  assert.deepEqual(observeDatabase(typedDb), viaLocal, 'status: the same observation on typed answers');
  assert.deepEqual(readMark(typedDb), readMark(local));
  assert.equal(accountCount(typedDb), 1);
  assert.equal(typedDb.read(reads.vault), 'true', 'a typed boolean: « true », where psql prints « t »');
  assert.equal(local.read(reads.vault), 't');
  assert.ok(isTrue(typedDb.read(reads.vault)) && isTrue(local.read(reads.vault)));
  assert.equal(typedDb.read(reads.extensions), '5');
  assert.deepEqual(JSON.parse(typedDb.read("set transaction read only;\nselect json_build_object('ok', true, 'counts', json_build_object('accounts', (select count(*) from auth.users)));")), { ok: true, counts: { accounts: 1 } }, 'a json column: its JSON');
  {
    const priv = mkdtempSync(join(tmpdir(), 'centres-typed-'));
    const stateFolder = join(priv, 'state');
    mkdirSync(stateFolder, { mode: 0o700 });
    const register = join(priv, 'register.json');
    writeFileSync(register, JSON.stringify({ version: 1, centres: [
      { key: 'home', kind: 'home', state: 'live', supabase_ref: `local:${id}`, hosting_project: null, url: null, online: true, created: '2024-09-01' },
      { key: 'c03', kind: 'client', state: 'setup', supabase_ref: REF, hosting_project: 'example-c03', url: null, online: false, created: '2027-02-01' }] }), { mode: 0o600 });
    writeState(stateFolder, stateRecordFrom({ key: 'home' }, viaLocal, 'baseline', 'a'.repeat(40)));
    const logs = [];
    try {
      const code = await newMain(['check', 'c03'], { env: { ...env, CENTRES_REGISTER: register, CENTRES_STATE_DIR: stateFolder, SUPABASE_ACCESS_TOKEN: 'synthetic' }, io: { log: (...a) => logs.push(a.join(' ')), ask: async () => 'c03' },
        commit: 'a'.repeat(40), cli: () => '2.121.0\n', makeTransports: () => ({ db: typedDb, platform: { listProjects: async () => [REF] }, hosting: null, web: null }) });
      assert.equal(code, 0, logs.join(' / '));
    } finally { rmSync(priv, { recursive: true, force: true }); }
  }
  assert.ok(typedSent.every(f => f === 'read'));
  console.log('PASS R5 typed answers backed by this stack (boolean, number, json): the same observation, mark and count; `centres new check` passes');

  // ── R6 ──
  // A fresh stack's platform may or may not grant TRUNCATE on storage tables to authenticated (CI's image does,
  // and 077 then creates the three guards in the clean build; a local image of 2026-12-27 does not). The case
  // tested is a clean build without them, the three then added as on a granting platform. Drop them here if present; put back at the end.
  const GUARDS = ['buckets', 'buckets_analytics', 'objects'];
  const create = t => `create trigger receptionist_no_truncate before truncate on storage.${t} for each statement execute function role_security.block_receptionist_truncate();`;
  const drop = t => `drop trigger receptionist_no_truncate on storage.${t};`;
  // What the platform left: every storage guard (its definition) and every storage TRUNCATE grant to authenticated.
  const platformForm = JSON.parse(admin(`select json_build_object(
      'guards', coalesce((select json_agg(json_build_object('table', c.relname, 'def', pg_get_triggerdef(t.oid)) order by c.relname)
        from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'storage' and t.tgname = 'receptionist_no_truncate' and not t.tgisinternal), '[]'::json),
      'grants', coalesce((select json_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'storage' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'TRUNCATE')), '[]'::json))`));
  const builtWithGuards = platformForm.guards.length > 0;
  assert.deepEqual(observeDatabase(local).unguarded, [], 'every TRUNCATE grant of the clean build is guarded');
  admin([...platformForm.guards.map(g => drop(g.table)), ...platformForm.grants.map(t => `revoke truncate on storage.${t} from authenticated;`)].join('\n'));
  try {
  const reference = referenceFromStack(`local:${id}`, { env });
  assert.ok(Array.isArray(reference.digests.triggers.entries) && reference.digests.triggers.entries.length === reference.digests.triggers.count, 'the clean build\'s digests file holds the trigger entries');
  const HOME = { key: 'home', kind: 'home', state: 'live', online: true }, CLIENT = { key: 'c03', kind: 'client', state: 'live', online: false }, DEMO = { key: 'demo', kind: 'demo', state: 'live', online: false };
  const UNKNOWN = { key: 'x01', kind: 'partner', state: 'live', online: true };
  // Plan CRF-r2: a centre without the add-on has its two online programmes retired and its « online »
  // switch off; this one stack plays each centre in turn, with the add-on as its register line says.
  const addOn = on => admin(`update public.programmes set active = ${on} where system_line = 'online';
    update public.center_modules set available = ${on}, enabled = ${on} where module_key = 'online';`);
  const digestDrift = async (centre, state) => { addOn(centre.online); return (await checkCentre(centre, { db: local, reference, expectedCeiling: reference.ceiling, state })).drift.filter(d => !/^the mark /.test(d)); };
  assert.deepEqual(await digestDrift(HOME), [], 'the clean build equals itself');
  // The wrapper's two blocks, as the wrapper renders them, in one transaction always rolled back.
  const block = code => `do $b$ declare v_digest jsonb; v_path text; v_known boolean; begin\n${digestChecks(reference.digests, code)}\nend $b$;`;
  const tx = (...parts) => psql('supabase_admin', 'postgres', `begin;\n${parts.join('\n')}\nrollback;`);
  const passes = r => { assert.equal(r.status, 0, r.err); };
  const stops = (r, code, pattern) => { assert.notEqual(r.status, 0); assert.match(r.err, new RegExp(`${code}: digest triggers${pattern ? `: ${pattern}` : ""}`)); };
  passes(tx(block('R2_PRE_DIGEST'), block('R2_POST_DIGEST')));
  stops(tx(block('R2_PRE_DIGEST'), GUARDS.map(create).join('\n'), block('R2_POST_DIGEST')), 'R2_POST_DIGEST', 'the known difference is not in the form it had before');
  stops(tx(create('objects'), block('R2_PRE_DIGEST')), 'R2_PRE_DIGEST');
  admin(GUARDS.map(create).join('\n'));
  try {
    const observed = observeDatabase(local);
    assert.deepEqual(KNOWN_LINES.filter(l => observed.digests.triggers.entries.includes(l)), KNOWN_LINES, 'the three, created as 077 does, are exactly the rule\'s entries');
    assert.deepEqual(compareDigests(observed.digests, reference.digests, { allowKnown: true }), { drift: [], known: true });
    for (const centre of [HOME, CLIENT, DEMO]) {
      addOn(centre.online);
      const r = await checkCentre(centre, { db: local, reference, expectedCeiling: reference.ceiling, state: undefined });
      assert.deepEqual(r.drift.filter(d => !/^the mark /.test(d)), [], `${centre.kind}: the three accepted`);
      assert.equal(r.known.length, 1, `${centre.kind}: on its own line`);
    }
    addOn(true);
    const unknown = await digestDrift(UNKNOWN);
    assert.equal(unknown.length, 1);
    assert.match(unknown[0], /accepted only for a centre of a known kind \(home, demo, client\)$/);
    passes(tx(block('R2_PRE_DIGEST'), block('R2_POST_DIGEST')));
    stops(tx(block('R2_PRE_DIGEST'), drop('objects'), block('R2_POST_DIGEST')), 'R2_POST_DIGEST');
    stops(tx(block('R2_PRE_DIGEST'), GUARDS.map(drop).join('\n'), block('R2_POST_DIGEST')), 'R2_POST_DIGEST', 'the known difference is not in the form it had before');
    stops(tx(block('R2_PRE_DIGEST'), 'alter table storage.objects disable trigger receptionist_no_truncate;', block('R2_POST_DIGEST')), 'R2_POST_DIGEST');
    stops(tx(block('R2_PRE_DIGEST'), 'create trigger centres_extra before truncate on public.app_config for each statement execute function role_security.block_receptionist_truncate();', block('R2_POST_DIGEST')), 'R2_POST_DIGEST');
    stops(tx(drop('buckets'), block('R2_PRE_DIGEST')), 'R2_PRE_DIGEST');
    // A state record taken with the three, then one lost: a drift against the record, on every kind.
    const record = stateRecordFrom(HOME, observed, 'baseline', 'a'.repeat(40));
    assert.deepEqual(stateDifferences(record, observeDatabase(local)), []);
    admin(drop('buckets_analytics'));
    for (const centre of [HOME, CLIENT, DEMO]) {
      const partial = await digestDrift(centre, stateRecordFrom(centre, observed, 'baseline', 'a'.repeat(40)));
      assert.equal(partial.length, 2, centre.kind);
      assert.match(partial[0], /^digest triggers differs from the clean build: .* 2 of the three storage TRUNCATE guards present, 2 exact/);
      assert.equal(partial[1], 'digest triggers differs from the state record');
    }
    admin(create('buckets_analytics'));
    // authenticated holding TRUNCATE on a storage table: guarded (no difference), unguarded (a difference).
    admin('grant truncate on storage.objects to authenticated; grant truncate on storage.migrations to authenticated;'); // none held here (revoked above)
    try {
      assert.deepEqual(observeDatabase(local).unguarded, ['storage.migrations']);
      assert.deepEqual(await digestDrift(HOME, record), ['authenticated holds TRUNCATE on storage.migrations and no enabled receptionist_no_truncate trigger guards it (migration 077)']);
      assert.deepEqual(observeDatabase(ro.db).unguarded, ['storage.migrations'], 'the same through the read-only form');
    } finally { admin('revoke truncate on storage.objects from authenticated; revoke truncate on storage.migrations from authenticated;'); }
  } finally { admin(GUARDS.map(t => `drop trigger if exists receptionist_no_truncate on storage.${t};`).join('\n')); }
  assert.deepEqual(await digestDrift(HOME), [], 'the stack is the clean build again');
  } finally {
    admin([...platformForm.grants.map(t => `grant truncate on storage.${t} to authenticated;`), ...platformForm.guards.map(g => `drop trigger if exists receptionist_no_truncate on storage.${g.table}; ${g.def};`)].join('\n'));
  }
  assert.deepEqual(observeDatabase(local).digests, viaLocal.digests, 'the platform\'s form is back');
  console.log(`PASS R6 (this stack's platform: ${platformForm.guards.length} storage guards, ${platformForm.grants.length} storage TRUNCATE grants to authenticated; the case is tested without them)`);
  console.log('PASS R6 the known trigger difference on a real catalogue: home, client and demo, an unknown kind refused; the wrapper refuses a release that drops, disables or adds the guards, or two of three; a loss after the record and an unguarded table are drifts');
  console.log('test-centres-read-role-local: all passed');
} finally { stop(); }
