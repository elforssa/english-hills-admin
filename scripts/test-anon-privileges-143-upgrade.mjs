// Destructive LOCAL synthetic upgrade rehearsal 142 → 143 (anonymous role privileges, owner
// approval of 2026-11-28). Production is on 142, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 142 --no-seed`:
//   1. at 142, records the catalog and proves the grants 143 removes are present;
//   2. applies the 143 file (the ledger stays at 142) and proves: no row, function body,
//      policy or trigger changed; exactly 29 tables, 2 views and 1 sequence lost their
//      anon entry and nothing else in their privileges moved; get_referral_breakdown lost
//      PUBLIC and anon only; the default privileges lost anon only;
//   3. the 142 restore refuses while 143 is applied; the 143 restore brings back exactly
//      the 142 privileges; a second run refuses;
//   4. applies 143 again on top of the restore: the same catalog as the first 143.
//   node scripts/test-anon-privileges-143-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { assertLocalStack } from './lib/local-stack.mjs';

const port = process.env.ANON_PRIVILEGES_UPGRADE_PORT || '54322';
assertLocalStack({ dbPort: port }); // this checkout's stack only, before any statement
const psql = (args, input = '', ok = true) => {
  try {
    const out = execFileSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args],
      { input, encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' }, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    if (!ok) assert.fail('expected a refusal, the statement succeeded');
    return out;
  } catch (error) {
    if (ok || error.code === 'ERR_ASSERTION') throw error;
    return String(error.stderr || error.message);
  }
};
const sql = input => psql([], input);
const fails = input => psql([], input, false);
const json = input => JSON.parse(sql(input));
const MIGRATION = 'supabase/migrations/143_anon_privileges.sql';
const RESTORE = 'scripts/rollback/143_anon_privileges_restore.sql';
assert.equal(sql('select max(version) from supabase_migrations.schema_migrations'), '142', 'run on a database at migration 142');

// Privileges as a sorted list of « grantee:privilege:grantable:grantor », so the position
// of an entry in the stored list (a re-grant appends) does not count as a difference.
const ACL = col => `coalesce((select jsonb_agg(x order by x) from (select (case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end)||':'||a.privilege_type||':'||a.is_grantable||':'||a.grantor::regrole::text x from aclexplode(${col}) a) s),'[]'::jsonb)`;
const catalog = () => json(`select jsonb_build_object(
 'functions',(select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_array(md5(p.prosrc),p.prosecdef,p.provolatile,p.proconfig,p.proowner::regrole::text)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema') and not exists (select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')),
 'functionGrants',(select jsonb_object_agg(p.oid::regprocedure::text,${ACL('p.proacl')}) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema') and p.proacl is not null and not exists (select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')),
 'relations',(select jsonb_object_agg(c.relnamespace::regnamespace::text||'.'||c.relname,jsonb_build_array(c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relowner::regrole::text)) from pg_class c where c.relkind in ('r','p','v','m','f','S') and c.relnamespace::regnamespace::text not in ('pg_catalog','information_schema','pg_toast')),
 'relationGrants',(select jsonb_object_agg(c.relnamespace::regnamespace::text||'.'||c.relname,${ACL('c.relacl')}) from pg_class c where c.relkind in ('r','p','v','m','f','S') and c.relnamespace::regnamespace::text not in ('pg_catalog','information_schema','pg_toast')),
 'columnGrants',(select coalesce(jsonb_object_agg(t.attrelid::regclass::text||'.'||t.attname,${ACL('t.attacl')}),'{}'::jsonb) from pg_attribute t where t.attacl is not null),
 'defaults',(select jsonb_object_agg(d.defaclrole::regrole::text||'.'||d.defaclnamespace::regnamespace::text||'.'||d.defaclobjtype::text,${ACL('d.defaclacl')}) from pg_default_acl d),
 'policies',(select jsonb_object_agg(schemaname||'.'||tablename||'.'||policyname,to_jsonb(p)) from pg_policies p),
 'triggers',(select jsonb_object_agg(c.relname||'.'||t.tgname,jsonb_build_array(t.tgenabled,pg_get_triggerdef(t.oid))) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal))::text`);
const diff = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).sort();
const without = (grants, ...roles) => (grants || []).filter(g => !roles.includes(g.split(':')[0]));
const PARTS = ['functions', 'functionGrants', 'relations', 'relationGrants', 'columnGrants', 'defaults', 'policies', 'triggers'];
const hashes = () => Object.fromEntries(['students', 'profiles', 'receipts', 'charges', 'app_config', 'groups'].map(t =>
  [t, sql(`select count(*)||':'||md5(coalesce(string_agg(to_jsonb(x)::text,'' order by to_jsonb(x)::text),'')) from public.${t} x`)]));

const READ_WRITE = ['activity_log', 'announcements', 'anon_rate_limits', 'app_config', 'assessments', 'attendance', 'authorized_adults', 'certificates',
  'dismissal_logs', 'enrollments', 'groups', 'learning_assessments', 'leave_requests', 'messages', 'notifications', 'portfolios', 'premium_attendance',
  'premium_group_memberships', 'premium_groups', 'premium_homework_submissions', 'premium_sessions', 'students', 'teachers'];
const READ_ONLY = ['charges', 'financial_events', 'payroll', 'pending_roles', 'profiles', 'receipts'];
const CHANGED = [...READ_WRITE, ...READ_ONLY, 'charge_balances', 'legacy_receipt_reconciliation', 'receipt_number_seq'].map(t => `public.${t}`).sort();
const anonOn = (state, name) => (state.relationGrants[name] || []).filter(g => g.startsWith('anon:')).map(g => g.split(':')[1]).sort().join(',');

// 1. At 142 (synthetic rows only).
sql(`insert into auth.users(id,email,aud,role,created_at,updated_at) values
 ('f1430000-0000-4000-8000-000000000001','upg143-director@example.invalid','authenticated','authenticated',now(),now());
 update public.profiles set role='director',full_name='Upgrade director' where id='f1430000-0000-4000-8000-000000000001';`);
const before = catalog(), rows = hashes();
assert.equal(READ_WRITE.length + READ_ONLY.length, 29, '29 tables');
for (const t of READ_WRITE) assert.equal(anonOn(before, `public.${t}`), 'INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE', `at 142: ${t}`);
for (const t of READ_ONLY) assert.equal(anonOn(before, `public.${t}`), 'MAINTAIN,REFERENCES,SELECT,TRIGGER', `at 142: ${t}`);
assert.equal(anonOn(before, 'public.charge_balances'), 'INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE', 'at 142: charge_balances');
assert.equal(anonOn(before, 'public.legacy_receipt_reconciliation'), 'INSERT,MAINTAIN,REFERENCES,TRIGGER,UPDATE', 'at 142: legacy_receipt_reconciliation');
assert.equal(anonOn(before, 'public.receipt_number_seq'), 'SELECT,UPDATE,USAGE', 'at 142: receipt_number_seq');
assert.deepEqual(Object.keys(before.relationGrants).filter(k => k.startsWith('public.') && anonOn(before, k)).sort(), CHANGED, 'at 142: exactly these 32 relations grant to anon');
assert.equal(sql(`select has_function_privilege('anon','public.get_referral_breakdown()','execute')||'|'||has_function_privilege('public','public.get_referral_breakdown()','execute')||'|'||has_function_privilege('anon','public.get_my_role()','execute')`),
  'true|true|false', 'at 142: get_referral_breakdown open to anon and PUBLIC; get_my_role closed');
console.log('PASS 142: 29 tables, 2 views and 1 sequence grant to anon; get_referral_breakdown is open');

// 2. Apply 143 (the file only; the ledger stays).
psql(['-1', '-f', MIGRATION]);
assert.equal(sql('select max(version) from supabase_migrations.schema_migrations'), '142', 'the file only, the ledger stays');
assert.deepEqual(hashes(), rows, '143 writes no row');
const after = catalog();
for (const part of ['functions', 'relations', 'columnGrants', 'policies', 'triggers']) assert.deepEqual(diff(before[part], after[part]), [], `${part}: unchanged`);
assert.deepEqual(diff(before.relationGrants, after.relationGrants), CHANGED, 'only the 29 tables, 2 views and 1 sequence change privileges');
for (const name of CHANGED) {
  assert.equal(anonOn(after, name), '', `${name}: nothing for anon`);
  assert.deepEqual(after.relationGrants[name], without(before.relationGrants[name], 'anon'), `${name}: every other role's privileges are untouched`);
}
assert.deepEqual(diff(before.functionGrants, after.functionGrants), ['get_referral_breakdown()'], 'one function grant changes');
assert.deepEqual(after.functionGrants['get_referral_breakdown()'], without(before.functionGrants['get_referral_breakdown()'], 'anon', 'PUBLIC'), 'get_referral_breakdown: PUBLIC and anon only');
assert.deepEqual(diff(before.defaults, after.defaults), ['postgres.public.S', 'postgres.public.r'], 'the table and sequence defaults of postgres in public');
for (const key of ['postgres.public.S', 'postgres.public.r']) assert.deepEqual(after.defaults[key], without(before.defaults[key], 'anon'), `${key}: anon only`);
const asDirector = body => sql(`begin; select set_config('request.jwt.claim.sub','f1430000-0000-4000-8000-000000000001',true); set local role authenticated; ${body}; commit;`).split('\n').at(-1);
assert.equal(asDirector(`select json_typeof(public.get_referral_breakdown())`), 'array', 'the director still reads the referral breakdown');
assert.equal(asDirector(`select count(*) from public.profiles where id='f1430000-0000-4000-8000-000000000001'`), '1', 'the director still reads profiles');
assert.match(fails(`begin; set local role anon; select count(*) from public.students; commit;`), /permission denied for table students/, 'anon is refused on the table');
assert.match(fails(`begin; set local role anon; select public.get_referral_breakdown(); commit;`), /permission denied for function get_referral_breakdown/, 'anon is refused on the function');
assert.equal(sql(`begin; create table public.upg143_probe(id int); create sequence public.upg143_probe_seq;
 select has_table_privilege('anon','public.upg143_probe','select, insert, update, delete, truncate, references, trigger, maintain')
  ||'|'||has_sequence_privilege('anon','public.upg143_probe_seq','usage, select, update')||'|'||has_table_privilege('authenticated','public.upg143_probe','select'); rollback;`),
  'false|false|true', 'a new table or sequence grants nothing to anon; authenticated keeps its default');
console.log('PASS 142 → 143: no row, body, policy or trigger changed; anon removed from 32 relations, one function and the defaults; other roles untouched');

// 3. Restore order, then the restore.
assert.match(fails(readFileSync('scripts/rollback/142_rwr_follow_ups_restore.sql', 'utf8')), /migration 143 is applied; run scripts\/rollback\/143_anon_privileges_restore\.sql first/, '142 restore refuses while 143 is applied');
sql(readFileSync(RESTORE, 'utf8'));
const restored = catalog();
for (const part of PARTS) assert.deepEqual(diff(before[part], restored[part]), [], `${part}: back to 142`);
assert.deepEqual(hashes(), rows, 'the restore writes no row');
assert.match(fails(readFileSync(RESTORE, 'utf8')), /migration 143 is not applied/, 'a second restore refuses');
console.log('PASS restore 143: the 142 privileges exactly; second run refused; 142 restore refused while 143 was applied');

// 4. Re-apply after the restore.
psql(['-1', '-f', MIGRATION]);
const reapplied = catalog();
for (const part of PARTS) assert.deepEqual(diff(after[part], reapplied[part]), [], `${part}: the re-applied 143 equals the first one`);
console.log('PASS re-apply 143 after its restore: same catalog as the first 143');
