// LOCAL synthetic upgrade rehearsal 145 → 146 (plan module-switches.md MSW-r2, invariant 7).
// Production is on 145, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 145 --no-seed`, on a local stack:
//   1. ledger at 145; no object named center_modules or module_security (pre-check M2);
//   2. the catalogue digest of every pre-existing object (functions with bodies, settings and
//      ACLs; relations with columns, ACLs and RLS flags; policies; triggers; schemas with ACLs;
//      constraints; types) and a hash of every public table's rows;
//   3. applies 146 with `supabase migration up --local` from a temporary workdir that holds the
//      migrations up to 146 only (the CLI has no target version);
//   4. after 146: ledger 146; the digest of pre-existing objects and every pre-existing table's
//      rows are unchanged (the previous build sees exactly the database it knew); the new
//      objects exist with the reviewed privileges and the seed; a second apply refuses and
//      changes nothing;
//   5. the restore script drops the new objects, the digest equals the 145 picture exactly, a
//      second restore refuses, 146 applies again cleanly;
//   6. a clean reset to 146 has the catalogue of the upgraded database.
//   node scripts/test-module-switches-146-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.MSW_UPGRADE_PORT || '54322';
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
const MIGRATION = join(ROOT, 'supabase/migrations/146_module_switches.sql');
const RESTORE = join(ROOT, 'scripts/rollback/146_module_switches_restore.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
const NEW = ['public.center_modules', 'public.get_module_switches', 'public.set_module_switch', 'module_security'];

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
const isNew = k => NEW.some(n => k.includes(' ' + n + '(') || k.endsWith(' ' + n) || k.includes(' ' + n + '.') || k === 'schema module_security'
  || k.startsWith('function module_security.') || k.startsWith('relation public.center_modules_') || k.startsWith('constraint center_modules') || k.startsWith('constraint public.center_modules'));
const pre = picture => Object.fromEntries(Object.entries(picture).filter(([k]) => !isNew(k)));
function sameCatalog(a, b, label) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
  assert.deepEqual(keys, [], `${label}: catalogue differs`);
}

// ── 1. Start: 145 ─────────────────────────────────────────────────────────────
assert.equal(ledger(), '145', 'run on a database at migration 145');
assert.equal(sql(`select (to_regclass('public.center_modules') is null and not exists (select 1 from pg_namespace where nspname = 'module_security'))::text`), 'true',
  'no object named center_modules or module_security at 145');
console.log('PASS start at 145, no object of the same name (pre-check M2)');

// ── 2. Before-pictures, with some synthetic rows so the row hash means something ─
sql(`insert into auth.users(id, email, aud, role, created_at, updated_at) values
  ('7b746100-0000-4000-8000-000000000001', 'msw-upgrade-1@example.invalid', 'authenticated', 'authenticated', now(), now());
  update public.profiles set role = 'director', full_name = 'Synthetic director' where id = '7b746100-0000-4000-8000-000000000001';`);
const before = json(STRUCT), rowsBefore = json(ROWS);
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');

// ── 3. Apply 146 from a workdir holding migrations up to 146 only ─────────────
const work = mkdtempSync(join(tmpdir(), 'msw146-up-'));
try {
  mkdirSync(join(work, 'supabase/migrations'), { recursive: true });
  cpSync(join(ROOT, 'supabase/config.toml'), join(work, 'supabase/config.toml'));
  if (existsSync(join(ROOT, 'supabase/templates'))) cpSync(join(ROOT, 'supabase/templates'), join(work, 'supabase/templates'), { recursive: true });
  for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(f => /^\d{3}_/.test(f) && Number(f.slice(0, 3)) <= 146)) {
    cpSync(join(ROOT, 'supabase/migrations', file), join(work, 'supabase/migrations', file));
  }
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', work], { cwd: work, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally { rmSync(work, { recursive: true, force: true }); }
assert.equal(ledger(), '146', 'supabase migration up recorded 146');
console.log('PASS supabase migration up applied 146');

// ── 4. After 146 ──────────────────────────────────────────────────────────────
const after = json(STRUCT);
sameCatalog(pre(before), pre(after), 'pre-existing objects before/after 146');
assert.deepEqual(Object.keys(before).filter(isNew), [], 'no new object existed before');
const added = Object.keys(after).filter(k => !(k in before)).sort();
assert.ok(added.every(isNew), 'only the new objects were added: ' + added.filter(k => !isNew(k)).join(', '));
for (const k of ['relation public.center_modules', 'function public.get_module_switches()', 'schema module_security',
  'function public.set_module_switch(p_key text, p_enabled boolean, p_expected_updated_at timestamp with time zone)', 'function module_security.is_on(p_key text)']) {
  assert.ok(k in after, 'created: ' + k);
}
const rowsAfter = json(ROWS);
const changedTables = Object.keys(rowsAfter).filter(t => rowsAfter[t] !== rowsBefore[t]);
assert.deepEqual(changedTables, ['center_modules'], 'only the new table has rows that differ (every pre-existing row unchanged)');
assert.equal(sql(`select string_agg(module_key || ':' || available || ':' || enabled, ',' order by module_key) from public.center_modules`),
  'assessments:true:true,certificates:true:true,crm:true:true,dismissal:true:true,family_portal:true:true,messages:true:true,portfolios:true:true,teacher_portal:true:true', 'seed D7 = A');
assert.equal(sql(`select has_table_privilege('authenticated','public.center_modules','select')::text || has_table_privilege('anon','public.center_modules','select')::text
  || has_function_privilege('anon','public.get_module_switches()','execute')::text || has_function_privilege('authenticated','module_security.is_on(text)','execute')::text`),
  'falsefalsefalsefalse', 'reviewed privileges');
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 146: an object of the same name already exists/);
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
assert.equal(ledger(), '146');
console.log('PASS after 146: pre-existing catalogue and rows unchanged, new objects with reviewed privileges and seed; second apply refused');

// ── 5. Restore and re-apply ───────────────────────────────────────────────────
sql(`\\i ${RESTORE}`);
const restored = json(STRUCT);
sameCatalog(before, restored, 'restore gives back the 145 catalogue');
assert.equal(ledger(), '146', 'the restore leaves ledger row 146');
assert.match(psql(`\\i ${RESTORE}`, { ok: false }), /Restore 146: migration 146 is not applied/);
sql(`\\i ${MIGRATION}`);
sameCatalog(pre(after), pre(json(STRUCT)), 're-applied 146: pre-existing objects');
assert.deepEqual(Object.keys(json(STRUCT)).filter(isNew).sort(), Object.keys(after).filter(isNew).sort(), 're-applied 146: the same new objects');
console.log('PASS restore 146: back to the 145 catalogue, ledger row kept, second restore refused; 146 applies again');

// ── 6. A clean reset to 146 has the same catalogue ────────────────────────────
const upgraded = json(STRUCT);
resetLocalDatabase(['--no-seed', '--version', '146'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '146');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 146 has the catalogue of the upgraded database');
console.log('PASS module switches 145 → 146 rehearsal');
