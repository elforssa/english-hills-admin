// The readiness proof (plan NCS-r3, « The readiness proof », N12; R1–R16; review note 2; notes of the PR 1
// review: the guard counts a counter at 1 as empty, so the proof checks that the first receipt is
// <prefix>-<year>-00001 AND that the counter is unchanged afterwards).
//
// It answers one question: can this centre be handed over? Every part is a read except two
// transactions that are always cancelled (sql.mjs proofTransaction, and groupCategoryTransaction below
// since migration 152), which run only on a centre in setup under the handshake. The parts:
//   database   ledger, nine digests, R1–R16 one named check each, accounts, business rows, seed values
//   cancelled  a learner, a group, a payment that records the enrollment, its receipt, a booking
//              and, apart, a group with the centre's own age band as its category (plan GCI-r1)
//   platform   Auth settings and templates, the function, the scheduled jobs (hosted centres)
//   web        the sign-in page, a protected page, headers, CRM schedulers, host-only cookies
//   hosting    with the centre's hosting token: Ready on the commit, Production only, no preview
// Not proven, and said so: the two e-mail keys and the delivery of the access e-mail (risk 7).
import { CentresRefusal, refuse } from './lib/register.mjs';
import { knownAllowed, knownLine } from './lib/known-differences.mjs';
import { compareDigests, ledgerDifferences, observeDatabase, repoMigrations } from './status.mjs';
import { checkHosting, showsName, wholeDomainCookies } from './steps/hosting.mjs';
import { authSettingsBody } from './steps/platform.mjs';
import { homeSeed } from './steps/sheet.mjs';
import { dryOk, handshake, lit, proofTransaction, stopName } from './steps/sql.mjs';

// Every table of the public schema is in exactly one of the two lists below (review note 3 of #274's
// review): the test `business-tables-complete` reads the schema at the ceiling and fails for a table in
// neither, in both, or listed but absent, so a new table cannot be missed silently.
//
// The tables whose rows are the centre's business: zero rows before the handover.
export const BUSINESS_TABLES = Object.freeze([
  // people, groups and teaching
  'students', 'groups', 'enrollments', 'teachers', 'family_links', 'authorized_adults', 'dismissal_logs', 'attendance',
  'assessments', 'certificates', 'portfolios', 'placement_tests', 'person_match_decisions', 'student_merge_journal', 'pending_roles',
  // money
  'charges', 'receipts', 'financial_events', 'financial_requests', 'report_exclusions',
  // messages
  'messages', 'announcements', 'notifications',
  // files
  'storage_assets', 'storage_asset_bindings',
  // online classes
  'online_courses', 'online_lessons', 'online_lesson_patterns', 'online_lesson_guests', 'online_attendance', 'online_consents',
  'online_join_events', 'online_join_tokens', 'online_session_events', 'online_webhook_refusals',
  // CRM
  'crm_leads', 'crm_contacts', 'crm_activities', 'crm_tasks', 'crm_submissions', 'crm_submission_attribution', 'crm_revenue_entries',
  'crm_charge_reservations', 'crm_data_step_journal', 'crm_external_deliveries', 'crm_external_delivery_attempts',
  'crm_form_mappings', 'crm_ingestion_jobs', 'crm_integration_connections', 'crm_meta_daily_insights', 'crm_meta_objects',
  'crm_meta_reconciliation_state', 'crm_meta_sync_runs',
  'crm_lifecycle_activation_epochs', 'crm_lifecycle_eligibility_checks', 'crm_lifecycle_eligibility_evidence', 'crm_lifecycle_eligibility_policies',
  'crm_lifecycle_identity_links', 'crm_lifecycle_pending_intents', 'crm_lifecycle_producer_boundaries', 'crm_lifecycle_producer_ownership',
  'crm_lifecycle_retry_audit', 'crm_lifecycle_sharing_stop_audit', 'crm_lifecycle_sharing_stops', 'crm_lifecycle_stop_carries',
  'crm_lifecycle_stop_exclusions', 'crm_lifecycle_stop_handoffs',
]);
// The explicit exceptions, each with its reason: rows that a centre ready for handover has by design.
export const NOT_BUSINESS_TABLES = Object.freeze({
  // Settings and lists: seeded by the migrations, or written by N4 and N10 from the sheet (R1–R16 check them).
  acquisition_sources: 'a list (R9–R11)', age_bands: 'a list (R9–R11)', app_config: 'settings (R13)', center_modules: 'the switches (R1)',
  centre_identity: 'the identity (R4)', centre_logo: 'the logo (R4)', charge_discount_reasons: 'a list (R9–R11)', crm_close_reasons: 'a list (R9–R11)',
  crm_followup_policies: 'the follow-up rule, written at N10 (R14)', levels: 'the levels (R9–R11)', programme_levels: 'the levels of each programme (R9–R11)',
  programme_prices: 'a price list, no row seeded (R9–R11)', programmes: 'the programmes (R9–R11)', receipt_number_counters: 'the counter at 0 (R15)',
  receipt_settings: 'the receipt settings (R7)', terms: 'the terms (R9–R11)',
  // System rows of the CRM lifecycle, one each, seeded by the migrations.
  crm_lifecycle_provider_contracts: 'a system row seeded by the migrations', crm_lifecycle_scheduler_health: 'a system row seeded by the migrations',
  // Accounts and their journal: checked by their own lines (one account, one director profile; N10's entries).
  profiles: 'the one director profile (accounts line)', activity_log: 'N10\'s entries in the director\'s name (R4 read back)',
  crm_command_requests: 'the journal of the commands N10 runs in the director\'s name (one row per command, immutable)',
  // Technical counters of the request limits: no business content.
  rate_limits: 'a technical counter', anon_rate_limits: 'a technical counter',
});

// One read of everything the database part compares (no secret leaves the database: the vault address
// is compared inside the query, never returned).
export function factsSql({ reference, vaultNeedle }) {
  const v = reference.vault;
  return `set transaction read only;
select json_build_object(
  'modules', (select json_object_agg(module_key, json_build_array(available, enabled)) from public.center_modules),
  'identity', (select to_jsonb(i) - 'singleton' - 'updated_at' - 'updated_by' from public.centre_identity i),
  'logo_sha256', (select sha256 from public.centre_logo),
  'receipt', (select json_build_object('number_prefix', number_prefix, 'header_line1', header_line1, 'header_line2', header_line2) from public.receipt_settings),
  'counter', (select json_agg(json_build_array(series, last_value)) from public.receipt_number_counters),
  'receipt_rule', (select json_build_object('n', count(*), 'valid', bool_and(convalidated)) from pg_constraint where conname = 'receipts_number_required'),
  'programmes', (select json_agg(json_build_object('code', code, 'label', label_fr, 'audience', audience, 'dates_required', dates_required, 'individual', individual,
      'crm_selectable', crm_selectable, 'enrollable', enrollable, 'is_default', is_default, 'active', active, 'system_line', system_line,
      'levels', (select coalesce(json_agg(level order by sort_order, level), '[]'::json) from public.programme_levels l where l.programme_code = p.code and l.active)) order by code) from public.programmes p),
  'history_levels', (select coalesce(json_agg(name order by name), '[]'::json) from public.levels where history),
  'age_bands', (select coalesce(json_agg(json_build_object('code', code, 'label', label_fr, 'min_age', min_age, 'max_age', max_age, 'is_child', is_child, 'active', active) order by code), '[]'::json) from public.age_bands),
  'terms', (select coalesce(json_agg(json_build_object('name', name, 'active', active, 'is_current', is_current) order by name), '[]'::json) from public.terms),
  'policies', (select json_agg(json_build_object('weekly_hours', weekly_hours, 'author_role', (select role from public.profiles where id = created_by))) from public.crm_followup_policies where retired_at is null),
  'app_config', (select coalesce(json_agg(key order by key), '[]'::json) from public.app_config),
  'accounts', (select count(*) from auth.users),
  'profiles', (select json_build_object('all', count(*), 'director', count(*) filter (where role = 'director')) from public.profiles),
  'business', (select json_object_agg(t, n) from (values ${BUSINESS_TABLES.map(t => `(${lit(t)}, (select count(*) from public.${t}))`).join(', ')}) b(t, n)),
  'vault', json_build_object(
    'url_own', (select position(${lit(vaultNeedle)} in decrypted_secret) > 0 from vault.decrypted_secrets where name = ${lit(v.url_name)}),
    'token_form', (select decrypted_secret ~ '^[0-9a-f]{64}$' from vault.decrypted_secrets where name = ${lit(v.token_name)}),
    'entries', (select count(*) from vault.secrets where name in (${lit(v.url_name)}, ${lit(v.token_name)})))
)::text;`;
}

// The vault form proved before anything depends on it (review I2 of #275, 2026-12-27). The facts decrypt
// two vault entries, which the read-only form's role may not do (lib/transport.mjs), so they go through the
// general form with read_only: true, whose role the platform does not document. This read makes it known and
// proves the facts readable through it BEFORE any write that later needs them: the platform and vault writes
// of N7 and of centres repair, and the proof's cancelled transaction. A refusal comes first, nothing written.
// The only alternatives are write-capable reads or a new database function: the owner's decision, never
// taken here.
export const VAULT_ROLE_SQL = `set transaction read only;
select json_build_object('role', current_user, 'read_only', pg_catalog.current_setting('transaction_read_only'))::text;`;
export function proveFactsReadable(db, { reference, vaultNeedle }) {
  const unreadable = cause => refuse('facts-unreadable', `the proof's facts cannot be read through the vault form (${cause}); nothing was written. Reading them another way (a write-capable read, or a new database function) is the owner's decision: report it`);
  let who, facts;
  try {
    who = JSON.parse(db.readVault(VAULT_ROLE_SQL));
    facts = JSON.parse(db.readVault(factsSql({ reference, vaultNeedle })));
  } catch (error) {
    if (error instanceof CentresRefusal) unreadable(error.message);
    unreadable('the answer is not the expected JSON');
  }
  if (who?.read_only !== 'on') unreadable('its transaction is not read-only');
  if (!facts || typeof facts !== 'object' || typeof facts.vault !== 'object' || facts.vault === null) unreadable('the answer does not hold the facts');
  const role = /^[a-z_][a-z0-9_]{0,62}$/.test(String(who.role)) ? who.role : 'another role';
  return { role, facts, line: `the vault form reads the proof's facts as ${role}, read-only` };
}

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// R1–R16 as named checks against the sheet (and R14 against the sheet, never against a list of names).
export function requirementChecks(f, { sheet, reference, jobs, platformLines = {}, hostingLines = {} }) {
  const seed = homeSeed();
  const out = [];
  const check = (name, ok, what) => out.push({ name, ok: ok === true ? true : ok === 'waiting' ? 'waiting' : false, what });
  // R1
  // « online » follows the sheet's add-on field, every other switch the sheet's list (CRF-r2).
  const wanted = Object.fromEntries(reference.modules.map(m => [m, (m === 'online' ? sheet.online === true : sheet.modules.includes(m)) ? [true, true] : [false, false]]));
  check('R1', eq(Object.fromEntries(Object.entries(f.modules).sort()), Object.fromEntries(Object.entries(wanted).sort())) && f.modules.crm?.[0] === false && f.modules.crm?.[1] === false,
    'the nine switches equal the sheet (« online » its add-on field); the CRM is off');
  // R2
  const pol = f.policies || [];
  check('R2', pol.length === 1 && pol[0].author_role === 'director' && eq(pol[0].weekly_hours, sheet.opening_hours), 'one current opening-hours policy, the sheet\'s, written by the director (the booking is in the cancelled transaction)');
  // R3
  const expectJobs = reference.jobs.expected.map(j => ({ name: j.name, active: j.active }));
  check('R3', eq(jobs, expectJobs), `the scheduled jobs equal the expected list (${expectJobs.length})`);
  // R4
  const idOk = Object.entries(sheet.identity).every(([k, val]) => (f.identity[k] ?? '') === val) && f.identity.staff_email_domain === sheet.staff_email_domain;
  const noSeed = !seed.identityValues.some(([k, val]) => f.identity[k] === val) && !seed.domains.includes(String(f.identity.staff_email_domain).toLowerCase());
  check('R4', idOk && noSeed, 'identity and staff domain equal the sheet; no field equals the home centre\'s seed');
  check('R4.logo', f.logo_sha256 === sheet.logo.sha256 && f.logo_sha256 !== seed.logoSha256, 'the logo\'s fingerprint equals the sheet\'s file');
  // R5, R6: platform (hosted); a local stack has none
  check('R5', platformLines.R5 ?? false, 'the Auth templates and subjects equal the rendering, no home-centre name');
  check('R6', platformLines.R6 ?? false, 'the site and return addresses; the hosting\'s setting names; the public pages on the address');
  // R7, R15
  check('R7', f.receipt.number_prefix === sheet.receipt.number_prefix && f.receipt.number_prefix !== seed.receipt.number_prefix
    && f.receipt.header_line1 === sheet.receipt.header_line1 && f.receipt.header_line2 === sheet.receipt.header_line2 && f.business.receipts === 0,
  'the receipt prefix and lines equal the sheet, the prefix is not the home centre\'s; zero receipts');
  check('R15', eq(f.counter, [['EH', 0]]), 'the counter is at 0 (the first receipt is 00001, drawn in the cancelled transaction)');
  // R8
  check('R8', f.receipt_rule.n === 1 && f.receipt_rule.valid === true, 'receipts_number_required exists and is valid');
  // R9, R10, R11, R14
  const own = f.programmes.filter(p => p.system_line === null);
  const sys = f.programmes.filter(p => p.system_line !== null);
  const progOk = own.length === sheet.programmes.length && sheet.programmes.every(sp => {
    const p = own.find(x => x.label === sp.label);
    return p && p.audience === sp.audience && p.dates_required === sp.dates_required && p.individual === sp.individual
      && p.crm_selectable === sp.crm_selectable && p.enrollable === sp.enrollable && p.active && eq(p.levels, sp.levels);
  });
  const bandsOk = f.age_bands.length === sheet.age_bands.length && sheet.age_bands.every(sb => f.age_bands.some(b => b.label === sb.label && b.min_age === sb.min_age && b.max_age === sb.max_age && b.is_child === sb.is_child && b.active));
  const termsOk = f.terms.length === sheet.terms.length && sheet.terms.every(n => f.terms.some(t => t.name === n && t.active));
  check('R9', progOk && bandsOk && termsOk, 'programmes (with levels), age bands and terms equal the sheet exactly');
  check('R10', eq(sys.map(p => p.code).sort(), [...seed.systemProgrammes].sort()) && f.history_levels.includes('CECRL'), 'the four system lines and the history level CECRL are present');
  const defaults = f.programmes.filter(p => p.is_default);
  const current = f.terms.filter(t => t.is_current);
  check('R11', defaults.length === 1 && defaults[0].label === sheet.default_programme && current.length === 1 && current[0].name === sheet.current_term, 'one default programme and one current term, both the sheet\'s');
  const chosen = new Set([...sheet.programmes.map(p => p.label), ...sheet.age_bands.map(b => b.label), ...sheet.terms]);
  const leftovers = [...own.flatMap(p => [p.code, p.label]), ...f.age_bands.flatMap(b => [b.code, b.label]), ...f.terms.map(t => t.name)]
    .filter(x => !chosen.has(x) && [...seed.programmes, ...seed.bands, ...seed.terms].includes(x));
  check('R14', progOk && bandsOk && termsOk && leftovers.length === 0, 'no list holds an item the centre did not choose');
  // R12
  const online = sys.filter(p => reference.online_programmes.includes(p.code));
  check('R12', online.length === reference.online_programmes.length && online.every(p => p.active === false) && (hostingLines.R12 ?? true), 'the two online programmes are inactive (no ONLINE_* hosting setting where read)');
  // R13
  const oldLeft = f.app_config.filter(k => reference.old_settings.keys.includes(k));
  if (reference.old_settings.removable) check('R13', oldLeft.length === 0, 'no row of the seven old settings left');
  else check('R13', 'waiting', `WAITING: the ${oldLeft.length} old settings rows stay until the code no longer reads them (${reference.old_settings.why})`);
  // R16
  check('R16', f.vault.entries === 2 && f.vault.url_own === true && f.vault.token_form === true, 'the vault holds the centre\'s own function address (compared, not shown) and a 32-byte token');
  return out;
}

// The cancelled transaction (review note 2): always rolled back; the counter, the rows, the activity log
// and the HTTP queue are compared before and after.
export function runCancelled({ db, centre, sheet, sheetSha256, reference, ceiling, steps, email }) {
  const snapshot = () => db.read(`set transaction read only;
select json_build_object('counter', (select last_value from public.receipt_number_counters where series = 'EH'),
  'activity', (select count(*) from public.activity_log), 'queue', (select count(*) from net.http_request_queue),
  'students', (select count(*) from public.students), 'groups', (select count(*) from public.groups), 'receipts', (select count(*) from public.receipts),
  'enrollments', (select count(*) from public.enrollments), 'placement_tests', (select count(*) from public.placement_tests))::text;`);
  const before = snapshot();
  const r = db.run(proofTransaction({ key: centre.key, sheetSha256, steps, ceiling, sheet, reference, email }));
  const out = `${r.stdout}\n${r.stderr}`;
  const after = snapshot();
  return { passed: dryOk(out, 'N12 proof', centre.key), stop: stopName(out), unchanged: before === after, before: JSON.parse(before), after: JSON.parse(after) };
}

// The group category (plan GCI-r1, migration 152): a group saved by the director with the centre's own
// first age band as its category is accepted, in a transaction that is always cancelled, under the same
// handshake as the proof's transaction. A band's code is its name as the sheet gives it (the list
// command stores a new band under its name). Kept here, beside the proof's other checks: the build's own
// SQL (steps/sql.mjs) is not changed by this plan.
export function groupCategoryTransaction({ key, sheetSha256, steps, ceiling, sheet }) {
  const def = sheet.programmes.find(p => p.label === sheet.default_programme);
  const band = sheet.age_bands[0].label;
  return `-- centres new: N12 group category (always cancelled) (${key}), generated by scripts/centres; one transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s';
${handshake({ key, state: 'setup', sheetSha256, steps, ceiling })}
do $centres_g$
declare v_director uuid; v_group uuid := gen_random_uuid(); v_year text := academic_security.school_year_on(academic_security.today());
  v_today date := academic_security.today();
begin
  select id into v_director from public.profiles where role = 'director';
  if v_director is null or (select count(*) from public.profiles) <> 1 then
    raise exception 'NEW_DIRECTOR: there is not exactly one profile, a director' using errcode = 'P0001';
  end if;
  perform set_config('request.jwt.claim.sub', v_director::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_director, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.groups(id, name, session_type, niveau, annee, capacite_max, categorie${def.dates_required ? ', date_debut, date_fin' : ''})
    values (v_group, 'Groupe de preuve', ${lit(def.label)}, ${lit(def.levels[0])}, v_year, ${def.individual ? 1 : 10}, ${lit(band)}${def.dates_required ? ', v_today, v_today + 30' : ''});
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  if not exists (select 1 from public.groups where id = v_group and categorie = ${lit(band)}) then
    raise exception 'NEW_PROOF_CATEGORY: the group was not saved with the centre''s own band' using errcode = 'P0001';
  end if;
end $centres_g$;
do $centres_dry$ begin raise exception 'DRYRUN_OK N12 group category; centre=${key}'; end $centres_dry$;
rollback;
`;
}
export function runGroupCategory({ db, centre, sheet, sheetSha256, ceiling, steps }) {
  const count = () => db.read('set transaction read only;\nselect count(*)::text from public.groups;');
  const before = count();
  const r = db.run(groupCategoryTransaction({ key: centre.key, sheetSha256, steps, ceiling, sheet }));
  const out = `${r.stdout}\n${r.stderr}`;
  return { passed: dryOk(out, 'N12 group category', centre.key), stop: stopName(out), unchanged: before === count(), band: sheet.age_bands[0].label };
}

// A synthetic address for the invented learner (no real address: the reserved .invalid name).
export const proofEmail = key => ['preuve', `${key}.invalid`].join(String.fromCharCode(64));

export async function runProof({ centre, t, sheet, sheetSha256, reference, ceiling, digests, steps, commit, needle }) {
  const lines = [], failed = [];
  const line = (ok, text) => {
    if (ok === true) lines.push(`OK    ${text}`);
    else if (ok === 'waiting') lines.push(`WAIT  ${text}`);
    else { failed.push(text); lines.push(`FAIL  ${text}`); }
  };
  const db = t.db;
  // Database: ledger and digests
  const o = observeDatabase(db);
  const ld = ledgerDifferences(o.ledger, ceiling);
  const whole = new Set(repoMigrations().map(m => `${m.version}:${m.md5}`));
  line(ld.length === 0 && o.ledger.every(r => whole.has(`${r.version}:${r.md5}`)), `ledger 001–${ceiling} equals the repository file by file${ld.length ? ` (${ld[0]})` : ''}`);
  const cd = compareDigests(o.digests, digests, { allowKnown: knownAllowed(centre) });
  const dd = cd.drift;
  line(dd.length === 0, `nine digests equal a clean build at ${ceiling}${dd.length ? ` (${dd[0]})` : cd.known ? `, apart from the known difference: ${knownLine()}` : ''}`);
  // Database: facts
  const local = !t.platform;
  // The facts decrypt two vault entries: the one read the read-only form cannot serve (transport.mjs).
  const vaultForm = proveFactsReadable(db, { reference, vaultNeedle: needle });
  const f = vaultForm.facts;
  line(true, vaultForm.line);
  line(f.accounts === 1 && f.profiles.all === 1 && f.profiles.director === 1, 'exactly one account and one profile, a director');
  const busy = Object.entries(f.business).filter(([, n]) => n !== 0).map(([k]) => k);
  line(busy.length === 0, `zero business rows${busy.length ? ` (${busy.join(', ')})` : ''}`);
  // Platform
  const platformLines = {};
  if (t.platform) {
    const expected = authSettingsBody({ centre, sheet, reference });
    const back = await t.platform.authSettings(Object.keys(expected));
    const diff = Object.keys(expected).filter(k => back[k] !== expected[k]);
    platformLines.R5 = diff.filter(k => k.startsWith('mailer_')).length === 0;
    platformLines.R6 = !diff.includes('site_url') && !diff.includes('uri_allow_list');
    line(diff.length === 0, `Auth settings and the four templates equal the rendering${diff.length ? ` (${diff.length} field(s) differ)` : ''}`);
    const fn = await t.platform.functionVersion(reference.function.slug);
    line(fn.verify_jwt === false, `the function is deployed (version ${fn.version}) with « no JWT check »`);
    const names = await t.platform.secretNames();
    line(reference.function.secret_names.every(n => names.includes(n)), 'the function\'s call-token secret exists');
  }
  // Web, anonymously
  const hostingLines = {};
  if (t.web) {
    const login = await t.web.get('/login');
    line(login.status === 200 && showsName(login.text, sheet.identity.name), 'the sign-in page answers on the centre\'s address with the centre\'s name');
    const logo = await t.web.get(reference.proof.logo_path);
    line(logo.status === 200, 'the logo is served (read with the privileged key: that key belongs to this project)');
    const guarded = await t.web.get(reference.proof.protected_page);
    const to = new URL(guarded.headers.location || '/', 'https://x.invalid').pathname;
    line(guarded.status >= 300 && guarded.status < 400 && to === reference.proof.sign_in_page, 'a protected page redirects to the sign-in page');
    const missing = reference.proof.security_headers.filter(h => !login.headers[h]);
    line(missing.length === 0, `the security headers are present${missing.length ? ` (missing ${missing.join(', ')})` : ''}`);
    const cookies = [...wholeDomainCookies(login.headers['set-cookie']), ...wholeDomainCookies(guarded.headers['set-cookie'])];
    line(cookies.length === 0, `no cookie is set for a whole domain${cookies.length ? ` (${cookies.length} with a Domain attribute)` : ''}`);
    for (const path of reference.proof.crm_schedulers) {
      const r = await t.web.get(path);
      let body = null;
      try { body = JSON.parse(r.text); } catch { /* not JSON */ }
      line(r.status === 200 && body?.skipped === true && body?.reason === 'module_off', `${path} answers « skipped, module off »`);
    }
  }
  // Hosting, with the hosting token (reads)
  if (t.hosting) {
    try {
      for (const h of await checkHosting(t.hosting, centre, { reference, commit })) line(true, `hosting: ${h}`);
      hostingLines.R12 = true;
    } catch (error) { line(false, `hosting: ${error.message}`); hostingLines.R12 = false; }
  }
  // R1–R16
  for (const c of requirementChecks(f, { sheet, reference, jobs: o.jobs, platformLines, hostingLines })) {
    if (['R5', 'R6'].includes(c.name) && local) { lines.push(`SKIP  ${c.name}: ${c.what} (a local stack has no platform; tested by the request builders)`); continue; }
    line(c.ok, `${c.name}: ${c.what}`);
  }
  // The cancelled transaction (always rolled back)
  const c = runCancelled({ db, centre, sheet, sheetSha256, reference, ceiling, steps, email: proofEmail(centre.key) });
  line(c.passed, `cancelled transaction: a learner, a group, a payment recording the enrollment, receipt ${sheet.receipt.number_prefix}-<year>-00001, the e-mail call queued, a booking inside the opening hours${c.passed ? '' : ` (${c.stop})`}`);
  line(c.unchanged, `after the cancelled transaction: counter ${c.after.counter}, rows, activity log and queue unchanged`);
  // Plan GCI-r1 (migration 152): the group category accepts the centre's own band.
  const g = runGroupCategory({ db, centre, sheet, sheetSha256, ceiling, steps });
  line(g.passed && g.unchanged, `cancelled transaction: a group saved with the centre's own age band « ${g.band} » as its category, nothing kept${g.passed ? '' : ` (${g.stop})`}`);
  lines.push('NOT PROVEN (risk 7): the two e-mail keys and the delivery of the access e-mail');
  return { lines, failed };
}

export { refuse };
