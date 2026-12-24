// The register of centres and the private-folder rules (plan NCS-r3, « The register and the centre
// sheet », D4; review note 3). The register lives in the owner's private folder, outside every git
// checkout; it holds no secret and no personal data. Its form is schema/register.schema.json.
//
// Also here: a small validator for the JSON-schema subset the schemas of scripts/centres/schema use
// (type, const, enum, pattern, required, properties, additionalProperties false, items, minItems,
// $ref to #/$defs), so that the schema files are the one source of the form.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CENTRES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = resolve(CENTRES_DIR, '..', '..');

export class CentresRefusal extends Error {
  constructor(code, message) { super(`REFUSED ${code}: ${message}`); this.name = 'CentresRefusal'; this.code = code; }
}
export const refuse = (code, message) => { throw new CentresRefusal(code, message); };

export const CENTRE_KEY = /^[a-z][a-z0-9]{1,15}$/;

// ── Schema subset ─────────────────────────────────────────────────────────────
const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
function typeMatches(want, value) {
  const got = typeOf(value);
  return [].concat(want).some(t => t === got || (t === 'number' && got === 'integer'));
}
export function validateSchema(schema, value, root = schema, path = '$') {
  const errors = [];
  if (schema.$ref) {
    const name = /^#\/\$defs\/(.+)$/.exec(schema.$ref)?.[1];
    if (!name || !root.$defs?.[name]) return [`${path}: unknown $ref ${schema.$ref}`];
    return validateSchema(root.$defs[name], value, root, path);
  }
  if ('const' in schema && value !== schema.const) errors.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: must be one of ${schema.enum.join(', ')}`);
  if (schema.type && !typeMatches(schema.type, value)) return [...errors, `${path}: must be ${[].concat(schema.type).join(' or ')}`];
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: does not have the required form`);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: needs at least ${schema.minItems} item(s)`);
    if (schema.items) value.forEach((item, i) => errors.push(...validateSchema(schema.items, item, root, `${path}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${path}: ${key} is required`);
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties?.[key]) errors.push(...validateSchema(schema.properties[key], item, root, `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}: ${key} is not allowed`);
    }
  }
  return errors;
}
export const loadSchema = name => JSON.parse(readFileSync(join(CENTRES_DIR, 'schema', name), 'utf8'));

// ── Private folder rules ──────────────────────────────────────────────────────
// True when the path is inside a git checkout: an ancestor directory holds « .git » (a directory,
// or a file for a worktree).
export function insideGitCheckout(path) {
  let dir = resolve(path);
  try { dir = realpathSync(dir); } catch { /* not created yet: walk the given path */ }
  if (existsSync(dir) && !statSync(dir).isDirectory()) dir = dirname(dir);
  for (;;) {
    if (existsSync(join(dir, '.git'))) return true;
    const up = dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}
// A private file or folder: outside every git checkout, and not readable or writable by group or others.
export function assertPrivatePath(path, what, { directory = false } = {}) {
  if (!path) refuse('private-path-missing', `${what}: no path given`);
  const full = resolve(path);
  if (insideGitCheckout(full)) refuse('private-path-in-git', `${what} must live in the private folder, outside every git checkout`);
  if (!existsSync(full)) refuse('private-path-absent', `${what} does not exist`);
  const st = statSync(full);
  if (directory !== st.isDirectory()) refuse('private-path-kind', `${what} must be a ${directory ? 'folder' : 'file'}`);
  if ((st.mode & 0o077) !== 0) refuse('private-path-mode', `${what} is readable or writable by others (mode ${(st.mode & 0o777).toString(8)}); use ${directory ? '700' : '600'}`);
  return full;
}

// ── The register ──────────────────────────────────────────────────────────────
export function validateRegister(register) {
  const errors = validateSchema(loadSchema('register.schema.json'), register);
  if (errors.length) refuse('register-form', `the register does not have the expected form: ${errors.slice(0, 5).join('; ')}`);
  const seen = { key: new Set(), supabase_ref: new Set(), hosting_project: new Set(), url: new Set() };
  for (const centre of register.centres) {
    for (const field of Object.keys(seen)) {
      const value = centre[field];
      if (value === null) continue;
      if (seen[field].has(value)) refuse(field === 'supabase_ref' ? 'register-duplicate-ref' : 'register-duplicate', `${field} of centre ${centre.key} appears on two lines`);
      seen[field].add(value);
    }
    const local = centre.supabase_ref.startsWith('local:');
    if (local && (centre.hosting_project !== null || centre.url !== null)) refuse('register-local-remote', `centre ${centre.key}: a local stack has no hosting project and no address`);
    if (!local && centre.state !== 'planned' && centre.hosting_project === null) refuse('register-form', `centre ${centre.key}: a hosted centre names its hosting project`);
  }
  if (register.centres.filter(c => c.kind === 'home').length > 1) refuse('register-form', 'the register holds more than one centre of kind home');
  if (register.centres.filter(c => c.kind === 'demo').length > 1) refuse('register-form', 'the register holds more than one centre of kind demo');
  return register;
}

// The register's path comes from the environment (CENTRES_REGISTER), never from the repository.
export function loadRegister(path = process.env.CENTRES_REGISTER) {
  const full = assertPrivatePath(path, 'the register (CENTRES_REGISTER)');
  let register;
  try { register = JSON.parse(readFileSync(full, 'utf8')); } catch { refuse('register-form', 'the register is not valid JSON'); }
  return validateRegister(register);
}

export function centreByKey(register, key) {
  if (!CENTRE_KEY.test(String(key))) refuse('centre-key-form', `${JSON.stringify(key)} is not a centre key`);
  const centre = register.centres.find(c => c.key === key);
  if (!centre) refuse('centre-unknown', `centre ${key} is not in the register`);
  return centre;
}

// The order of an update (D13): the demonstration centre, then the home centre, then each client in
// register order. Only `live` centres take part; centres in `setup` are left aside and reported.
const KIND_ORDER = { demo: 0, home: 1, client: 2 };
export function updateOrder(register) {
  return register.centres
    .map((centre, index) => ({ centre, index }))
    .filter(({ centre }) => centre.state === 'live')
    .sort((a, b) => KIND_ORDER[a.centre.kind] - KIND_ORDER[b.centre.kind] || a.index - b.index)
    .map(({ centre }) => centre);
}
