// Unit tests for the centre identity helpers (plan BRC-r3 PR 1): field rules, the fallback,
// the row mapping, link building and the logo inspection (PNG with and without alpha, JPEG,
// SVG, renamed text, oversized and out-of-range images). No database, no network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import {
  EDITABLE_FIELDS, FALLBACK_IDENTITY, LOADING_IDENTITY, NEUTRAL_NAME, titleWithName, phoneE164, validateIdentityInput, identityFromRow,
  logoUrl, addressLine, addressLines, telHref, whatsappHref, mailtoHref, safeLink, deName, fieldError,
} from '../src/lib/centre/identity.mjs';
import { inspectLogo, LOGO_MAX_BYTES } from '../src/lib/centre/logoImage.mjs';

// ── Field rules ──
assert.equal(EDITABLE_FIELDS.length, 13);
assert.ok(!EDITABLE_FIELDS.includes('staff_email_domain'), 'the staff domain is not editable');
assert.equal(phoneE164('+212 6 64 23 90 91'), '+212664239091');
assert.equal(phoneE164('0522 12 34 56'), '+212522123456');
assert.equal(phoneE164('00212 6 12 34 56 78'), '+212612345678');
assert.equal(phoneE164('+212 6XX-XXXXXX'), null, 'placeholder letters');
assert.equal(phoneE164('0666666666'), null, 'placeholder repeated digits');
assert.equal(phoneE164('+212 4 12 34 56 78'), null);
assert.equal(phoneE164(42), null);

let r = validateIdentityInput({ name: '  Centre  ', email: ' a@b.example ', address: '\r\nLine 1\r\nLine 2\n', website: '' });
assert.deepEqual(r.errors, {});
assert.deepEqual(r.data, { name: 'Centre', email: 'a@b.example', address: 'Line 1\nLine 2', website: '' });
r = validateIdentityInput({ name: '', email: 'nope', phone1: '06XX', website: 'http://x.example', facebook: 'javascript:alert(1)',
  tagline: 'a\u0007b', short_name: 'x'.repeat(41), staff_email_domain: 'evil.example', city: 5 });
assert.deepEqual(Object.keys(r.errors).sort(), ['city', 'email', 'facebook', 'name', 'phone1', 'short_name', 'staff_email_domain', 'tagline', 'website']);
assert.deepEqual(r.data, {});
for (const bad of [null, [], 'x', 3]) assert.deepEqual(validateIdentityInput(bad).errors, { _: 'Valeurs invalides.' });
assert.equal(fieldError('address', 'a\nb'), null, 'line breaks allowed in the address only');
assert.equal(fieldError('hours_text', 'a\nb'), 'Caractère non autorisé.');
console.log('PASS field rules mirror the database predicates');

// ── Fallback and row mapping ──
assert.equal(FALLBACK_IDENTITY.available, false);
assert.equal(FALLBACK_IDENTITY.name, NEUTRAL_NAME);
assert.equal(FALLBACK_IDENTITY.logo, null);
assert.ok(Object.isFrozen(FALLBACK_IDENTITY));
assert.ok(!JSON.stringify(FALLBACK_IDENTITY).includes('Hills'), 'the fallback names no centre');
assert.equal(identityFromRow(null), null);
assert.equal(identityFromRow({ name: '  ' }), null);
const sha = 'a'.repeat(64);
const id = identityFromRow({ name: 'C', short_name: 'S', email: 'e@x.example', phone1: null, staff_email_domain: 'secret.example',
  address: 'L1\nL2', city: 'Town', logo_sha256: sha, logo_mime: 'image/png', logo_width: 100, logo_height: 80, logo_has_alpha: true });
assert.equal(id.available, true);
assert.equal(id.phone1, '');
assert.ok(!('staff_email_domain' in id), 'the staff domain never reaches the client');
assert.deepEqual(id.logo, { sha256: sha, mime: 'image/png', width: 100, height: 80, has_alpha: true, updated_at: null });
assert.equal(identityFromRow({ name: 'C', logo_sha256: '../x' }).logo, null);
assert.equal(logoUrl(id), `/api/branding/logo/${sha}`);
assert.equal(logoUrl(FALLBACK_IDENTITY), null);
// Three states (plan BRC-r4): loading has no value at all; unavailable is the neutral fallback.
assert.equal(FALLBACK_IDENTITY.status, 'unavailable');
assert.equal(LOADING_IDENTITY.status, 'loading');
assert.equal(LOADING_IDENTITY.name, ''); assert.equal(LOADING_IDENTITY.short_name, ''); assert.equal(LOADING_IDENTITY.logo, null);
assert.ok(Object.isFrozen(LOADING_IDENTITY));
assert.equal(id.status, 'loaded');
// D12 = A: the prebuilt titles carry no name; once loaded, today's forms.
assert.equal(titleWithName('Administration', 'Hills'), 'Hills — Admin');
assert.equal(titleWithName('Confirmation', 'Hills'), 'Hills');
assert.equal(titleWithName('Politique de confidentialité', 'Hills'), 'Politique de confidentialité — Hills');
assert.equal(titleWithName('Inscriptions au centre', 'Hills'), 'Inscriptions au centre — Hills');
assert.equal(titleWithName('Hills — Admin', 'Hills'), 'Hills — Admin', 'idempotent');
assert.equal(titleWithName('Guide Accueil', 'Hills'), 'Guide Accueil — Hills');
assert.equal(titleWithName('Tableau de bord', 'Hills'), 'Tableau de bord', 'other titles untouched');
assert.equal(titleWithName('Administration', ''), 'Administration');
console.log('PASS fallback is neutral; three states; titles; row mapping drops unknown fields and checks the logo digest');

// ── Formatting ──
assert.equal(addressLine(id), 'L1, L2, Town');
assert.deepEqual(addressLines(id), ['L1', 'L2']);
assert.equal(telHref('0664239091'), 'tel:+212664239091');
assert.equal(whatsappHref('+212 6 64 23 90 91'), 'https://wa.me/212664239091');
assert.equal(telHref(''), null);
assert.equal(mailtoHref('a@b.example'), 'mailto:a@b.example');
assert.equal(mailtoHref('a@b.example\n'), null);
assert.equal(safeLink('https://x.example/p'), 'https://x.example/p');
for (const bad of ['http://x.example', 'javascript:alert(1)', 'https://x', '', null]) assert.equal(safeLink(bad), null);
assert.equal(deName('English Hills'), "d'English Hills");
assert.equal(deName('Centre'), 'de Centre');
console.log('PASS formatting builds only safe links');

// ── Logo inspection ──
function png(width, height, colourType) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = colourType;
  const bpp = colourType === 6 ? 4 : 3;
  const raw = Buffer.alloc((width * bpp + 1) * height);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function jpeg(width, height) {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return Buffer.from([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}
// The old public/eh-logo.png now lives only as this fixture (plan RTP-r1 D8); it must stay the logo 147 seeds.
assert.equal(createHash('sha256').update(readFileSync(new URL('./fixtures/eh-logo.png', import.meta.url))).digest('hex'),
  '8cc7c060ec187a5f4b401280db12a59ec544d1e95ed82fe05f9275422e6c1619', 'the fixture logo is the one migration 147 seeds');
const real = inspectLogo(readFileSync(new URL('./fixtures/eh-logo.png', import.meta.url)));
assert.deepEqual(real, { ok: true, mime: 'image/png', width: 677, height: 369, hasAlpha: true }, 'the current logo');
assert.deepEqual(inspectLogo(png(200, 100, 6)), { ok: true, mime: 'image/png', width: 200, height: 100, hasAlpha: true });
assert.deepEqual(inspectLogo(png(200, 100, 2)), { ok: true, mime: 'image/png', width: 200, height: 100, hasAlpha: false });
assert.deepEqual(inspectLogo(jpeg(300, 150)), { ok: true, mime: 'image/jpeg', width: 300, height: 150, hasAlpha: false });
const refused = (bytes, re) => { const out = inspectLogo(bytes); assert.equal(out.ok, false); assert.match(out.error, re); };
refused(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), /PNG et JPEG/);
refused(Buffer.from('just text renamed logo.png'), /PNG et JPEG/);
refused(Buffer.from('GIF89a' + 'x'.repeat(40)), /PNG et JPEG/);
refused(Buffer.alloc(0), /vide/);
refused(Buffer.concat([png(200, 100, 6), Buffer.alloc(LOGO_MAX_BYTES)]), /trop lourde/);
refused(png(63, 100, 6), /Dimensions/);
refused(png(2001, 100, 6), /Dimensions/);
refused(jpeg(100, 3000), /Dimensions/);
refused(png(200, 100, 6).subarray(0, 20), /PNG et JPEG/);
console.log('PASS logo inspection: PNG (alpha / opaque) and JPEG accepted; SVG, renamed text, GIF, empty, oversized and out-of-range refused');
console.log('PASS centre identity unit');
