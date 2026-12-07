// GET /api/branding/logo/<sha256> — the centre's current logo (plan BRC-r3, « The logo »).
// Answers anyone, like the file it replaces. Only the current logo's digest serves a picture;
// a malformed, unknown or previous digest answers 404, not cached. The bytes are served with
// the stored type, nosniff and a long cache lifetime (the address changes with the logo).
import 'server-only';
import { getServiceRoleClient } from '@/lib/supabase-admin';

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
const DIGEST = /^[0-9a-f]{64}$/;

export async function GET(_request, { params }) {
  const { digest } = await params;
  if (typeof digest !== 'string' || !DIGEST.test(digest)) return NOT_FOUND();
  let row;
  try {
    const { data, error } = await getServiceRoleClient().rpc('get_centre_logo');
    if (error) return new Response('Unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    row = Array.isArray(data) ? data[0] : data;
  } catch {
    return new Response('Unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!row || row.sha256 !== digest || !['image/png', 'image/jpeg'].includes(row.mime)) return NOT_FOUND();
  // PostgREST returns bytea as \x-prefixed hex.
  const hex = typeof row.bytes === 'string' && row.bytes.startsWith('\\x') ? row.bytes.slice(2) : null;
  if (!hex) return NOT_FOUND();
  return new Response(Buffer.from(hex, 'hex'), {
    status: 200,
    headers: {
      'Content-Type': row.mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
    },
  });
}
