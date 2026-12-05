// Module switches (MSW-r2, layer 6) against the REAL storage functions: with Portfolios off,
// /api/storage/sign and /api/storage/finalize refuse every portfolio file, whatever the shape
// resolve_storage_asset / get_storage_upload return; other files still sign. Review finding B1:
// resolve_storage_asset returns only {bucket, path}, so the gate also checks the bucket
// (owner decision « Yes, accept », 2026-12-05: legacy unclassified files kept in the
// « portfolios » bucket close with the switch too, for the director as well, and reopen with it).
// Local Supabase and built app only (port 3101). Synthetic actors and records are removed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { assertLocalStack } from './lib/local-stack.mjs';
assertLocalStack({ dbPort: '54322', apiUrl: 'http://127.0.0.1:54321' });

const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' }));
assert.equal(status.API_URL, 'http://127.0.0.1:54321');
const base = status.API_URL, appBase = 'http://127.0.0.1:3101';
const run = randomUUID().slice(0, 8);
const student = randomUUID();
const password = randomBytes(24).toString('base64url');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
const users = [], assets = [], objects = [];
let portfolioId = null, initialPortfolios = null, director = null, localStorageIndex = false;
const q = value => `'${String(value).replaceAll("'", "''")}'`;
const sql = (source, user = 'postgres') => execFileSync('psql', ['-X','-qAt','-h','127.0.0.1','-p','54322','-U',user,'-d','postgres','-v','ON_ERROR_STOP=1'],
  { input: source, encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' } }).trim();
async function request(path, method = 'GET', body, token = status.SERVICE_ROLE_KEY, headers = {}) {
  const response = await fetch(base + path, { method, redirect: 'error', headers: {
    apikey: token === status.SERVICE_ROLE_KEY ? status.SERVICE_ROLE_KEY : status.ANON_KEY,
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers,
  }, ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }) });
  const text = await response.text(); let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { ok: response.ok, status: response.status, data };
}
const ok = result => { assert(result.ok, JSON.stringify(result)); return result.data; };
async function makeUser(role) {
  const email = `msw-storage-${role}-${run}@example.invalid`;
  const id = ok(await request('/auth/v1/admin/users', 'POST', { email, password, email_confirm: true })).id;
  users.push(id);
  sql(`update public.profiles set role=${q(role)} where id=${q(id)}`);
  return { id, email, session: ok(await request('/auth/v1/token?grant_type=password', 'POST', { email, password }, status.ANON_KEY)) };
}
async function app(operation, assetId, session) {
  const cookies = new Map();
  const client = createServerClient(base, status.ANON_KEY, { cookies: {
    getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
    setAll: values => values.forEach(({ name, value }) => cookies.set(name, value)),
  } });
  assert.equal((await client.auth.setSession(session)).error, null);
  const response = await fetch(`${appBase}/api/storage/${operation}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: appBase, Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; ') },
    body: JSON.stringify({ assetId }) });
  return { status: response.status, data: await response.json() };
}
const portfoliosOn = () => sql(`select enabled from public.center_modules where module_key='portfolios'`) === 't';
async function setPortfolios(enabled) {
  const version = sql(`select updated_at from public.center_modules where module_key='portfolios'`);
  ok(await request('/rest/v1/rpc/set_module_switch', 'POST', { p_key: 'portfolios', p_enabled: enabled, p_expected_updated_at: version }, director.session.access_token));
  assert.equal(portfoliosOn(), enabled);
}
const refused = r => r.status === 403 && r.data?.error === 'Module désactivé.';
let checks = 0;
const expect = (result, want, label) => {
  const good = want === 'signed' ? result.status === 200 && typeof result.data.url === 'string' : refused(result);
  assert.ok(good, `${label}: expected ${want}, got ${JSON.stringify({ status: result.status, error: result.data?.error })}`); checks++;
};
try {
  if (sql(`select count(*) from pg_index i join pg_class t on t.oid=i.indrelid
      where t.oid='storage.objects'::regclass and i.indisunique and i.indpred is null
        and i.indnkeyatts=2 and pg_get_indexdef(i.indexrelid) like '%bucket_id%name%'`) === '0') {
    sql('create unique index local_test_storage_upsert_compat on storage.objects(bucket_id,name)', 'supabase_storage_admin');
    localStorageIndex = true;
  }
  director = await makeUser('director');
  const parent = await makeUser('parent');
  initialPortfolios = portfoliosOn();
  if (!initialPortfolios) await setPortfolios(true);
  sql(`insert into public.students(id,full_name,status,session_type) values(${q(student)},'Synthetic module learner ${run}','Enrolled','Yearly');
    insert into public.family_links(student_id,relation,profile_id,invite_email,status,activated_at)
      values(${q(student)},'parent',${q(parent.id)},${q(parent.email)},'active',now());`);
  const token = director.session.access_token;
  const upload = async purpose => {
    const asset = ok(await request('/rest/v1/rpc/reserve_storage_asset', 'POST', {
      p_purpose: purpose, p_student_id: student, p_teacher_id: null, p_enrollment_id: null }, token));
    assets.push(asset.id); objects.push([asset.bucket, asset.path]);
    ok(await request(`/storage/v1/object/${asset.bucket}/${asset.path}`, 'POST', png, token, { 'Content-Type': 'image/png', 'x-upsert': 'false' }));
    return asset;
  };
  // A portfolio file the parent may read, and the learner's photo (not a portfolio file).
  const portfolio = await upload('portfolio');
  assert.equal(portfolio.bucket, 'portfolios', 'reserve_storage_asset files a portfolio in the portfolios bucket');
  const finalized = await app('finalize', portfolio.id, director.session);
  assert.equal(finalized.status, 200, JSON.stringify(finalized));
  portfolioId = ok(await request('/rest/v1/portfolios', 'POST', { student_id: student, student_name: `Synthetic module learner ${run}`,
    title: 'Synthetic portfolio', project_type: 'Other', file_url: finalized.data.ref, visible_to_parent: true }, token, { Prefer: 'return=representation' }))[0].id;
  const photo = await upload('student_photo');
  assert.equal(photo.bucket, 'documents');
  const photoRef = (await app('finalize', photo.id, director.session)).data.ref;
  ok(await request(`/rest/v1/students?id=eq.${student}`, 'PATCH', { photo_url: photoRef }, token));
  // A legacy unclassified file in the portfolios bucket (backfill quarantine: staff_only, unbound).
  const legacyPath = `legacy-msw/${run}.png`;
  ok(await request(`/storage/v1/object/portfolios/${legacyPath}`, 'POST', png, status.SERVICE_ROLE_KEY, { 'Content-Type': 'image/png', 'x-upsert': 'false' }));
  objects.push(['portfolios', legacyPath]);
  const legacy = sql(`insert into public.storage_assets(bucket_id,object_path,purpose,state,object_version,provenance)
    select 'portfolios',${q(legacyPath)},'legacy_unclassified','staff_only',o.version,'legacy_backfill'
      from storage.objects o where o.bucket_id='portfolios' and o.name=${q(legacyPath)} returning id`).split('\n')[0];
  assets.push(legacy);
  // The real function's answer on the sign path carries no purpose (the shape the gate must handle).
  const shape = ok(await request('/rest/v1/rpc/resolve_storage_asset', 'POST', { p_asset_id: portfolio.id }, parent.session.access_token));
  assert.deepEqual(Object.keys(shape).sort(), ['bucket', 'path'], 'resolve_storage_asset returns {bucket, path} only');

  // Portfolios on: everything allowed today still signs.
  expect(await app('sign', portfolio.id, parent.session), 'signed', 'on: parent signs the visible portfolio file');
  expect(await app('sign', portfolio.id, director.session), 'signed', 'on: director signs the portfolio file');
  expect(await app('sign', legacy, director.session), 'signed', 'on: director signs the legacy file in the portfolios bucket');
  expect(await app('sign', photo.id, parent.session), 'signed', 'on: parent signs the learner photo');

  // Portfolios off: every portfolio-bucket file is refused, for every role; other files still sign.
  await setPortfolios(false);
  expect(await app('sign', portfolio.id, parent.session), 'refused', 'off: parent portfolio sign');
  expect(await app('sign', portfolio.id, director.session), 'refused', 'off: director portfolio sign');
  expect(await app('sign', legacy, director.session), 'refused', 'off: director legacy file in the portfolios bucket');
  expect(await app('sign', photo.id, parent.session), 'signed', 'off: parent still signs the learner photo');
  expect(await app('sign', photo.id, director.session), 'signed', 'off: director still signs the learner photo');
  const late = await upload('portfolio');
  expect(await app('finalize', late.id, director.session), 'refused', 'off: a new portfolio upload is not finalized');
  assert.equal(sql(`select state from public.storage_assets where id=${q(late.id)}`), 'reserved', 'nothing finalized while off'); checks++;

  // Back on: the same files sign again (nothing was deleted).
  await setPortfolios(true);
  expect(await app('sign', portfolio.id, parent.session), 'signed', 'on again: parent portfolio sign');
  expect(await app('sign', legacy, director.session), 'signed', 'on again: director legacy file');
  console.log(`PASS module storage gate against the real storage functions (${checks} checks)`);
} finally {
  if (director && initialPortfolios !== null && portfoliosOn() !== initialPortfolios) await setPortfolios(initialPortfolios).catch(e => console.error('restore switch:', e.message));
  for (const [bucket, path] of objects) await request(`/storage/v1/object/${bucket}`, 'DELETE', { prefixes: [path] });
  const ids = list => (list.length ? list.map(q).join(',') : "'00000000-0000-0000-0000-000000000000'");
  sql(`begin;
    update public.students set photo_url=null where id=${q(student)};
    delete from public.storage_asset_bindings where asset_id in (${ids(assets)});
    ${portfolioId ? `delete from public.portfolios where id=${q(portfolioId)};` : ''}
    delete from public.storage_assets where id in (${ids(assets)});
    delete from public.family_links where student_id=${q(student)};
    delete from public.students where id=${q(student)};
    delete from public.activity_log where actor_id in (${ids(users)}) or target_id=${q(student)};
    delete from public.rate_limits where user_id in (${ids(users)});
    alter table public.profiles disable trigger role_security_guard;
    delete from auth.users where id in (${ids(users)});
    alter table public.profiles enable trigger role_security_guard;
    update role_security.director_guard set director_count = (select count(*) from public.profiles where role = 'director');
    commit;`);
  if (localStorageIndex) sql('drop index storage.local_test_storage_upsert_compat', 'supabase_storage_admin');
}
