// The centre sheet (plan NCS-r3, « The register and the centre sheet », N0; R4, R7, R9–R12, R14).
//
// A sheet is a private file (outside every git checkout, mode 600) with its logo file beside it. Its
// fingerprint is the SHA-256 of the file's bytes; the sheet names the logo's SHA-256, so a changed logo
// is a changed sheet. The fingerprint is written in the mark at the opening (N3) and every later step
// refuses a sheet whose fingerprint differs.
//
// The home centre's starting values (the rows the migrations write, finding « What a database built
// from the migrations contains ») are read from reviewed files of the repository, never typed here:
// scripts/fixtures/centre-identity-seed.json (the 147 identity, held equal to the seed by
// scripts/test-centre-identity.sql), scripts/fixtures/english-hills-lists.json (the 149 lists, held
// equal by scripts/test-lists-seed.mjs), the logo fingerprint of scripts/fixtures/receipt-template-
// baseline.json, and the receipt row of migration 148 (immutable once released).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { assertPrivatePath, CENTRE_KEY, loadSchema, refuse, REPO_ROOT, validateSchema } from '../lib/register.mjs';

export const sha256 = data => createHash('sha256').update(data).digest('hex');
const FIXTURES = join(REPO_ROOT, 'scripts', 'fixtures');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
export const loadReference = () => readJson(join(REPO_ROOT, 'scripts', 'centres', 'reference-settings.json'));

// ── The home centre's starting values ─────────────────────────────────────────
let homeSeedCache = null;
export function homeSeed() {
  if (homeSeedCache) return homeSeedCache;
  const identity = readJson(join(FIXTURES, 'centre-identity-seed.json'));
  const lists = readJson(join(FIXTURES, 'english-hills-lists.json'));
  const logoSha256 = readJson(join(FIXTURES, 'receipt-template-baseline.json')).logoSha256;
  const m148 = readFileSync(join(REPO_ROOT, 'supabase', 'migrations', '148_receipt_template_settings.sql'), 'utf8');
  const row = /insert into public\.receipt_settings \(number_prefix, header_line1, header_line2\)\s*values \('([^']*)', '([^']*)', '([^']*)'\);/.exec(m148);
  if (!row || !/^[0-9a-f]{64}$/.test(logoSha256 || '')) throw new Error('the home centre\'s starting values could not be read from the repository');
  const domains = new Set();
  for (const v of [identity.email, identity.website]) {
    const host = /@([^@\s]+)$/.exec(v || '')?.[1] || (() => { try { return new URL(v).hostname; } catch { return null; } })();
    if (host) domains.add(host.replace(/^www\./, '').toLowerCase());
  }
  homeSeedCache = Object.freeze({
    identity,
    // The city and the opening-hours text are not the home centre's own: another centre may share them.
    identityValues: Object.entries(identity).filter(([k, v]) => !['city', 'hours_text'].includes(k) && typeof v === 'string' && v.trim() !== ''),
    domains: [...domains],
    programmes: lists.programmes.filter(p => p.system_line === null).flatMap(p => [p.code, p.label]),
    systemProgrammes: lists.programmes.filter(p => p.system_line !== null).map(p => p.code),
    bands: lists.age_bands.flatMap(b => [b.code, b.label]),
    terms: lists.terms.map(t => t.name),
    logoSha256,
    receipt: { number_prefix: row[1], header_line1: row[2], header_line2: row[3] },
  });
  return homeSeedCache;
}

// ── Image size from the file itself (never trusted from the sheet) ────────────
export function imageSize(bytes, mime) {
  if (mime === 'image/png') {
    if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (mime === 'image/jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      const length = bytes.readUInt16BE(i + 2);
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
      }
      i += 2 + length;
    }
  }
  return null;
}

const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// ── Validation ────────────────────────────────────────────────────────────────
// Every rule the schema cannot say. Each failure is a refusal with its own code (tested one by one).
export function checkSheet(sheet, { centre = null, logo = null } = {}) {
  const errors = validateSchema(loadSchema('sheet.schema.json'), sheet);
  if (errors.length) refuse('sheet-form', `the sheet does not have the expected form: ${errors.slice(0, 5).join('; ')}`);
  if (centre) {
    if (sheet.centre_key !== centre.key) refuse('sheet-centre', `the sheet is for ${sheet.centre_key}, not ${centre.key}`);
    if (sheet.online !== centre.online) refuse('sheet-online', 'the sheet and the register line disagree on the online add-on');
  }
  if (sheet.online) refuse('sheet-online', 'the online add-on is not part of version 1 (finding 5, D15): a centre is created without it');
  const seed = homeSeed();
  // The prefix of the home centre, and every starting value (R7, R14, refusal « any of the seed values »).
  if (sheet.receipt.number_prefix === seed.receipt.number_prefix) refuse('sheet-home-prefix', `the receipt prefix is the home centre's (${seed.receipt.number_prefix})`);
  for (const k of ['header_line1', 'header_line2']) {
    if (sheet.receipt[k] !== '' && [seed.receipt.header_line1, seed.receipt.header_line2].some(v => fold(v) === fold(sheet.receipt[k]))) refuse('sheet-home-value', `receipt.${k} is a starting value of the home centre`);
  }
  for (const [k, v] of Object.entries(sheet.identity)) {
    if (v !== '' && seed.identityValues.some(([, s]) => fold(s) === fold(v))) refuse('sheet-home-value', `identity.${k} is a starting value of the home centre`);
  }
  const domainOf = v => /@([^@\s]+)$/.exec(v)?.[1]?.toLowerCase();
  if (seed.domains.includes(sheet.staff_email_domain) || seed.domains.includes(domainOf(sheet.identity.email))) refuse('sheet-home-value', 'an address of the sheet is in the home centre\'s domain');
  const homeNames = new Set([...seed.programmes, ...seed.bands, ...seed.terms].map(fold));
  for (const p of sheet.programmes) if (homeNames.has(fold(p.label))) refuse('sheet-home-value', `programme « ${p.label} » is a starting item of the home centre`);
  for (const b of sheet.age_bands) if (homeNames.has(fold(b.label))) refuse('sheet-home-value', `age band « ${b.label} » is a starting item of the home centre`);
  for (const t of sheet.terms) if (homeNames.has(fold(t))) refuse('sheet-home-value', `term « ${t} » is a starting item of the home centre`);
  // The system lines keep their names (R10): the sheet cannot add one again.
  const system = new Set(seed.systemProgrammes.map(fold));
  for (const p of sheet.programmes) if (system.has(fold(p.label))) refuse('sheet-system-line', `programme « ${p.label} » is a system line`);
  // Lists: names unique (as the commands fold them), default and current among them (R11).
  const unique = (list, what) => {
    const seen = new Set();
    for (const v of list) { if (seen.has(fold(v))) refuse('sheet-duplicate', `${what} « ${v} » appears twice`); seen.add(fold(v)); }
  };
  unique(sheet.programmes.map(p => p.label), 'programme');
  unique(sheet.age_bands.map(b => b.label), 'age band');
  unique(sheet.terms, 'term');
  for (const p of sheet.programmes) unique(p.levels, `a level of ${p.label}`);
  const def = sheet.programmes.find(p => p.label === sheet.default_programme);
  if (!def) refuse('sheet-default', 'the default programme is not one of the sheet\'s programmes');
  if (!def.enrollable) refuse('sheet-default', 'the default programme must be open to enrolment');
  if (!sheet.terms.includes(sheet.current_term)) refuse('sheet-current-term', 'the current term is not one of the sheet\'s terms');
  for (const b of sheet.age_bands) if (b.min_age > b.max_age || b.min_age < 0 || b.max_age > 120) refuse('sheet-form', `age band « ${b.label} »: ages`);
  // Opening hours: ordered windows, at least one (as crm_security.validate_policy requires).
  let any = false;
  for (const d of ['1', '2', '3', '4', '5', '6', '7']) {
    let prev = null;
    for (const w of sheet.opening_hours[d]) {
      if (w.length !== 2 || w[0] >= w[1] || (prev !== null && w[0] < prev)) refuse('sheet-hours', `opening hours of day ${d}: windows ordered, start before end`);
      prev = w[1]; any = true;
    }
  }
  if (!any) refuse('sheet-hours', 'the centre has no opening hours');
  if (new Set(sheet.modules).size !== sheet.modules.length) refuse('sheet-duplicate', 'a module appears twice');
  if (logo) {
    if (logo.sha256 !== sheet.logo.sha256) refuse('sheet-logo', 'the logo file is not the one the sheet names (SHA-256)');
    if (logo.sha256 === seed.logoSha256) refuse('sheet-home-value', 'the logo is the home centre\'s');
    if (!logo.size) refuse('sheet-logo', `the logo is not a ${sheet.logo.mime === 'image/png' ? 'PNG' : 'JPEG'} file`);
    if (logo.bytes.length > 512000 || logo.size.width < 64 || logo.size.height < 64 || logo.size.width > 2000 || logo.size.height > 2000) refuse('sheet-logo', 'the logo is at most 500 KB and 64 to 2000 pixels a side');
  }
  return sheet;
}

// Loads and checks a sheet from the private folder. Returns the sheet, its fingerprint and the logo.
export function loadSheet(path, { centre = null } = {}) {
  const full = assertPrivatePath(path, 'the centre sheet');
  const raw = readFileSync(full);
  let sheet;
  try { sheet = JSON.parse(raw.toString('utf8')); } catch { refuse('sheet-form', 'the sheet is not valid JSON'); }
  if (!CENTRE_KEY.test(String(sheet?.centre_key))) refuse('sheet-form', 'the sheet has no centre key');
  let bytes;
  if (typeof sheet?.logo?.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(sheet.logo.file)) refuse('sheet-form', 'the sheet names its logo file');
  const logoPath = assertPrivatePath(join(dirname(full), sheet.logo.file), 'the logo file');
  try { bytes = readFileSync(logoPath); } catch { refuse('sheet-logo', 'the logo file cannot be read'); }
  const logo = { bytes, mime: sheet.logo.mime, sha256: sha256(bytes), size: imageSize(bytes, sheet.logo.mime) };
  checkSheet(sheet, { centre, logo });
  return { sheet, sha256: sha256(raw), logo: { ...logo, width: logo.size.width, height: logo.size.height } };
}

// The identity file scripts/render-auth-templates.mjs reads (R5).
export const templateIdentity = sheet => ({ name: sheet.identity.name, short_name: sheet.identity.short_name, city: sheet.identity.city });
