// LOCAL synthetic upgrade rehearsal 147 → 148 (plan receipt-template.md RTP-r1, test strategy
// « Upgrade rehearsal », invariants 2 and 3). Production is on 147, so the lane starts there.
// Run after `node scripts/lib/local-stack.mjs db-reset --version 147 --no-seed`:
//   1. ledger at 147; no object with a name 148 creates; set_receipt_number() and
//      guard_receipt_number() carry their migration 122 bodies;
//   2. synthetic receipts on 147: issued numbers (counter moved to N first), a voided receipt and
//      one historical EH-HIST number; the catalogue digest of every object and a hash of every
//      public table's rows;
//   3. applies 148 with `supabase migration up --local` from a workdir holding the migrations up
//      to 148 only;
//   4. after 148: ledger 148; every pre-existing object unchanged except set_receipt_number(),
//      whose body is the 122 body with only the prefix lines changed (pinned digest); every
//      pre-existing table's rows unchanged (receipts and the counter included); the starting row
//      (EH, today's two lines), locked because receipts exist; the new objects with the reviewed
//      privileges; the next number is EH-<year>-<N + 1> (in a rolled-back transaction); a second
//      apply refuses and changes nothing;
//   5. restore part A alone: the 122 body, the settings kept, numbering unchanged; restore part B
//      (english_hills.restore_148_part = AB): the 147 catalogue and rows; 148 applies again;
//   6. a clean reset to 148 has the catalogue of the upgraded database.
//   node scripts/test-receipt-settings-148-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.RECEIPT_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true, options } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env: options ? { ...env, PGOPTIONS: options } : env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stdout}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const json = input => JSON.parse(sql(input));
const MIGRATION = join(ROOT, 'supabase/migrations/148_receipt_template_settings.sql');
const RESTORE = join(ROOT, 'scripts/rollback/148_receipt_template_settings_restore.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
const MD5_122 = '05713de75008fb6a7506b02d68c9884d';
const MD5_148 = '4b294f53ec0dfbab2139ad417a3a98fb';
const GUARD_122 = 'c0df0a97c1b6a861c2700bead3480277';
const numberingMd5 = () => sql(`select md5(prosrc) from pg_proc where oid = 'public.set_receipt_number()'::regprocedure`);
const guardMd5 = () => sql(`select md5(prosrc) from pg_proc where oid = 'finance_security.guard_receipt_number()'::regprocedure`);
const NUMBERING = 'function public.set_receipt_number()';

// Every object outside the system schemas, keyed by identity, valued by its definition (as the 147 rehearsal).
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
const NEW_FUNCTIONS = ['function finance_security.receipt_line_ok(p_value text)', 'function finance_security.guard_receipt_prefix()',
  'function public.get_receipt_settings()', 'function public.set_receipt_settings(p_data jsonb, p_expected_updated_at timestamp with time zone)'];
const isNew = k => NEW_FUNCTIONS.includes(k) || /^(relation|trigger|constraint) (public\.)?receipt_settings[._]/.test(k)
  || k === 'relation public.receipt_settings';
const pre = picture => Object.fromEntries(Object.entries(picture).filter(([k]) => !isNew(k) && k !== NUMBERING));
function sameCatalog(a, b, label) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
  assert.deepEqual(keys, [], `${label}: catalogue differs`);
}
const year = () => sql(`select to_char(public.business_date(clock_timestamp()), 'YYYY')`);
// The next number, issued in a transaction that rolls back (the counter and the receipts stay as they were).
const nextNumber = () => sql(`begin;
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Synthétique', current_date, 10, 10, 'Espèces', 'skipped') returning receipt_number;
  rollback;`);
const counter = () => sql(`select last_value from public.receipt_number_counters where series = 'EH'`);

// ── 1. Start: 147 ─────────────────────────────────────────────────────────────
assert.equal(ledger(), '147', 'run on a database at migration 147');
assert.equal(sql(`select (to_regclass('public.receipt_settings') is null
  and not exists (select 1 from pg_proc where proname in ('get_receipt_settings','set_receipt_settings','guard_receipt_prefix','receipt_line_ok')))::text`),
  'true', 'no object with a name 148 creates');
assert.equal(numberingMd5(), MD5_122, 'set_receipt_number() carries the 122 body');
assert.equal(guardMd5(), GUARD_122, 'guard_receipt_number() carries the 122 body');
console.log('PASS start at 147, no object of the same name, the numbering functions are the 122 bodies');

// ── 2. Synthetic receipts and before-pictures ─────────────────────────────────
const N = 470;
sql(`insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('7b748100-0000-4000-8000-000000000001', 'rtp-upgrade-1@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '7b748100-0000-4000-8000-000000000001';
  update public.receipt_number_counters set last_value = ${N - 3} where series = 'EH';
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  select 'Apprenant Synthétique ' || i, current_date, 100 * i, 100 * i, 'Espèces', 'skipped' from generate_series(1, 3) i;
  update public.receipts set voided_at = now(), voided_by = '7b748100-0000-4000-8000-000000000001', void_reason = 'Annulation synthétique'
  where nom_prenom = 'Apprenant Synthétique 2';`);
// One historical receipt, numbered in its own series the way the import was (122, D1).
sql(`begin;
  set local session_replication_role = replica;
  insert into public.receipts(nom_prenom, date, montant_total, montant_paye, mode_paiement, email_delivery_status)
  values ('Apprenant Historique', '2026-01-15', 50, 50, 'Espèces', 'skipped');
  set local session_replication_role = origin;
  set local english_hills.historical_receipt_numbering = 'on';
  update public.receipts set receipt_number = 'EH-HIST-2026-0007' where nom_prenom = 'Apprenant Historique';
  commit;`);
const y = year();
assert.deepEqual(sql(`select string_agg(receipt_number, ',' order by receipt_number) from public.receipts`).split(','),
  [`EH-${y}-00468`, `EH-${y}-00469`, `EH-${y}-00470`, 'EH-HIST-2026-0007'].sort(), 'the synthetic receipts');
assert.equal(counter(), String(N));
const receiptsDigest = () => sql(`select md5(string_agg(to_jsonb(r)::text, E'\\n' order by r.id)) from public.receipts r`);
const digestBefore = receiptsDigest();
const before = json(STRUCT), rowsBefore = json(ROWS);
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');
assert.equal(nextNumber(), `EH-${y}-00${N + 1}`, 'the next number on 147');
assert.equal(counter(), String(N), 'the probe rolled back');

// ── 3. Apply 148 from a workdir holding migrations up to 148 only ─────────────
const work = mkdtempSync(join(tmpdir(), 'rtp148-up-'));
try {
  mkdirSync(join(work, 'supabase/migrations'), { recursive: true });
  cpSync(join(ROOT, 'supabase/config.toml'), join(work, 'supabase/config.toml'));
  if (existsSync(join(ROOT, 'supabase/templates'))) cpSync(join(ROOT, 'supabase/templates'), join(work, 'supabase/templates'), { recursive: true });
  for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(f => /^\d{3}_/.test(f) && Number(f.slice(0, 3)) <= 148)) {
    cpSync(join(ROOT, 'supabase/migrations', file), join(work, 'supabase/migrations', file));
  }
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', work], { cwd: work, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally { rmSync(work, { recursive: true, force: true }); }
assert.equal(ledger(), '148', 'supabase migration up recorded 148');
console.log('PASS supabase migration up applied 148');

// ── 4. After 148 ──────────────────────────────────────────────────────────────
const after = json(STRUCT);
sameCatalog(pre(before), pre(after), 'pre-existing objects before/after 148 (set_receipt_number aside)');
assert.deepEqual(Object.keys(before).filter(isNew), [], 'no new object existed before');
const added = Object.keys(after).filter(k => !(k in before)).sort();
assert.ok(added.every(isNew), 'only the new objects were added: ' + added.filter(k => !isNew(k)).join(', '));
for (const k of [...NEW_FUNCTIONS, 'relation public.receipt_settings', 'trigger receipt_settings.receipt_settings_prefix_guard',
  'trigger receipt_settings.receipt_settings_no_truncate']) assert.ok(k in after, 'created: ' + k);
assert.equal(numberingMd5(), MD5_148, 'set_receipt_number() carries its pinned 148 body');
assert.equal(guardMd5(), GUARD_122, 'guard_receipt_number() unchanged');
assert.equal(sql(`select (proacl::text = '{postgres=X/postgres}' and prosecdef and proconfig = array['search_path=pg_catalog, pg_temp']
  and pg_get_userbyid(proowner) = 'postgres')::text from pg_proc where oid = 'public.set_receipt_number()'::regprocedure`),
  'true', 'set_receipt_number keeps owner, grants, security and search_path');
const rowsAfter = json(ROWS);
const changedTables = Object.keys(rowsAfter).filter(t => rowsAfter[t] !== rowsBefore[t]).sort();
assert.deepEqual(changedTables, ['receipt_settings'], 'only the new table has rows that differ (receipts, the counter and every other row unchanged)');
assert.equal(receiptsDigest(), digestBefore, 'the receipts digest is unchanged');
assert.equal(counter(), String(N), 'the counter is unchanged');
assert.deepEqual(json(`select to_jsonb(s) - 'updated_at' from public.receipt_settings s`),
  { singleton: true, number_prefix: 'EH', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca', updated_by: null },
  'the starting row');
assert.equal(sql(`begin; select set_config('request.jwt.claims', '{"role":"service_role"}', true) is null; set local role service_role;
  select prefix_locked::text from public.get_receipt_settings(); rollback;`).split('\n').pop(), 'true', 'receipts exist: the prefix is locked');
assert.equal(sql(`select (has_table_privilege('authenticated','public.receipt_settings','select') or has_table_privilege('anon','public.receipt_settings','select')
  or has_table_privilege('service_role','public.receipt_settings','select')
  or has_function_privilege('anon','public.get_receipt_settings()','execute') or has_function_privilege('anon','public.set_receipt_settings(jsonb,timestamptz)','execute')
  or has_function_privilege('service_role','public.set_receipt_settings(jsonb,timestamptz)','execute')
  or not has_function_privilege('authenticated','public.get_receipt_settings()','execute')
  or not has_function_privilege('service_role','public.get_receipt_settings()','execute')
  or not has_function_privilege('authenticated','public.set_receipt_settings(jsonb,timestamptz)','execute'))::text`),
  'false', 'reviewed privileges');
assert.equal(nextNumber(), `EH-${y}-00${N + 1}`, 'the next number after 148 is EH-<year>-<N + 1>');
assert.equal(counter(), String(N), 'the probe rolled back');
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 148: an object of the same name already exists/);
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
assert.equal(ledger(), '148');
console.log(`PASS after 148: pre-existing catalogue and rows unchanged except the pinned numbering body, starting row locked, reviewed privileges, next number EH-${y}-00${N + 1}; second apply refused`);

// ── 5. Restore part A, part B, re-apply ───────────────────────────────────────
const upgradedRows = json(ROWS);
sql(`\\i ${RESTORE}`);
assert.equal(numberingMd5(), MD5_122, 'part A gives set_receipt_number() back its 122 body');
sameCatalog({ ...after, [NUMBERING]: before[NUMBERING] }, json(STRUCT), 'part A changes only the numbering body');
assert.deepEqual(json(ROWS), upgradedRows, 'part A changes no row (the settings kept)');
assert.equal(nextNumber(), `EH-${y}-00${N + 1}`, 'numbering after part A');
sql(`\\i ${RESTORE}`);
assert.equal(numberingMd5(), MD5_122, 'part A again: no change');
assert.match(psql(`\\i ${RESTORE}`, { ok: false, options: '-c english_hills.restore_148_part=X' }), /restore_148_part must be A or AB/);
psql(`\\i ${RESTORE}`, { options: '-c english_hills.restore_148_part=AB' });
sameCatalog(before, json(STRUCT), 'part B gives back the 147 catalogue');
assert.deepEqual(json(ROWS), rowsBefore, 'part B gives back the 147 rows');
assert.equal(ledger(), '148', 'the restore leaves ledger row 148');
psql(`\\i ${MIGRATION}`, { ok: true });
sameCatalog(after, json(STRUCT), 're-applied 148: the same catalogue');
assert.equal(receiptsDigest(), digestBefore);
console.log('PASS restore 148: part A alone restores the 122 body and keeps the settings, part B gives back the 147 catalogue and rows, ledger row kept; 148 applies again');

// ── 6. A clean reset to 148 has the same catalogue ────────────────────────────
const upgraded = json(STRUCT);
resetLocalDatabase(['--no-seed', '--version', '148'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '148');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 148 has the catalogue of the upgraded database');
console.log('PASS receipt settings 147 → 148 rehearsal');
