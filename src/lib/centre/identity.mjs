// Centre identity (plan BRC-r3, ADR-021): the shape, the rules and the formatting shared by
// the server reader, the provider, the settings card and the save route. No database access
// here. The database checks (centre_security predicates, migration 147) stay the authority;
// these rules only let the card and the route refuse early with the same answer.

/** Fields the director may change (D1 = A, plus the city line of the address). */
export const EDITABLE_FIELDS = Object.freeze([
  'name', 'short_name', 'tagline', 'email', 'phone1', 'phone2', 'whatsapp', 'address', 'city',
  'hours_text', 'website', 'facebook', 'instagram',
]);

/** Public fields of the record, as get_centre_identity() returns them (never staff_email_domain). */
export const PUBLIC_FIELDS = Object.freeze([...EDITABLE_FIELDS]);

const LIMITS = Object.freeze({
  name: 120, short_name: 40, tagline: 160, email: 254, phone1: 40, phone2: 40, whatsapp: 40,
  address: 300, city: 80, hours_text: 200, website: 300, facebook: 300, instagram: 300,
});

/** Shown when the record cannot be read: never another centre's values. */
export const NEUTRAL_NAME = 'Espace en ligne';
export const FALLBACK_IDENTITY = Object.freeze({
  available: false, status: 'unavailable',
  name: NEUTRAL_NAME, short_name: NEUTRAL_NAME, tagline: '', email: '', phone1: '', phone2: '', whatsapp: '',
  address: '', city: '', hours_text: '', website: '', facebook: '', instagram: '', updated_at: null,
  logo: null,
});

/** Before the read route answered (plan BRC-r4): no value at all, the places stay empty. */
export const LOADING_IDENTITY = Object.freeze({ ...FALLBACK_IDENTITY, status: 'loading', name: '', short_name: '' });

/** The tab title once the identity is loaded (D12 = A): the page's fixed, centre-neutral
 *  title → today's form with the short name; any other title is left as it is. */
export function titleWithName(title, shortName) {
  if (!shortName) return title;
  if (title === 'Administration') return `${shortName} — Admin`;
  if (title === 'Confirmation') return shortName;
  if (title === 'Politique de confidentialité' || title === 'Inscriptions au centre' || title === 'Guide Accueil') return `${title} — ${shortName}`;
  return title;
}


const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LINK = /^https:\/\/[^\s/?#]+\.\S+$/;
const PHONE_CHARS = /^[0-9+(). /-]+$/;

/** Mirrors public.phone_e164 (139) and phone_is_placeholder: → E.164 or null. */
export function phoneE164(raw) {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  if (!t || !PHONE_CHARS.test(t)) return null;
  let n = t.replace(/[(). /-]/g, '');
  if (n.startsWith('00')) n = '+' + n.slice(2);
  if (/^212[5-7]\d{8}$/.test(n)) n = '+' + n;
  else if (/^\+2120[5-7]\d{8}$/.test(n)) n = '+212' + n.slice(5);
  else if (/^0[5-7]\d{8}$/.test(n)) n = '+212' + n.slice(1);
  else if (/^[5-7]\d{8}$/.test(n)) n = '+212' + n;
  if (!/^\+[1-9]\d{7,14}$/.test(n)) return null;
  if (n.startsWith('+212') && !/^\+212[5-7]\d{8}$/.test(n)) return null;
  if (/^\+212[5-7](\d)\1{7}$/.test(n)) return null;
  return n;
}

/** Trims as the database command does (address: Windows line breaks become \n). */
export function normaliseField(key, value) {
  if (typeof value !== 'string') return value;
  if (key === 'address') return value.replace(/\r\n/g, '\n').replace(/^[ \t\n]+|[ \t\n]+$/g, '');
  return value.replace(/^[ \t]+|[ \t]+$/g, '');
}

/** → null when the value is accepted, else a French message for the field. */
export function fieldError(key, value) {
  if (!EDITABLE_FIELDS.includes(key)) return 'Champ inconnu.';
  if (typeof value !== 'string') return 'Valeur invalide.';
  if (value.length > LIMITS[key]) return `${LIMITS[key]} caractères au plus.`;
  const plain = key === 'address' ? value.replace(/\n/g, '') : value;
  if (CONTROL.test(plain)) return 'Caractère non autorisé.';
  switch (key) {
    case 'name': case 'short_name': return value.trim() ? null : 'Obligatoire.';
    case 'email': return EMAIL.test(value) ? null : 'Adresse e-mail invalide.';
    case 'phone1': case 'phone2': case 'whatsapp': return value === '' || phoneE164(value) ? null : 'Numéro invalide.';
    case 'website': case 'facebook': case 'instagram': return value === '' || LINK.test(value) ? null : 'Le lien doit commencer par https://';
    default: return null;
  }
}

/** → { data, errors }: the known, normalised fields of a candidate, or the errors by field. */
export function validateIdentityInput(input) {
  const errors = {};
  const data = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { data, errors: { _: 'Valeurs invalides.' } };
  for (const [key, raw] of Object.entries(input)) {
    if (!EDITABLE_FIELDS.includes(key)) { errors[key] = 'Champ inconnu.'; continue; }
    const value = normaliseField(key, raw);
    const error = fieldError(key, value);
    if (error) errors[key] = error; else data[key] = value;
  }
  return { data, errors };
}

/** The row of get_centre_identity() → the object pages and the provider use. */
export function identityFromRow(row) {
  if (!row || typeof row !== 'object' || typeof row.name !== 'string' || !row.name.trim()) return null;
  const out = { available: true, status: 'loaded' };
  for (const key of PUBLIC_FIELDS) out[key] = typeof row[key] === 'string' ? row[key] : '';
  out.updated_at = row.updated_at ?? null;
  out.logo = typeof row.logo_sha256 === 'string' && /^[0-9a-f]{64}$/.test(row.logo_sha256)
    ? { sha256: row.logo_sha256, mime: row.logo_mime, width: row.logo_width, height: row.logo_height,
      has_alpha: row.logo_has_alpha === true, updated_at: row.logo_updated_at ?? null }
    : null;
  return out;
}

// ── Formatting (values come from the validated record; React escapes text) ──────

export const logoUrl = (identity) => (identity?.logo?.sha256 ? `/api/branding/logo/${identity.logo.sha256}` : null);

/** The address on one line, then the city: « Almaz 2, …, Bureau 6, Casablanca ». */
export function addressLine(identity) {
  const parts = [...String(identity?.address || '').split('\n'), identity?.city || '']
    .map(part => part.trim()).filter(Boolean);
  return parts.join(', ');
}

/** The address as lines, the city last (followed by the country where a page shows it). */
export function addressLines(identity) {
  return String(identity?.address || '').split('\n').map(part => part.trim()).filter(Boolean);
}

export const telHref = (phone) => { const e = phoneE164(phone || ''); return e ? `tel:${e}` : null; };
export const whatsappHref = (phone) => { const e = phoneE164(phone || ''); return e ? `https://wa.me/${e.slice(1)}` : null; };
export const mailtoHref = (email) => (typeof email === 'string' && EMAIL.test(email) && !CONTROL.test(email) ? `mailto:${email}` : null);
export const safeLink = (link) => (typeof link === 'string' && LINK.test(link) && !CONTROL.test(link) ? link : null);

/** French « de » before a name: « d’ » before a vowel or a mute h (« d'English Hills »). */
export const deName = (name) => (/^[aeiouyhàâäéèêëîïôöùûüÿ]/i.test(name || '') ? `d'${name}` : `de ${name}`);
