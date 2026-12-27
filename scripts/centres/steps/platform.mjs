// Platform writes of `centres new` (N5, N7) and `centres repair` (plan NCS-r3, « Platform writes »,
// invariant 13, security points 1, 4 and 6; findings 10; review note 3).
//
// A platform write cannot be cancelled and cannot share a transaction with a read of the mark. It is
// sent only when, in this order: the call names the register line's reference; the register line is in
// the state the command expects; the mark, read through the same reference immediately before, shows
// the expected key and state; the token reaches no other project (verified in this run); the operator
// typed the centre key. The setting or the function's version is then read back and compared. This
// check is not atomic with the write (the plan says so).
//
// The request bodies are built by pure functions (tested against recorded shapes, no network). The
// call token goes only into the secrets request; no record, log or error message holds it.
import { randomBytes } from 'node:crypto';
import { refuse } from '../lib/register.mjs';
import { assertMark, assertRegisterState, assertTokenReach, confirmKey, parseTarget } from '../lib/target.mjs';
import { authTemplatesSha256, AUTH_TEMPLATE_FIELDS, PLATFORM_API, platformTransport } from '../lib/transport.mjs';
import { renderAuthTemplates, TEMPLATE_KINDS } from '../../render-auth-templates.mjs';
import { readMark } from './database.mjs';
import { templateIdentity } from './sheet.mjs';

// ── Pure: what the centre's platform settings must be ─────────────────────────
const SUBJECT = { invite: 'mailer_subjects_invite', magic_link: 'mailer_subjects_magic_link', confirmation: 'mailer_subjects_confirmation', recovery: 'mailer_subjects_recovery' };
const CONTENT = { invite: 'mailer_templates_invite_content', magic_link: 'mailer_templates_magic_link_content', confirmation: 'mailer_templates_confirmation_content', recovery: 'mailer_templates_recovery_content' };

export function siteUrl(centre) {
  // A private local stack has no address: a name that can never resolve stands for it (tests only).
  const target = parseTarget(centre.supabase_ref);
  if (target.kind === 'local') return `https://${target.stack.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.local.invalid`;
  if (!centre.url) refuse('register-url', `the register line of ${centre.key} has no address yet; the Auth settings need it`);
  const u = new URL(centre.url);
  if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash) refuse('register-url', 'a centre address is https://<host> with no path');
  return u.origin;
}

// The Auth settings body (N5; R5, R6). The e-mail server, its key and the hourly limit are the owner's
// (N6, finding 10): not in this body.
export function authSettingsBody({ centre, sheet, reference }) {
  const origin = siteUrl(centre);
  const { templates, subjects } = renderAuthTemplates(templateIdentity(sheet));
  const body = {
    site_url: origin,
    uri_allow_list: reference.auth.redirect_paths.map(p => `${origin}${p}`).join(','),
    disable_signup: reference.auth.disable_signup,
    mailer_autoconfirm: reference.auth.mailer_autoconfirm,
    smtp_max_frequency: reference.auth.smtp_max_frequency,
  };
  for (const kind of TEMPLATE_KINDS) { body[SUBJECT[kind]] = subjects[kind]; body[CONTENT[kind]] = templates[kind]; }
  return body;
}
export const apiSettingsBody = ({ reference }) => ({ max_rows: reference.api.max_rows, db_schema: reference.api.db_schema, db_extra_search_path: reference.api.db_extra_search_path });
export const expectedTemplatesSha256 = args => authTemplatesSha256(authSettingsBody(args));

export const platformWriteRequests = Object.freeze({
  authConfig: (ref, body) => ({ method: 'PATCH', path: `/v1/projects/${ref}/config/auth`, body }),
  postgrest: (ref, body) => ({ method: 'PATCH', path: `/v1/projects/${ref}/postgrest`, body }),
  // The value is the call token; the recorder and every message show the names only.
  secrets: (ref, names) => ({ method: 'POST', path: `/v1/projects/${ref}/secrets`, names }),
});
export const platformReadRequests = Object.freeze({
  project: ref => ({ method: 'GET', path: `/v1/projects/${ref}` }),
  postgrest: ref => ({ method: 'GET', path: `/v1/projects/${ref}/postgrest` }),
  secrets: ref => ({ method: 'GET', path: `/v1/projects/${ref}/secrets` }),
});

// Only the fields a script compares are kept from an answer: never the e-mail server's password.
export const pickAuth = (body, fields) => Object.fromEntries(fields.map(k => [k, body?.[k] ?? null]));
export const N6_FIELDS = Object.freeze(['smtp_host', 'smtp_admin_email', 'rate_limit_email_sent', 'smtp_max_frequency']);
export const pickSecretNames = body => {
  if (!Array.isArray(body)) refuse('platform-output', 'the function secrets could not be read');
  return body.map(s => String(s.name));
};
// The function's address, from the project's own database host (db.<ref>.<domain> → <ref>.<domain>).
export function functionUrlFromProject(body, ref, reference) {
  const host = String(body?.database?.host ?? '');
  if (!host.startsWith(`db.${ref}.`)) refuse('platform-output', 'the project\'s address could not be read');
  return `https://${host.slice(3)}${reference.function.path}`;
}
// A local stack has no platform: its address is a name that can never resolve (.invalid), so that no
// request can ever leave even if one were sent.
export const localFunctionUrl = (stack, reference) => `https://${stack.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.local.invalid${reference.function.path}`;

export const newCallToken = bytes => randomBytes(bytes).toString('hex');

// ── The transport (hosted) ────────────────────────────────────────────────────
export function newPlatformTransport(ref, { env = process.env, fetchImpl = globalThis.fetch, cli } = {}) {
  const target = parseTarget(ref);
  if (target.kind !== 'remote') refuse('platform-local', `${target.label}: platform calls exist for hosted projects only`);
  const base = platformTransport(ref, { env, fetchImpl, cli });
  const token = env.SUPABASE_ACCESS_TOKEN;
  async function send(method, path, body) {
    let res;
    try {
      res = await fetchImpl(`${PLATFORM_API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch { refuse('platform-unreachable', 'the platform could not be reached'); }
    if (!res.ok) refuse('platform-status', `the platform answered ${res.status} to ${path.replace(/[a-z]{20}/, '<ref>')}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  return Object.freeze({
    kind: 'platform', ref: target.ref,
    listProjects: () => base.listProjects(),
    functionVersion: slug => base.functionVersion(slug),
    authTemplatesSha256: () => base.authTemplatesSha256(),
    async authSettings(fields) { return pickAuth(await send('GET', `/v1/projects/${target.ref}/config/auth`), fields); },
    async apiSettings() { const b = await send('GET', platformReadRequests.postgrest(target.ref).path); return { max_rows: b?.max_rows ?? null, db_schema: b?.db_schema ?? null, db_extra_search_path: b?.db_extra_search_path ?? null }; },
    async secretNames() { return pickSecretNames(await send('GET', platformReadRequests.secrets(target.ref).path)); },
    async functionUrl(reference) { return functionUrlFromProject(await send('GET', platformReadRequests.project(target.ref).path), target.ref, reference); },
    async setAuth(body) { await send('PATCH', platformWriteRequests.authConfig(target.ref).path, body); return true; },
    async setApi(body) { await send('PATCH', platformWriteRequests.postgrest(target.ref).path, body); return true; },
    async setSecrets(pairs) { await send('POST', platformWriteRequests.secrets(target.ref).path, pairs.map(([name, value]) => ({ name, value }))); return true; },
    deployCheck: () => base.deployCheck(),
    deployFunction: slug => base.deployFunction(slug),
  });
}

// ── The target check of one platform write ────────────────────────────────────
// `reach` is the result of the run's own reach check (assertTokenReach) or a function that does it; the
// order puts the checks that need no platform request first (register line, mark), so that a mismatch
// sends nothing at all (the same order as PR 2's U9, a named deviation from the plan's list).
export async function platformTargetCheck({ centre, state, db, platform, allowed, io, what }) {
  if (!platform) refuse('platform-local', `${centre.key}: no platform to write to (a local stack)`);
  assertRegisterState(centre, state);
  assertMark(readMark(db), { key: centre.key, state });
  assertTokenReach(await platform.listProjects(), allowed, allowed.length === 1 ? 'the centre named' : 'the centres named');
  // Immediately before the call: the mark again through the same reference, then the typed key.
  assertMark(readMark(db), { key: centre.key, state });
  await confirmKey(io, centre.key, what);
  return true;
}

// N5 and the first half of repair: the API settings and the Auth settings, then read back.
export async function writePlatformSettings({ centre, sheet, reference, platform }) {
  const api = apiSettingsBody({ reference });
  const auth = authSettingsBody({ centre, sheet, reference });
  await platform.setApi(api);
  await platform.setAuth(auth);
  const apiBack = await platform.apiSettings();
  for (const [k, v] of Object.entries(api)) if (apiBack[k] !== v) refuse('platform-readback', `API setting ${k} read back differs (stop condition 3)`);
  const back = await platform.authSettings(Object.keys(auth));
  for (const [k, v] of Object.entries(auth)) if (back[k] !== v) refuse('platform-readback', `Auth setting ${k} read back differs (stop condition 3)`);
  if (AUTH_TEMPLATE_FIELDS.some(k => /english\s*hills/i.test(String(back[k] ?? '')))) refuse('platform-readback', 'an Auth template read back names the home centre');
  return { templates_sha256: authTemplatesSha256(back) };
}
