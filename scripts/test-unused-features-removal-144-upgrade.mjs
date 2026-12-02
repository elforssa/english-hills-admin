// Destructive LOCAL synthetic upgrade rehearsal 143 → 144 (plan unused-features-removal.md
// UFR-r1, Release B). Production is on 143, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 143 --no-seed`:
//   1. seeds, through the real commands where they exist, a workshop (group, membership,
//      session, attendance, a homework file with its registry row, binding and teacher
//      notification), payroll, leave and learning-style rows, and finance rows: a payment
//      whose payload still carries plan_type (Q7), a second instalment voided, a legacy
//      Premium charge and receipt, and a « Réserver sans paiement » reservation; opens a
//      persistent session that runs the reservation command before 144;
//   2. proves 144 refuses while a workshop student remains; runs data step S1 with its
//      documented export (refusals, run, second run, restore, second restore refused, run);
//   3. proves 144 refuses on a homework object in Storage, undeclared rows, a wrong count,
//      an unknown set, a missing checksum and malformed JSON, changing nothing each time;
//   4. applies 144 with `supabase migration up --local` and the export declaration;
//   5. after 144: objects gone, the permanent suite (catalogue scan included), finance
//      digests and row versions unchanged, replays, new payments, the storage write and
//      read matrix, teacher visibility, the reservation command from a new session and
//      from the session opened before 144; a second apply refuses;
//   6. a clean reset to 144 gives the same catalogue as the upgraded database.
//   node scripts/test-unused-features-removal-144-upgrade.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.UFR_UPGRADE_PORT || '54322';
assertLocalStack({ dbPort: port }); // this checkout's stack only, before any statement
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
// ok: stdout of a call that must succeed (notices too, with notices: true); otherwise the
// error text of a call that must fail.
const psql = (input, { ok = true, cwd, notices = false } = {}) => {
  const r = spawnSync('psql', base, { input, cwd, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stderr}`);
  if (!ok) return String(r.stderr);
  return notices ? `${r.stdout}\n${r.stderr}`.trim() : r.stdout.trim();
};
const sql = input => psql(input);
const fails = (input, opts = {}) => psql(input, { ...opts, ok: false });
const json = input => JSON.parse(sql(input));
const ROOT = resolve('.');
const MIGRATION = join(ROOT, 'supabase/migrations/144_unused_features_removal.sql');
const TO_STANDARD = join(ROOT, 'supabase/manual/ufr_premium_students_to_standard.sql');
const RESTORE = join(ROOT, 'supabase/manual/ufr_premium_students_restore.sql');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
assert.equal(ledger(), '143', 'run on a database at migration 143');

const id = i => `f1440000-0000-4000-8000-${i.toString(16).padStart(12, '0')}`;
// Session helpers (pg_temp, so every psql call and the persistent session define their own).
const PRELUDE = `
create function pg_temp.act(i integer) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', ('f1440000-0000-4000-8000-' || lpad(to_hex(i), 12, '0')), true);
  perform set_config('request.jwt.claims', json_build_object('sub', ('f1440000-0000-4000-8000-' || lpad(to_hex(i), 12, '0')), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.owner() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.tok(l uuid, n text, b date) returns text language sql security definer as $$ select crm_security.candidate_token(l, n, b) $$;
create function pg_temp.ver(l uuid) returns bigint language sql security definer as $$ select version from public.crm_leads where id = l $$;
create function pg_temp.lead(n integer) returns uuid language plpgsql as $$ declare l uuid; begin
  perform pg_temp.act(3);
  l := (public.crm_create_prospect(gen_random_uuid(), jsonb_build_object('display_name', 'UFR144 contact ' || n,
    'learner_name', 'UFR144 child ' || n, 'phone', '06' || lpad((73144000 + n)::text, 8, '0'), 'source_label', 'Phone'))->'lead'->>'id')::uuid;
  perform public.crm_log_exchange(gen_random_uuid(), jsonb_build_object('lead_id', l, 'expected_version', pg_temp.ver(l),
    'channel', 'phone', 'result', 'spoke', 'note', 'x', 'next', jsonb_build_object('enrol', jsonb_build_object('due_at', now() + interval '1 day'))));
  perform pg_temp.owner();
  return l;
end $$;
create function pg_temp.reserve_body(l uuid, n integer) returns jsonb language sql as $$
  select jsonb_build_object('lead_id', l, 'expected_version', pg_temp.ver(l), 'student_choice', 'new',
    'learner_name', 'UFR144 child ' || n, 'birth_date', '2014-05-10', 'session_type', 'Yearly', 'school_year', '2026/2027',
    'level', 'Child 2', 'candidate_review', pg_temp.tok(l, 'UFR144 child ' || n, '2014-05-10'), 'confirm_new', true,
    'gross_amount', 3000, 'discount_amount', 0, 'due_date', public.business_date() + 7) $$;
-- One reservation as reception for a new lead n: returns the command's answer.
create function pg_temp.reserve(n integer, request_key uuid) returns jsonb language plpgsql as $$ declare l uuid; b jsonb; r jsonb; begin
  l := pg_temp.lead(n);
  b := pg_temp.reserve_body(l, n);
  perform pg_temp.act(3);
  r := public.crm_reserve_without_payment(request_key, b);
  perform pg_temp.owner();
  insert into ufr144_rehearsal.fx values ('body_' || n, b) on conflict (k) do update set v = excluded.v;
  return r;
end $$;
`;
// premium_sessions accepts Saturdays and Sundays only (premium_sessions_weekend_check, 051),
// so the workshop session is booked on the Saturday 7 to 13 days after the base date,
// whatever weekday the lane runs on. The base is current_date; UFR_UPGRADE_BASE_DATE
// (YYYY-MM-DD, local weekday proofs only) replaces it.
const BASE_DATE = (process.env.UFR_UPGRADE_BASE_DATE || '').trim();
if (BASE_DATE && !/^\d{4}-\d{2}-\d{2}$/.test(BASE_DATE)) throw new Error(`UFR_UPGRADE_BASE_DATE must be YYYY-MM-DD, got ${BASE_DATE}`);
const BASE = BASE_DATE ? `date '${BASE_DATE}'` : 'current_date';
const saturdayAfter = d => `(${d} + ((6 - extract(isodow from ${d})::integer + 7) % 7) + 7)`;
assert.equal(sql(`select bool_and(extract(isodow from ${saturdayAfter('d')}) = 6 and ${saturdayAfter('d')} - d between 7 and 13)
  from generate_series(${BASE}, ${BASE} + 6, interval '1 day') g(t), lateral (select t::date) x(d)`), 't',
  'every weekday of the base week maps to a Saturday 7 to 13 days later');
const SESSION_DATE = sql(`select ${saturdayAfter(BASE)}`);
console.log(`Base date ${sql(`select ${BASE} || ' (isodow ' || extract(isodow from ${BASE}) || ')'`)}, workshop session ${SESSION_DATE}`);
const put = (k, v) => `insert into ufr144_rehearsal.fx values ('${k}', ${v}) on conflict (k) do update set v = excluded.v;`;
const get = k => json(`select v from ufr144_rehearsal.fx where k = '${k}'`);

// ── 1. Fixture (committed) ───────────────────────────────────────────────────
sql(`create schema ufr144_rehearsal; create table ufr144_rehearsal.fx(k text primary key, v jsonb not null);
  grant usage on schema ufr144_rehearsal to authenticated; grant all on ufr144_rehearsal.fx to authenticated;`);
sql(`${PRELUDE}
begin;
-- The receipt e-mail trigger calls an Edge Function; not part of this rehearsal.
alter table public.receipts disable trigger on_receipt_created;
insert into auth.users(id, email, aud, role, email_confirmed_at, created_at, updated_at)
select ('f1440000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid, 'ufr144u-' || i || '@example.test', 'authenticated', 'authenticated', now(), now(), now()
from generate_series(1, 6) i;
update public.profiles p set role = r.role
from (values (1, 'director'), (2, 'admin'), (3, 'receptionist'), (4, 'teacher'), (5, 'parent'), (6, 'student')) r(i, role)
where p.id = ('f1440000-0000-4000-8000-' || lpad(to_hex(r.i), 12, '0'))::uuid;
insert into public.teachers(id, full_name, email) values ('${id(0x100)}', 'UFR144 Teacher', 'ufr144u-4@example.test');
update public.profiles set linked_teacher_id = '${id(0x100)}' where id = '${id(4)}';
insert into public.students(id, full_name, status, session_type, plan_type, premium_start_date, premium_end_date) values
  ('${id(0x200)}', 'UFR144 Workshop', 'Enrolled', 'Yearly', 'Premium', current_date - 30, current_date + 300);
insert into public.students(id, full_name, status, session_type) values ('${id(0x201)}', 'UFR144 Standard', 'Enrolled', 'Yearly');
insert into public.family_links(student_id, relation, profile_id, invite_email, status, activated_at) values
  ('${id(0x200)}', 'parent', '${id(5)}', 'ufr144u-5@example.test', 'active', now()),
  ('${id(0x201)}', 'self', '${id(6)}', 'ufr144u-6@example.test', 'active', now());
set local session_replication_role = replica;
insert into public.groups(id, name, session_type, niveau, annee, teacher_id) values
  ('${id(0x300)}', 'UFR144 group', 'Yearly', 'Child 1', '2026-2027', '${id(0x100)}');
insert into public.enrollments(id, student_id, group_id, status, session_type, level, school_year) values
  ('${id(0x301)}', '${id(0x201)}', '${id(0x300)}', 'Validated', 'Yearly', 'Child 1', '2026/2027');
set local session_replication_role = origin;
-- The workshop, through the reception commands.
select pg_temp.act(3);
select public.create_receptionist_premium_group('${id(0x500)}', 'UFR144 atelier', '${id(0x100)}', 6::smallint, '10:00');
select public.save_receptionist_premium_membership('${id(0x501)}', null, '${id(0x500)}', '${id(0x200)}', current_date);
select public.save_receptionist_premium_session('${id(0x502)}', null, jsonb_build_object('premium_group_id', '${id(0x500)}', 'scheduled_date', date '${SESSION_DATE}'));
select public.save_receptionist_premium_attendance('${id(0x502)}', '${id(0x200)}', 'Present');
-- A homework file: reserved by the director, uploaded, then bound by the submission.
select pg_temp.act(1);
${put('homework', `public.reserve_premium_homework_asset('${id(0x200)}', '${id(0x502)}')`)}
select pg_temp.owner();
update public.storage_assets set state = 'uploaded' where id = ((select v->>'id' from ufr144_rehearsal.fx where k = 'homework'))::uuid;
select pg_temp.act(1);
insert into public.premium_homework_submissions(premium_session_id, student_id, title, file_url)
values ('${id(0x502)}', '${id(0x200)}', 'UFR144 préparation', 'asset:' || (select v->>'id' from ufr144_rehearsal.fx where k = 'homework'));
select pg_temp.owner();
-- Payroll, leave and learning-style rows (their screens are gone since Release A).
insert into public.payroll(teacher_id, teacher_name, mois, annee, contract_type, salaire_brut, salaire_net, statut)
values ('${id(0x100)}', 'UFR144 Teacher', 'Janvier', '2026', 'Employé', 8000, 7000, 'Validé');
insert into public.leave_requests(teacher_id, teacher_name, date_debut, date_fin, type_conge)
values ('${id(0x100)}', 'UFR144 Teacher', current_date, current_date + 1, 'Maladie');
insert into public.learning_assessments(student_id, student_name, date_assessment, kolb_style)
values ('${id(0x201)}', 'UFR144 Standard', current_date, 'Diverging');
-- Finance through the payment command; the Q7 payload still sends plan_type.
${put('q7_payload', `jsonb_build_object('student_id', '${id(0x201)}', 'session_type', 'Yearly', 'school_year', '2026/2027', 'plan_type', 'Premium',
  'gross_amount', 3000, 'payment_amount', 1000, 'payment_date', public.business_date(), 'payment_method', 'Espèces', 'idempotency_key', '${id(0x600)}')`)}
select pg_temp.act(1);
${put('q7', `public.create_charge_payment((select v from ufr144_rehearsal.fx where k = 'q7_payload'))`)}
${put('second', `public.create_charge_payment(jsonb_build_object('student_id', '${id(0x201)}', 'charge_id', (select v->>'charge_id' from ufr144_rehearsal.fx where k = 'q7'),
  'payment_amount', 200, 'payment_date', public.business_date(), 'payment_method', 'Espèces', 'idempotency_key', '${id(0x601)}'))`)}
select public.void_financial_receipt(((select v->>'receipt_id' from ufr144_rehearsal.fx where k = 'second'))::uuid, 'Erreur de test UFR144', '${id(0x602)}');
-- Reception's 24/7 follow-up policy, then one reservation without payment.
select crm_create_followup_policy(gen_random_uuid(), '{"weekly_hours":{"1":[["00:00","23:59"]],"2":[["00:00","23:59"]],"3":[["00:00","23:59"]],"4":[["00:00","23:59"]],"5":[["00:00","23:59"]],"6":[["00:00","23:59"]],"7":[["00:00","23:59"]]}}');
select pg_temp.owner();
${put('reserve1', `pg_temp.reserve(1, '${id(0x620)}')`)}
-- A legacy Premium charge and its receipt, as imported (direct rows, no trigger).
set local session_replication_role = replica;
insert into public.charges(id, student_id, session_type, service_description, plan_type, gross_amount, discount_amount, legacy, created_by, school_year)
values ('${id(0x610)}', '${id(0x200)}', 'Yearly', 'Formation annuelle Premium', 'Premium', 6000, 0, true, '${id(1)}', '2025/2026');
insert into public.receipts(id, student_id, charge_id, receipt_number, date, nom_prenom, montant_total, montant_paye, mode_paiement, legacy, plan_type)
values ('${id(0x611)}', '${id(0x200)}', '${id(0x610)}', 'UFR144-L1', current_date - 200, 'UFR144 Workshop', 6000, 6000, 'Espèces', true, 'Premium');
set local session_replication_role = origin;
alter table public.receipts enable trigger on_receipt_created;
commit;`);
const homework = get('homework');
const COUNTS = `select jsonb_build_object(
    'premium_groups', (select count(*) from public.premium_groups),
    'premium_group_memberships', (select count(*) from public.premium_group_memberships),
    'premium_sessions', (select count(*) from public.premium_sessions),
    'premium_attendance', (select count(*) from public.premium_attendance),
    'premium_homework_submissions', (select count(*) from public.premium_homework_submissions),
    'payroll', (select count(*) from public.payroll),
    'leave_requests', (select count(*) from public.leave_requests),
    'learning_assessments', (select count(*) from public.learning_assessments),
    'premium_homework_assets', (select count(*) from public.storage_assets where purpose = 'premium_homework'),
    'premium_homework_bindings', (select count(*) from public.storage_asset_bindings where premium_submission_id is not null),
    'premium_homework_notifications', (select count(*) from public.notifications where type = 'premium_homework'))`;
assert.deepEqual(json(COUNTS), { premium_groups: 1, premium_group_memberships: 1, premium_sessions: 1, premium_attendance: 1,
  premium_homework_submissions: 1, payroll: 1, leave_requests: 1, learning_assessments: 1, premium_homework_assets: 1,
  premium_homework_bindings: 1, premium_homework_notifications: 1 }, 'one row in every removed set');
assert.equal(sql(`select (r->'charge'->>'balance')::numeric from (select v r from ufr144_rehearsal.fx where k = 'reserve1') x`), '3000.00');
console.log('PASS fixture at 143: workshop, homework file, binding and notification, payroll, leave, learning, finance and a reservation');

// A session opened now, before 144, that has already run the reservation command (its
// PL/pgSQL is compiled in this backend with the 143 row types).
const persistent = (() => {
  const child = spawn('psql', base, { env, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '', n = 0;
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { err += d; });
  const run = input => new Promise((done, fail) => {
    const tag = `__ufr144_${++n}__`, from = out.length, started = Date.now();
    child.stdin.write(`${input}\n\\echo ${tag}\n`);
    const timer = setInterval(() => {
      const at = out.indexOf(tag, from);
      if (at >= 0) { clearInterval(timer); done(out.slice(from, at).trim()); }
      else if (child.exitCode !== null || Date.now() - started > 120000) { clearInterval(timer); fail(new Error(`persistent session: ${err}`)); }
    }, 50);
  });
  return { run, close: () => child.stdin.end() };
})();
await persistent.run(PRELUDE);
const persistentPid = await persistent.run('select pg_backend_pid();');
const early = JSON.parse(await persistent.run(`select pg_temp.reserve(2, '${id(0x621)}')::text;`));
assert.equal(early.charge.balance, 3000, 'the persistent session reserves before 144');

// Helpers for the before/after proofs.
const tableHashes = () => json(`select jsonb_object_agg(t, h) from (select c.oid::regclass::text t,
  (xpath('/row/c/text()', query_to_xml(format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) as c from %s x', ',', '', c.oid::regclass), false, true, '')))[1]::text h
  from pg_class c where c.relkind = 'r' and (c.relnamespace = 'public'::regnamespace or c.oid = 'storage.objects'::regclass)) s`);
const STRUCT = `select jsonb_build_object(
  'functions', (select jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(md5(p.prosrc), p.prosecdef, p.provolatile, p.proconfig, p.proowner::regrole::text,
     (select jsonb_agg(a::text order by a::text) from unnest(p.proacl) a))) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'public' or n.nspname like '%\\_security') and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')),
  'relations', (select jsonb_object_agg(c.oid::regclass::text, jsonb_build_array(c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relowner::regrole::text, c.reloptions,
     (select jsonb_agg(a::text order by a::text) from unnest(c.relacl) a), case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end))
     from pg_class c join pg_namespace n on n.oid = c.relnamespace where (n.nspname = 'public' or n.nspname like '%\\_security') and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')),
  'columns', (select jsonb_object_agg(c.oid::regclass::text || '.' || a.attname, jsonb_build_array(format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
     pg_get_expr(d.adbin, d.adrelid), (select jsonb_agg(x::text order by x::text) from unnest(a.attacl) x)))
     from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where (n.nspname = 'public' or n.nspname like '%\\_security') and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped),
  'constraints', (select jsonb_object_agg(k.conrelid::regclass::text || '.' || k.conname, pg_get_constraintdef(k.oid)) from pg_constraint k join pg_namespace n on n.oid = k.connamespace
     where (n.nspname = 'public' or n.nspname like '%\\_security') and k.conrelid <> 0),
  'indexes', (select jsonb_object_agg(i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid)) from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' or n.nspname like '%\\_security'),
  'triggers', (select jsonb_object_agg(t.tgrelid::regclass::text || '.' || t.tgname, jsonb_build_array(t.tgenabled, pg_get_triggerdef(t.oid))) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and (n.nspname in ('public', 'storage') or n.nspname like '%\\_security')),
  'policies', (select jsonb_object_agg(schemaname || '.' || tablename || '.' || policyname, to_jsonb(p) - 'schemaname' - 'tablename' - 'policyname') from pg_policies p
     where schemaname in ('public', 'storage')),
  'defaults', (select coalesce(jsonb_object_agg(d.defaclrole::regrole::text || '.' || d.defaclnamespace::regnamespace::text || '.' || d.defaclobjtype::text,
     (select jsonb_agg(a::text order by a::text) from unnest(d.defaclacl) a)), '{}') from pg_default_acl d))::text`;
const diffKeys = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).sort();
const PARTS = ['functions', 'relations', 'columns', 'constraints', 'indexes', 'triggers', 'policies', 'defaults'];
const sameCatalog = (a, b, label) => { for (const part of PARTS) assert.deepEqual(diffKeys(a[part], b[part]), [], `${label}: ${part}`); };
// The migration's own digest, computed outside it (plan « Before/after proof »).
const FINANCE = `select jsonb_build_object(
  'charges', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg((to_jsonb(c) - 'plan_type')::text, E'\\n' order by c.id), ''), 'UTF8')), 'hex') from public.charges c),
  'receipts', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg((to_jsonb(r) - 'plan_type')::text, E'\\n' order by r.id), ''), 'UTF8')), 'hex') from public.receipts r),
  'balances', (select count(*)||':'||encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(b.id, b.net_amount, b.paid_amount, b.balance, b.settlement_status)::text, E'\\n' order by b.id), ''), 'UTF8')), 'hex')
    ||':'||coalesce(sum(b.net_amount), 0)||':'||coalesce(sum(b.paid_amount), 0)||':'||coalesce(sum(b.balance), 0) from public.charge_balances b),
  'counters', (select coalesce(jsonb_agg(to_jsonb(n) order by n.series), '[]') from public.receipt_number_counters n),
  'sequence', (select jsonb_build_array(s.last_value, s.is_called) from public.receipt_number_seq s),
  'charge_versions', (select encode(sha256(convert_to(coalesce(string_agg(c.id||':'||c.xmin||':'||c.ctid, E'\\n' order by c.id), ''), 'UTF8')), 'hex') from public.charges c),
  'receipt_versions', (select encode(sha256(convert_to(coalesce(string_agg(r.id||':'||r.xmin||':'||r.ctid, E'\\n' order by r.id), ''), 'UTF8')), 'hex') from public.receipts r),
  'financial_requests', (select count(*) from public.financial_requests),
  'view', (select jsonb_build_array(c.relowner::regrole::text, c.reloptions, (select jsonb_agg(a::text order by a::text) from unnest(c.relacl) a))
           from pg_class c where c.oid = 'public.charge_balances'::regclass))::text`;
const apply = (settings = {}) => fails(`${Object.entries(settings).map(([k, v]) => `set ${k} = '${v}';`).join('\n')}\n\\i ${MIGRATION}\n`);
const unchanged = (rows, catalog, label) => {
  assert.equal(ledger(), '143', `${label}: the ledger stays at 143`);
  assert.deepEqual(diffKeys(rows, tableHashes()), [], `${label}: no row changed`);
  sameCatalog(catalog, json(STRUCT), label);
};

// ── 2. The workshop student guard, then data step S1 ─────────────────────────
let rows = tableHashes(), at143 = json(STRUCT);
assert.match(apply(), /a student is still on the workshop formule or has workshop dates/, '144 refuses while a workshop student remains');
unchanged(rows, at143, 'student guard');

const work = mkdtempSync(join(tmpdir(), 'ufr144-'));
const exportFile = join(work, 'ufr_premium_students_export.csv');
const copyLine = readFileSync(TO_STANDARD, 'utf8').split('\n').find(l => l.startsWith('--   \\copy ('));
assert(copyLine, 'the S1 file documents its export command');
const exportNow = () => { psql(`${copyLine.slice(5)}\n`, { cwd: work }); return createHash('sha256').update(readFileSync(exportFile)).digest('hex'); };
const s1 = (declare, file) => psql(`${Object.entries(declare).map(([k, v]) => `set ${k} = '${v}';`).join('\n')}\n${file ? `\\set export_file '${exportFile}'\n` : ''}\\i ${file || TO_STANDARD}\n`, { cwd: work, notices: true });
const s1Fails = (declare, file) => fails(`${Object.entries(declare).map(([k, v]) => `set ${k} = '${v}';`).join('\n')}\n${file ? `\\set export_file '${exportFile}'\n` : ''}\\i ${file || TO_STANDARD}\n`, { cwd: work });
const learner = () => json(`select to_jsonb(s) - 'updated_at' from public.students s where id = '${id(0x200)}'`);
const membership = () => json(`select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]') from public.premium_group_memberships m where student_id = '${id(0x200)}'`);
const learnerBefore = learner(), membershipBefore = membership();
let sha = exportNow();
assert.equal(readFileSync(exportFile, 'utf8').trim().split('\n').length, 3, 'export: header, one student, one membership');
rows = tableHashes();
assert.match(s1Fails({}), /ufr\.export_rows is missing/, 'S1 refuses without a declaration');
assert.match(s1Fails({ 'ufr.export_rows': '2', 'ufr.export_sha256': sha }), /the export declares 2 students, the target is 1/, 'S1 refuses a wrong count');
assert.match(s1Fails({ 'ufr.export_rows': '1', 'ufr.export_sha256': 'not-a-checksum' }), /ufr\.export_sha256 is missing or not 64 hex/, 'S1 refuses a malformed checksum');
assert.deepEqual(diffKeys(rows, tableHashes()), [], 'S1 refusals changed nothing');
assert.match(s1({ 'ufr.export_rows': '1', 'ufr.export_sha256': sha }), /S1: 1 students changed to Standard/);
assert.deepEqual(json(`select jsonb_build_array(plan_type, premium_start_date, premium_end_date) from public.students where id = '${id(0x200)}'`), ['Standard', null, null]);
assert.equal(sql(`select count(*) from public.premium_group_memberships where active and student_id = '${id(0x200)}'`), '0', 'S1 ended the membership');
assert.match(s1({}), /S1: 0 students targeted, 0 rows changed/, 'a second S1 run changes nothing');
assert.match(s1({ 'ufr.export_rows': '1', 'ufr.export_sha256': sha }, RESTORE), /S1 restore: 1 students and 1 memberships restored/);
assert.deepEqual(learner(), learnerBefore, 'the restore brings the learner back (updated_at aside)');
assert.deepEqual(membership(), membershipBefore, 'the restore brings the membership row back exactly');
assert.match(s1Fails({ 'ufr.export_rows': '1', 'ufr.export_sha256': sha }, RESTORE), /not in the state S1 left/, 'a second restore refuses');
sha = exportNow();
assert.match(s1({ 'ufr.export_rows': '1', 'ufr.export_sha256': sha }), /S1: 1 students changed to Standard/);
console.log('PASS S1: refusals, export, run, second run, restore, second restore refused, run again; 144 refused while a workshop student remained');

// ── 3. The other guards of 144 ───────────────────────────────────────────────
rows = tableHashes(); at143 = json(STRUCT);
sql(`insert into storage.objects(bucket_id, name, owner) values ('${homework.bucket}', '${homework.path}', '${id(1)}')`);
assert.match(apply(), /a homework file is still in Storage/, '144 refuses while a homework object is in Storage');
sql(`begin; set local storage.allow_delete_query = 'true'; delete from storage.objects where bucket_id = '${homework.bucket}' and name = '${homework.path}'; commit;`);
const counts = json(COUNTS);
const SHA = createHash('sha256').update('synthetic UFR144 export').digest('hex');
assert.match(apply(), /holds 1 rows and no export is declared/, '144 refuses undeclared rows');
assert.match(apply({ 'ufr.exported_rows': JSON.stringify({ ...counts, payroll: 2 }), 'ufr.export_sha256': SHA }), /payroll holds 1 rows, ufr\.exported_rows declares 2/, 'wrong count');
assert.match(apply({ 'ufr.exported_rows': JSON.stringify({ ...counts, invoices: 0 }), 'ufr.export_sha256': SHA }), /names an unknown set: invoices/, 'unknown set');
assert.match(apply({ 'ufr.exported_rows': JSON.stringify(counts) }), /an export is declared without its SHA-256/, 'missing checksum');
assert.match(apply({ 'ufr.exported_rows': '{not json', 'ufr.export_sha256': SHA }), /ufr\.exported_rows is not a JSON object/, 'malformed declaration');
unchanged(rows, at143, 'guards');
console.log('PASS 144 refuses a homework object in Storage, undeclared rows, a wrong count, an unknown set, a missing checksum and malformed JSON; nothing changed');

// ── 4. Before-state, then supabase migration up ──────────────────────────────
const financeBefore = json(FINANCE);
const ACTORS = [1, 2, 3, 4, 5, 6];
const WRITE_CASES = [['student_photo', 0x200], ['student_photo', 0x201], ['teacher_photo', null], ['portfolio', 0x200], ['portfolio', 0x201],
  ['enrollment_document', 0x201, 0x301], ['premium_homework', 0x200], ['premium_homework', 0x201]];
const writeMatrix = () => json(`select jsonb_object_agg(k, v) from (values ${ACTORS.flatMap(a => WRITE_CASES.map(([p, s, e]) =>
  `('${a}:${p}:${s ?? '-'}:${e ?? '-'}', storage_security.can_write('${id(a)}', '${p}', ${s ? `'${id(s)}'` : 'null'}, null, ${e ? `'${id(e)}'` : 'null'}))`)).join(',')}) x(k, v)`);
sql(`${PRELUDE} begin; select pg_temp.act(3); ${put('photo', `public.reserve_storage_asset('student_photo', '${id(0x201)}')`)} commit;`);
const photo = get('photo');
// What resolve_storage_asset answers each account: its result or its error.
const readOne = (a, asset) => {
  try { return sql(`${PRELUDE} begin; select pg_temp.act(${a}); select coalesce(public.resolve_storage_asset('${asset}')::text, 'null'); rollback;`).split('\n').at(-1); }
  catch (error) { return `ERROR ${/ERROR:\s+(.*)/.exec(String(error.message))?.[1]}`; }
};
const reads = () => Object.fromEntries(ACTORS.flatMap(a => [['photo', photo.id], ['homework', homework.id], ['missing', id(0x999)]].map(([name, asset]) => [`${a}:${name}`, readOne(a, asset)])));
const visibilityOf = () => JSON.parse(sql(`${PRELUDE} begin; select pg_temp.act(4); select jsonb_build_object('workshop', public.teacher_can_see_student('${id(0x200)}'),
  'group', public.teacher_can_see_student('${id(0x201)}'))::text; rollback;`).split('\n').at(-1));
const writesBefore = writeMatrix(), readsBefore = reads(), visibleBefore = visibilityOf();
assert.deepEqual(visibleBefore, { workshop: true, group: true }, 'at 143 the workshop teacher still sees the workshop learner');
const rowsBefore = tableHashes();

// The CLI opens its own connection, so the declaration is a database default for the run.
// A custom parameter at database level needs the local superuser (supabase_admin); the
// release wrapper sets it in its own session instead.
const asAdmin = input => execFileSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', env, stdio: ['pipe', 'pipe', 'pipe'] });
asAdmin(`alter database postgres set ufr.exported_rows = '${JSON.stringify(counts)}'; alter database postgres set ufr.export_sha256 = '${SHA}';`);
// Later migrations (145 onward) exist in the repository; this rehearsal applies 144 alone. The
// CLI has no target version for `migration up`, so it runs from a temporary copy of this
// checkout's supabase folder (same config.toml, hence the same local stack) holding the
// migrations up to 144 only (owner decision of 2026-11-30 on PR #246).
const upTo144 = mkdtempSync(join(tmpdir(), 'ufr144-up-'));
mkdirSync(join(upTo144, 'supabase/migrations'), { recursive: true });
cpSync(join(ROOT, 'supabase/config.toml'), join(upTo144, 'supabase/config.toml'));
cpSync(join(ROOT, 'supabase/templates'), join(upTo144, 'supabase/templates'), { recursive: true });
for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(name => /^\d+_.*\.sql$/.test(name) && Number(name.split('_')[0]) <= 144))
  cpSync(join(ROOT, 'supabase/migrations', file), join(upTo144, 'supabase/migrations', file));
try {
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', upTo144], { cwd: upTo144, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally {
  rmSync(upTo144, { recursive: true, force: true });
  asAdmin('alter database postgres reset ufr.exported_rows; alter database postgres reset ufr.export_sha256;');
}
assert.equal(sql("select coalesce(current_setting('ufr.exported_rows', true), '')"), '', 'the database default is removed after the run');
assert.equal(ledger(), '144', 'supabase migration up recorded 144');
console.log('PASS supabase migration up applied 144 with the export declaration');

// ── 5. After 144 ─────────────────────────────────────────────────────────────
assert.match(sql('\\i ' + join(ROOT, 'scripts/test-unused-features-removal.sql')), /PASS unused features removal \(144\)/, 'permanent suite (catalogue scan included)');
assert.deepEqual(json(FINANCE), financeBefore, 'finance digests, counters, sequence, row versions, requests and the view posture are unchanged');
const rowsAfter = tableHashes();
// regclass prints public tables unqualified (public is on the search_path).
const REMOVED = ['premium_groups', 'premium_group_memberships', 'premium_sessions', 'premium_attendance',
  'premium_homework_submissions', 'payroll', 'leave_requests', 'learning_assessments'];
// Tables whose rows lose a column or a removed row; every other table, the activity log and
// storage.objects included, is byte-identical.
const EXPECTED = ['charges', 'notifications', 'receipts', 'storage_asset_bindings', 'storage_assets', 'students'];
assert.deepEqual(diffKeys(rowsBefore, rowsAfter), [...REMOVED, ...EXPECTED].sort(), 'only the removed tables and the six edited tables changed');
assert.deepEqual(json(`select jsonb_build_array(
  (select count(*) from public.storage_assets where id = '${homework.id}'), (select count(*) from public.notifications where subject like '%atelier Premium%'),
  (select count(*) from public.storage_assets where id = '${photo.id}'))`), [0, 0, 1], 'the homework registry row and notification are gone; the kept asset stays');
assert.equal(sql(`select count(*) from public.students where id in ('${id(0x200)}', '${id(0x201)}')`), '2', 'no learner removed');

const writesAfter = writeMatrix();
for (const [k, v] of Object.entries(writesBefore)) {
  if (k.includes(':premium_homework:')) assert.equal(writesAfter[k], false, `${k} is refused after 144`);
  else assert.equal(writesAfter[k], v, `${k} unchanged`);
}
assert(Object.entries(writesBefore).some(([k, v]) => k.includes(':premium_homework:') && v), 'the homework purpose was writable for someone at 143');
const readsAfter = reads();
for (const a of ACTORS) {
  assert.equal(readsAfter[`${a}:photo`], readsBefore[`${a}:photo`], `actor ${a} reads the kept asset as before`);
  assert.equal(readsAfter[`${a}:missing`], readsBefore[`${a}:missing`], `actor ${a} reads a missing asset as before`);
  assert.equal(readsAfter[`${a}:homework`], readsAfter[`${a}:missing`], `actor ${a}: the homework asset now answers as a missing one`);
}
assert.deepEqual(visibilityOf(), { workshop: false, group: true }, 'after 144 the teacher sees the group learner only');
console.log('PASS storage write matrix (homework refused, every other answer unchanged), read matrix and teacher visibility');

// Replays and new payments.
const q7 = get('q7');
const replay = JSON.parse(sql(`${PRELUDE} begin; alter table public.receipts disable trigger on_receipt_created; select pg_temp.act(1);
  select public.create_charge_payment((select v from ufr144_rehearsal.fx where k = 'q7_payload'))::text; rollback;`).split('\n').at(-1));
assert.equal(replay.replayed, true, 'the Q7 request (plan_type in its payload) replays after 144');
assert.equal(replay.charge_id, q7.charge_id); assert.equal(replay.receipt_id, q7.receipt_id);
const replayReserve = JSON.parse(sql(`${PRELUDE} begin; select pg_temp.act(3);
  select public.crm_reserve_without_payment('${id(0x620)}', (select v from ufr144_rehearsal.fx where k = 'body_1'))::text; rollback;`).split('\n').at(-1));
assert.equal(replayReserve.replayed, true, 'the reservation request replays after 144');
const fresh = JSON.parse(sql(`${PRELUDE} begin; alter table public.receipts disable trigger on_receipt_created; select pg_temp.act(1);
  select public.create_charge_payment(jsonb_build_object('student_id', '${id(0x201)}', 'session_type', 'Yearly', 'school_year', '2027/2028', 'plan_type', 'Standard',
    'gross_amount', 3200, 'payment_amount', 400, 'payment_date', public.business_date(), 'payment_method', 'Espèces', 'idempotency_key', gen_random_uuid()))::text;
  select pg_temp.owner(); alter table public.receipts enable trigger on_receipt_created; commit;`).split('\n').at(-1));
assert.equal(sql(`select balance from public.charge_balances where id = '${fresh.charge_id}'`), '2800.00', 'a new payment from an old client after 144');
const late = JSON.parse(sql(`${PRELUDE} select pg_temp.reserve(3, gen_random_uuid())::text;`).split('\n').at(-1));
assert.equal(late.charge.balance, 3000, 'the reservation command from a session opened after 144');
assert.equal(await persistent.run('select pg_backend_pid();'), persistentPid, 'still the session opened before 144');
const lateInOld = JSON.parse(await persistent.run(`select pg_temp.reserve(4, gen_random_uuid())::text;`));
assert.equal(lateInOld.charge.balance, 3000, 'the reservation command from the session opened and used before 144');
assert.equal(lateInOld.replayed ?? false, false);
persistent.close();
console.log('PASS replays (payment with plan_type, reservation), a new payment, the reservation command from a new session and from one opened before 144');

// Second apply.
const after = json(STRUCT), rowsNow = tableHashes();
assert.match(apply(), /is not the 143 definition|needs migration 143/, 'a second apply refuses');
assert.deepEqual(diffKeys(rowsNow, tableHashes()), [], 'the refused second apply changed nothing');
sameCatalog(after, json(STRUCT), 'second apply');
console.log('PASS a second apply of 144 refuses and changes nothing');

// ── 6. A clean reset to 144 has the same catalogue ──────────────────────
sql('drop table ufr144_rehearsal.fx; drop schema ufr144_rehearsal;');
const upgraded = json(STRUCT);
rmSync(work, { recursive: true, force: true });
resetLocalDatabase(['--version', '144', '--no-seed'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '144');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
console.log('PASS a clean reset to 144 has the catalogue of the upgraded database');
console.log('PASS unused features removal 143 → 144 rehearsal');
