// The SQL of `centres new` and `centres repair` (plan NCS-r3, « The new center script », « The build
// (N2) », « How a script chooses and checks its target » rules 3 and 4, invariants 1, 4, 9 and 11;
// review notes 1, 2 and 6).
//
// Every file that writes in a database is ONE transaction that starts with a check inside the database:
//  * « blank » (the build and the opening): no account, a ledger that is an exact beginning of the
//    repository (each row holding its file's whole text), no mark or the starting mark;
//  * the handshake (every later step): the mark names the centre in the expected state, holds the
//    sheet's fingerprint, the steps recorded so far are exactly the expected ones, and the ledger is at
//    the fleet's ceiling.
// A step's dry form ends in `raise exception 'DRYRUN_OK …'` (the hosted transport drops notices, so the
// sentinel is the only proof every check passed) and is rolled back; the real form commits.
// Each step record is written with an exact time and the 40-character commit the script runs from; the
// script never writes a word such as « now » where a time is expected.
import { randomBytes } from 'node:crypto';
import { CENTRE_KEY, refuse } from '../lib/register.mjs';

export const lit = s => `'${String(s).replace(/'/g, "''")}'`;
export const jlit = v => `${lit(JSON.stringify(v))}::jsonb`;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const COMMIT = /^[0-9a-f]{40}$/;
export const STEP_ORDER = Object.freeze(['N3', 'N4', 'N5', 'N6', 'N7', 'N8', 'N9', 'N10', 'N11', 'N12', 'N13']);

// A dollar-quote tag that the text does not contain.
export function quoteTag(...texts) {
  let tag;
  do { tag = `centres_${randomBytes(6).toString('hex')}`; } while (texts.some(t => t.includes(tag)));
  return tag;
}

// ── Pieces ────────────────────────────────────────────────────────────────────
export function stepRecord(name, { at, commit }) {
  if (!/^N\d{1,2}$/.test(name)) refuse('step-form', `${name} is not a step name`);
  if (!ISO.test(at) || Number.isNaN(Date.parse(at))) refuse('step-form', 'a step time is an exact UTC timestamp');
  if (!COMMIT.test(commit)) refuse('step-form', 'a step record names the 40-character commit the script runs from');
  return { name, at, commit };
}
const appendStep = record => `update centre_security.deployment set steps = steps || jsonb_build_array(${jlit(record)});`;

// The ending of a file: the dry form raises the sentinel (and the file's rollback is never reached, the
// transaction being aborted; the connection ends it), the real form commits.
export function ending(dry, label, key) {
  if (!CENTRE_KEY.test(key)) refuse('centre-key-form', 'not a centre key');
  return dry
    ? `do $centres_dry$ begin raise exception 'DRYRUN_OK ${label}; centre=${key}'; end $centres_dry$;\nrollback;\n`
    : 'commit;\n';
}
export const dryOk = (out, label, key) => new RegExp(`DRYRUN_OK ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}; centre=${key}(\\b|$)`).test(String(out));
// The first check that stopped a file, never the file's text (a secret may be in it).
export function stopName(out) {
  const s = String(out);
  return /NEW_[A-Z0-9_]+|DRYRUN_OK|R2_(PRE|POST)_[A-Z_]+/.exec(s)?.[0]
    || (/centre mark: [^\n]{0,120}/.exec(s)?.[0])
    || (/ERROR:\s+([0-9A-Z]{5}:\s*)?([^\n]{0,80})/.exec(s)?.[2] ?? 'error').replace(/\$[A-Za-z0-9_]*\$[\s\S]*/, '').slice(0, 80);
}

// « Blank » (plan « The build (N2) »): checked at the start of each file's transaction.
//   expected: the rows the ledger must hold, as « version:name:md5 of the file », in order;
//   markAllowed: whether the mark's table may exist (the file being applied comes after the mark's).
export function blankCheck({ expected, markAllowed }) {
  const rows = expected.length ? `array[${expected.map(lit).join(', ')}]::text[]` : `'{}'::text[]`;
  return `do $centres_blank$
declare v_rows text[];
begin
  perform pg_advisory_xact_lock(hashtextextended('centres:new', 0));
  if exists (select 1 from auth.users) then
    raise exception 'NEW_BLANK_ACCOUNT: the database holds an account; it is not blank' using errcode = 'P0001';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    v_rows := '{}'::text[];
  else
    execute 'select coalesce(array_agg(version || '':'' || coalesce(name, '''') || '':'' || case when array_length(statements, 1) = 1 then md5(statements[1]) else ''parts'' end order by version), ''{}''::text[]) from supabase_migrations.schema_migrations' into v_rows;
  end if;
  if v_rows is distinct from ${rows} then
    raise exception 'NEW_BLANK_LEDGER: the ledger is not an exact beginning of the repository (each row holding its file)' using errcode = 'P0001';
  end if;
  if to_regclass('centre_security.deployment') is not null then
    if not ${markAllowed ? 'true' : 'false'} then
      raise exception 'NEW_BLANK_MARK: a mark exists before the migration that creates it' using errcode = 'P0001';
    end if;
    if (select count(*) from centre_security.deployment) <> 1 or not exists (select 1 from centre_security.deployment
        where centre_key is null and state = 'live' and sheet_sha256 is null and steps = '[]'::jsonb and opened_at is null and sealed_at is null) then
      raise exception 'NEW_BLANK_MARK: the mark is not the starting mark' using errcode = 'P0001';
    end if;
  elsif ${markAllowed ? 'true' : 'false'} then
    raise exception 'NEW_BLANK_MARK: the mark is missing after the migration that creates it' using errcode = 'P0001';
  end if;
end $centres_blank$;`;
}

// The handshake of every step after the opening (and of repair, catch-up and the proof's transaction).
export function handshake({ key, state, sheetSha256 = null, steps = null, ceiling }) {
  if (!CENTRE_KEY.test(key)) refuse('centre-key-form', 'not a centre key');
  if (!['setup', 'live'].includes(state)) refuse('usage', 'a handshake expects setup or live');
  if (!/^\d{3,14}$/.test(String(ceiling))) refuse('usage', 'a handshake names the fleet\'s ceiling');
  return `do $centres_handshake$
declare v_key text; v_state text; v_sheet text; v_steps jsonb;
begin
  if to_regclass('centre_security.deployment') is null then
    raise exception 'NEW_HANDSHAKE: the database has no mark' using errcode = 'P0001';
  end if;
  select centre_key, state, sheet_sha256, steps into v_key, v_state, v_sheet, v_steps from centre_security.deployment for update;
  if v_key is distinct from ${lit(key)} or v_state is distinct from ${lit(state)} then
    raise exception 'NEW_HANDSHAKE: the mark is not centre ${key} in state ${state}' using errcode = 'P0001';
  end if;
${sheetSha256 === null ? '' : `  if v_sheet is distinct from ${lit(sheetSha256)} then
    raise exception 'NEW_SHEET: the sheet''s fingerprint differs from the one recorded at the opening' using errcode = 'P0001';
  end if;
`}${steps === null ? '' : `  if (select coalesce(jsonb_agg(e->'name' order by n), '[]'::jsonb) from jsonb_array_elements(v_steps) with ordinality x(e, n)) is distinct from ${jlit(steps)} then
    raise exception 'NEW_STEPS: the steps recorded are not the expected ones' using errcode = 'P0001';
  end if;
`}  if (select max(version) from supabase_migrations.schema_migrations) is distinct from ${lit(ceiling)} then
    raise exception 'NEW_CEILING: the centre is not at the fleet''s ceiling (${ceiling})' using errcode = 'P0001';
  end if;
end $centres_handshake$;`;
}

const head = (what, key) => `-- centres new: ${what} (${key}), generated by scripts/centres; one transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s';
`;

// ── N2: one file of the build ─────────────────────────────────────────────────
export function buildFile({ version, name, text, body, expected, markAllowed }) {
  const tag = quoteTag(text, body);
  return `-- centres new: build ${version}_${name}, generated by scripts/centres; one transaction.
begin;
set local lock_timeout = '5s';
${blankCheck({ expected, markAllowed })}
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
-- migration ${version}_${name}, verbatim
${body}
-- ledger row: the file's whole text, as the release wrapper writes it
insert into supabase_migrations.schema_migrations (version, name, statements) values (${lit(version)}, ${lit(name)}, array[$${tag}$${text}$${tag}$]);
commit;
`;
}

// ── N3: the opening ───────────────────────────────────────────────────────────
export function openFile({ key, sheetSha256, expected, record, dry }) {
  if (!/^[0-9a-f]{64}$/.test(sheetSha256)) refuse('sheet-form', 'the sheet fingerprint is a SHA-256');
  return `${head('N3 open', key)}${blankCheck({ expected, markAllowed: true })}
update centre_security.deployment set state = 'setup', centre_key = ${lit(key)}, sheet_sha256 = ${lit(sheetSha256)};
${appendStep(record)}
${ending(dry, 'N3', key)}`;
}

// A step record alone (an owner's step confirmed by the script, a platform step read back, the proof).
export function recordFile({ key, sheetSha256, steps, ceiling, record, dry }) {
  return `${head(`record ${record.name}`, key)}${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
${appendStep(record)}
${ending(dry, record.name, key)}`;
}

// ── N4: the operator-only values ──────────────────────────────────────────────
export function operatorFile({ key, sheetSha256, steps, ceiling, record, dry, sheet, reference }) {
  // The switches turned on: the sheet's modules, plus « online » when the sheet's add-on field is true
  // (CRF-r2; the sheet's list never names « online », so the add-on has one place only).
  const on = [...sheet.modules, ...(sheet.online ? ['online'] : [])];
  const all = reference.modules;
  const online = reference.online_programmes;
  const unschedule = reference.jobs.unschedule;
  const oldKeys = reference.old_settings.keys;
  return `${head('N4 operator values', key)}${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
-- R1: the nine switches; every module not on the sheet off and not available (the CRM always off; « online » from the sheet's add-on field)
do $centres_n4$
declare v_last bigint;
begin
  if (select array_agg(module_key order by module_key) from public.center_modules) is distinct from ${`array[${[...all].sort().map(lit).join(', ')}]::text[]`} then
    raise exception 'NEW_N4_MODULES: the switches are not the nine of the registry' using errcode = 'P0001';
  end if;
  update public.center_modules m set available = m.module_key = any(${`array[${on.map(lit).join(', ') || "''"}]::text[]`}),
      enabled = m.module_key = any(${`array[${on.map(lit).join(', ') || "''"}]::text[]`}), updated_at = clock_timestamp()
    where (m.available, m.enabled) is distinct from (m.module_key = any(${`array[${on.map(lit).join(', ') || "''"}]::text[]`}), m.module_key = any(${`array[${on.map(lit).join(', ') || "''"}]::text[]`}));
  -- R4: the staff e-mail domain (no command by design)
  update public.centre_identity set staff_email_domain = ${lit(sheet.staff_email_domain)} where singleton and staff_email_domain is distinct from ${lit(sheet.staff_email_domain)};
  -- R15: the counter to 0, guarded: no receipt, and the value 1 the migrations leave (0 when already done)
  if exists (select 1 from public.receipts) then
    raise exception 'NEW_N4_COUNTER: a receipt exists' using errcode = 'P0001';
  end if;
  select last_value into v_last from public.receipt_number_counters where series = 'EH' for update;
  if v_last is null or (select count(*) from public.receipt_number_counters) <> 1 then
    raise exception 'NEW_N4_COUNTER: the counter is not the one row the migrations write' using errcode = 'P0001';
  end if;
  if v_last = 1 then
    update public.receipt_number_counters set last_value = 0, updated_at = clock_timestamp() where series = 'EH';
  elsif v_last <> 0 then
    raise exception 'NEW_N4_COUNTER: the counter is neither 1 nor 0' using errcode = 'P0001';
  end if;
  -- R3: the CRM intake job unscheduled (the two other CRM jobs stay inactive)
${unschedule.map(j => `  if exists (select 1 from cron.job where jobname = ${lit(j)}) then perform cron.unschedule(${lit(j)}); end if;`).join('\n')}
  -- R12: the two online programmes retired (no command can; finding 4)
  if (select count(*) from public.programmes where code = any(${`array[${online.map(lit).join(', ')}]::text[]`}) and system_line = 'online') <> ${online.length} then
    raise exception 'NEW_N4_ONLINE: the online programmes are not the two system lines' using errcode = 'P0001';
  end if;
  update public.programmes set active = false where code = any(${`array[${online.map(lit).join(', ')}]::text[]`}) and system_line = 'online' and active;
${reference.old_settings.removable ? `  -- R13: the old settings rows (the application no longer reads them)
  delete from public.app_config where key = any(${`array[${oldKeys.map(lit).join(', ')}]::text[]`});` : `  -- R13: the old settings rows are KEPT: the application still reads them (finding 8)`}
end $centres_n4$;
${appendStep(record)}
${ending(dry, 'N4', key)}`;
}

// ── N7 (database half) and repair: the two vault entries ──────────────────────
// The token is in this text: it is never written to a file, a log or the screen; the transport sends
// it on psql's standard input (local) or in the body of one HTTPS request (hosted).
export function vaultFile({ key, state, sheetSha256 = null, steps = null, ceiling, record = null, dry, url, token, reference }) {
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?\/[A-Za-z0-9/_-]+$/.test(url)) refuse('vault-form', 'the function address does not have the expected form');
  if (!/^[0-9a-f]{64}$/.test(token)) refuse('vault-form', 'the call token is 32 random bytes in hex');
  const { url_name: un, token_name: tn } = reference.vault;
  const tag = quoteTag(url, token);
  return `${head(`vault (${state})`, key)}${handshake({ key, state, sheetSha256, steps, ceiling })}
do $centres_vault$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = ${lit(un)};
  if v_id is null then perform vault.create_secret($${tag}$${url}$${tag}$, ${lit(un)}, 'receipt e-mail function address (centres new)');
  else perform vault.update_secret(v_id, $${tag}$${url}$${tag}$, ${lit(un)}); end if;
  select id into v_id from vault.secrets where name = ${lit(tn)};
  if v_id is null then perform vault.create_secret($${tag}$${token}$${tag}$, ${lit(tn)}, 'receipt e-mail function call token (centres new)');
  else perform vault.update_secret(v_id, $${tag}$${token}$${tag}$, ${lit(tn)}); end if;
  if (select count(*) from vault.secrets where name in (${lit(un)}, ${lit(tn)})) <> 2 then
    raise exception 'NEW_VAULT: the two entries are not there' using errcode = 'P0001';
  end if;
end $centres_vault$;
${record ? appendStep(record) : '-- (repair: no step record; the mark is sealed)'}
${ending(dry, state === 'live' ? 'REPAIR_VAULT' : 'N7', key)}`;
}

// ── N10: the handover settings, in the first director's name ─────────────────
// Security point 3 and review note 2: the request's identity is set to the one director profile inside
// this one transaction, on a database in set-up, under the handshake.
const ACT = `create function pg_temp.centres_act() returns void language plpgsql as $centres_f$
declare v_id uuid;
begin
  execute 'reset role';
  select id into v_id from public.profiles where role = 'director';
  if v_id is null or (select count(*) from public.profiles) <> 1 then
    raise exception 'NEW_DIRECTOR: there is not exactly one profile, a director' using errcode = 'P0001';
  end if;
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $centres_f$;
create function pg_temp.centres_owner() returns void language plpgsql as $centres_f$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $centres_f$;
grant execute on function pg_temp.centres_act(), pg_temp.centres_owner() to authenticated;`;

function listCommands(sheet) {
  const out = [];
  const call = (reads, statement) => out.push(`do $centres_l$ declare v_ver bigint; begin
${reads ? `  ${reads}\n` : ''}  perform pg_temp.centres_act();
  perform ${statement};
  perform pg_temp.centres_owner();
end $centres_l$;`);
  const pver = code => `select version into v_ver from public.programmes where code = ${lit(code)};`;
  for (const p of sheet.programmes) {
    call(null, `public.catalogue_add_programme(${jlit({ label: p.label, audience: p.audience, dates_required: p.dates_required, individual: p.individual, crm_selectable: p.crm_selectable, enrollable: p.enrollable })})`);
    for (const level of p.levels) call(pver(p.label), `public.catalogue_add_level(${lit(p.label)}, v_ver, ${lit(level)})`);
  }
  call(pver(sheet.default_programme), `public.catalogue_save_programme(${lit(sheet.default_programme)}, v_ver, ${jlit({ is_default: true })})`);
  for (const b of sheet.age_bands) call(null, `public.catalogue_add_age_band(${jlit({ label: b.label, min_age: b.min_age, max_age: b.max_age, is_child: b.is_child })})`);
  for (const t of sheet.terms) call(null, `public.catalogue_add_term(${jlit({ name: t })})`);
  call(`select version into v_ver from public.terms where name = ${lit(sheet.current_term)};`, `public.catalogue_save_term(${lit(sheet.current_term)}, v_ver, ${jlit({ is_current: true })})`);
  // The starting items the sheet did not choose: deleted (nothing uses them in an empty database).
  const labels = `array[${sheet.programmes.map(p => lit(p.label)).join(', ')}]::text[]`;
  const bands = `array[${sheet.age_bands.map(b => lit(b.label)).join(', ')}]::text[]`;
  const terms = `array[${sheet.terms.map(lit).join(', ')}]::text[]`;
  out.push(`do $centres_l$ declare r record; begin
  for r in select code, version from public.programmes where system_line is null and code <> all(${labels}) order by code loop
    perform pg_temp.centres_act(); perform public.catalogue_delete_programme(r.code, r.version); perform pg_temp.centres_owner();
  end loop;
  for r in select code, version from public.age_bands where code <> all(${bands}) order by code loop
    perform pg_temp.centres_act(); perform public.catalogue_delete_age_band(r.code, r.version); perform pg_temp.centres_owner();
  end loop;
  for r in select name, version from public.terms where name <> all(${terms}) order by name loop
    perform pg_temp.centres_act(); perform public.catalogue_delete_term(r.name, r.version); perform pg_temp.centres_owner();
  end loop;
end $centres_l$;`);
  return out.join('\n');
}

export function handoverFile({ key, sheetSha256, steps, ceiling, record, dry, sheet, logo, reference }) {
  if (!/^[0-9a-f]+$/.test(logo.bytes.toString('hex'))) refuse('sheet-logo', 'logo bytes');
  return `${head('N10 handover', key)}${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
${ACT}
-- exactly one account and one profile, « pending » (or already promoted by this same step), promoted to director
do $centres_n10$
begin
  if (select count(*) from auth.users) <> 1 or (select count(*) from public.profiles) <> 1 then
    raise exception 'NEW_N10_ACCOUNTS: more than one account, or none' using errcode = 'P0001';
  end if;
  if (select role from public.profiles) not in ('pending', 'director') then
    raise exception 'NEW_N10_ACCOUNTS: the one profile is neither pending nor director' using errcode = 'P0001';
  end if;
  update public.profiles set role = 'director' where role = 'pending';
end $centres_n10$;
-- R4: identity and logo (set_centre_identity, set_centre_logo)
do $centres_l$ declare v_upd timestamptz; begin
  select updated_at into v_upd from public.centre_identity where singleton;
  perform pg_temp.centres_act();
  perform public.set_centre_identity(${jlit(sheet.identity)}, v_upd);
  perform pg_temp.centres_owner();
  select updated_at into v_upd from public.centre_logo where singleton;
  perform pg_temp.centres_act();
  perform public.set_centre_logo(decode(${lit(logo.bytes.toString('hex'))}, 'hex'), ${lit(logo.mime)}, ${logo.width}, ${logo.height}, v_upd);
  perform pg_temp.centres_owner();
end $centres_l$;
-- R7: receipt settings (set_receipt_settings)
do $centres_l$ declare v_upd timestamptz; begin
  select updated_at into v_upd from public.receipt_settings where singleton;
  perform pg_temp.centres_act();
  perform public.set_receipt_settings(${jlit(sheet.receipt)}, v_upd);
  perform pg_temp.centres_owner();
end $centres_l$;
-- R9–R11, R14: the lists (the director's commands)
${listCommands(sheet)}
-- R2: the opening hours (crm_create_followup_policy)
do $centres_l$ begin
  perform pg_temp.centres_act();
  perform public.crm_create_followup_policy(gen_random_uuid(), ${jlit({ weekly_hours: sheet.opening_hours, attempt_offsets: reference.crm_policy.attempt_offsets })});
  perform pg_temp.centres_owner();
end $centres_l$;
-- read back in the same transaction
do $centres_n10$
begin
  if (select count(*) from public.activity_log where actor_id = (select id from public.profiles)) < 1 then
    raise exception 'NEW_N10_READBACK: the activity log holds no entry of the director' using errcode = 'P0001';
  end if;
  if (select sha256 from public.centre_logo) is distinct from ${lit(logo.sha256)} then
    raise exception 'NEW_N10_READBACK: the logo' using errcode = 'P0001';
  end if;
  if (select number_prefix from public.receipt_settings) is distinct from ${lit(sheet.receipt.number_prefix)} then
    raise exception 'NEW_N10_READBACK: the receipt prefix' using errcode = 'P0001';
  end if;
  if (select count(*) from public.crm_followup_policies) <> 1 then
    raise exception 'NEW_N10_READBACK: the opening hours' using errcode = 'P0001';
  end if;
end $centres_n10$;
${appendStep(record)}
${ending(dry, 'N10', key)}`;
}

// ── N12: the readiness proof's one writing part, always cancelled ─────────────
// Invented data in the first director's name: a learner, a group, a payment that records the enrollment
// and its receipt (number <prefix>-<year>-00001, the receipt e-mail call queued inside this transaction
// and cancelled with it), a placement-test booking inside the opening hours. It ends in DRYRUN_OK and
// is rolled back in BOTH forms: there is no real form.
export function proofTransaction({ key, sheetSha256, steps, ceiling, sheet, reference, email }) {
  const def = sheet.programmes.find(p => p.label === sheet.default_programme);
  const days = Object.entries(sheet.opening_hours).filter(([, w]) => w.length).map(([d, w]) => [Number(d), w[0][0]]);
  const window = jlit(Object.fromEntries(days));
  const bandFor = sheet.age_bands.find(b => (def.audience === 'adultes' ? b.min_age >= 18 || b.max_age >= 30 : b.is_child)) || sheet.age_bands[0];
  const born = `make_date(extract(year from v_today)::int - ${Math.max(bandFor.min_age, 1)} - 1, 1, 15)`;
  return `${head('N12 readiness proof (always cancelled)', key)}${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
${ACT}
create temp table centres_proof(k text primary key, v text) on commit drop;
grant all on centres_proof to authenticated;
do $centres_p$
declare v_student uuid := gen_random_uuid(); v_group uuid := gen_random_uuid(); v_pay jsonb; v_number text; v_status text;
  v_year text; v_counter bigint; v_queue bigint; v_day date; v_hour text; v_hours jsonb := ${window};
  v_today date := academic_security.today(); v_bdate date := public.business_date(clock_timestamp());
begin
  select last_value into v_counter from public.receipt_number_counters where series = 'EH';
  select count(*) into v_queue from net.http_request_queue;
  v_year := academic_security.school_year_on(v_today);
  -- the next day the centre is open, at the start of its first window
  select g::date, v_hours ->> extract(isodow from g)::text into v_day, v_hour
    from generate_series(v_today + 1, v_today + 8, interval '1 day') g
    where v_hours ? extract(isodow from g)::text order by g limit 1;
  perform pg_temp.centres_act();
  -- the learner, as the director's student form writes it (the director has no desk command for it)
  insert into public.students(id, full_name, session_type, niveau_cefr, age_category, email, date_naissance)
    values (v_student, 'Apprenant de preuve', ${lit(def.label)}, ${lit(def.levels[0])}, ${lit(bandFor.label)}, ${lit(email)}, ${born});
  insert into public.groups(id, name, session_type, niveau, annee, capacite_max${def.dates_required ? ', date_debut, date_fin' : ''})
    values (v_group, 'Groupe de preuve', ${lit(def.label)}, ${lit(def.levels[0])}, v_year, ${def.individual ? 1 : 10}${def.dates_required ? ', v_today, v_today + 30' : ''});
  v_pay := public.create_charge_payment(jsonb_build_object('student_id', v_student, 'session_type', ${lit(def.label)},
    'school_year', v_year, 'level', ${lit(def.levels[0])}, 'gross_amount', 1000, 'payment_amount', 100, 'payment_method', 'Espèces',
    'payment_date', v_bdate, 'idempotency_key', gen_random_uuid(),
    'request_email', true, 'email_recipient', ${lit(email)}));
  perform public.book_student_placement_test(gen_random_uuid(), jsonb_build_object('student_id', v_student, 'date_test', v_day, 'heure', v_hour, 'examinateur', 'Examinateur de preuve'));
  perform pg_temp.centres_owner();
  select receipt_number, email_delivery_status into v_number, v_status from public.receipts where id = (v_pay ->> 'receipt_id')::uuid;
  if v_number is distinct from ${lit(sheet.receipt.number_prefix)} || '-' || to_char(v_bdate, 'YYYY') || '-00001' then
    raise exception 'NEW_PROOF_NUMBER: the first receipt is not <prefix>-<year>-00001' using errcode = 'P0001';
  end if;
  if v_counter is distinct from 0 then
    raise exception 'NEW_PROOF_COUNTER: the counter was not at 0 before the proof' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.enrollments where student_id = v_student and status = 'Confirmed') then
    raise exception 'NEW_PROOF_ENROLLMENT: the payment did not record the enrollment' using errcode = 'P0001';
  end if;
  if v_status is distinct from 'queued' or (select count(*) from net.http_request_queue) <> v_queue + 1 then
    raise exception 'NEW_PROOF_QUEUE: the receipt e-mail call was not queued in this transaction (%)', v_status using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.placement_tests where student_id = v_student and date_test = v_day) then
    raise exception 'NEW_PROOF_BOOKING: the placement test was not booked inside the opening hours' using errcode = 'P0001';
  end if;
end $centres_p$;
do $centres_dry$ begin raise exception 'DRYRUN_OK N12 proof; centre=${key}'; end $centres_dry$;
rollback;
`;
}

// ── N13: the seal, with the last step's record in the same update (review note 6) ──
export function sealFile({ key, sheetSha256, steps, ceiling, record, dry }) {
  return `${head('N13 seal', key)}${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
update centre_security.deployment set state = 'live', steps = steps || jsonb_build_array(${jlit(record)});
${ending(dry, 'N13', key)}`;
}
