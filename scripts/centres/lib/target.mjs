// The target guard (plan NCS-r3, « How a script chooses and checks its target », « Platform writes »,
// invariants 1, 4, 13; review notes 3 and 5).
//
//  * A target is named by the register line only: a hosted project reference (20 lower-case letters)
//    or « local:<stack> » for a private local stack. The two forms never overlap: a local name can
//    never resolve to a hosted project and a reference can never resolve to a local stack.
//  * A local stack goes through the existing local stack guard (scripts/lib/local-stack.mjs). The
//    session names its own stacks in HILLS_LOCAL_STACK (one name, or several separated by commas);
//    each stack is a checkout or scratch folder whose supabase/config.toml carries that project_id,
//    found in the repository or in CENTRES_LOCAL_ROOTS (folders separated by « : »).
//  * Every remote call names the project reference explicitly; nothing is read from a linked state.
//  * The CLI must be the pinned version (risk 8).
//  * A Supabase token must reach no project outside the centres a command was given (for
//    `centres update`: the centres named in the approval).
//  * The mark (migration 150) must show the expected centre key and state.
//  * The operator types the centre key before each step that writes.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { assertLocalStack, readStackConfig } from '../../lib/local-stack.mjs';
import { CENTRE_KEY, refuse, REPO_ROOT } from './register.mjs';

export const PINNED_CLI = '2.121.0';
export const REMOTE_REF = /^[a-z]{20}$/;
export const LOCAL_REF = /^local:([A-Za-z0-9_.-]{1,63})$/;

export function parseTarget(ref) {
  const value = String(ref ?? '');
  const local = LOCAL_REF.exec(value);
  if (local) return Object.freeze({ kind: 'local', stack: local[1], label: value });
  if (REMOTE_REF.test(value)) return Object.freeze({ kind: 'remote', ref: value, label: value });
  return refuse('target-form', `${JSON.stringify(value)} is neither a hosted project reference nor local:<stack>`);
}

// The roots where a local stack's supabase/config.toml may be found.
function localRoots(env) {
  const extra = (env.CENTRES_LOCAL_ROOTS || '').split(delimiter).filter(Boolean).map(p => resolve(p));
  return [REPO_ROOT, ...extra];
}

// A local target: the session must have named the stack, the stack's folder must be found, and the
// local stack guard must accept it (its container runs and publishes the [db] port of its config).
export function resolveLocal(target, { env = process.env, inspect } = {}) {
  if (target.kind !== 'local') refuse('target-not-local', `${target.label} is not a local stack`);
  const named = (env.HILLS_LOCAL_STACK || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!named.includes(target.stack)) refuse('target-local-not-named', `local stack ${target.stack} is not one of this session's stacks (HILLS_LOCAL_STACK)`);
  const roots = localRoots(env).filter(root => {
    if (!existsSync(join(root, 'supabase', 'config.toml'))) return false;
    try { return readStackConfig(root).projectId === target.stack; } catch { return false; }
  });
  if (roots.length !== 1) refuse('target-local-root', `local stack ${target.stack}: ${roots.length ? 'found in more than one folder' : 'no folder with that project_id (CENTRES_LOCAL_ROOTS)'}`);
  const stack = assertLocalStack({ root: roots[0], env: { ...env, HILLS_LOCAL_STACK: target.stack, HILLS_LOCAL_STACK_VERIFIED: '' }, ...(inspect ? { inspect } : {}) });
  return { ...stack, root: roots[0] };
}

// The pinned CLI (risk 8): checked before any command that goes through the Supabase CLI.
export function assertPinnedCli({ run = () => execFileSync('supabase', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } = {}) {
  let out;
  try { out = run(); } catch { refuse('cli-missing', 'the Supabase CLI cannot be run'); }
  const version = /(\d+\.\d+\.\d+)/.exec(String(out).split('\n')[0] || '')?.[1];
  if (version !== PINNED_CLI) refuse('cli-version', `the Supabase CLI is ${version || 'unknown'}, the scripts are pinned to ${PINNED_CLI}`);
  return version;
}

// The form of access token the pinned CLI accepts (v2.121.0: apps/cli/src/auth/access-token.ts:6 and
// apps/cli-go/internal/utils/access_token.go:16, checked before any request of `functions deploy`). A
// limited token of another form cannot deploy the function through the CLI: refused before any write of
// U9, N7 or centres repair (follow-up of #275, 2026-12-27). The token itself is never shown.
export const CLI_TOKEN_FORM = /^sbp_(oauth_|v0_)?[a-f0-9]{40}$/;
export function assertCliTokenForm(token) {
  if (!CLI_TOKEN_FORM.test(String(token ?? ''))) refuse('deploy-token-form', `the Supabase token does not have the form the pinned CLI ${PINNED_CLI} accepts for \`functions deploy\` (sbp_ and 40 hexadecimal characters); nothing was written. Deploying the function another way is the owner's decision: report it`);
  return true;
}

// The token's reach (security point 6, review note 3): every project it can list must be one of
// the allowed references. `what` names the allowed set in the message.
export function assertTokenReach(listed, allowed, what) {
  const allow = new Set(allowed);
  const extra = [...new Set(listed)].filter(ref => !allow.has(ref));
  if (extra.length) refuse('token-reach', `the token reaches a project that is not one of ${what === 'approval' ? 'the centres named in the approval' : what} (${extra.length} such project(s))`);
  const missing = [...allow].filter(ref => !listed.includes(ref));
  if (missing.length) refuse('token-reach-missing', `the token does not reach ${missing.length} project(s) it was given for`);
  return true;
}

// The mark as read from the database must be the expected centre in the expected state.
export function assertMark(mark, { key, state }) {
  if (!mark) refuse('mark-absent', 'the database has no mark (migration 150)');
  if (mark.centre_key !== key) refuse('mark-key', `the mark names ${mark.centre_key === null ? 'no centre' : 'another centre'}, not ${key}`);
  if (mark.state !== state) refuse('mark-state', `the mark of ${key} is ${mark.state}, not ${state}`);
  return mark;
}

// The register line must be in the state the command expects.
export function assertRegisterState(centre, state) {
  if (centre.state !== state) refuse('register-state', `the register line of ${centre.key} is ${centre.state}, not ${state}`);
  return centre;
}

// The typed confirmation: the operator types the centre key. There is no option that skips it.
export async function confirmKey(io, key, what) {
  if (!CENTRE_KEY.test(key)) refuse('centre-key-form', 'not a centre key');
  const answer = (await io.ask(`Type the centre key to confirm ${what} on ${key}: `)).trim();
  if (answer !== key) refuse('confirmation', `the typed key does not match ${key}; nothing was sent`);
  return true;
}

// The SQL read of the mark (the same read precedes every platform write, through the same reference).
// It prints « - » when the table is absent, « key|state » otherwise (an empty key for a mark without key).
export const MARK_SQL = `set transaction read only;
select case when to_regclass('centre_security.deployment') is null then '-'
  else coalesce((xpath('/row/m/text()', query_to_xml('select coalesce(centre_key, '''') || ''|'' || state as m from centre_security.deployment', false, true, '')))[1]::text, '-') end;`;
export function parseMark(text) {
  const value = String(text).trim();
  if (value === '-' || value === '') return null;
  const m = /^([a-z0-9]*)\|(live|setup)$/.exec(value);
  if (!m) refuse('mark-unreadable', 'the mark could not be read');
  return { centre_key: m[1] || null, state: m[2] };
}
