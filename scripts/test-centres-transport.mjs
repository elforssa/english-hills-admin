// The hosted database transport of the centre tools (plan NCS-r3, « Implementation record — hosted
// database transport », 2026-12-26). Recorded hosted-shaped answers only: no network, no hosted project,
// no stack, synthetic values.
//   H1 the request: a read leaves only through the read-only form; the vault read and a write through the
//      general form, with exactly the documented bodies; local and hosted names never cross
//   H2 the role proof before the first read: the read-only role passes; another role, a role that hides
//      rows, a role that does not start read-only, an unreadable answer are refused before any tool read
//   H3 read answers: success, several statements (the last statement's rows), 401, 403, 404, 429, 5xx, a
//      database error, a non-JSON body, an empty result, an interrupted connection, a lost answer
//   H4 write answers: the sentinel and the guard reach the callers' matchers; a lost answer after sending
//      is never sent again; no token, no secret and no answer body in any refusal
//   H5 runSecretSql / sentinelOf with a hosted-shaped error answer (open note of the last review of #274)
//   H6 the request process (lib/platform-request.mjs): sent once, failures classified, nothing sent to an
//      address that is not the query interface
//   node scripts/test-centres-transport.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CentresRefusal } from './centres/lib/register.mjs';
import { MARK_SQL } from './centres/lib/target.mjs';
import {
  answerProblem, checkReadRole, databaseError, databaseTransport, PLATFORM_API, QUERY_FORMS, queryRequest, READ_ROLE, ROLE_SQL,
} from './centres/lib/transport.mjs';
import { QUERY_URL_PREFIX, sendOnce } from './centres/lib/platform-request.mjs';
import { runSecretSql, sentinelOf } from './centres/steps/database.mjs';
import { dryOk, stopName } from './centres/steps/sql.mjs';
import { LEDGER_SQL, JOBS_SQL } from './centres/status.mjs';

const REF = 'exampleclientcaaaaaa';
const TOKEN = 'sbp_fc' + 'e'.repeat(40); // synthetic, the documented scoped form
const SECRET = 'f'.repeat(64);
const env = { SUPABASE_ACCESS_TOKEN: TOKEN };
const refused = async (fn, code, label) => {
  try { await fn(); } catch (error) {
    assert.ok(error instanceof CentresRefusal, `${label}: expected a refusal, got ${error.message}`);
    assert.equal(error.code, code, `${label}: refusal ${error.code} (${error.message})`);
    assert.ok(!error.message.includes(TOKEN), `${label}: no token in the message`);
    return error.message;
  }
  assert.fail(`${label}: expected refusal ${code}, nothing was refused`);
};
const ROLE_OK = JSON.stringify({ role: READ_ROLE, bypass_rls: true, read_all: true, starts_read_only: 'on', read_only: 'on' });
const rows = value => ({ status: 201, text: JSON.stringify([{ v: value }]) });
const dbError = (status, line) => ({ status, text: JSON.stringify({ message: `Failed to run sql query: ERROR:  ${line}\nLINE 1: select\n        ^\n` }) });
// A recorded platform: answers by form; every request is kept.
function recorded(answerFor) {
  const calls = [];
  const post = (req, token) => {
    calls.push({ ...req, token, form: req.path.endsWith('/database/query/read-only') ? 'read' : 'general', body: JSON.parse(req.body) });
    const call = calls.at(-1);
    if (call.form === 'read' && call.body.query === ROLE_SQL) return rows(ROLE_OK);
    return answerFor(call);
  };
  return { post, calls };
}

// ── H1 the request ─────────────────────────────────────────────────────────────
{
  assert.deepEqual(Object.keys(QUERY_FORMS).sort(), ['read', 'vault', 'write'], 'three forms and no other');
  const read = queryRequest(REF, 'read', MARK_SQL);
  assert.equal(read.method, 'POST');
  assert.equal(read.path, `/v1/projects/${REF}/database/query/read-only`);
  assert.deepEqual(JSON.parse(read.body), { query: MARK_SQL }, 'the read body is the query alone');
  const vault = queryRequest(REF, 'vault', 'set transaction read only;\nselect 1;');
  assert.equal(vault.path, `/v1/projects/${REF}/database/query`);
  assert.deepEqual(JSON.parse(vault.body), { query: 'set transaction read only;\nselect 1;', read_only: true });
  const write = queryRequest(REF, 'write', 'begin;\nselect 1;\ncommit;\n');
  assert.equal(write.path, `/v1/projects/${REF}/database/query`);
  assert.deepEqual(JSON.parse(write.body), { query: 'begin;\nselect 1;\ncommit;\n' }, 'the body the pinned CLI sends');
  await refused(() => queryRequest(REF, 'read', 'select 1;'), 'transport-read-form', 'a read without its read-only first statement');
  await refused(() => queryRequest(REF, 'vault', 'delete from x;'), 'transport-read-form', 'a vault read without its read-only first statement');
  await refused(() => queryRequest(REF, 'other', 'select 1;'), 'transport-form', 'an unknown form');
  await refused(() => queryRequest('local:ncsx', 'read', MARK_SQL), 'platform-local', 'a local name on the query interface');
  assert.ok(`${PLATFORM_API}${read.path}`.startsWith(QUERY_URL_PREFIX), 'the parent and the request process agree on the address');

  // Through the transport: every read, the role proof included, leaves through the read-only form.
  const p = recorded(() => rows('ok'));
  const db = databaseTransport(REF, { env, post: p.post });
  for (const sql of [MARK_SQL, LEDGER_SQL, JOBS_SQL, 'set transaction read only;\nselect 1;']) db.read(sql);
  assert.equal(p.calls.length, 5, 'one role proof, then one request per read');
  assert.ok(p.calls.every(c => c.form === 'read' && c.path === `/v1/projects/${REF}/database/query/read-only`), 'a hosted read leaves only through the read-only form');
  assert.ok(p.calls.every(c => Object.keys(c.body).join() === 'query'), 'no other field: no read_only:false, no parameters');
  assert.ok(p.calls.every(c => c.token === TOKEN), 'the token goes to the request function, never into the request description');
  assert.ok(p.calls.every(c => !c.body.query.includes(TOKEN) && !c.path.includes(TOKEN)));
  await refused(() => db.read('select 1;'), 'transport-read-form', 'a read without its read-only first statement, through the transport');
  assert.equal(p.calls.length, 5, 'nothing was sent for it');
  db.readVault('set transaction read only;\nselect 2;');
  assert.deepEqual(p.calls.at(-1).body, { query: 'set transaction read only;\nselect 2;', read_only: true });
  assert.equal(p.calls.at(-1).form, 'general');
  db.run('begin;\ncommit;\n');
  assert.deepEqual(p.calls.at(-1).body, { query: 'begin;\ncommit;\n' });

  // Local and hosted never cross: a hosted name never reaches psql, a local name never reaches the platform.
  await refused(() => databaseTransport(REF, { env: {}, post: () => assert.fail('nothing is sent') }), 'token-missing', 'a hosted name without a token');
  await refused(() => databaseTransport('local:ncsx', { env: { HILLS_LOCAL_STACK: 'other' }, post: () => assert.fail('a local name never reaches the platform') }), 'target-local-not-named', 'a local name goes through the local stack guard');
  console.log('PASS H1 a read leaves only through the read-only form; the vault read and writes through the general form with the documented bodies; names never cross');
}

// ── H2 the role proof ─────────────────────────────────────────────────────────
{
  assert.equal(checkReadRole(ROLE_OK).role, READ_ROLE);
  const role = over => JSON.stringify({ ...JSON.parse(ROLE_OK), ...over });
  const cases = [
    [role({ role: 'postgres', starts_read_only: 'off' }), /runs as postgres.*not start every transaction read-only/],
    [role({ bypass_rls: false }), /does not bypass row security/],
    [role({ read_all: false }), /does not read every table/],
    [role({ starts_read_only: 'off' }), /does not start every transaction read-only/],
    [role({ read_only: 'off' }), /did not run in one read-only transaction/],
    [role({ role: `x'); drop table y; --` }), /runs as another role/],
    ['not json', /could not be read/],
  ];
  for (const [raw, why] of cases) assert.match(await refused(() => checkReadRole(raw), 'read-role', raw), why);
  // Before any tool read: a role that would hide rows stops the first read; nothing else is asked.
  const calls = [];
  const db = databaseTransport(REF, { env, post: req => { calls.push(JSON.parse(req.body).query); return rows(role({ bypass_rls: false })); } });
  await refused(() => db.read(MARK_SQL), 'read-role', 'a role that hides rows');
  assert.deepEqual(calls, [ROLE_SQL], 'only the role proof was sent');
  // Proved once per transport.
  const p = recorded(() => rows('x'));
  const db2 = databaseTransport(REF, { env, post: p.post });
  db2.read(MARK_SQL); db2.read(MARK_SQL);
  assert.equal(p.calls.filter(c => c.body.query === ROLE_SQL).length, 1);
  console.log('PASS H2 the role proof: the read-only role passes; another role, hidden rows, not read-only, an unreadable answer stop before any tool read');
}

// ── H3 read answers ───────────────────────────────────────────────────────────
{
  const readWith = answer => databaseTransport(REF, { env, post: recorded(() => (typeof answer === 'function' ? answer() : answer)).post }).read(MARK_SQL);
  assert.equal(readWith(rows('home|live')), 'home|live', 'success');
  // Several statements: the answer holds the last statement's rows; the last row's first value is read.
  assert.equal(readWith({ status: 201, text: JSON.stringify([{ a: 'first', b: 'x' }, { a: 'home|live', b: 'y' }]) }), 'home|live');
  assert.equal(readWith({ status: 201, text: JSON.stringify([{ v: null }]) }), '', 'a null value reads as empty, as before');
  const expect = async (answer, code, pattern, label) => {
    const message = await refused(() => readWith(answer), code, label);
    assert.match(message, pattern, `${label}: ${message}`);
    assert.ok(!/LINE 1|Failed to run|\{|\[/.test(message), `${label}: no answer body in the message (${message})`);
    return message;
  };
  await expect({ status: 401, text: JSON.stringify({ message: `Unauthorized ${TOKEN}` }) }, 'read-failed', /the key was refused \(401\)/, '401');
  await expect({ status: 403, text: JSON.stringify({ message: 'Forbidden: database_read' }) }, 'read-failed', /a permission is missing \(403\)/, '403');
  await expect({ status: 404, text: '{"message":"Not Found"}' }, 'read-failed', /not found \(404\)/, '404');
  await expect({ status: 429, text: '{"message":"Too many"}' }, 'read-failed', /rate limited \(429\)/, '429');
  await expect({ status: 503, text: '<html>busy</html>' }, 'read-failed', /a server error \(503\)/, '5xx');
  await expect({ status: 500, text: '{"message":"Failed to run read-only sql query"}' }, 'read-failed', /a server error \(500\)/, '500 without a database error');
  await expect(dbError(400, '42501: permission denied for table deployment'), 'read-failed', /the database refused it \(400\): SQLSTATE 42501 \(permission denied for table deployment\)/, 'a database error with a names-only class');
  const valued = await expect(dbError(400, `22P02: invalid input syntax for type uuid: "${SECRET}"`), 'read-failed', /SQLSTATE 22P02$/, 'a data exception: the SQLSTATE alone');
  assert.ok(!valued.includes(SECRET), 'a value in a database error never reaches the message');
  await expect(dbError(500, '25006: cannot execute UPDATE in a read-only transaction'), 'read-failed', /SQLSTATE 25006 \(cannot execute UPDATE in a read-only transaction\)/, 'a read-only violation');
  await expect({ status: 400, text: JSON.stringify({ message: 'ERROR: something without a state' }) }, 'read-failed', /no SQLSTATE in the answer/, 'a database error without SQLSTATE');
  await expect({ status: 200, text: '[]' }, 'read-failed', /unexpected success status \(200/, 'a success status that is not the documented one');
  await expect({ status: 201, text: 'result\n------\nx' }, 'transport-output', /not JSON/, 'a non-JSON body');
  await expect({ status: 201, text: '{"message":"x"}' }, 'transport-output', /no list of rows/, 'a JSON body without rows');
  await expect({ status: 201, text: '[]' }, 'read-empty', /returned no row/, 'an empty result');
  await expect({ failure: 'lost', status: 201, detail: 'answer interrupted' }, 'read-failed', /no complete answer came back \(answer interrupted\)/, 'an interrupted connection');
  await expect({ failure: 'lost', detail: 'timeout' }, 'read-failed', /the outcome is unknown: no complete answer came back \(timeout\)/, 'a timeout');
  await expect({ failure: 'unreachable', detail: 'the platform could not be reached; nothing was sent' }, 'read-failed', /could not be reached/, 'unreachable');
  await expect(undefined, 'read-failed', /the outcome is unknown: no answer came back/, 'no answer object');
  assert.deepEqual(databaseError(dbError(400, '42P01: relation "x" does not exist').text), { sqlstate: '42P01', line: 'relation "x" does not exist' });
  assert.equal(databaseError('<html>'), null);
  assert.equal(answerProblem({ status: 201, text: '[]' }), null);
  console.log('PASS H3 read answers: success, several statements, 401, 403, 404, 429, 5xx, database errors (SQLSTATE; first line for names-only classes), non-JSON, empty, interrupted, lost');
}

// ── H4 write answers ──────────────────────────────────────────────────────────
{
  const runWith = answer => {
    const p = recorded(() => answer);
    const r = databaseTransport(REF, { env, post: p.post }).run('begin;\nselect 1;\ncommit;\n');
    return { r, sent: p.calls.length };
  };
  const ok = runWith({ status: 201, text: '[]' });
  assert.deepEqual(ok, { r: { status: 0, stdout: '[]', stderr: '' }, sent: 1 });
  // Never a success unless 201 with a list of rows: not another 2xx, not a 201 holding an error or
  // anything but rows.
  for (const [answer, why] of [
    [{ status: 200, text: '[]' }, /unexpected success status \(200/],
    [{ status: 204, text: '' }, /unexpected success status \(204/],
    [{ status: 201, text: JSON.stringify({ message: 'Failed to run sql query: ERROR:  P0001: R2_POST_LEDGER: x' }) }, /R2_POST_LEDGER/],
    [{ status: 201, text: 'COMMIT' }, /the outcome is unknown: an unreadable answer \(201, no list of rows\)/],
    [{ status: 201, text: '{"rows":[]}' }, /unreadable answer/],
    [{ status: 201, text: '' }, /unreadable answer/],
  ]) {
    const w = runWith(answer);
    assert.equal(w.r.status, 1, `${JSON.stringify(answer)} is not a success`);
    assert.match(w.r.stderr, why);
    assert.equal(w.sent, 1);
  }
  // The dry run's sentinel (raised as an error) reaches the matchers of update.mjs and new.mjs.
  const dry = runWith(dbError(400, 'P0001: DRYRUN_OK all 151 guards passed; centre=home'));
  assert.equal(dry.r.status, 1);
  assert.match(dry.r.stdout + dry.r.stderr, /DRYRUN_OK all 151 guards passed; centre=home(\b|$)/, 'the sentinel of a wrapper');
  const step = runWith(dbError(400, 'P0001: DRYRUN_OK N3; centre=c03'));
  assert.ok(dryOk(`${step.r.stdout}\n${step.r.stderr}`, 'N3', 'c03'), 'dryOk of a step');
  assert.ok(!dryOk(`${step.r.stdout}\n${step.r.stderr}`, 'N3', 'c0'), 'another key does not pass');
  // A guard's name reaches guardName (update.mjs) and stopName (new.mjs).
  const guard = runWith(dbError(400, 'P0001: R2_PRE_LEDGER: the ledger is not at 150'));
  const guardName = out => /R2_(PRE|POST)_[A-Z_]+/.exec(out)?.[0] || (String(out).split('\n').find(l => /ERROR:/.test(l)) || 'error').replace(/^.*ERROR:\s*/, '').slice(0, 160);
  assert.equal(guardName(guard.r.stderr), 'R2_PRE_LEDGER');
  assert.equal(stopName(guard.r.stderr), 'R2_PRE_LEDGER');
  const other = runWith(dbError(400, '57014: canceling statement due to statement timeout'));
  assert.equal(guardName(other.r.stderr), '57014: canceling statement due to statement timeout');
  assert.equal(stopName(other.r.stderr), 'canceling statement due to statement timeout');
  // Platform refusals reach the same matchers as a named cause.
  for (const [answer, why] of [[{ status: 401, text: '{}' }, /key was refused \(401\)/], [{ status: 403, text: '{}' }, /permission is missing \(403\)/], [{ status: 502, text: 'x' }, /server error \(502\)/]]) {
    const w = runWith(answer);
    assert.equal(w.r.status, 1);
    assert.match(guardName(w.r.stderr), why);
    assert.match(stopName(w.r.stderr), why);
    assert.equal(w.sent, 1);
  }
  // A lost answer after sending: reported as unknown, sent once and never again.
  for (const lost of [{ failure: 'lost', detail: 'timeout' }, { failure: 'lost', status: 201, detail: 'answer interrupted' }, { failure: 'lost', detail: 'the request process stopped' }]) {
    const w = runWith(lost);
    assert.equal(w.sent, 1, 'sent once');
    assert.equal(w.r.status, 1, 'never taken for a success');
    assert.match(guardName(w.r.stderr), /the outcome is unknown: no complete answer came back/);
    assert.ok(!/DRYRUN_OK/.test(w.r.stderr));
  }
  const body = runWith({ status: 401, text: JSON.stringify({ message: `bad ${TOKEN}` }) });
  assert.ok(!JSON.stringify(body.r).includes(TOKEN), 'a platform body is not passed on for a platform refusal');
  console.log('PASS H4 write answers: the sentinel and the guard reach dryOk, guardName and stopName; platform refusals named; a lost answer is unknown and never sent again');
}

// ── H5 runSecretSql / sentinelOf with a hosted-shaped error answer ─────────────
{
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, body: init.body }); return { ok: false, status: 400, text: async () => JSON.stringify({ message: `Failed to run sql query: ERROR:  P0001: DRYRUN_OK N7; centre=c03\nCONTEXT:  PL/pgSQL function inline_code_block line 1 at RAISE\n${SECRET}` }) }; };
  const sql = `set local x = '${SECRET}';`;
  const r = await runSecretSql(REF, sql, { env, fetchImpl });
  assert.equal(r.sentinel, 'DRYRUN_OK N7; centre=c03');
  assert.ok(dryOk(r.sentinel, 'N7', 'c03'));
  assert.equal(r.stop, 'DRYRUN_OK');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${PLATFORM_API}/v1/projects/${REF}/database/query`);
  assert.ok(!JSON.stringify(r).includes(SECRET), 'the secret in the answer is not returned');
  const guard = await runSecretSql(REF, sql, { env, fetchImpl: async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ message: 'Failed to run sql query: ERROR:  P0001: NEW_HANDSHAKE: the mark is not centre c03' }) }) });
  assert.deepEqual([guard.status, guard.stop, guard.sentinel], [1, 'NEW_HANDSHAKE', null]);
  const denied = await runSecretSql(REF, sql, { env, fetchImpl: async () => ({ ok: false, status: 403, text: async () => JSON.stringify({ message: `Forbidden ${TOKEN}` }) }) });
  assert.deepEqual([denied.status, denied.sentinel], [1, null]);
  assert.match(denied.stop, /^a permission is missing \(403\)/, 'a platform refusal names its cause');
  assert.ok(!JSON.stringify(denied).includes(TOKEN));
  await refused(() => runSecretSql(REF, sql, { env, fetchImpl: async () => { throw new Error(`reset ${TOKEN}`); } }), 'platform-unreachable', 'a lost connection');
  assert.equal(sentinelOf('{"message":"ERROR:  P0001: DRYRUN_OK N7; centre=c03\\nCONTEXT"}'), 'DRYRUN_OK N7; centre=c03', 'the JSON-escaped form too');
  assert.equal(sentinelOf('DRYRUN_OK N7; centre=c03x9y8z7w6v5u4t3s2'), null, 'a key longer than a centre key is no sentinel');
  // The vault write's success: 201 with rows only; an interrupted or unreadable answer is unknown.
  const secretWith = async (status, text) => runSecretSql(REF, sql, { env, fetchImpl: async () => ({ ok: status >= 200 && status < 300, status, text: typeof text === 'function' ? text : async () => text }) });
  assert.deepEqual(await secretWith(201, '[]'), { status: 0, stop: null, sentinel: null });
  for (const [status, text, why] of [[200, '[]', /unexpected success status \(200/], [201, 'ok', /unreadable answer/], [201, async () => { throw new Error('cut'); }, /the outcome is unknown: no complete answer came back \(answer interrupted\)/]]) {
    const w = await secretWith(status, text);
    assert.equal(w.status, 1);
    assert.match(w.stop, why);
  }
  const committedButError = await secretWith(201, JSON.stringify({ message: 'Failed to run sql query: ERROR:  P0001: NEW_VAULT_SHAPE: x' }));
  assert.deepEqual([committedButError.status, committedButError.stop], [1, 'NEW_VAULT_SHAPE'], 'a 201 holding an error is no success');
  console.log('PASS H5 runSecretSql and sentinelOf on a hosted-shaped error answer: the sentinel and the stop name only, never the secret');
}

// ── H6 the request process ────────────────────────────────────────────────────
{
  const url = `${QUERY_URL_PREFIX}${REF}/database/query/read-only`;
  const seen = [];
  const fetchOk = async (u, init) => { seen.push({ u, init }); return { status: 201, text: async () => '[{"v":"x"}]' }; };
  assert.deepEqual(await sendOnce({ url, body: '{"query":"x"}', token: TOKEN, fetchImpl: fetchOk }), { status: 201, text: '[{"v":"x"}]' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.redirect, 'error', 'no redirect is followed');
  assert.equal(seen[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  const fail = code => async () => { const e = new TypeError('fetch failed'); e.cause = { code, message: `connect ${code} ${TOKEN}` }; throw e; };
  assert.deepEqual(await sendOnce({ url, body: '{}', token: TOKEN, fetchImpl: fail('ECONNREFUSED') }), { failure: 'unreachable', detail: 'the platform could not be reached; nothing was sent' });
  assert.deepEqual(await sendOnce({ url, body: '{}', token: TOKEN, fetchImpl: fail('ECONNRESET') }), { failure: 'lost', detail: 'connection lost' });
  assert.deepEqual(await sendOnce({ url, body: '{}', token: TOKEN, fetchImpl: async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } }), { failure: 'lost', detail: 'timeout' });
  assert.deepEqual(await sendOnce({ url, body: '{}', token: TOKEN, fetchImpl: async () => ({ status: 201, text: async () => { throw new Error('reset'); } }) }), { failure: 'lost', status: 201, detail: 'answer interrupted' });
  let sent = 0;
  const counting = async () => { sent++; return { status: 201, text: async () => '[]' }; };
  for (const bad of ['https://api.supabase.com/v1/projects', `https://example.invalid/v1/projects/${REF}/database/query`, `${QUERY_URL_PREFIX}${REF}/functions/x`, `${QUERY_URL_PREFIX}${REF}/database/query?x=1`, 'http://api.supabase.com/v1/projects/x/database/query']) {
    assert.equal((await sendOnce({ url: bad, body: '{}', token: TOKEN, fetchImpl: counting })).failure, 'unreachable', bad);
  }
  assert.equal((await sendOnce({ url, body: '{}', token: '', fetchImpl: counting })).failure, 'unreachable', 'no token, nothing sent');
  assert.equal(sent, 0, 'nothing was sent to an address that is not the query interface');
  // The child process itself: the token in its environment only; an address that is not the query
  // interface is answered without any request (no network in this test).
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./centres/lib/platform-request.mjs', import.meta.url))], {
    input: JSON.stringify({ url: 'https://example.invalid/x', body: '{}' }), encoding: 'utf8', env: { SUPABASE_ACCESS_TOKEN: TOKEN }, timeout: 30000,
  });
  assert.equal(child.status, 0);
  assert.deepEqual(JSON.parse(child.stdout), { failure: 'unreachable', detail: 'not a query address of the platform; nothing was sent' });
  assert.ok(!child.stdout.includes(TOKEN) && !child.stderr.includes(TOKEN));
  console.log('PASS H6 the request process: sent once without redirect, failures classified (unreachable only when nothing left), nothing sent elsewhere');
}
// ── H7 the build through the hosted write path: a lost answer stops it, nothing is sent again ──
{
  const { build, chain } = await import('./centres/steps/database.mjs');
  const files = chain('supabase/migrations');
  const ceiling = files.at(-1).version;
  for (const lost of [{ failure: 'lost', detail: 'timeout' }, { failure: 'lost', status: 201, detail: 'answer interrupted' }, { status: 201, text: 'COMMIT' }]) {
    const writes = [];
    const hostedDb = databaseTransport(REF, { env, post: (req, token) => { writes.push(req.path); return lost; } });
    // Reads of a blank project (no account, no ledger); writes through the hosted transport.
    const db = { read: q => (q.includes('to_regclass') ? 'f' : '0'), run: text => hostedDb.run(text) };
    const message = await refused(() => build({ db, files, ceiling, key: 'c03', io: { log: () => {}, ask: async () => 'c03' }, referenceAt: () => assert.fail('never reached') }), 'build-file', `the build, ${JSON.stringify(lost)}`);
    assert.match(message, /migration 001_\w+ did not apply \(.*the outcome is unknown: (no complete answer|an unreadable answer).*\); stop condition 1: report it/);
    assert.deepEqual(writes, [`/v1/projects/${REF}/database/query`], 'one file sent once; the build stops, nothing is sent again');
  }
  console.log('PASS H7 the build through the hosted write path: a lost or unreadable answer stops it at the first file, sent once');
}
// ── H8 typed answers (review I1 of #275) ──────────────────────────────────────
// The interface returns values typed: a boolean, a number, a json column as an object, null. Every caller
// takes both forms; `centres new check` passes on typed answers (the old `!== 't'` refused it).
{
  const { lastValue } = await import('./centres/lib/transport.mjs');
  const { accountCount, isTrue, readMark } = await import('./centres/steps/database.mjs');
  assert.deepEqual([[{ v: true }], [{ v: false }], [{ v: 5 }], [{ v: { ok: true, counts: { a: 3 } } }], [{ v: [1, 'x'] }], [{ v: null }], [{ v: 'text' }], [[7]]].map(lastValue),
    ['true', 'false', '5', '{"ok":true,"counts":{"a":3}}', '[1,"x"]', '', 'text', '7']);
  assert.ok(isTrue('t') && isTrue('true') && isTrue(' true\n') && !isTrue('f') && !isTrue('false') && !isTrue('') && !isTrue('1'));
  const VAULT_SQL = "set transaction read only;\nselect to_regnamespace('vault') is not null;";
  const EXT_SQL = "set transaction read only;\nselect count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net', 'pgcrypto', 'supabase_vault', 'pg_trgm');";
  const PRECHECK = "set transaction read only;\nselect json_build_object('ok', true, 'counts', json_build_object('rows', 3));";
  const typed = q => {
    if (/to_regclass\('centre_security\.deployment'\) is not null/.test(q) || q === VAULT_SQL) return { status: 201, text: JSON.stringify([{ '?column?': true }]) };
    if (q.includes("json_build_object('centre_key'")) return { status: 201, text: JSON.stringify([{ coalesce: JSON.stringify({ centre_key: 'c03', state: 'setup', sheet_sha256: null, steps: [] }) }]) };
    if (q === EXT_SQL) return { status: 201, text: JSON.stringify([{ count: 5 }]) };
    if (q.includes('count(*) from auth.users')) return { status: 201, text: JSON.stringify([{ count: 0 }]) };
    if (q === PRECHECK) return { status: 201, text: JSON.stringify([{ json_build_object: { ok: true, counts: { rows: 3 } } }]) };
    return { status: 400, text: JSON.stringify({ message: 'Failed to run sql query: ERROR:  42P01: no recorded answer' }) };
  };
  const { post, calls } = recorded(call => typed(call.body.query));
  const db = databaseTransport(REF, { env, post });
  assert.equal(db.read(VAULT_SQL), 'true', 'a typed true reads as « true », never « t »: the old line refused it');
  assert.ok(isTrue(db.read(VAULT_SQL)));
  assert.deepEqual(readMark(db), { centre_key: 'c03', state: 'setup', sheet_sha256: null, steps: [] });
  assert.equal(accountCount(db), 0);
  assert.deepEqual(JSON.parse(db.read(PRECHECK)), { ok: true, counts: { rows: 3 } }, 'a json column (a release\'s pre-check) is its JSON, never « [object Object] »');
  // The command itself, on typed answers.
  const { chmodSync, mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { stateRecordFrom, repoMigrations } = await import('./centres/status.mjs');
  const { writeState } = await import('./centres/lib/state.mjs');
  const { DIGEST_NAMES } = await import('./centres/lib/state.mjs');
  const { main: newMain } = await import('./centres/new.mjs');
  const priv = mkdtempSync(join(tmpdir(), 'centres-typed-')); chmodSync(priv, 0o700);
  const stateDirPath = join(priv, 'state'); (await import('node:fs')).mkdirSync(stateDirPath, { mode: 0o700 });
  const register = join(priv, 'register.json');
  writeFileSync(register, JSON.stringify({ version: 1, centres: [
    { key: 'home', kind: 'home', state: 'live', supabase_ref: 'local:ncstyped', hosting_project: null, url: null, online: true, created: '2024-09-01' },
    { key: 'c03', kind: 'client', state: 'setup', supabase_ref: REF, hosting_project: 'example-c03', url: null, online: false, created: '2027-02-01' }] }), { mode: 0o600 });
  const repo = repoMigrations();
  writeState(stateDirPath, stateRecordFrom({ key: 'home' }, { ceiling: repo.at(-1).version, ledger: repo.map(m => ({ version: m.version, name: m.name, md5: m.md5 })),
    digests: Object.fromEntries(DIGEST_NAMES.map(n => [n, { count: 1, md5: 'a'.repeat(32) }])), jobs: [] }, 'baseline', 'a'.repeat(40)));
  const logs = [];
  const code = await newMain(['check', 'c03'], { env: { CENTRES_REGISTER: register, CENTRES_STATE_DIR: stateDirPath, SUPABASE_ACCESS_TOKEN: TOKEN }, io: { log: (...a) => logs.push(a.join(' ')), ask: async () => 'c03' },
    commit: 'a'.repeat(40), cli: () => '2.121.0\n', makeTransports: () => ({ db, platform: { listProjects: async () => [REF] }, hosting: null, web: null }) });
  assert.equal(code, 0, logs.join(' / '));
  assert.match(logs.join('\n'), /N1 c03: the project answers, the token reaches only it; the extensions and the vault exist/);
  (await import('node:fs')).rmSync(priv, { recursive: true, force: true });
  assert.ok(calls.every(c => c.form === 'read'), 'every typed read went through the read-only form');
  console.log('PASS H8 typed answers: true, numbers, objects and null read as psql would print them; `centres new check` passes on typed answers');
}

// ── H9 runSecretSql never follows a redirect ──────────────────────────────────
{
  const seen = [];
  await runSecretSql(REF, 'select 1;', { env, fetchImpl: async (u, init) => { seen.push(init); return { ok: true, status: 201, text: async () => '[]' }; } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].redirect, 'error', 'redirect: error, as the request process');
  // A redirect answer makes fetch throw: refused, the outcome unknown, never sent again.
  let n = 0;
  const msg = await refused(() => runSecretSql(REF, 'select 1;', { env, fetchImpl: async () => { n++; throw new TypeError('fetch failed: unexpected redirect'); } }), 'platform-unreachable', 'a redirect');
  assert.match(msg, /the outcome is unknown; read the state before anything else, the file is never sent again/);
  assert.equal(n, 1);
  console.log('PASS H9 runSecretSql: redirect « error »; a redirect answer is a failure with the outcome unknown, sent once');
}

// ── H10 the token form the pinned CLI accepts for `functions deploy` ──────────
{
  const { assertCliTokenForm, CLI_TOKEN_FORM } = await import('./centres/lib/target.mjs');
  assert.equal(String(CLI_TOKEN_FORM), '/^sbp_(oauth_|v0_)?[a-f0-9]{40}$/', 'the pinned CLI\'s own pattern (v2.121.0 access-token.ts:6, access_token.go:16)');
  for (const ok of [`sbp_${'0'.repeat(40)}`, `sbp_fc${'a'.repeat(38)}`, `sbp_oauth_${'b'.repeat(40)}`, `sbp_v0_${'c'.repeat(40)}`]) assert.equal(assertCliTokenForm(ok), true);
  for (const bad of [TOKEN, `sbp_${'A'.repeat(40)}`, `sbp_${'0'.repeat(39)}`, '', undefined, `sbp_${'0'.repeat(40)}\n`]) {
    const m = await refused(() => assertCliTokenForm(bad), 'deploy-token-form', `the form ${String(bad).length}`);
    assert.ok(!bad || !m.includes(bad), 'the token is never shown');
    assert.match(m, /nothing was written\. Deploying the function another way is the owner's decision: report it$/);
  }
  console.log('PASS H10 the deploy token form: the pinned CLI\'s pattern; another form refused (deploy-token-form), never shown');
}
console.log('test-centres-transport: all passed');
