// GET /api/branding/identity (plan BRC-r4, « How pages get the identity »; ADR-022).
// The centre's public fields for the client provider of every page: name, short name,
// tagline, contacts, address, hours, links and the logo's digest, type, size and has_alpha.
// Never staff_email_domain, updated_by or the journal. Reads neither the query nor a body.
// Answered to anyone, like the logo route: the database stays closed to anon (143); the read
// is the privileged server-side read, cached five minutes and dropped on save.
import { readCentreIdentityCached } from '@/lib/centre/server';
import { PUBLIC_FIELDS } from '@/lib/centre/identity.mjs';

export const dynamic = 'force-dynamic';

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };

export async function GET() {
  try {
    const identity = await readCentreIdentityCached();
    const body = Object.fromEntries(PUBLIC_FIELDS.map(key => [key, identity[key] ?? '']));
    body.logo = identity.logo
      ? { sha256: identity.logo.sha256, mime: identity.logo.mime, width: identity.logo.width, height: identity.logo.height, has_alpha: identity.logo.has_alpha }
      : null;
    return new Response(JSON.stringify({ identity: body }), { status: 200, headers: { ...HEADERS, 'Cache-Control': 'private, max-age=300' } });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[centre-identity] read failed:', error?.message || error);
    return new Response(JSON.stringify({ error: 'Service indisponible.' }), { status: 503, headers: { ...HEADERS, 'Cache-Control': 'no-store' } });
  }
}
