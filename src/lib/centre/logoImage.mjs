// The centre's logo upload rules (plan BRC-r3, D4 = A): PNG or JPEG only, recognised by
// their first bytes (never by file name or declared type), at most 500 KB, between 64 and
// 2 000 pixels on each side. SVG and every other type are refused. The database checks the
// size, the signature and a PNG's dimensions again (set_centre_logo, migration 147).

export const LOGO_MAX_BYTES = 512000;
export const LOGO_MIN_SIDE = 64;
export const LOGO_MAX_SIDE = 2000;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngInfo(b) {
  if (b.length < 33 || !PNG.every((x, i) => b[i] === x)) return null;
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== 'IHDR') return null;
  const u32 = (o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  return { mime: 'image/png', width: u32(16), height: u32(20), hasAlpha: b[25] === 4 || b[25] === 6 };
}

// Start-of-frame markers carry the dimensions (C0–CF except C4, C8 and CC).
function jpegInfo(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) return null;
    let marker = b[o + 1];
    while (marker === 0xff && o + 2 < b.length) { o += 1; marker = b[o + 1]; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { o += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (b[o + 2] << 8) + b[o + 3];
    if (length < 2 || o + 2 + length > b.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 7) return null;
      return { mime: 'image/jpeg', height: (b[o + 5] << 8) + b[o + 6], width: (b[o + 7] << 8) + b[o + 8], hasAlpha: false };
    }
    o += 2 + length;
  }
  return null;
}

/** bytes (Uint8Array/Buffer) → { ok: true, mime, width, height, hasAlpha } | { ok: false, error } */
export function inspectLogo(bytes) {
  if (!bytes || !bytes.length) return { ok: false, error: 'Fichier vide.' };
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, error: 'Image trop lourde (500 Ko au plus).' };
  const info = pngInfo(bytes) || jpegInfo(bytes);
  if (!info) return { ok: false, error: 'Seules les images PNG et JPEG sont acceptées.' };
  const sides = [info.width, info.height];
  if (sides.some(side => !Number.isInteger(side) || side < LOGO_MIN_SIDE || side > LOGO_MAX_SIDE)) {
    return { ok: false, error: 'Dimensions de l’image invalides (64 à 2 000 pixels).' };
  }
  return { ok: true, ...info };
}
