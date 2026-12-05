// Destructive LOCAL synthetic upgrade rehearsal 144 → 145 (plan teacher-pay-fields-removal.md
// TPF-r1). Production is on 144, so the lane starts there. Run after
// `node scripts/lib/local-stack.mjs db-reset --version 144 --no-seed`, on a full local stack
// (database, API and Auth) with external e-mail off:
//   1. seeds synthetic accounts and teachers through the real paths: the direction's form
//      payload at 144 (one hourly rate, one monthly salary, one IBAN text, one empty IBAN,
//      one archived through soft_delete_teacher), one teacher created by reception's command;
//      loads a record as the director's form did at 144 (the three keys present); opens a
//      session that runs reception's teacher command before 145;
//   2. runs the read-only T2 query of the migration header (counts and hash only) and proves
//      145 refuses with values and no declaration, a wrong count, a missing or malformed
//      hash, an unknown key, malformed JSON, the value moved to another teacher and the value
//      changed (same counts, T-N2); the ledger, every row and the catalogue unchanged each time;
//   3. applies 145 with `supabase migration up --local` and the T2 declaration;
//   4. after 145: the permanent suite (its scan is the migration's, byte for byte), the
//      before/after pictures, every other table byte-identical, reception's command from a
//      new session and from the session opened before 145, the directory and operations
//      reads as before; through the API: the new form's save of the record loaded at 144 is
//      accepted (T-N1), the previous build's payload is refused and writes nothing, the
//      director creates a teacher, a removed column is unknown for every role, the denial
//      matrix is unchanged; a second apply refuses;
//   5. the restore script re-creates three empty columns, the previous build's payload is
//      accepted again, a second restore refuses, 145 applies again with nothing declared;
//   6. a clean reset to the head has the catalogue of the upgraded database (columns
//      compared by name, dropped-column entries skipped: review test gap 1).
//   node scripts/test-teacher-pay-fields-145-upgrade.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertLocalStack, resetLocalDatabase } from './lib/local-stack.mjs';

const port = process.env.TPF_UPGRADE_PORT || '54322';
assertLocalStack({ dbPort: port }); // this checkout's stack only, before any statement
const env = { ...process.env, PGPASSWORD: 'postgres', SUPABASE_TELEMETRY_DISABLED: '1', DISABLE_EXTERNAL_EMAIL: 'true' };
const ROOT = resolve('.');
// The API of the same stack: URL and local keys from `supabase status` in this checkout.
const status = Object.fromEntries(execFileSync('supabase', ['status', '-o', 'env'], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  .split('\n').map(line => /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim())).filter(Boolean).map(m => [m[1], m[2]]));
const api = status.API_URL;
assert.match(api || '', /^http:\/\/127\.0\.0\.1:\d+$/, 'a local API URL');
assertLocalStack({ dbPort: port, apiUrl: api });
const anonKey = status.ANON_KEY, serviceKey = status.SERVICE_ROLE_KEY;
assert(anonKey && serviceKey, 'local API keys');

const base = ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
const psql = (input, { ok = true } = {}) => {
  const r = spawnSync('psql', base, { input, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (ok && r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
  if (!ok && r.status === 0) assert.fail(`expected a refusal, the statement succeeded: ${r.stderr}`);
  return ok ? r.stdout.trim() : String(r.stderr);
};
const sql = input => psql(input);
const fails = input => psql(input, { ok: false });
const json = input => JSON.parse(sql(input));
const MIGRATION = join(ROOT, 'supabase/migrations/145_teacher_pay_fields_removal.sql');
const RESTORE = join(ROOT, 'scripts/rollback/145_teacher_pay_fields_restore.sql');
const SUITE = join(ROOT, 'scripts/test-teacher-pay-fields-removal.sql');
const migrationText = readFileSync(MIGRATION, 'utf8');
const ledger = () => sql('select max(version) from supabase_migrations.schema_migrations');
assert.equal(ledger(), '144', 'run on a database at migration 144');
const PAY = ['taux_horaire', 'salaire_mensuel', 'iban'];
const payColumns = () => sql(`select count(*) from pg_attribute where attrelid = 'public.teachers'::regclass and attnum > 0 and not attisdropped
  and attname in ('taux_horaire', 'salaire_mensuel', 'iban')`);
assert.equal(payColumns(), '3', 'the three pay columns exist at 144');

// The fields the new form sends (src/components/teachers/TeacherForm.jsx, T-N1).
const FORM = readFileSync(join(ROOT, 'src/components/teachers/TeacherForm.jsx'), 'utf8');
const fieldsLine = /^const DIRECTION_FIELDS = (\[.*\]);$/m.exec(FORM);
assert(fieldsLine, 'TeacherForm.jsx declares DIRECTION_FIELDS');
const DIRECTION_FIELDS = JSON.parse(fieldsLine[1].replaceAll("'", '"'));
assert.deepEqual([...DIRECTION_FIELDS].sort(), ['certifications', 'contract_type', 'email', 'full_name', 'niveaux_autorises', 'notes', 'photo_url', 'telephone'],
  'the direction saves the kept editable fields only');
assert.match(FORM, /const data = Object\.fromEntries\(DIRECTION_FIELDS\.map\(k => \[k, form\[k\]\]\)\);/, 'the direction save sends DIRECTION_FIELDS only');
const newFormPayload = row => Object.fromEntries(DIRECTION_FIELDS.map(k => [k, row[k]]));
// What the previous build sent: the whole loaded form (the pay keys included), as entities.js
// sanitized it (no id).
const oldFormPayload = row => { const { id, ...rest } = row; return { ...rest, taux_horaire: Number(row.taux_horaire) || null, salaire_mensuel: Number(row.salaire_mensuel) || null }; };

// ── HTTP helpers ──────────────────────────────────────────────────────────────
async function request(actor, path, method = 'GET', body, headers = {}) {
  const res = await fetch(api + path, { method, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { apikey: actor === 'service' ? serviceKey : anonKey, 'Content-Type': 'application/json', Prefer: 'return=representation',
      ...(actor === 'service' ? { Authorization: `Bearer ${serviceKey}` } : actor?.token ? { Authorization: `Bearer ${actor.token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
}
const ok = r => { assert(r.ok, `HTTP ${r.status}: ${JSON.stringify(r.data)}`); return r.data; };
// PostgREST reloads its schema cache asynchronously after `notify pgrst`: retry until the
// expected status answers (or fail after 15 s).
async function eventually(fn, expectStatus, label) {
  const started = Date.now(); let r;
  do { r = await fn(); if (r.status === expectStatus) return r; await new Promise(done => setTimeout(done, 250)); } while (Date.now() - started < 15000);
  assert.fail(`${label}: expected HTTP ${expectStatus}, got ${r.status} ${JSON.stringify(r.data)}`);
}

// ── 1. Fixture at 144 (committed) ─────────────────────────────────────────────
const run = `tpf145-${randomBytes(4).toString('hex')}`;
const password = randomBytes(24).toString('base64url');
const actors = {};
for (const role of ['director', 'admin', 'receptionist', 'teacher', 'parent', 'student']) {
  const email = `${run}-${role}@example.test`;
  const user = ok(await request('service', '/auth/v1/admin/users', 'POST', { email, password, email_confirm: true }));
  sql(`update public.profiles set role = '${role}' where id = '${user.id}'`);
  const session = ok(await request(null, '/auth/v1/token?grant_type=password', 'POST', { email, password }));
  actors[role] = { id: user.id, email, role, token: session.access_token };
}
const { director, admin, receptionist } = actors;
const teacherRow = (label, extra) => ({ full_name: `TPF145 ${label}`, email: `${run}-t-${label.toLowerCase()}@example.test`, telephone: '0600000145',
  contract_type: 'Freelance', certifications: ['CELTA'], niveaux_autorises: ['A1'], photo_url: '', notes: `TPF145 note ${label}`,
  taux_horaire: null, salaire_mensuel: null, iban: '', ...extra });
// The direction's form at 144 sent the whole form, the three pay keys included.
const created = {};
for (const [label, extra, who] of [['Rate', { taux_horaire: 250.5 }, director], ['Salary', { contract_type: 'Employé', salaire_mensuel: 9000 }, admin],
  ['Iban', { iban: 'MA00 SYNTHETIC 0000 0000' }, director], ['Empty', {}, director], ['Archived', { taux_horaire: null, iban: '   ' }, director]]) {
  created[label] = ok(await request(who, '/rest/v1/teachers', 'POST', teacherRow(label, extra)))[0];
}
ok(await request(director, '/rest/v1/rpc/soft_delete_teacher', 'POST', { p_teacher_id: created.Archived.id }));
// Reception creates one through her command (never a pay key).
const PRELUDE = `
create function pg_temp.act(u uuid) returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.owner() returns void language plpgsql as $$ begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.tupd(t uuid) returns timestamptz language sql security definer as $$ select updated_at from public.teachers where id = t $$;
-- One edit of a teacher's notes by reception, through her command: returns the new notes.
create function pg_temp.reception_note(t uuid, note text) returns text language plpgsql as $$ declare v timestamptz := pg_temp.tupd(t); r text; begin
  perform pg_temp.act('${receptionist.id}');
  perform public.save_receptionist_teacher_operations(t, v, jsonb_build_object('notes', note));
  select o.notes into r from public.get_teacher_operations(t) o;
  perform pg_temp.owner();
  return r;
end $$;
`;
const receptionTeacher = sql(`${PRELUDE} begin; select pg_temp.act('${receptionist.id}');
  select id from public.save_receptionist_teacher_operations(gen_random_uuid(), null, jsonb_build_object('full_name', 'TPF145 Reception', 'email', '${run}-t-reception@example.test', 'notes', 'TPF145 note Reception'));
  commit;`).split('\n').at(-1);
assert.match(receptionTeacher, /^[0-9a-f-]{36}$/);
const ALL = [...Object.values(created).map(t => t.id), receptionTeacher];
const valuesNow = () => json(`select jsonb_object_agg(full_name, jsonb_build_array(taux_horaire, salaire_mensuel, iban, contract_type, deleted_at is not null)) from public.teachers
  where id in (${ALL.map(i => `'${i}'`).join(',')})`);
assert.deepEqual(valuesNow(), {
  'TPF145 Rate': [250.5, null, '', 'Freelance', false], 'TPF145 Salary': [null, 9000, '', 'Employé', false], 'TPF145 Iban': [null, null, 'MA00 SYNTHETIC 0000 0000', 'Freelance', false],
  'TPF145 Empty': [null, null, '', 'Freelance', false], 'TPF145 Archived': [null, null, '   ', 'Freelance', true], 'TPF145 Reception': [null, null, null, null, false] },
  'the fixture: one rate, one salary, one IBAN, an empty IBAN, an archived record with a blank IBAN, reception\'s record');
assert(Number(sql(`select count(*) from public.activity_log where target_table = 'teachers'`)) >= 7, 'the fixture wrote teacher activity-log rows');
// The director's form opened at 144: the full record, the three keys present.
const loadedAt144 = ok(await request(director, `/rest/v1/teachers?id=eq.${created.Rate.id}&select=*`))[0];
for (const k of PAY) assert(k in loadedAt144, `the record loaded at 144 carries ${k}`);
console.log('PASS fixture at 144: direction and reception paths, one rate, one salary, one IBAN, blank IBANs, an archived record; a record loaded with the pay keys');

// A session opened now, before 145, that has already run reception's command.
const persistent = (() => {
  const child = spawn('psql', base, { env, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '', n = 0;
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { err += d; });
  const runIt = input => new Promise((done, fail) => {
    const tag = `__tpf145_${++n}__`, from = out.length, started = Date.now();
    child.stdin.write(`${input}\n\\echo ${tag}\n`);
    const timer = setInterval(() => {
      const at = out.indexOf(tag, from);
      if (at >= 0) { clearInterval(timer); done(out.slice(from, at).trim()); }
      else if (child.exitCode !== null || Date.now() - started > 120000) { clearInterval(timer); fail(new Error(`persistent session: ${err}`)); }
    }, 50);
  });
  return { run: runIt, close: () => child.stdin.end() };
})();
await persistent.run(PRELUDE);
const persistentPid = await persistent.run('select pg_backend_pid();');
assert.equal(await persistent.run(`select pg_temp.reception_note('${receptionTeacher}', 'before 145');`), 'before 145', 'reception\'s command in the session opened before 145');

// ── Helpers for the before/after proofs ──────────────────────────────────────
const tableHashes = () => json(`select jsonb_object_agg(t, h) from (select c.oid::regclass::text t,
  (xpath('/row/c/text()', query_to_xml(format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) as c from %s x', ',', '', c.oid::regclass), false, true, '')))[1]::text h
  from pg_class c where c.relkind = 'r' and (c.relnamespace = 'public'::regnamespace or c.oid = 'storage.objects'::regclass)) s`);
// Catalogue picture. Columns are keyed by relation and name, never by position, and
// dropped-column entries are skipped (review test gap 1): an upgraded teachers keeps three
// dropped entries and later column numbers than a clean build.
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
// The migration's own picture (step 4), computed outside it.
const PICTURE = `select jsonb_build_object(
  'teachers', (select count(*) from public.teachers),
  'kept_columns', (select encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(t.id, t.created_at, t.updated_at, t.full_name, t.photo_url,
      t.telephone, t.email, t.contract_type, t.certifications, t.niveaux_autorises, t.notes, t.deleted_at)::text, E'\\n' order by t.id), ''), 'UTF8')), 'hex') from public.teachers t),
  'row_versions', (select encode(sha256(convert_to(coalesce(string_agg(t.id||':'||t.xmin||':'||t.ctid, E'\\n' order by t.id), ''), 'UTF8')), 'hex') from public.teachers t),
  'activity_log', (select count(*) from public.activity_log l where l.target_table = 'teachers'),
  'acl', (select jsonb_build_array(c.relowner::regrole::text, c.relrowsecurity, c.relforcerowsecurity, (select jsonb_agg(a::text order by a::text) from unnest(c.relacl) a))
      from pg_class c where c.oid = 'public.teachers'::regclass),
  'policies', (select jsonb_agg(to_jsonb(p) order by p.policyname) from pg_policies p where p.schemaname = 'public' and p.tablename = 'teachers'),
  'triggers', (select jsonb_agg(jsonb_build_array(g.tgname, g.tgenabled, pg_get_triggerdef(g.oid)) order by g.tgname) from pg_trigger g
      where g.tgrelid = 'public.teachers'::regclass and not g.tgisinternal))::text`;
// The T2 query of the migration header, run read-only (counts and the hash, never a value).
const t2Line = migrationText.split('\n').find(l => l.startsWith('--   select jsonb_build_object(\'taux_horaire\''));
assert(t2Line, 'the migration header documents the T2 query');
const T2 = t2Line.slice(5);
const t2 = () => JSON.parse(sql(`begin transaction read only; select (${T2.replace(/;$/, '')})::text; rollback;`).split('\n').filter(Boolean).at(-1));
// The migration as a release wrapper runs it: the declaration set in the same session.
const apply = (declaration) => fails(`${declaration === undefined ? '' : `set tpf.acknowledged_values = '${declaration}';\n`}\\i ${MIGRATION}\n`);
const unchanged = (rows, catalog, label) => {
  assert.equal(ledger(), '144', `${label}: the ledger stays at 144`);
  assert.equal(payColumns(), '3', `${label}: the three columns are still there`);
  assert.deepEqual(diffKeys(rows, tableHashes()), [], `${label}: no row changed`);
  sameCatalog(catalog, json(STRUCT), label);
};

// ── 2. Refusals ───────────────────────────────────────────────────────────────
const approved = t2();
assert.deepEqual({ ...approved, sha256: undefined }, { taux_horaire: 1, salaire_mensuel: 1, iban: 1, sha256: undefined }, 'T2: blank IBANs do not count as values');
assert.match(approved.sha256, /^[0-9a-f]{64}$/);
const declare = (over = {}) => JSON.stringify({ ...approved, ...over });
let rows = tableHashes(), at144 = json(STRUCT);
assert.match(apply(), /1 teacher records hold an hourly rate, 1 a monthly salary, 1 an IBAN, and no count is declared/, 'no declaration');
assert.match(apply(declare({ taux_horaire: 2 })), /1 records hold a value of taux_horaire, tpf\.acknowledged_values declares 2/, 'wrong count');
assert.match(apply(declare({ iban: 0 })), /1 records hold a value of iban, tpf\.acknowledged_values declares 0/, 'an IBAN not approved');
assert.match(apply(JSON.stringify({ taux_horaire: 1, salaire_mensuel: 1, iban: 1 })), /declares values without their SHA-256/, 'missing hash');
assert.match(apply(declare({ sha256: 'ABC' })), /declares values without their SHA-256/, 'malformed hash');
assert.match(apply(declare({ teachers: 6 })), /names an unknown key: teachers/, 'unknown key');
assert.match(apply(JSON.stringify({ taux_horaire: 1, iban: 1, sha256: approved.sha256 })), /tpf\.acknowledged_values\.salaire_mensuel is missing or not a count/, 'missing count');
assert.match(apply('{not json'), /tpf\.acknowledged_values is not a JSON object/, 'malformed JSON');
assert.match(apply('[1]'), /tpf\.acknowledged_values is not a JSON object/, 'not an object');
unchanged(rows, at144, 'refusals');
// T-N2: the same counts, but the rate moved to another teacher, then the rate changed.
sql(`update public.teachers set taux_horaire = null where id = '${created.Rate.id}'; update public.teachers set taux_horaire = 250.5 where id = '${created.Empty.id}';`);
assert.deepEqual({ ...t2(), sha256: undefined }, { ...approved, sha256: undefined }, 'moved: the same counts');
rows = tableHashes(); at144 = json(STRUCT);
assert.match(apply(declare()), /the records that hold a value differ from the approved ones \(SHA-256 mismatch\)/, 'value moved to another teacher');
unchanged(rows, at144, 'moved value');
sql(`update public.teachers set taux_horaire = null where id = '${created.Empty.id}'; update public.teachers set taux_horaire = 260 where id = '${created.Rate.id}';`);
rows = tableHashes(); at144 = json(STRUCT);
assert.match(apply(declare()), /SHA-256 mismatch/, 'value changed');
unchanged(rows, at144, 'changed value');
sql(`update public.teachers set taux_horaire = 250.5 where id = '${created.Rate.id}';`);
assert.deepEqual(t2(), approved, 'back to the approved values: the T2 answer is the approved one again');
console.log('PASS 145 refuses without a declaration, with a wrong count, an unapproved IBAN, a missing, malformed or unknown key, malformed JSON, a moved value and a changed value; nothing changed');

// ── 3. Before-state, then supabase migration up ──────────────────────────────
const DENIED = ['receptionist', 'teacher', 'parent', 'student'];
const denialMatrix = async () => Object.fromEntries(await Promise.all([null, ...DENIED.map(r => actors[r])].flatMap(actor => ['*', 'id,contract_type,notes'].map(async select => {
  const r = await request(actor, `/rest/v1/teachers?select=${select}&id=in.(${ALL.join(',')})`);
  return [`${actor?.role ?? 'anon'}:${select}`, r.ok ? JSON.stringify(r.data) : `HTTP ${r.status}`];
}))));
const matrixBefore = await denialMatrix();
for (const [k, v] of Object.entries(matrixBefore)) assert(v === '[]' || /^HTTP 40[13]$/.test(v), `${k} reads no teacher record at 144 (${v})`);
// The director's directory and reception's operations read, for the records of the fixture.
const readAs = (who, query) => JSON.parse(sql(`${PRELUDE} begin; select pg_temp.act('${who.id}'); select (${query})::text; rollback;`).split('\n').at(-1));
const reads = () => ({
  directory: readAs(director, `select jsonb_agg(to_jsonb(d) order by d.id) from public.get_teacher_directory(null) d where d.id in (${ALL.slice(0, 6).map(i => `'${i}'`).join(',')})`),
  operations: readAs(receptionist, `select to_jsonb(o) from public.get_teacher_operations('${created.Salary.id}') o`),
});
const readsBefore = reads();
const pictureBefore = json(PICTURE), rowsBefore = tableHashes();
// The CLI opens its own connection, so the declaration is a database default for the run.
// A custom parameter at database level needs the local superuser (supabase_admin); the
// release wrapper sets it in its own session instead.
const asAdmin = input => execFileSync('psql', ['-X', '-qAt', '-h', '127.0.0.1', '-p', port, '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', env, stdio: ['pipe', 'pipe', 'pipe'] });
asAdmin(`alter database postgres set tpf.acknowledged_values = '${declare()}';`);
// Migrations up to 145 only (later migrations, 146 onwards, are not part of this step).
const upTo145 = mkdtempSync(join(tmpdir(), 'tpf145-up-'));
mkdirSync(join(upTo145, 'supabase/migrations'), { recursive: true });
cpSync(join(ROOT, 'supabase/config.toml'), join(upTo145, 'supabase/config.toml'));
cpSync(join(ROOT, 'supabase/templates'), join(upTo145, 'supabase/templates'), { recursive: true });
for (const file of readdirSync(join(ROOT, 'supabase/migrations')).filter(name => /^\d+_.*\.sql$/.test(name) && Number(name.split('_')[0]) <= 145))
  cpSync(join(ROOT, 'supabase/migrations', file), join(upTo145, 'supabase/migrations', file));
try {
  execFileSync('supabase', ['migration', 'up', '--local', '--workdir', upTo145], { cwd: upTo145, env, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
} finally {
  asAdmin('alter database postgres reset tpf.acknowledged_values;');
  rmSync(upTo145, { recursive: true, force: true });
}
assert.equal(sql("select coalesce(current_setting('tpf.acknowledged_values', true), '')"), '', 'the database default is removed after the run');
assert.equal(ledger(), '145', 'supabase migration up recorded 145');
console.log('PASS supabase migration up applied 145 with the T2 declaration');

// ── 4. After 145 ──────────────────────────────────────────────────────────────
assert.equal(payColumns(), '0', 'the three columns are gone');
assert.deepEqual(json(PICTURE), pictureBefore, 'the twelve kept columns, row versions, activity-log count, ACL, policies and triggers are unchanged');
assert.deepEqual(diffKeys(rowsBefore, tableHashes()), ['teachers'], 'only the teachers rows read differently (three columns fewer); every other table is byte-identical');
const suiteText = readFileSync(SUITE, 'utf8');
const scanOf = text => { const at = text.indexOf('create function pg_temp.tpf145_names(columns boolean)'); return at < 0 ? null : text.slice(at, text.indexOf('$f$;', at) + 4); };
assert(scanOf(migrationText) && scanOf(suiteText) === scanOf(migrationText), 'the permanent suite runs the migration\'s scan, byte for byte');
assert.match(sql(`\\i ${SUITE}`), /PASS teacher pay fields removal \(145\)/, 'permanent suite (catalogue scan included)');
assert.match(sql(`\\i ${join(ROOT, 'scripts/test-unused-features-removal.sql')}`), /PASS unused features removal \(144\)/, 'the 144 suite at 145');
assert.deepEqual(reads(), readsBefore, 'get_teacher_directory and get_teacher_operations answer as before');
assert.equal(sql(`${PRELUDE} select pg_temp.reception_note('${receptionTeacher}', 'new session after 145');`).split('\n').at(-1), 'new session after 145',
  'reception\'s command from a session opened after 145');
assert.equal(await persistent.run('select pg_backend_pid();'), persistentPid, 'still the session opened before 145');
assert.equal(await persistent.run(`select pg_temp.reception_note('${receptionTeacher}', 'old session after 145');`), 'old session after 145',
  'reception\'s command from the session opened and used before 145');
persistent.close();
assert.match(fails(`\\set VERBOSITY verbose\n${PRELUDE} begin; select pg_temp.act('${receptionist.id}');
  select public.save_receptionist_teacher_operations(gen_random_uuid(), null, '{"full_name":"Pay","email":"tpf145-pay@example.test","taux_horaire":100}'); rollback;`),
  /ERROR:\s+22023/, 'reception\'s command still refuses a pay key (an unknown key now)');
console.log('PASS pictures equal, other tables untouched, permanent suite (same scan), reads unchanged, reception\'s command from a new and from an old session');

// Through the API. T-N1: the new form saves the record loaded at 144.
const before = sql(`select row_to_json(t) from public.teachers t where id = '${created.Rate.id}'`);
const oldSave = await eventually(() => request(director, `/rest/v1/teachers?id=eq.${created.Rate.id}`, 'PATCH', oldFormPayload(loadedAt144)), 400, 'previous build payload');
// PGRST204 once PostgREST has reloaded its schema, 42703 from the database before that.
assert(['PGRST204', '42703'].includes(oldSave.data?.code), `the previous build's save names a removed column: ${JSON.stringify(oldSave.data)}`);
assert.equal(sql(`select row_to_json(t) from public.teachers t where id = '${created.Rate.id}'`), before, 'the refused save wrote nothing');
const newSave = ok(await request(director, `/rest/v1/teachers?id=eq.${created.Rate.id}`, 'PATCH', { ...newFormPayload(loadedAt144), notes: 'saved after 145' }))[0];
assert.equal(newSave.notes, 'saved after 145', 'T-N1: the new form saves a record loaded at 144');
for (const k of PAY) assert(!(k in newSave), `the saved record has no ${k}`);
const createdAfter = ok(await request(director, '/rest/v1/teachers', 'POST', newFormPayload(teacherRow('After', {}))))[0];
ok(await request(admin, `/rest/v1/teachers?id=eq.${createdAfter.id}`, 'PATCH', { ...newFormPayload(createdAfter), contract_type: 'Employé' }));
assert.equal(sql(`select contract_type from public.teachers where id = '${createdAfter.id}'`), 'Employé', 'the direction creates and the admin edits a teacher after 145');
for (const actor of [null, ...Object.values(actors)]) {
  for (const column of PAY) {
    const r = await request(actor, `/rest/v1/teachers?select=id,${column}`);
    assert.equal(r.status, 400, `${actor?.role ?? 'anon'} ${column}`); assert.equal(r.data?.code, '42703', `${actor?.role ?? 'anon'} ${column}`);
  }
}
ALL.push(createdAfter.id);
const matrixAfter = await denialMatrix();
for (const [k, v] of Object.entries(matrixAfter)) assert(v === '[]' || /^HTTP 40[13]$/.test(v), `${k} reads no teacher record after 145 (${v})`);
for (const k of Object.keys(matrixBefore)) assert.equal(matrixAfter[k], matrixBefore[k], `${k}: same answer as at 144`);
console.log('PASS API: previous build refused (nothing written), new form saves the record loaded at 144 (T-N1), create and edit, removed columns unknown for every role, denial matrix unchanged');

const after = json(STRUCT), rowsNow = tableHashes();
assert.match(apply(), /does not have the three pay columns with their 001 types \(found: none\)/, 'a second apply refuses');
assert.deepEqual(diffKeys(rowsNow, tableHashes()), [], 'the refused second apply changed nothing');
sameCatalog(after, json(STRUCT), 'second apply');
console.log('PASS a second apply of 145 refuses and changes nothing');

// ── 5. Restore, then 145 again ────────────────────────────────────────────────
const RESTORE_TEXT = readFileSync(RESTORE, 'utf8');
for (const line of ['It does NOT remove ledger row 145', 'no other migration is released until a forward migration', 'CURRENT_STATE.md and the plan record the restore']) {
  assert(RESTORE_TEXT.includes(line), `restore header (T-N3): ${line}`);
}
assert.doesNotMatch(RESTORE_TEXT.replace(/^--.*$/gm, ''), /^\s*\\/m, 'the restore script holds no psql-only command');
assert.doesNotMatch(migrationText.replace(/^--.*$/gm, ''), /^\s*\\/m, 'the migration holds no psql-only command');
const rowsBeforeRestore = tableHashes(), pictureBeforeRestore = json(PICTURE);
sql(RESTORE_TEXT);
assert.equal(payColumns(), '3', 'the restore re-creates the three columns');
assert.equal(sql(`select string_agg(attname || ' ' || format_type(atttypid, atttypmod) || ' ' || attnotnull, ', ' order by attname) from pg_attribute
  where attrelid = 'public.teachers'::regclass and attname in ('taux_horaire', 'salaire_mensuel', 'iban') and not attisdropped`),
  'iban text false, salaire_mensuel numeric(12,2) false, taux_horaire numeric(12,2) false', 'with the 001 types, nullable');
assert.equal(sql(`select count(*) from public.teachers where taux_horaire is not null or salaire_mensuel is not null or iban is not null`), '0', 'empty: no value comes back');
assert.equal(ledger(), '145', 'the restore leaves ledger row 145 (T-N3)');
assert.deepEqual(json(PICTURE), pictureBeforeRestore, 'the restore writes no record');
assert.deepEqual(diffKeys(rowsBeforeRestore, tableHashes()), ['teachers'], 'only the teachers rows read differently (three empty columns)');
const restoredSave = await eventually(() => request(director, `/rest/v1/teachers?id=eq.${createdAfter.id}`, 'PATCH',
  oldFormPayload({ ...createdAfter, taux_horaire: '', salaire_mensuel: '', iban: '' })), 200, 'previous build payload after the restore');
assert.equal(restoredSave.data[0].iban, '', 'the previous build saves again after the restore');
assert.match(fails(RESTORE_TEXT), /migration 145 is not applied/, 'a second restore refuses');
sql(`update public.teachers set iban = null where id = '${createdAfter.id}'`);
sql(`\\i ${MIGRATION}`);
assert.equal(payColumns(), '0', '145 applies again after the restore with nothing declared');
assert.match(sql(`\\i ${SUITE}`), /PASS teacher pay fields removal \(145\)/, 'permanent suite after the re-apply');
console.log('PASS restore 145: three empty columns, ledger row kept, previous build saves, second restore refused; 145 applies again');

// ── 6. A clean reset to the head has the same catalogue ──────────────────────
const upgraded = json(STRUCT);
const dropped = () => sql(`select count(*)||':'||max(attnum) filter (where attname = 'deleted_at') from pg_attribute where attrelid = 'public.teachers'::regclass and attisdropped or attrelid = 'public.teachers'::regclass and attname = 'deleted_at'`);
const droppedUpgraded = dropped();
resetLocalDatabase(['--no-seed', '--version', '145'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
assert.equal(ledger(), '145');
sameCatalog(upgraded, json(STRUCT), 'clean reset vs upgraded');
// The two tables differ only where the comparison must not look: the upgraded one holds six
// dropped entries (145, restore, 145 again), the clean one three.
assert.notEqual(dropped(), droppedUpgraded, 'the dropped entries differ, and the catalogue still compares equal');
console.log('PASS a clean reset to 145 has the catalogue of the upgraded database (columns by name, dropped entries skipped)');
console.log('PASS teacher pay fields 144 → 145 rehearsal');
