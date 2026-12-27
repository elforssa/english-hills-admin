#!/usr/bin/env node
// centres repair — a live centre's platform settings and receipt function brought back to working order
// (plan NCS-r3, « Backups per centre » (a restored project), « Version drift », « Platform writes »,
// invariants 11 and 13; review note 3).
//
//   node scripts/centres/repair.mjs <centre> --approval <file>
//
// For a centre whose register line and mark are live (never one in setup: that is `centres new`):
//   1. platform writes, each under its target check (register line live, the mark read through the same
//      reference immediately before, the token's reach, the typed key), no dry form: the API and Auth
//      settings and the four templates again (N5), rendered from the identity the centre's database
//      holds now; the function redeployed with « no JWT check »; a NEW call token in its secrets;
//   2. ONE named write in the database: the two vault entries of the receipt trigger (the function's
//      address and the new token), one transaction that starts with the handshake (the key and live),
//      dry first, then real. It touches no table of the application;
//   3. the readiness proof's platform part, and the state record's function version and templates.
// The approval is the command's own: a private file naming the centre by key with the state live, and the
// function's reviewed source (deviation 13, stricter than the plan's text: as U9's approval, deviation 18 of
// pull request 2): its slug, the commit and the fingerprint `update.mjs source --slug <function>` prints.
// Before any platform request the checkout must hold exactly that source (assertFunctionSource).
// Credentials: a Supabase token limited to the one project, and the centre's hosting token (review note 3).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPrivatePath, CentresRefusal, centreByKey, loadRegister, refuse, validateSchema } from './lib/register.mjs';
import { readState, stateDir, writeState } from './lib/state.mjs';
import { assertMark, assertPinnedCli, assertRegisterState, confirmKey, parseTarget } from './lib/target.mjs';
import { gitHead } from './lib/transport.mjs';
import { defaultNewTransports, fleetCeiling, ownNeedle } from './new.mjs';
import { proveFactsReadable, requirementChecks } from './proof.mjs';
import { observeDatabase } from './status.mjs';
import { readMark, readLedgerRows } from './steps/database.mjs';
import { localFunctionUrl, newCallToken, platformTargetCheck, writePlatformSettings } from './steps/platform.mjs';
import { loadReference } from './steps/sheet.mjs';
import { dryOk, vaultFile } from './steps/sql.mjs';
import { assertFunctionSource, stdinIo } from './update.mjs';

export const REPAIR_APPROVAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['version', 'kind', 'centre', 'reason', 'function'],
  properties: {
    version: { const: 1 },
    kind: { const: 'repair' },
    centre: { type: 'object', additionalProperties: false, required: ['key', 'state'], properties: { key: { type: 'string', pattern: '^[a-z][a-z0-9]{1,15}$' }, state: { const: 'live' } } },
    reason: { type: 'string', minLength: 3, maxLength: 200 },
    function: {
      type: 'object', additionalProperties: false, required: ['slug', 'commit', 'source_sha256'],
      properties: { slug: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, commit: { type: 'string', pattern: '^[0-9a-f]{40}$' }, source_sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' } },
    },
  },
};
export function loadRepairApproval(path, key) {
  if (!path) refuse('usage', 'repair needs --approval <file>');
  const full = assertPrivatePath(path, 'the approval');
  let approval;
  try { approval = JSON.parse(readFileSync(full, 'utf8')); } catch { refuse('approval-form', 'the approval is not valid JSON'); }
  const errors = validateSchema(REPAIR_APPROVAL_SCHEMA, approval);
  if (errors.length) refuse('approval-form', `the approval does not have the expected form: ${errors.slice(0, 4).join('; ')}`);
  if (approval.centre.key !== key) refuse('approval-centre', `the approval names ${approval.centre.key}, not ${key}`);
  return approval;
}

// The identity the Auth templates are rendered from: the centre's own, as its database holds it now.
const IDENTITY_SQL = `set transaction read only;
select json_build_object('name', name, 'short_name', short_name, 'city', city)::text from public.centre_identity;`;

function parseArgs(argv) {
  const [centre, ...rest] = argv;
  const args = { centre };
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] !== '--approval' || rest[i + 1] === undefined) refuse('usage', `unknown or incomplete option ${rest[i]}`);
    args.approval = rest[i + 1];
  }
  return args;
}

export async function main(argv, opts = {}) {
  const env = opts.env || process.env;
  const io = opts.io || stdinIo();
  const args = parseArgs(argv);
  const register = loadRegister(env.CENTRES_REGISTER);
  const dir = stateDir(env.CENTRES_STATE_DIR);
  const centre = centreByKey(register, args.centre);
  if (parseTarget(centre.supabase_ref).kind !== 'local') assertPinnedCli(opts.cli ? { run: opts.cli } : undefined);
  const approval = loadRepairApproval(args.approval, centre.key);
  assertRegisterState(centre, 'live');
  const ceiling = fleetCeiling(register, dir, opts);
  const reference = opts.reference || loadReference();
  const commit = opts.commit || gitHead();
  if (approval.function.slug !== reference.function.slug) refuse('approval-function', `the approval names the function ${approval.function.slug}, the repair deploys ${reference.function.slug}`);
  const t = (opts.makeTransports || (c => defaultNewTransports(c, { env, inspect: opts.inspect })))(centre);
  // Before any platform request (deviation 13): the checkout holds exactly the approved source of the
  // function, nothing changed, added or ignored in it, and the approved commit holds that same source.
  if (t.platform) {
    const source = assertFunctionSource(approval.function, opts.functionRoot ? { root: opts.functionRoot } : undefined);
    io.log(`REPAIR source of ${approval.function.slug}: ${source.files.length} file(s), fingerprint ${source.sha256.slice(0, 12)}… = the approval, held by commit ${approval.function.commit.slice(0, 12)}`);
    // The pinned CLI and a token of the form it accepts, before the first write (the platform settings).
    t.platform.deployCheck();
  }
  // The database's own check before anything is sent: the mark live with this key, at the ceiling.
  assertMark(readMark(t.db), { key: centre.key, state: 'live' });
  const max = readLedgerRows(t.db).at(-1)?.split(':')[0] ?? null;
  if (max !== ceiling) refuse('not-at-ceiling', `the centre is not at the fleet's ceiling (${max} vs ${ceiling}): a reviewed release first`);
  // The facts R16 reads at the end, read now through the vault form, before any write (review I2 of #275).
  io.log(`REPAIR ${centre.key}: ${proveFactsReadable(t.db, { reference, vaultNeedle: ownNeedle(centre) }).line}`);
  const token = newCallToken(reference.function.token_bytes);
  let url;
  const state = readState(dir, centre.key);
  let fn = state?.function ?? null, templates = state?.auth_templates_sha256 ?? null;
  if (t.platform) {
    const slug = reference.function.slug;
    const identity = JSON.parse(t.db.read(IDENTITY_SQL));
    await platformTargetCheck({ centre, state: 'live', db: t.db, platform: t.platform, allowed: [centre.supabase_ref], io, what: 'the repair of the platform settings and the function' });
    templates = (await writePlatformSettings({ centre, sheet: { identity }, reference, platform: t.platform })).templates_sha256;
    io.log(`REPAIR ${centre.key}: API and Auth settings read back equal`);
    // The mark again immediately before the next platform write.
    assertMark(readMark(t.db), { key: centre.key, state: 'live' });
    await t.platform.deployFunction(slug);
    fn = await t.platform.functionVersion(slug);
    if (fn.verify_jwt !== reference.function.verify_jwt) refuse('platform-readback', 'the function was deployed with the JWT check on');
    assertMark(readMark(t.db), { key: centre.key, state: 'live' });
    await t.platform.setSecrets([[reference.function.secret_names[0], token]]);
    const names = await t.platform.secretNames();
    for (const n of reference.function.secret_names) if (!names.includes(n)) refuse('platform-readback', `the function secret ${n} is not there`);
    url = await t.platform.functionUrl(reference);
    if (!url.includes(ownNeedle(centre))) refuse('platform-readback', 'the function address is not the centre\'s own');
    io.log(`REPAIR ${centre.key}: ${slug} version ${fn.version}, no JWT check; a new call token in its secrets`);
  } else {
    url = localFunctionUrl(parseTarget(centre.supabase_ref).stack, reference);
    io.log(`REPAIR ${centre.key}: a local stack has no platform; only the vault write runs`);
  }
  // The one write in the database: the two vault entries, under the live handshake, dry then real.
  const make = dry => vaultFile({ key: centre.key, state: 'live', ceiling, dry, url, token, reference });
  const dry = await t.secretSql(make(true));
  if (!dryOk(dry.sentinel ?? '', 'REPAIR_VAULT', centre.key)) refuse('dry-run', `the vault write's dry run did not pass (${dry.stop}); nothing was written in the database`);
  io.log(`DRY   ${centre.key}: the vault write: DRYRUN_OK`);
  await confirmKey(io, centre.key, 'the vault write of the repair');
  const real = await t.secretSql(make(false));
  if (real.status !== 0) refuse('step-failed', `the vault write failed (${real.stop})`);
  io.log(`DONE  ${centre.key}: the vault holds the function address and the new call token`);
  // The proof's platform part (and R16 for the vault).
  const f = proveFactsReadable(t.db, { reference, vaultNeedle: ownNeedle(centre) }).facts;
  const r16 = requirementChecks(f, { sheet: { modules: [], opening_hours: {}, identity: {}, logo: {}, receipt: {}, programmes: [], age_bands: [], terms: [] }, reference, jobs: observeDatabase(t.db).jobs }).find(c => c.name === 'R16');
  if (!r16.ok) { io.log(`FAIL  ${centre.key}: R16: ${r16.what}`); return 4; }
  io.log(`OK    ${centre.key}: R16: ${r16.what}`);
  if (state) writeState(dir, { ...state, updated_at: new Date().toISOString(), commit, step: 'repair', function: fn, auth_templates_sha256: templates });
  io.log(`REPAIR ${centre.key}: done${state ? '; state record updated' : ' (no state record to update)'}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const io = stdinIo();
  main(process.argv.slice(2), { io }).then(code => { io.close(); process.exit(code); }, error => {
    io.close();
    console.error(error instanceof CentresRefusal ? `REFUSED ${error.code}: ${error.message}` : `centres repair: ${error.message}`);
    process.exit(error instanceof CentresRefusal ? 3 : 1);
  });
}
