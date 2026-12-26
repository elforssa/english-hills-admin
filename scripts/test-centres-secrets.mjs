#!/usr/bin/env node
// No secret in any output (plan NCS-r3, « Secrets », security point 4, stop condition 6; PR 3 acceptance:
// « no marker secret appears in any output »).
//
// Marker values stand for the Supabase token, the hosting token and the e-mail key; the call token is the
// one the scripts generate. Every place a value could leak is searched for each of them:
//  * the request shapes of the platform transports (pure, recorded fetch, no network): the token is sent
//    in the Authorization header and the call token in the secrets request body, and nowhere else;
//  * every error message of those transports (failed answers, unreachable platform, a failed query);
//  * a set-up on a private local stack (build, N3, N4, N7 with a recorded platform): every log line,
//    every prompt, every refusal message, the register, the state records and the folder's other files;
//  * the command line run as a child process: its standard output and error.
//
//   HILLS_LOCAL_STACK=<subject>,<reference> CENTRES_LOCAL_ROOTS=... CENTRES_TEST_SUBJECT=<subject> \
//   CENTRES_TEST_REFERENCE=<reference> node scripts/test-centres-secrets.mjs
// (the same two private stacks as scripts/test-centres-new-local.mjs; the subject is reset).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CentresRefusal } from './centres/lib/register.mjs';
import { writeState } from './centres/lib/state.mjs';
import { parseTarget, resolveLocal } from './centres/lib/target.mjs';
import { databaseTransport, gitHead, hostingTransport } from './centres/lib/transport.mjs';
import { main as newMain } from './centres/new.mjs';
import { observeDatabase, stateRecordFrom } from './centres/status.mjs';
import { build, chain, readMark, referenceDigests, runSecretSql } from './centres/steps/database.mjs';
import { apiSettingsBody, authSettingsBody, functionUrlFromProject, localFunctionUrl, newPlatformTransport, pickAuth } from './centres/steps/platform.mjs';
import { loadReference } from './centres/steps/sheet.mjs';
import { vaultFile } from './centres/steps/sql.mjs';
import { resetLocalDatabase } from './lib/local-stack.mjs';

const MARK = { supabase: 'MARKER-supabase-token-1b7e0c', hosting: 'MARKER-hosting-token-94d2aa', email: 'MARKER-email-key-5c0f31' };
const REF20 = 'exampleclientcaaaaaa';
const reference = loadReference();
const results = [];
const seen = []; // every text an operator or a file could show
async function test(name, fn) {
  try { await fn(); results.push([name, true]); console.log(`PASS ${name}`); }
  catch (error) { results.push([name, false]); console.log(`FAIL ${name}: ${error.stack?.split('\n').slice(0, 3).join(' | ')}`); }
}
const secretsIn = (text, secrets) => secrets.filter(s => String(text).includes(s));

// ── 1. Transports, pure (recorded fetch, no network) ─────────────────────────
function recorder(answer) {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, ...init }); return answer(url, init); };
  return { calls, fetchImpl };
}
const json = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

await test('S1 platform writes: the token only in the Authorization header, the call token only in the secrets body', async () => {
  const callToken = 'c'.repeat(64);
  const { calls, fetchImpl } = recorder((url, init) => {
    if (url.endsWith('/v1/projects')) return json(200, [{ ref: REF20 }]);
    if (url.endsWith('/config/auth') && init.method === 'GET') return json(200, { site_url: 'https://c03.example.invalid', smtp_pass: MARK.email, smtp_host: 'smtp.example.invalid' });
    if (url.endsWith('/secrets') && init.method === 'GET') return json(200, [{ name: 'FUNCTION_AUTH_TOKEN', value: callToken }]);
    if (url.endsWith(`/v1/projects/${REF20}`)) return json(200, { database: { host: `db.${REF20}.example.invalid` } });
    return json(200, {});
  });
  const p = newPlatformTransport(REF20, { env: { SUPABASE_ACCESS_TOKEN: MARK.supabase }, fetchImpl });
  const out = [];
  out.push(JSON.stringify(await p.listProjects()));
  out.push(JSON.stringify(await p.authSettings(['site_url', 'smtp_host'])));
  out.push(JSON.stringify(await p.secretNames()));
  out.push(await p.functionUrl(reference));
  await p.setAuth(authSettingsBody({ centre: { key: 'c03', supabase_ref: REF20, url: 'https://c03.example.invalid' }, sheet: { identity: { name: 'Centre Exemple', short_name: 'Exemple', city: 'Ville Exemple' } }, reference }));
  await p.setApi(apiSettingsBody({ reference }));
  await p.setSecrets([['FUNCTION_AUTH_TOKEN', callToken]]);
  for (const c of calls) {
    assert.equal(c.headers.Authorization, `Bearer ${MARK.supabase}`);
    assert.ok(c.url.startsWith('https://api.supabase.com/v1/projects'), c.url);
    const body = c.body ?? '';
    assert.deepEqual(secretsIn(body, [MARK.supabase]), []);
    if (!(c.method === 'POST' && c.url.endsWith('/secrets'))) assert.deepEqual(secretsIn(body, [callToken]), [], `${c.method} ${c.url}`);
  }
  const secretsPost = calls.find(c => c.method === 'POST' && c.url.endsWith('/secrets'));
  assert.deepEqual(JSON.parse(secretsPost.body), [{ name: 'FUNCTION_AUTH_TOKEN', value: callToken }]);
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.replace('https://api.supabase.com', '')}`), [
    'GET /v1/projects', `GET /v1/projects/${REF20}/config/auth`, `GET /v1/projects/${REF20}/secrets`, `GET /v1/projects/${REF20}`,
    `PATCH /v1/projects/${REF20}/config/auth`, `PATCH /v1/projects/${REF20}/postgrest`, `POST /v1/projects/${REF20}/secrets`]);
  // What the transport returns: names and compared fields only (never the e-mail server's password, never a secret's value).
  assert.deepEqual(secretsIn(out.join('\n'), [MARK.supabase, MARK.email, callToken]), []);
  assert.deepEqual(pickAuth({ smtp_pass: MARK.email, a: 1 }, ['a']), { a: 1 });
  assert.equal(functionUrlFromProject({ database: { host: `db.${REF20}.example.invalid` } }, REF20, reference), `https://${REF20}.example.invalid/functions/v1/sendReceiptEmail`);
  seen.push(...out);
});

await test('S2 transport errors: no token, no secret and no query text in any message', async () => {
  const callToken = 'd'.repeat(64);
  const failing = recorder(() => json(500, { message: `boom ${MARK.supabase}` }));
  const p = newPlatformTransport(REF20, { env: { SUPABASE_ACCESS_TOKEN: MARK.supabase }, fetchImpl: failing.fetchImpl });
  for (const call of [() => p.setSecrets([['FUNCTION_AUTH_TOKEN', callToken]]), () => p.authSettings(['site_url']), () => p.listProjects()]) {
    await assert.rejects(call(), e => { seen.push(e.message); return e instanceof CentresRefusal && !secretsIn(e.message, [MARK.supabase, callToken]).length; });
  }
  const unreachable = newPlatformTransport(REF20, { env: { SUPABASE_ACCESS_TOKEN: MARK.supabase }, fetchImpl: async () => { throw new Error(`net ${MARK.supabase}`); } });
  await assert.rejects(unreachable.setSecrets([['FUNCTION_AUTH_TOKEN', callToken]]), e => { seen.push(e.message); return !secretsIn(e.message, [MARK.supabase, callToken]).length; });
  // The one transport that carries the call token in SQL: the query in the body of one HTTPS request.
  const sql = vaultFile({ key: 'c03', state: 'setup', ceiling: '150', dry: true, url: localFunctionUrl('ncs', reference), token: callToken, reference });
  const q = recorder(() => json(400, { message: `ERROR: P0001: NEW_HANDSHAKE: the mark is not centre c03 in state setup ... ${sql}` }));
  const r = await runSecretSql(REF20, sql, { env: { SUPABASE_ACCESS_TOKEN: MARK.supabase }, fetchImpl: q.fetchImpl });
  assert.equal(r.stop, 'NEW_HANDSHAKE');
  assert.equal(JSON.parse(q.calls[0].body).query, sql);
  assert.equal(q.calls[0].url, `https://api.supabase.com/v1/projects/${REF20}/database/query`);
  assert.deepEqual(secretsIn(JSON.stringify(r), [callToken, MARK.supabase]), []);
  const h = hostingTransport('example-c03', { token: MARK.hosting, fetchImpl: async () => json(403, { error: MARK.hosting }) });
  await assert.rejects(h.envNames(), e => { seen.push(e.message); return !secretsIn(e.message, [MARK.hosting]).length; });
});

// ── 2. A set-up on a private local stack ─────────────────────────────────────
const SUBJECT = process.env.CENTRES_TEST_SUBJECT, REFSTACK = process.env.CENTRES_TEST_REFERENCE;
if (!SUBJECT || !REFSTACK) { console.error('set CENTRES_TEST_SUBJECT and CENTRES_TEST_REFERENCE'); process.exit(2); }
const SUB = `local:${SUBJECT}`, REF = `local:${REFSTACK}`;
const PRIV = mkdtempSync(join(tmpdir(), 'centres-secrets-test-')); chmodSync(PRIV, 0o700);
const STATE = join(PRIV, 'state'); mkdirSync(STATE, { mode: 0o700 });
const SHEETDIR = join(PRIV, 'sheet'); mkdirSync(SHEETDIR, { mode: 0o700 });
copyFileSync(new URL('./fixtures/receipt-template-second-logo.jpg', import.meta.url), join(SHEETDIR, 'logo.jpg')); chmodSync(join(SHEETDIR, 'logo.jpg'), 0o600);
copyFileSync(new URL('./centres/schema/sheet.example.json', import.meta.url), join(SHEETDIR, 'sheet.json')); chmodSync(join(SHEETDIR, 'sheet.json'), 0o600);
const env = { ...process.env, CENTRES_REGISTER: join(PRIV, 'register.json'), CENTRES_STATE_DIR: STATE, SUPABASE_ACCESS_TOKEN: MARK.supabase, CENTRES_HOSTING_TOKEN_C03: MARK.hosting, RESEND_API_KEY: MARK.email };
writeFileSync(env.CENTRES_REGISTER, JSON.stringify({ version: 1, centres: [
  { key: 'home', kind: 'home', state: 'live', supabase_ref: 'local:ncsfleethome', hosting_project: null, url: null, online: true, created: '2024-09-01' },
  { key: 'c03', kind: 'client', state: 'setup', supabase_ref: SUB, hosting_project: null, url: null, online: false, created: '2027-02-01' }] }), { mode: 0o600 });
const COMMIT = gitHead();
writeState(STATE, stateRecordFrom({ key: 'home' }, observeDatabase(databaseTransport(REF, { env })), 'baseline', COMMIT));
const sub = databaseTransport(SUB, { env });
const root = resolveLocal(parseTarget(SUB), { env }).root;
resetLocalDatabase(['--no-seed'], { root, stdio: 'pipe', env: { ...env, HILLS_LOCAL_STACK: SUBJECT, HILLS_LOCAL_STACK_VERIFIED: '', SUPABASE_TELEMETRY_DISABLED: '1' } });
const FILES = chain();
await build({ db: sub, key: 'c03', files: FILES, io: { log: (...a) => seen.push(a.join(' ')), ask: async q => { seen.push(q); return 'c03'; } }, referenceAt: v => referenceDigests(REF, v, { env, databaseTransport }), ceiling: FILES.at(-1).version });

async function step(command) {
  const io = { log: (...a) => seen.push(a.join(' ')), ask: async q => { seen.push(q); return 'c03'; } };
  try {
    return await newMain([command, 'c03', '--sheet', join(SHEETDIR, 'sheet.json'), '--reference', REF], { env, io, commit: COMMIT });
  } catch (error) { seen.push(error.message); throw error; }
}
await test('S3 a set-up (build, N3, N4, N7 with a new call token in the vault): every step passes', async () => {
  for (const command of ['open', 'operator', 'function']) assert.equal(await step(command), 0);
  assert.deepEqual(readMark(sub).steps.map(x => x.name), ['N3', 'N4', 'N7']);
});
// The token the scripts generate, read back from the vault inside the database only to search for it.
const vaultToken = sub.read(`set transaction read only;\nselect coalesce((select decrypted_secret from vault.decrypted_secrets where name = '${reference.vault.token_name}'), '');`);

await test('S4 the generated call token and the markers appear in no output and no file of the private folder', async () => {
  assert.match(vaultToken, /^[0-9a-f]{64}$/);
  const secrets = [MARK.supabase, MARK.hosting, MARK.email, vaultToken];
  assert.deepEqual(secretsIn(seen.join('\n'), secrets), [], 'logs, prompts, refusals');
  const walk = d => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  for (const f of walk(PRIV)) assert.deepEqual(secretsIn(readFileSync(f, 'utf8'), secrets), [], f);
});

await test('S5 the command line as a child process: no marker in its standard output or error', async () => {
  const r = spawnSync(process.execPath, [new URL('./centres/new.mjs', import.meta.url).pathname, 'next', 'c03'], { env, encoding: 'utf8', input: '' });
  const r2 = spawnSync(process.execPath, [new URL('./centres/new.mjs', import.meta.url).pathname, 'check', 'c03', '--sheet', join(SHEETDIR, 'sheet.json')], { env, encoding: 'utf8', input: '' });
  assert.equal(r.status, 0, r.stderr); assert.equal(r2.status, 0, r2.stderr);
  const secrets = [MARK.supabase, MARK.hosting, MARK.email, ...(vaultToken ? [vaultToken] : [])];
  assert.deepEqual(secretsIn(`${r.stdout}${r.stderr}${r2.stdout}${r2.stderr}`, secrets), []);
});

rmSync(PRIV, { recursive: true, force: true });
const failed = results.filter(([, p]) => !p);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
