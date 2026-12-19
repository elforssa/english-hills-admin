// LOCAL synthetic upgrade rehearsal 146 → 147 (plan branding-contacts.md BRC-r3, test strategy
// « Upgrade rehearsal » and « Seed rule », invariants 1 and 6). Production is on 146, so the
// lane starts there. Run after `node scripts/lib/local-stack.mjs db-reset --version 146 --no-seed`:
//   1. ledger at 146; no object with a name 147 creates; the four portal bodies have their
//      123 digests (pre-check B2);
//   2. the seed rule on every rehearsal shape of the app_config row center_info (none; real
//      values equal to the pages'; real values that differ; the card's placeholders; invalid
//      values of each kind): the migration body runs in a rolled-back transaction, the row
//      passes every column check and each field holds the value of the plan's seed table;
//   3. the catalogue digest of every pre-existing object and a hash of every public table's rows;
//   4. applies 147 with `supabase migration up --local` from a workdir holding the migrations
//      up to 147 only;
//   5. after 147: ledger 147; every pre-existing object unchanged except the four functions,
//      whose new body digests are pinned; every pre-existing table's rows unchanged; the new
//      objects with the reviewed privileges; the seeded logo is the old public/eh-logo.png (fixture copy); a second
//      apply refuses and changes nothing;
//   6. the restore script returns the four functions to their 123 digests and drops the new
//      objects (catalogue equal to the 146 picture), a second restore refuses, 147 applies again;
//   7. a clean reset to 147 has the catalogue of the upgraded database.
//   node scripts/test-centre-identity-147-upgrade.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.CENTRE_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stdout}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const json = input => JSON.parse(sql(input));
const q = value => `'${String(value).replaceAll("'", "''")}'`;
const MIGRATION = join(ROOT, 'supabase/migrations/147_centre_identity.sql');
const RESTORE = join(ROOT, 'scripts/rollback/147_centre_identity_restore.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
const FOUR = {
  'function portal_security.check_family_address(p_email text, p_role text)': ['64a7f4a504a1a6ec25aa1cc3d47bc69a', 'aa42edd71bb6f8b48dc9552ada098d99'],
  'function public.portal_message_recipients()': ['2d56453d87e955313079a680269f186b', '6dfe1ea43b0d9ac4e62c253865fff087'],
  'function public.portal_send_message(p_recipient_key text, p_subject text, p_body text, p_reply_to_id uuid, p_student_id uuid)': ['442e6236a539161f6f3457b472ad4eb0', '0cd354d07c9f285d0e4a9ee557a1cb53'],
  'function public.portal_my_messages(p_box text, p_before timestamp with time zone)': ['5c9ebaccefea31ef84c99b5e2b0da750', '89d8c509ea9780ced500f3420f7f1a55'],
};
const bodies = () => json(`select jsonb_object_agg(sig, md5) from (values
  ('function portal_security.check_family_address(p_email text, p_role text)', 'portal_security.check_family_address(text,text)'),
  ('function public.portal_message_recipients()', 'public.portal_message_recipients()'),
  ('function public.portal_send_message(p_recipient_key text, p_subject text, p_body text, p_reply_to_id uuid, p_student_id uuid)', 'public.portal_send_message(text,text,text,uuid,uuid)'),
  ('function public.portal_my_messages(p_box text, p_before timestamp with time zone)', 'public.portal_my_messages(text,timestamp with time zone)')) v(sig, regp)
  cross join lateral (select md5(prosrc) from pg_proc where oid = to_regprocedure(regp)) p`);
const pinned = i => Object.fromEntries(Object.entries(FOUR).map(([k, v]) => [k, v[i]]));
// Every object outside the system schemas, keyed by identity, valued by its definition.
const STRUCT = `with s as (select oid, nspname from pg_namespace where nspname not in ('pg_catalog','information_schema','pg_toast')
    and nspname not like 'pg_temp%' and nspname not like 'pg_toast_temp%'),
  items(k, v) as (
    select 'schema ' || s.nspname, coalesce(n.nspacl::text, '') from s join pg_namespace n on n.oid = s.oid
    union all select 'function ' || s.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
      md5(coalesce(p.prosrc, '') || '|' || pg_get_function_result(p.oid) || '|' || coalesce(p.proconfig::text, '') || '|' || p.prosecdef || '|' || p.provolatile::text || '|' || coalesce(p.proacl::text, ''))
      from pg_proc p join s on s.oid = p.pronamespace
    union all select 'relation ' || s.nspname || '.' || c.relname, c.relkind::text || '|' || coalesce(c.relacl::text, '') || '|' || c.relrowsecurity || '|' || c.relforcerowsecurity
      || '|' || coalesce((select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' || coalesce(a.attacl::text, '')
        || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attname) from pg_attribute a
        left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '')
      from pg_class c join s on s.oid = c.relnamespace where c.relkind in ('r','p','v','m','S','f','i')
    union all select 'policy ' || schemaname || '.' || tablename || '.' || policyname, md5(row(permissive, roles, cmd, qual, with_check)::text) from pg_policies
    union all select 'trigger ' || c.oid::regclass || '.' || t.tgname, md5(pg_get_triggerdef(t.oid) || t.tgenabled::text) from pg_trigger t join pg_class c on c.oid = t.tgrelid join s on s.oid = c.relnamespace where not t.tgisinternal
    union all select 'constraint ' || c.conrelid::regclass || '.' || c.conname, md5(pg_get_constraintdef(c.oid)) from pg_constraint c join s on s.oid = c.connamespace
    union all select 'type ' || s.nspname || '.' || t.typname, t.typtype::text from pg_type t join s on s.oid = t.typnamespace where t.typtype in ('e','c','d') and t.typrelid = 0
  ) select coalesce(jsonb_object_agg(k, v), '{}') from (select distinct on (k) k, v from items order by k) x`;
const ROWS = `select coalesce(jsonb_object_agg(t, h), '{}') from (select c.relname t,
  (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(to_jsonb(x)::text, E''\\n'' order by to_jsonb(x)::text), '''')) h from public.%I x', c.relname), false, true, '')))[1]::text h
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r') q`;
const isNew = k => k === 'schema centre_security' || k.startsWith('function centre_security.')
  || /^function public\.(get_centre_identity|get_centre_logo|set_centre_identity|set_centre_logo|clear_centre_logo)\(/.test(k)
  || /^(relation|constraint) public\.centre_(identity|logo)/.test(k) || /^constraint centre_(identity|logo)/.test(k);
const isFour = k => k in FOUR;
const pre = picture => Object.fromEntries(Object.entries(picture).filter(([k]) => !isNew(k) && !isFour(k)));
function sameCatalog(a, b, label) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
  assert.deepEqual(keys, [], `${label}: catalogue differs`);
}

// ── 1. Start: 146 ─────────────────────────────────────────────────────────────
assert.equal(ledger(), '146', 'run on a database at migration 146');
assert.equal(sql(`select (to_regclass('public.centre_identity') is null and to_regclass('public.centre_logo') is null
  and not exists (select 1 from pg_namespace where nspname = 'centre_security')
  and not exists (select 1 from pg_proc where proname in ('get_centre_identity','get_centre_logo','set_centre_identity','set_centre_logo','clear_centre_logo')))::text`),
  'true', 'no object with a name 147 creates');
assert.deepEqual(bodies(), pinned(0), 'the four portal bodies have their 123 digests');
console.log('PASS start at 146, no object of the same name, the four bodies are the 123 ones (pre-check B2)');

// ── 2. The seed rule on every rehearsal shape ─────────────────────────────────
// The values the pages show at the baseline (plan, seed table).
const PAGES = {
  name: 'English Hills Language Center', short_name: 'English Hills', tagline: 'Learn Today, Lead Tomorrow',
  email: 'contact@english-hills.com', phone1: '+212 6 64 23 90 91', phone2: '', whatsapp: '+212 6 64 23 90 91',
  address: 'Almaz 2, Hills Business Center\nBâtiment B, Bureau 6', city: 'Casablanca', hours_text: 'Lun–Dim : 9h – 20h',
  website: 'https://english-hills.com', facebook: '', instagram: '', staff_email_domain: 'english-hills.com',
};
// The card's built-in defaults at the baseline (CENTER_INFO_DEFAULT, prerequisite 3).
const CARD_DEFAULT = {
  name: 'English Hills Language Center', tagline: 'Learn Today, Lead Tomorrow', email: 'contact@english-hills.com',
  phone1: '+212 5XX-XXXXXX', phone2: '+212 6XX-XXXXXX', address: 'Almaz 2, Hills Business Center, Bâtiment B, Bureau 6, Casablanca',
  website: 'https://english-hills.com', facebook: 'https://facebook.com/englishhills', instagram: 'https://instagram.com/englishhills',
  programs: ['Young Learners (6–12 ans) — A1 à B1'],
};
const SHAPES = [
  ['no center_info row', null, {}],
  ['real values equal to the pages', JSON.stringify({ ...PAGES, phone2: '0522 12 34 56', facebook: 'https://facebook.com/centre.synthetic', instagram: '' }),
    { phone2: '0522 12 34 56', facebook: 'https://facebook.com/centre.synthetic' }],
  ['real values that differ', JSON.stringify({ name: 'Another name', tagline: 'Another tagline', email: '  office@centre.example  ',
    phone1: '0612345678', phone2: '+212 6 12 34 56 78', address: 'Elsewhere', website: 'https://other.example',
    facebook: 'https://facebook.com/other', instagram: 'https://instagram.com/other' }),
    { email: 'office@centre.example', phone2: '+212 6 12 34 56 78', facebook: 'https://facebook.com/other', instagram: 'https://instagram.com/other' }],
  ['the card placeholders', JSON.stringify(CARD_DEFAULT), {}],
  ['invalid: text that is not JSON', 'name=English Hills; email=contact@english-hills.com', {}],
  ['invalid: a JSON list', JSON.stringify([{ email: 'office@centre.example' }]), {}],
  ['invalid: a JSON number', '42', {}],
  ['invalid: JSON null', 'null', {}],
  ['invalid: each field', JSON.stringify({ email: 'not-an-address', phone2: '+212 6XX-XXXXXX', facebook: 'http://facebook.com/x',
    instagram: 'https://instagram.com/' + 'x'.repeat(300) }), {}],
  ['invalid: control characters', JSON.stringify({ email: 'office@centre.example\u0007', phone2: '0612\u000b345678', facebook: 'https://facebook.com/a\nb' }), {}],
  ['invalid: types', JSON.stringify({ email: 5, phone2: ['0612345678'], facebook: null, instagram: { url: 'https://instagram.com/x' } }), {}],
  ['invalid: blank strings', JSON.stringify({ email: '   ', phone2: '', facebook: ' ', instagram: '\t' }), {}],
  ['invalid: placeholder phone digits', JSON.stringify({ phone2: '0666666666' }), {}],
];
const body = readFileSync(MIGRATION, 'utf8').split('\n');
assert.equal(body[body.findIndex(l => l === 'begin;')], 'begin;');
const inner = body.filter(l => l !== 'begin;' && l !== 'commit;').join('\n');
const FIELDS = Object.keys(PAGES);
for (const [label, stored, overrides] of SHAPES) {
  const setRow = stored === null ? `delete from public.app_config where key = 'center_info';`
    : `insert into public.app_config(key, value, label) values ('center_info', ${q(stored)}, 'Informations du centre')
       on conflict (key) do update set value = excluded.value;`;
  const out = sql(`begin;\n${setRow}\n${inner}\nselect to_jsonb(i) - 'singleton' - 'updated_at' - 'updated_by' from public.centre_identity i;\nrollback;`);
  const row = JSON.parse(out.split('\n').pop());
  assert.deepEqual(Object.keys(row).sort(), [...FIELDS].sort(), `${label}: the columns`);
  assert.deepEqual(row, { ...PAGES, ...overrides }, `${label}: each field holds the seed table's value`);
  console.log(`PASS seed shape « ${label} »: ${JSON.stringify(Object.fromEntries(['email', 'phone2', 'facebook', 'instagram'].map(f => [f, row[f]])))}`);
}
assert.equal(sql(`select count(*) from public.app_config where key = 'center_info'`), '0', 'the rehearsal shapes left nothing behind');

// ── 3. Before-pictures, with a stored card and synthetic rows ─────────────────
sql(`insert into public.app_config(key, value, label) values ('center_info', ${q(JSON.stringify(CARD_DEFAULT))}, 'Informations du centre');
  insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('c1472000-0000-4000-8000-000000000001', 'brc-upgrade-1@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = 'c1472000-0000-4000-8000-000000000001';`);
const before = json(STRUCT), rowsBefore = json(ROWS);
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');

// ── 4. Apply 147 from a workdir holding migrations up to 147 only ─────────────
const work = mkdtempSync(join(tmpdir(), 'brc147-up-'));
try {
  mkdirSync(join(work, 'supabase/migrations'), { recursive: true });
  cpSync(join(ROOT, 'supabase/config.toml'), join(work, 'supabase/config.toml'));
  if (existsSync(join(ROOT, 'supabase/templates'))) cpSync(join(ROOT, 'supabase/templates'), join(work, 'supabase/templates'), { recursive: true });
  for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(f => /^\d{3}_/.test(f) && Number(f.slice(0, 3)) <= 147)) {
    cpSync(join(ROOT, 'supabase/migrations', file), join(work, 'supabase/migrations', file));
  }
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', work], { cwd: work, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally { rmSync(work, { recursive: true, force: true }); }
assert.equal(ledger(), '147', 'supabase migration up recorded 147');
console.log('PASS supabase migration up applied 147');

// ── 5. After 147 ──────────────────────────────────────────────────────────────
const after = json(STRUCT);
sameCatalog(pre(before), pre(after), 'pre-existing objects before/after 147 (the four functions aside)');
assert.deepEqual(Object.keys(before).filter(isNew), [], 'no new object existed before');
const added = Object.keys(after).filter(k => !(k in before)).sort();
assert.ok(added.every(isNew), 'only the new objects were added: ' + added.filter(k => !isNew(k)).join(', '));
assert.deepEqual(bodies(), pinned(1), 'the four functions carry their pinned 147 bodies');
// Their digests in the catalogue picture differ only through the body: same result, settings, security, volatility and grants.
for (const k of Object.keys(FOUR)) assert.notEqual(before[k], after[k], `${k} changed`);
assert.equal(sql(`select count(*) from pg_proc where oid in (to_regprocedure('public.portal_message_recipients()'),
  to_regprocedure('public.portal_send_message(text,text,text,uuid,uuid)'), to_regprocedure('public.portal_my_messages(text,timestamp with time zone)'))
  and proacl::text = '{postgres=X/postgres,authenticated=X/postgres}' and prosecdef and proconfig = array['search_path=pg_catalog, pg_temp']`), '3',
  'the three public functions keep owner, grants, security and search_path');
assert.equal(sql(`select (proacl::text = '{postgres=X/postgres}' and prosecdef)::text from pg_proc where oid = to_regprocedure('portal_security.check_family_address(text,text)')`),
  'true', 'check_family_address keeps its grants and security');
for (const k of ['relation public.centre_identity', 'relation public.centre_logo', 'schema centre_security', 'function public.get_centre_identity()',
  'function public.get_centre_logo()', 'function centre_security.short_name()', 'function centre_security.staff_email_domain()']) {
  assert.ok(k in after, 'created: ' + k);
}
const rowsAfter = json(ROWS);
const changedTables = Object.keys(rowsAfter).filter(t => rowsAfter[t] !== rowsBefore[t]).sort();
assert.deepEqual(changedTables, ['centre_identity', 'centre_logo'], 'only the new tables have rows that differ (app_config and every other row unchanged)');
assert.equal(sql(`select sha256 || ':' || has_alpha || ':' || mime || ':' || width || 'x' || height from public.centre_logo`),
  createHash('sha256').update(readFileSync(join(ROOT, 'scripts/fixtures/eh-logo.png'))).digest('hex') + ':true:image/png:677x369',
  'the seeded logo is the old public/eh-logo.png (fixture copy), transparent');
assert.equal(sql(`select (has_table_privilege('authenticated','public.centre_identity','select') or has_table_privilege('anon','public.centre_identity','select')
  or has_table_privilege('service_role','public.centre_logo','select') or has_function_privilege('anon','public.get_centre_identity()','execute')
  or has_function_privilege('authenticated','public.get_centre_identity()','execute') or has_function_privilege('anon','public.set_centre_identity(jsonb,timestamptz)','execute'))::text`),
  'false', 'reviewed privileges');
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 147: an object of the same name already exists/);
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
assert.equal(ledger(), '147');
console.log('PASS after 147: pre-existing catalogue and rows unchanged except the four pinned bodies, new objects with reviewed privileges, seed and logo; second apply refused');

// ── 6. Restore and re-apply ───────────────────────────────────────────────────
sql(`\\i ${RESTORE}`);
assert.deepEqual(bodies(), pinned(0), 'the restore gives the four functions back their 123 digests');
sameCatalog(before, json(STRUCT), 'restore gives back the 146 catalogue');
assert.equal(ledger(), '147', 'the restore leaves ledger row 147');
assert.match(psql(`\\i ${RESTORE}`, { ok: false }), /Restore 147: migration 147 is not applied/);
sql(`\\i ${MIGRATION}`);
sameCatalog(after, json(STRUCT), 're-applied 147: the same catalogue');
console.log('PASS restore 147: back to the 146 catalogue and the 123 bodies, ledger row kept, second restore refused; 147 applies again');

// ── 7. A clean reset to 147 has the same catalogue ────────────────────────────
const upgraded = json(STRUCT);
resetLocalDatabase(['--no-seed', '--version', '147'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '147');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 147 has the catalogue of the upgraded database');
console.log('PASS centre identity 146 → 147 rehearsal');
