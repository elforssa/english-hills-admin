// LOCAL synthetic upgrade rehearsal 148 → 149 (plan editable-lists.md EDL-r2, test strategy, invariants 2, 6
// and 14, security point 11). Production is on 148, so the lane starts there.
// Run after `node scripts/lib/local-stack.mjs db-reset --version 148 --no-seed`:
//   1. ledger at 148; no object with a name 149 creates; the sixteen functions 149 re-creates carry
//      the bodies 148 left (the digests the migration pins);
//   2. synthetic rows carrying every value each 148 check accepts (scripts/fixtures/
//      lists-149-synthetic-rows.sql: a Legacy charge with level CECRL and a CECRL receipt included);
//      the catalogue picture of every object and a hash of every public table's rows;
//   3. a charge whose level is outside the list: the migration stops and changes nothing;
//   4. applies 149 with `supabase migration up --local` from a workdir holding migrations up to 149;
//   5. after 149: ledger 149; no business row written (only the list tables' rows differ); the
//      catalogue difference is exactly the manifest below; the sixteen bodies carry their pinned 149
//      digests with owner, security mode, search path and privileges kept; no check constraint
//      reads a table; the seed equals the fixture; a second apply refuses and changes nothing;
//   6. restore part A alone (the sixteen 148 bodies, lists kept), part B (the 148 catalogue and
//      rows), refusals; 149 applies again;
//   7. a dump of the upgraded database restored into an empty database through the release kit's
//      restore_all.sh (scripts/release-kit, used as it is): the same catalogue and rows;
//   8. a clean reset to 149 has the catalogue of the upgraded database.
//   node scripts/test-lists-149-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.LISTS_DB_PORT || '54322';
assertLocalStack({ dbPort: port });
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true, options } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env: options ? { ...env, PGOPTIONS: options } : env, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stdout}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const json = input => JSON.parse(sql(input));
const MIGRATION = join(ROOT, 'supabase/migrations/149_editable_lists.sql');
const RESTORE = join(ROOT, 'scripts/rollback/149_editable_lists_restore.sql');
const SYNTHETIC = join(ROOT, 'scripts/fixtures/lists-149-synthetic-rows.sql');
const KIT = join(ROOT, 'scripts/release-kit');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');

// The sixteen functions: the 148 digests the migration pins, and the reviewed 149 digests.
const BODIES = {
  'operational_security.valid_session_level(text,text)': ['e949fbea55bf6bd364be0ce68eb9e14e', '13c91684f296f108714cbb409d560884'],
  'crm_security.valid_enrollment_level(text,text)': ['4488467e89f8cc480f48bb65f4f7adcd', 'c7b8467070fd57368e617c0b36b495ec'],
  'public.crm_start_enrollment(uuid,jsonb)': ['1c663a5ae8f58870513bc32f907ba934', '7a31cad06bfee8158cf3d46dee077fa1'],
  'public.crm_reserve_without_payment(uuid,jsonb)': ['a5b42454e5912652d5b955a80ca64591', '44b404d38f7f9ecf34fe180ac42808f4'],
  'public.save_receptionist_enrollment(uuid,uuid,uuid,text,text,date,text,text,text)': ['9b1b685a29f82493a3772e7b285cb6c6', '862e14bdff95f5dea541fddabe6ebd19'],
  'public.crm_get_marketing_cohort(date,date,date,uuid,text,text,text,text,text,integer,integer,text)': ['17aaf4640ec6dcaa84d8cadf163ae6e6', '380edce02a161e829a5692274b541ef5'],
  'academic_security.course_dates_required(text)': ['95770bab5840b853934477c7063a627d', '278d751e04e1476473ad1483c1d8317d'],
  'academic_security.year_close_rows(text)': ['c13de13680552cd6963b5ac06a850472', '0e14e2e0b8a2625109c0556594a5f08b'],
  'academic_security.guard_course_group()': ['4f041da95894310686bab9aa7f2ec5c1', 'f45b5b3d206216c300f179213c0b8789'],
  'academic_security.main_group_for(uuid,uuid,text)': ['576c34bffe711973ad7dfaa222673ef6', '85b61f60fba465404eeb4ed5e90b67df'],
  'public.save_receptionist_student(uuid,timestamp with time zone,jsonb)': ['71d8dbac70ea5f5b305414f5a295d01e', '747d6a3392f0ad5d94e0c4c530d44797'],
  'public.save_receptionist_group(uuid,timestamp with time zone,jsonb)': ['e6c9c77ddc6563ac799eb6ecbc299702', '57cc7e52d3f51b746f23eb86344cce78'],
  'academic_security.category_ages(text)': ['5c280911f9b36fdbaf237900d21b268c', 'cc0871f717fd937a40893f3a6a318738'],
  'academic_security.student_rules()': ['bcf80e691ef9e4ddfe8b1c8e0511aa51', 'e92be163874fbf8e45beb3bfcd421f1d'],
  'portal_security.check_family_selection(text,text,uuid[])': ['cbc9512d18dcc49c9330cfd8a70a2383', '7c468501120daa4a95a7b24287d86b97'],
  'public.catalogue_save_programme(text,bigint,jsonb)': ['4794bd126ed9fb6e60eb9d3f3c3ca66d', 'bf633b3599463607621821ce97009fa0'],
};
const digests = () => json(`select jsonb_object_agg(f, md5(p.prosrc)) from unnest(array[${Object.keys(BODIES).map(f => `'${f}'`).join(',')}]) f
  join pg_proc p on p.oid = f::regprocedure`);
const settings = () => json(`select jsonb_object_agg(f, jsonb_build_array(pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig, p.proacl::text, p.provolatile))
  from unnest(array[${Object.keys(BODIES).map(f => `'${f}'`).join(',')}]) f join pg_proc p on p.oid = f::regprocedure`);
const expectDigests = i => Object.fromEntries(Object.entries(BODIES).map(([f, d]) => [f, d[i]]));

// Every object outside the system schemas, keyed by identity, valued by its definition (as the 148 rehearsal).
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
function diffKeys(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort();
}
function sameCatalog(a, b, label) {
  assert.deepEqual(diffKeys(a, b), [], `${label}: catalogue differs`);
}
function sameRows(a, b, label) {
  assert.deepEqual(diffKeys(a, b), [], `${label}: rows differ`);
}

// The manifest: every object 149 adds, removes or changes (implementation record « Catalogue difference »).
const LISTS_FUNCTIONS = ['age_value', 'band_usage', 'check_keys', 'check_one_marked', 'drop_level_name', 'fold', 'guard_age_band', 'guard_level',
  'guard_programme', 'guard_programme_level', 'guard_teacher_levels', 'in_use', 'level_retired', 'level_usage', 'log', 'name_ok', 'new_code_ok',
  'offered_charge', 'offered_enrollment', 'offered_group', 'offered_student', 'pair_usage', 'programme_retired', 'programme_usage', 'refuse',
  'require_director', 'sort_value', 'term_usage'];
const NEW_PUBLIC = ['get_centre_lists', 'get_centre_list_usage', 'centre_default_programme', 'catalogue_add_programme', 'catalogue_delete_programme',
  'catalogue_add_level', 'catalogue_save_level', 'catalogue_remove_level', 'catalogue_add_age_band', 'catalogue_save_age_band',
  'catalogue_delete_age_band', 'catalogue_add_term', 'catalogue_save_term', 'catalogue_delete_term'];
const OLD_CHECKS = ['assessments.assessments_niveau_actuel_check', 'assessments.assessments_niveau_cible_check', 'certificates.certificates_niveau_complete_check',
  'charges.charges_session_type_check', 'crm_form_mappings.crm_form_mappings_default_session_type_check', 'enrollments.enrollments_session_type_check',
  'groups.groups_niveau_check', 'groups.groups_session_type_check', 'groups.groups_terme_check', 'placement_tests.placement_tests_niveau_recommande_check',
  'portfolios.portfolios_niveau_check', 'portfolios.portfolios_terme_check', 'programme_levels.programme_levels_valid', 'receipts.receipts_niveau_check',
  'receipts.receipts_session_type_check', 'students.students_age_category_check', 'students.students_niveau_cefr_check',
  'students.students_session_type_check', 'teachers.teachers_niveaux_autorises_check'].map(c => 'constraint ' + c);
const NEW_CONSTRAINTS = ['groups.groups_session_type_fkey', 'groups.groups_session_type_not_history', 'groups.groups_niveau_fkey', 'groups.groups_niveau_not_history',
  'groups.groups_terme_fkey', 'students.students_session_type_fkey', 'students.students_session_type_not_history', 'students.students_niveau_cefr_fkey',
  'students.students_niveau_cefr_not_history', 'students.students_age_category_fkey', 'enrollments.enrollments_session_type_fkey',
  'enrollments.enrollments_session_type_not_history', 'enrollments.enrollments_level_fkey', 'enrollments.enrollments_level_not_history',
  'charges.charges_session_type_fkey', 'charges.charges_level_fkey', 'receipts.receipts_session_type_fkey', 'receipts.receipts_niveau_fkey',
  'crm_form_mappings.crm_form_mappings_default_session_type_fkey', 'crm_form_mappings.crm_form_mappings_default_session_type_allowed',
  'crm_leads.crm_leads_session_type_not_history', 'assessments.assessments_niveau_actuel_fkey', 'assessments.assessments_niveau_actuel_not_history',
  'assessments.assessments_niveau_cible_fkey', 'assessments.assessments_niveau_cible_not_history', 'placement_tests.placement_tests_niveau_recommande_fkey',
  'placement_tests.placement_tests_niveau_recommande_not_history', 'portfolios.portfolios_niveau_fkey', 'portfolios.portfolios_niveau_not_history',
  'portfolios.portfolios_terme_fkey', 'certificates.certificates_niveau_complete_fkey', 'certificates.certificates_niveau_complete_not_history',
  'programmes.programmes_system_line_check', 'programmes.programmes_code_form', 'programmes.programmes_label_printable',
  'programmes.programmes_default_offered', 'programmes.programmes_history_closed', 'programme_levels.programme_levels_level_fkey',
  'programme_levels.programme_levels_version_check', 'programmes.programmes_one_default_check'].map(c => 'constraint ' + c);
const NEW_TRIGGERS = ['programmes.programmes_guard', 'programmes.programmes_one_default_check', 'age_bands.age_bands_guard', 'levels.levels_guard',
  'programme_levels.programme_levels_guard', 'terms.terms_one_current_check', 'teachers.teachers_levels_guard', 'students.zz_lists_offered',
  'groups.zz_lists_offered', 'enrollments.zz_lists_offered', 'charges.zz_lists_offered'].map(t => 'trigger ' + t);
const CHANGED_RELATIONS = ['programmes', 'programme_levels', 'students', 'groups'].map(r => 'relation public.' + r);
const isNewTableItem = k => /^(relation public\.(levels|age_bands|terms)(_|$)|constraint (levels|age_bands|terms)\.|policy public\.age_bands\.)/.test(k)
  || ['relation public.programmes_one_default', 'relation public.terms_one_current'].includes(k);
function manifest(before, after) {
  const added = Object.keys(after).filter(k => !(k in before)).sort();
  const removed = Object.keys(before).filter(k => !(k in after)).sort();
  const changed = Object.keys(after).filter(k => k in before && before[k] !== after[k]).sort();
  const fnKey = f => {
    const [name] = f.split('(');
    return Object.keys(after).find(k => k.startsWith('function ' + name + '('));
  };
  const expectedChanged = [...Object.keys(BODIES).map(fnKey), ...CHANGED_RELATIONS].sort();
  const isExpectedNew = k => k === 'schema lists_security' || NEW_CONSTRAINTS.includes(k) || NEW_TRIGGERS.includes(k) || isNewTableItem(k)
    || LISTS_FUNCTIONS.some(f => k.startsWith(`function lists_security.${f}(`)) || NEW_PUBLIC.some(f => k.startsWith(`function public.${f}(`));
  assert.deepEqual(removed, [...OLD_CHECKS].sort(), 'removed: exactly the nineteen typed checks');
  assert.deepEqual(changed, expectedChanged, 'changed: exactly the sixteen functions and four relations (new columns, two defaults)');
  assert.deepEqual(added.filter(k => !isExpectedNew(k)), [], 'added: only manifest items');
  for (const k of [...NEW_CONSTRAINTS, ...NEW_TRIGGERS, 'schema lists_security', 'relation public.levels', 'relation public.age_bands',
    'relation public.terms', 'policy public.age_bands.age_bands_read']) assert.ok(added.includes(k), 'created: ' + k);
  assert.equal(added.filter(k => k.startsWith('function lists_security.')).length, LISTS_FUNCTIONS.length, 'every lists_security function');
  assert.equal(added.filter(k => NEW_PUBLIC.some(f => k.startsWith(`function public.${f}(`))).length, NEW_PUBLIC.length, 'every new public function');
  return { added: added.length, removed: removed.length, changed: changed.length };
}
const LIST_TABLES = ['age_bands', 'levels', 'programme_levels', 'programmes', 'terms'];
const FUNCTIONS_IN_CHECKS = `select coalesce(string_agg(distinct d.refobjid::regprocedure::text, '|' order by d.refobjid::regprocedure::text), '')
  from pg_constraint c join pg_depend d on d.classid = 'pg_constraint'::regclass and d.objid = c.oid and d.refclassid = 'pg_proc'::regclass
  where c.contype = 'c' and c.connamespace = 'public'::regnamespace`;

// ── 1. Start: 148 ─────────────────────────────────────────────────────────────
assert.equal(ledger(), '148', 'run on a database at migration 148');
assert.equal(sql(`select (to_regnamespace('lists_security') is null and to_regclass('public.levels') is null and to_regclass('public.age_bands') is null
  and to_regclass('public.terms') is null and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
  and proname in (${NEW_PUBLIC.map(f => `'${f}'`).join(',')})))::text`), 'true', 'no object with a name 149 creates');
assert.deepEqual(digests(), expectDigests(0), 'the sixteen functions carry the bodies 148 left');
const functionsInChecks148 = sql(FUNCTIONS_IN_CHECKS);
console.log('PASS start at 148, no object of the same name, the sixteen bodies are the ones 148 left');

// ── 2. Synthetic rows and before-pictures ─────────────────────────────────────
const counts = JSON.parse(sql(`\\i ${SYNTHETIC}`).split('\n').pop());
assert.deepEqual(counts, {
  'students.session_type': 10, 'students.niveau_cefr': 36, 'students.age_category': 4, 'groups.session_type': 10, 'groups.niveau': 36,
  'groups.terme': 4, 'enrollments.session_type': 10, 'enrollments.level': 36, 'charges.session_type': 11, 'charges.level': 37,
  'receipts.session_type': 11, 'receipts.niveau': 37, 'crm_form_mappings.default_session_type': 8, 'assessments.niveau_actuel': 36,
  'assessments.niveau_cible': 36, 'placement_tests.niveau_recommande': 36, 'portfolios.niveau': 36, 'portfolios.terme': 4,
  'certificates.niveau_complete': 36, 'teachers.niveaux_autorises': 1,
}, 'a row for every value each 148 check accepts (the 148 census)');
assert.equal(sql(`select count(*) from public.charges where session_type = 'Legacy' and level = 'CECRL'`), '1', 'a Legacy charge with level CECRL');
assert.equal(sql(`select count(*) from public.receipts where niveau = 'CECRL'`), '1', 'a CECRL receipt');
const before = json(STRUCT), rowsBefore = json(ROWS), settingsBefore = settings();
assert.ok(Object.keys(before).length > 1000, 'a real catalogue');
console.log('PASS synthetic rows: every accepted value of the nineteen columns, Legacy/CECRL charge and CECRL receipt');

// ── 3. A charge level outside the list: the migration stops, nothing changes ──
sql(`begin; set local session_replication_role = replica;
  insert into public.charges(id, student_id, session_type, service_description, gross_amount, legacy, level)
  values ('14900000-0000-4000-8000-0000000000bd', gen_random_uuid(), 'Yearly', 'Synthetic charge', 100, true, 'Niveau inconnu'); commit;`);
const beforeBad = json(STRUCT), rowsBad = json(ROWS);
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /charges_level_fkey/);
assert.equal(ledger(), '148', 'nothing recorded');
sameCatalog(beforeBad, json(STRUCT), 'a stopped migration changes no object');
sameRows(rowsBad, json(ROWS), 'a stopped migration changes no row');
sql(`begin; set local session_replication_role = replica; delete from public.charges where id = '14900000-0000-4000-8000-0000000000bd'; commit;`);
sameRows(rowsBefore, json(ROWS), 'the bad charge removed');
console.log('PASS a charge level outside the list stops the migration before any change');

// ── 4. Apply 149 from a workdir holding migrations up to 149 only ─────────────
function workdir(prefix, upTo) {
  const work = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(work, 'supabase/migrations'), { recursive: true });
  cpSync(join(ROOT, 'supabase/config.toml'), join(work, 'supabase/config.toml'));
  if (existsSync(join(ROOT, 'supabase/templates'))) cpSync(join(ROOT, 'supabase/templates'), join(work, 'supabase/templates'), { recursive: true });
  for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(f => /^\d{3}_/.test(f) && Number(f.slice(0, 3)) <= upTo)) {
    cpSync(join(ROOT, 'supabase/migrations', file), join(work, 'supabase/migrations', file));
  }
  return work;
}
const up = workdir('edl149-up-', 149);
try {
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', up], { cwd: up, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally { rmSync(up, { recursive: true, force: true }); }
assert.equal(ledger(), '149', 'supabase migration up recorded 149');
console.log('PASS supabase migration up applied 149');

// ── 5. After 149 ──────────────────────────────────────────────────────────────
const after = json(STRUCT), rowsAfter = json(ROWS);
const m = manifest(before, after);
assert.deepEqual(digests(), expectDigests(1), 'the sixteen functions carry their pinned 149 bodies');
const settingsAfter = settings();
for (const f of Object.keys(BODIES)) {
  const [owner, secdef, config, acl] = settingsAfter[f];
  assert.deepEqual([owner, secdef, config, acl], settingsBefore[f].slice(0, 4), `${f}: owner, security mode, search path and privileges kept`);
}
assert.deepEqual(diffKeys(rowsBefore, rowsAfter), LIST_TABLES, 'no business row written: only the list tables differ');
const functionsInChecks = sql(FUNCTIONS_IN_CHECKS).split('|').filter(Boolean);
assert.deepEqual(functionsInChecks, functionsInChecks148.split('|').filter(f => f !== 'operational_security.valid_session_level(text,text)'),
  'the functions check constraints call: those of 148 without valid_session_level (programme_levels_valid dropped)');
assert.equal(sql(`select coalesce(string_agg(distinct d.refobjid::regprocedure::text, '|'), '') from pg_constraint c
  join pg_depend d on d.classid = 'pg_constraint'::regclass and d.objid = c.oid and d.refclassid = 'pg_proc'::regclass
  join pg_proc p on p.oid = d.refobjid where c.contype = 'c' and p.prosrc ~* '\\m(from|join|update|into)\\s+(only\\s+)?[a-z_]+\\.[a-z_]+'`), '',
  'no check constraint calls a function that names a table: no check reads a table');
const seed = spawnSync(process.execPath, [join(ROOT, 'scripts/test-lists-seed.mjs')], { cwd: ROOT, env: { ...env, LISTS_DB_PORT: port }, encoding: 'utf8' });
assert.equal(seed.status, 0, `the seed equals the fixture: ${seed.stdout}${seed.stderr}`);
assert.match(psql(`\\i ${MIGRATION}`, { ok: false }), /Migration 149: an object of the same name already exists/);
sameCatalog(after, json(STRUCT), 'a refused second apply changes nothing');
assert.equal(ledger(), '149');
console.log(`PASS after 149: no business row written; catalogue difference = the manifest (${m.added} added, ${m.removed} removed, ${m.changed} changed); pinned bodies, settings kept; no check reads a table; seed = fixture; second apply refused`);

// ── 6. Restore part A, part B, re-apply ───────────────────────────────────────
sql(`\\i ${RESTORE}`);
assert.deepEqual(digests(), expectDigests(0), 'part A gives back the sixteen 148 bodies');
const partA = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, Object.keys(BODIES).some(f => k.startsWith('function ' + f.split('(')[0] + '(')) ? before[k] : v]));
sameCatalog(partA, json(STRUCT), 'part A changes only the sixteen bodies');
sameRows(rowsAfter, json(ROWS), 'part A changes no row (the lists kept)');
sql(`\\i ${RESTORE}`);
sameCatalog(partA, json(STRUCT), 'part A again: no change');
assert.match(psql(`\\i ${RESTORE}`, { ok: false, options: '-c english_hills.restore_149_part=X' }), /restore_149_part must be A or AB/);
// A list that no longer holds its starting items: both parts stop.
sql(`update public.terms set active = false where name = 'Été'`);
assert.match(psql(`\\i ${RESTORE}`, { ok: false, options: '-c english_hills.restore_149_part=AB' }), /the terms are not the starting items/);
sql(`update public.terms set active = true where name = 'Été'`);
// A stored value no 148 check accepts (a teacher's list holding CECRL, written with the guard held off).
sql(`begin; set local session_replication_role = replica;
  update public.teachers set niveaux_autorises = niveaux_autorises || 'CECRL'::text where email = 'lists-upgrade-teacher@example.invalid'; commit;`);
assert.match(psql(`\\i ${RESTORE}`, { ok: false }), /a teacher's levels fall outside the 148 list/);
sql(`begin; set local session_replication_role = replica;
  update public.teachers set niveaux_autorises = array_remove(niveaux_autorises, 'CECRL') where email = 'lists-upgrade-teacher@example.invalid'; commit;`);
sameCatalog(partA, json(STRUCT), 'the refused restores changed nothing');
psql(`\\i ${RESTORE}`, { options: '-c english_hills.restore_149_part=AB' });
sameCatalog(before, json(STRUCT), 'part B gives back the 148 catalogue');
const rowsRestored = json(ROWS);
sameRows(rowsBefore, rowsRestored, 'part B gives back the 148 rows');
assert.equal(ledger(), '149', 'the restore leaves ledger row 149');
psql(`\\i ${MIGRATION}`);
sameCatalog(after, json(STRUCT), 're-applied 149: the same catalogue');
console.log('PASS restore 149: part A alone gives back the sixteen 148 bodies and keeps the lists; both parts stop on a changed list or a stored value outside 148; part B gives back the 148 catalogue and rows, ledger row kept; 149 applies again');

// ── 7. A dump restored through the release kit ────────────────────────────────
const upgraded = json(STRUCT), upgradedRows = json(ROWS);
// For the kit comparison: definitions in clear, and a schema's ACL as its effective value (a dump leaves an
// owner-only schema ACL implicit: NULL is the same privileges as {postgres=UC/postgres}).
const KIT_STRUCT = STRUCT.replaceAll('md5(', '(').replace("coalesce(n.nspacl::text, '')", "coalesce(n.nspacl, acldefault('n', n.nspowner))::text");
const upgradedClear = json(KIT_STRUCT);
const ledgerVersions = sql(`select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations`);
const kit = mkdtempSync(join(tmpdir(), 'edl149-kit-'));
const scratch = mkdtempSync(join(tmpdir(), 'edl149-kit-work-'));
const empty = workdir('edl149-empty-', 0);
try {
  const dump = args => execFileSync('supabase', ['db', 'dump', '--local', ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  dump(['--role-only', '-f', join(kit, 'roles.sql')]);
  dump(['-f', join(kit, 'schema.sql')]);
  dump(['--data-only', '-f', join(kit, 'data.sql')]);
  // The ledger and the privilege snapshot in the shape the kit reads (the Management API's rows), from the kit's own queries.
  const query = file => readFileSync(join(KIT, file), 'utf8').replace(/set transaction read only;\s*/i, '').trim().replace(/;\s*$/, '');
  // The local ledger table has fewer columns than Production's (no created_by, idempotency_key, rollback): each row
  // carries the columns it has, which the kit's loader fills into its Production-shaped table (missing ones null).
  writeFileSync(join(kit, 'ledger.json'), sql(`select json_build_object('rows', json_agg(to_jsonb(m) || '{"ro":"on"}' order by m.version))
    from supabase_migrations.schema_migrations m`));
  writeFileSync(join(kit, 'privileges_before.json'), sql(`select json_build_object('rows', json_agg(t)) from (${query('q_privileges.sql')}) t`));
  for (const file of readdirSync(KIT).filter(f => f !== 'README.md')) cpSync(join(KIT, file), join(kit, file));
  chmodSync(join(kit, 'restore_all.sh'), 0o755);
  resetLocalDatabase(['--no-seed'], { root: empty, env, stdio: ['ignore', 'pipe', 'ignore'] });
  assert.equal(sql(`select (to_regclass('public.students') is null)::text`), 'true', 'the target database is empty');
  const out = execFileSync(join(kit, 'restore_all.sh'), [port, scratch], { cwd: kit, env, encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /relations 0\/\d+ differ; functions 0\/\d+ differ \(\+0 only on copy\); columns differ 0; public defaults equal True/, `kit comparison: ${out}`);
  assert.equal(ledger(), '149', 'the ledger restored');
  assert.equal(sql(`select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations`), ledgerVersions, 'every ledger row restored');
  // What the kit leaves different, all of it independent of 149, pinned exactly:
  //  - the ledger table, created by the kit in Production's shape (rows compared above);
  //  - realtime's dated partitions (Supabase's own, re-added NOT VALID by restore.sql);
  //  - a check written with BETWEEN is reprinted by the dump with its AND groups flattened (same rule):
  //    compared without parentheses;
  //  - on a database-only stack, the three storage receptionist_no_truncate triggers. The migrations add them
  //    only where authenticated already holds TRUNCATE, which the storage service grants; restore_post.sql
  //    always adds them. With the storage service (Verify) they are there before and after: no difference.
  // The storage policy « reserved asset insert » (migration 046) is asserted present before the dump and after
  // the restore, with the same definition: the kit restores it since the release-kit fix (#266), and this keeps
  // that gap from coming back silently.
  const restoredClear = json(KIT_STRUCT);
  const comparable = picture => Object.fromEntries(Object.entries(picture)
    .filter(([k]) => !/^(schema|relation|constraint|function|trigger|policy|type) (supabase_migrations|realtime)[._ ]/.test(k)
      && k !== 'schema supabase_migrations' && k !== 'schema realtime')
    .map(([k, v]) => [k, k.startsWith('constraint ') ? String(v).replace(/[()\s]/g, '') : v]));
  const u = comparable(upgradedClear), r = comparable(restoredClear);
  const POLICY = 'policy storage.objects.reserved asset insert';
  assert.ok(POLICY in u, 'the storage policy « reserved asset insert » is there before the dump');
  assert.ok(POLICY in r, 'the storage policy « reserved asset insert » is restored by the kit');
  assert.equal(r[POLICY], u[POLICY], 'the storage policy « reserved asset insert » has the same definition after the restore');
  const STORAGE_TRIGGERS = ['buckets', 'buckets_analytics', 'objects'].map(t => `trigger storage.${t}.receptionist_no_truncate`);
  const present = STORAGE_TRIGGERS.filter(k => k in u);
  assert.ok(present.length === 0 || present.length === 3, `the storage triggers before the dump, all or none: ${present}`);
  const KIT_DIFFERENCES = STORAGE_TRIGGERS.filter(k => !(k in u)).sort();
  const keys = diffKeys(u, r);
  if (keys.some(k => !KIT_DIFFERENCES.includes(k))) console.log(JSON.stringify(Object.fromEntries(keys.filter(k => !KIT_DIFFERENCES.includes(k))
    .map(k => [k, [u[k] ?? null, r[k] ?? null].map(v => v && String(v).slice(0, 700))])), null, 1));
  assert.deepEqual(keys, KIT_DIFFERENCES, 'the dump restored through the kit: the same catalogue apart from the pinned kit differences');
  assert.ok(STORAGE_TRIGGERS.every(k => k in r), 'the storage triggers are there after the restore');
  assert.equal(sql(`select string_agg(conname, ',' order by conname) from pg_constraint where contype = 'c' and not convalidated and connamespace = 'public'::regnamespace`),
    'messages_emails_normalized,notifications_recipient_email_normalized,students_email_normalized,students_parent_email_normalized,teachers_email_normalized',
    'after the restore the only NOT VALID checks are the five e-mail checks that are NOT VALID before it (none of 149)');
  sameRows(upgradedRows, json(ROWS), 'the dump restored through the kit: rows');
} finally {
  for (const dir of [kit, scratch, empty]) rmSync(dir, { recursive: true, force: true });
}
console.log('PASS a dump of the upgraded database restored through the release kit gives the same catalogue (the storage policy included; apart from the pinned kit differences, none of 149) and rows; no check refused a row while loading');

// ── 8. A clean reset to 149 has the same catalogue ────────────────────────────
resetLocalDatabase(['--no-seed', '--version', '149'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '149');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 149 has the catalogue of the upgraded database');
console.log('PASS editable lists 148 → 149 rehearsal');
