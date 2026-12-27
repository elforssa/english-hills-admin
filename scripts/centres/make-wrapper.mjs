#!/usr/bin/env node
// The wrapper generator (plan NCS-r3, finding 2, « The update all centers script »; WORKFLOWS « Guarded
// release wrapper »). From one reviewed migration it writes ONE pair of files, a dry run and an apply,
// run against each centre in turn. Each file is one transaction:
//   §1 begin, lock_timeout 5 s, a statement_timeout;
//   §2 the handshake: the mark must name the centre ({{CENTRE_KEY}}, filled in per centre by the
//      update script) in the expected state (`live`; `setup` only for the catch-up of a centre being
//      set up, review note 1, PR 3) — R2_PRE_MARK;
//   §3 preconditions: ledger count and maximum version (R2_PRE_LEDGER), every row's version and name
//      equal the repository's (R2_PRE_LEDGER_ROWS), MD5 of the previous row (R2_PRE_LEDGER_MD5), the new
//      objects absent (R2_PRE_ABSENT), the nine catalogue digests equal the pre-image (R2_PRE_DIGEST);
//   §4 the migration body, verbatim, without its own begin/commit;
//   §5 the ledger row: statements = array[<file text>], created_by copied from the previous row;
//   §6 postconditions: ledger count (R2_POST_LEDGER), stored MD5 equals the reviewed file (R2_POST_MD5),
//      created_by (R2_POST_CREATED_BY), the mark unchanged (R2_POST_MARK), the release's functional
//      probes (R2_POST_*), the nine digests equal a clean build at the new ceiling (R2_POST_DIGEST);
//   §7 the ending: the dry run raises « DRYRUN_OK … » and rolls back (the sentinel is the only proof every
//      guard passed, since the hosted transport drops notices); the apply commits.
//
//   node scripts/centres/make-wrapper.mjs --migration <file> --pre <digests.json> --post <digests.json>
//        --out <folder> [--probes <file>] [--expect live|setup] [--statement-timeout 60s] [--migrations-dir <dir>]
// The digests files come from `status.mjs digests` on private local stacks: a clean build at the
// previous ceiling, and one at the new ceiling.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CENTRE_KEY, CentresRefusal, refuse } from './lib/register.mjs';
import { KNOWN_TRIGGERS, knownTriggersSql } from './lib/known-differences.mjs';
import { DIGEST_NAMES } from './lib/state.mjs';
import { DIGEST_PATH, digestQuery, MIGRATIONS_DIR, repoMigrations } from './status.mjs';

export const PLACEHOLDER = '{{CENTRE_KEY}}';
const lit = s => `'${String(s).replace(/'/g, "''")}'`;
export const gitBlob = buf => createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');
const sha256 = text => createHash('sha256').update(text).digest('hex');

// The body between the file's own `begin;` and `commit;` lines, verbatim. A file without them is taken
// whole. Outside them only comments and blank lines are allowed.
export function migrationBody(text) {
  const lines = text.split('\n');
  const isBegin = l => /^\s*begin\s*;\s*$/i.test(l), isCommit = l => /^\s*commit\s*;\s*$/i.test(l);
  const first = lines.findIndex(isBegin);
  const last = lines.length - 1 - [...lines].reverse().findIndex(isCommit);
  const hasCommit = lines.some(isCommit);
  if ((first === -1) !== !hasCommit) refuse('migration-form', 'the migration has a begin without a commit, or the reverse');
  let body = text;
  if (first !== -1) {
    const outside = [...lines.slice(0, first), ...lines.slice(last + 1)];
    if (outside.some(l => l.trim() && !/^\s*--/.test(l))) refuse('migration-form', 'the migration has statements outside its own transaction');
    body = lines.slice(first + 1, last).join('\n');
  }
  if (/^\s*\\/m.test(body)) refuse('migration-form', 'the migration holds a psql command');
  if (/^\s*(begin|commit|rollback|start\s+transaction)\s*;/im.test(body)) refuse('migration-form', 'the migration holds a second transaction statement');
  return body;
}

function loadDigests(file, label) {
  const d = JSON.parse(readFileSync(resolve(file), 'utf8'));
  if (d.version !== 1 || !/^\d{3,14}$/.test(String(d.ceiling)) || DIGEST_NAMES.some(n => !/^[0-9a-f]{32}$/.test(d.digests?.[n]?.md5 || '') || !Number.isInteger(d.digests[n].count))) {
    refuse('digests-form', `the ${label} digests file does not have the expected form`);
  }
  return d;
}

// The nine digests under the digest search path, the transaction's own path put back afterwards (the
// migration body and the probes run under the path they would have run under without the wrapper).
// The trigger digest takes the known difference of lib/known-differences.mjs: compared without the three
// entries when all three are there exactly. The pre-image records which form it found in a setting of the
// transaction; the post-image refuses another form (a release that adds, removes or changes them).
const KNOWN_SETTING = 'centres.known_triggers';
function knownCheck(digests, code, indent) {
  const body = knownTriggersSql(digests[KNOWN_TRIGGERS.digest], indent);
  if (code === 'R2_PRE_DIGEST') return `${body}
${indent}perform set_config(${lit(KNOWN_SETTING)}, v_known::text, true);`;
  return `${body}
${indent}if current_setting(${lit(KNOWN_SETTING)}, true) is distinct from v_known::text then
${indent}  raise exception '${code}: digest triggers: the known difference is not in the form it had before the migration' using errcode = 'P0001';
${indent}end if;`;
}
export function digestChecks(digests, code, indent = '  ') {
  return `${indent}v_path := current_setting('search_path');
${indent}perform set_config('search_path', ${lit(DIGEST_PATH)}, true);
` + DIGEST_NAMES.map(name => `${indent}select (${digestQuery(name)})::jsonb into v_digest;
${name === KNOWN_TRIGGERS.digest ? `${knownCheck(digests, code, indent)}
` : ''}${indent}if v_digest->>'md5' <> ${lit(digests[name].md5)} or (v_digest->>'count')::bigint <> ${digests[name].count} then
${indent}  raise exception '${code}: digest ${name} is not the expected one (% / %)', v_digest->>'md5', v_digest->>'count' using errcode = 'P0001';
${indent}end if;`).join('\n') + `
${indent}perform set_config('search_path', v_path, true);`;
}

// New objects (in the post-image, not in the pre-image) that must be absent before the apply.
function absentChecks(pre, post) {
  const checks = [];
  const added = name => (post.digests[name].keys || []).filter(k => !(pre.digests[name].keys || []).includes(k));
  for (const k of added('schemas')) checks.push(`to_regnamespace(${lit(k)}) is not null`);
  for (const k of added('relations')) checks.push(`to_regclass(${lit(k)}) is not null`);
  for (const k of added('functions')) checks.push(`to_regprocedure(${lit(k)}) is not null`);
  if (!checks.length) return '  -- the new objects: none (the release changes existing objects only)';
  return checks.map(c => `  if ${c} then raise exception 'R2_PRE_ABSENT: an object the migration creates already exists' using errcode = 'P0001'; end if;`).join('\n');
}

export function makeWrapper({ migrationFile, pre, post, probes = '', expect = 'live', statementTimeout = '60s', migrationsDir = MIGRATIONS_DIR }) {
  if (!['live', 'setup'].includes(expect)) refuse('usage', '--expect is live or setup');
  if (!/^\d{1,4}(ms|s|min)$/.test(statementTimeout)) refuse('usage', '--statement-timeout is a number with ms, s or min');
  const buf = readFileSync(migrationFile);
  const text = buf.toString('utf8');
  const m = /^(\d{3,14})_([a-z0-9_]+)\.sql$/.exec(basename(migrationFile));
  if (!m) refuse('migration-form', 'the migration file name is <version>_<name>.sql');
  const [, version, name] = m;
  const repo = repoMigrations(migrationsDir);
  const mine = repo.find(r => r.version === version);
  if (!mine || mine.name !== name) refuse('migration-not-in-repository', `migration ${version}_${name} is not in ${migrationsDir}`);
  if (createHash('md5').update(buf).digest('hex') !== mine.md5) refuse('migration-differs', 'the migration file differs from the repository\'s');
  const before = repo.filter(r => Number(r.version) < Number(version));
  if (!before.length) refuse('migration-form', 'the first migration is built, not wrapped');
  const prev = before.at(-1);
  if (String(pre.ceiling) !== prev.version) refuse('digests-ceiling', `the pre-image is at ${pre.ceiling}, the previous ceiling is ${prev.version}`);
  if (String(post.ceiling) !== version) refuse('digests-ceiling', `the post-image is at ${post.ceiling}, the migration is ${version}`);
  if (probes && (!/R2_POST_/.test(probes) || /(^|;)\s*(begin|commit|rollback|start\s+transaction)\s*;/im.test(probes) || /\{\{/.test(probes))) refuse('probes-form', 'probes raise R2_POST_* errors and hold no transaction statement');
  const body = migrationBody(text);
  let tag;
  do { tag = `centres_file_${randomBytes(6).toString('hex')}`; } while (text.includes(tag));
  for (const t of ['$centres_handshake$', '$centres_pre$', '$centres_ledger$', '$centres_post$', '$centres_dry$']) if (text.includes(t) || probes.includes(t)) refuse('migration-form', `the migration holds ${t}`);
  if (text.includes('{{') || probes.includes(PLACEHOLDER)) refuse('migration-form', 'the migration holds « {{ »');
  const md5 = mine.md5, blob = gitBlob(buf);
  const ledgerRows = before.map(r => `${r.version}:${r.name}`);

  const head = mode => `-- centres wrapper ${version}_${name} (${mode}), generated by scripts/centres/make-wrapper.mjs; do not edit.
-- Migration MD5 ${md5}, git blob ${blob}; previous ceiling ${prev.version}; mark expected: the centre named below, ${expect}.
-- One transaction. The update script fills in the centre key; nothing else changes between centres.
-- §1 transaction
begin;
set local lock_timeout = '5s';
set local statement_timeout = '${statementTimeout}';
-- §2 handshake: the mark names this centre in the expected state
do $centres_handshake$
declare v_key text; v_state text;
begin
  if to_regclass('centre_security.deployment') is null then
    raise exception 'R2_PRE_MARK: the database has no mark' using errcode = 'P0001';
  end if;
  select centre_key, state into v_key, v_state from centre_security.deployment;
  if v_key is distinct from '${PLACEHOLDER}' or v_state is distinct from '${expect}' then
    raise exception 'R2_PRE_MARK: the mark is not centre ${PLACEHOLDER} in state ${expect}' using errcode = 'P0001';
  end if;
end $centres_handshake$;
-- §3 preconditions
do $centres_pre$
declare v_digest jsonb; v_path text; v_known boolean;
begin
  -- ledger count and maximum version
  if (select count(*) from supabase_migrations.schema_migrations) <> ${before.length}
     or (select max(version) from supabase_migrations.schema_migrations) is distinct from ${lit(prev.version)} then
    raise exception 'R2_PRE_LEDGER: the ledger is not exactly at ${prev.version}' using errcode = 'P0001';
  end if;
  -- every row's version and name are the repository's
  if (select array_agg(version || ':' || name order by version) from supabase_migrations.schema_migrations)
     is distinct from array[${ledgerRows.map(lit).join(', ')}]::text[] then
    raise exception 'R2_PRE_LEDGER_ROWS: the ledger is not an exact beginning of the repository' using errcode = 'P0001';
  end if;
  -- MD5 of the previous row (applied by a wrapper: one statement holding the file's text)
  if not exists (select 1 from supabase_migrations.schema_migrations where version = ${lit(prev.version)}
                 and array_length(statements, 1) = 1 and md5(statements[1]) = ${lit(prev.md5)}) then
    raise exception 'R2_PRE_LEDGER_MD5: row ${prev.version} does not hold the text of its file' using errcode = 'P0001';
  end if;
  -- the new objects are absent
${absentChecks(pre, post)}
  -- the catalogue equals the pre-image (a clean build at ${prev.version})
${digestChecks(pre.digests, 'R2_PRE_DIGEST')}
end $centres_pre$;
-- §4 migration ${version}_${name}, verbatim
${body}
-- §5 ledger row; created_by copied from row ${prev.version} where the ledger has that column
-- (a hosted ledger has it; a ledger written by the local CLI does not)
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${lit(version)}, ${lit(name)}, array[$${tag}$${text}$${tag}$]);
do $centres_ledger$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'supabase_migrations'
             and table_name = 'schema_migrations' and column_name = 'created_by') then
    execute 'update supabase_migrations.schema_migrations set created_by = (select p.created_by from supabase_migrations.schema_migrations p where p.version = ''${prev.version}'') where version = ''${version}''';
  end if;
end $centres_ledger$;
-- §6 postconditions
do $centres_post$
declare v_digest jsonb; v_same boolean; v_path text; v_known boolean;
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> ${before.length + 1} then
    raise exception 'R2_POST_LEDGER: the ledger does not hold one more row' using errcode = 'P0001';
  end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version = ${lit(version)}
                 and array_length(statements, 1) = 1 and md5(statements[1]) = ${lit(md5)}) then
    raise exception 'R2_POST_MD5: the stored text is not the reviewed file' using errcode = 'P0001';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'supabase_migrations'
             and table_name = 'schema_migrations' and column_name = 'created_by') then
    execute 'select (select created_by from supabase_migrations.schema_migrations where version = ''${version}'') is not distinct from (select created_by from supabase_migrations.schema_migrations where version = ''${prev.version}'')' into v_same;
    if not v_same then
      raise exception 'R2_POST_CREATED_BY: created_by was not copied from row ${prev.version}' using errcode = 'P0001';
    end if;
  end if;
  if (select count(*) from centre_security.deployment where centre_key = '${PLACEHOLDER}' and state = '${expect}') <> 1 then
    raise exception 'R2_POST_MARK: the mark changed' using errcode = 'P0001';
  end if;
  -- the catalogue equals a clean build at ${version}
${digestChecks(post.digests, 'R2_POST_DIGEST')}
end $centres_post$;
-- §6 functional probes${probes ? '' : ': none'}
${probes.trim()}
-- §7 ending
`;
  const dryrun = `${head('dry run')}do $centres_dry$ begin raise exception 'DRYRUN_OK all ${version} guards passed; centre=${PLACEHOLDER}'; end $centres_dry$;\nrollback;\n`;
  const apply = `${head('apply')}commit;\n`;
  return { version, name, prev: prev.version, md5, blob, expect, dryrun, apply, sha256: sha256(`${dryrun}\0${apply}`) };
}

// One centre's file: the template with its key filled in. The key is the only difference.
export function renderWrapper(template, key) {
  if (!CENTRE_KEY.test(String(key))) refuse('centre-key-form', 'not a centre key');
  if (!template.includes(PLACEHOLDER)) refuse('wrapper-form', 'the wrapper has no place for the centre key');
  const out = template.split(PLACEHOLDER).join(key);
  if (out.includes('{{')) refuse('wrapper-form', 'the wrapper holds another placeholder');
  return out;
}

// Reads a written pair back and checks it against its manifest (the approval names its SHA-256).
export function loadWrapper(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'wrapper.json'), 'utf8'));
  const dryrun = readFileSync(join(dir, `${manifest.version}_${manifest.name}.dryrun.sql`), 'utf8');
  const apply = readFileSync(join(dir, `${manifest.version}_${manifest.name}.apply.sql`), 'utf8');
  if (sha256(`${dryrun}\0${apply}`) !== manifest.sha256) refuse('wrapper-differs', 'the wrapper files differ from their manifest');
  return { ...manifest, dryrun, apply };
}

function parseArgs(argv) {
  const a = {};
  const names = { '--migration': 'migration', '--pre': 'pre', '--post': 'post', '--out': 'out', '--probes': 'probes', '--expect': 'expect', '--statement-timeout': 'statementTimeout', '--migrations-dir': 'migrationsDir' };
  for (let i = 0; i < argv.length; i += 2) {
    if (!names[argv[i]] || argv[i + 1] === undefined) refuse('usage', `unknown or incomplete option ${argv[i]}`);
    a[names[argv[i]]] = argv[i + 1];
  }
  if (!a.migration || !a.pre || !a.post || !a.out) refuse('usage', 'make-wrapper.mjs --migration <file> --pre <digests.json> --post <digests.json> --out <folder>');
  return a;
}

export function main(argv, io = console) {
  const a = parseArgs(argv);
  const w = makeWrapper({
    migrationFile: resolve(a.migration), pre: loadDigests(a.pre, 'pre-image'), post: loadDigests(a.post, 'post-image'),
    probes: a.probes ? readFileSync(resolve(a.probes), 'utf8') : '', expect: a.expect || 'live',
    statementTimeout: a.statementTimeout || '60s', migrationsDir: a.migrationsDir ? resolve(a.migrationsDir) : MIGRATIONS_DIR,
  });
  const out = resolve(a.out);
  if (existsSync(join(out, 'wrapper.json'))) refuse('wrapper-exists', 'the folder already holds a wrapper');
  mkdirSync(out, { recursive: true, mode: 0o700 });
  writeFileSync(join(out, `${w.version}_${w.name}.dryrun.sql`), w.dryrun, { mode: 0o600 });
  writeFileSync(join(out, `${w.version}_${w.name}.apply.sql`), w.apply, { mode: 0o600 });
  writeFileSync(join(out, 'wrapper.json'), `${JSON.stringify({ version: w.version, name: w.name, prev: w.prev, migration_md5: w.md5, migration_blob: w.blob, expect: w.expect, sha256: w.sha256 }, null, 2)}\n`, { mode: 0o600 });
  io.log(`wrapper ${w.version}_${w.name}: sha256 ${w.sha256}`);
  return w;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(error instanceof CentresRefusal ? error.message : `make-wrapper: ${error.message}`);
    process.exit(error instanceof CentresRefusal ? 3 : 1);
  }
}
