// /api/admin/centre-identity/logo (plan BRC-r3, « The logo »). Director only, decided by
// the database: set_centre_logo / clear_centre_logo are called with the caller's own session.
// POST { data: <base64>, expectedUpdatedAt }: the body size is limited before it is read;
// the picture is recognised by its first bytes (PNG or JPEG), its dimensions are read from its
// header; the database checks size, signature and a PNG's dimensions again.
// DELETE { expectedUpdatedAt }: removes the logo; pages then show the short name as text.
import { rejectCrossOrigin } from '@/lib/http/requestOrigin.mjs';
import { readBoundedJson } from '@/lib/boundedJson.mjs';
import { inspectLogo, LOGO_MAX_BYTES } from '@/lib/centre/logoImage.mjs';
import { refreshCentreIdentity } from '@/lib/centre/server';
import { answer, callerSession, commandRefusal } from '../answers';

// base64 of 500 KB, plus the JSON around it.
const BODY_LIMIT = Math.ceil(LOGO_MAX_BYTES / 3) * 4 + 1024;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

async function directorSession(request, limit) {
  const refused = rejectCrossOrigin(request);
  if (refused) return { refusal: refused };
  const session = await callerSession();
  if (session.refusal) return session;
  if (session.role !== 'director') return { refusal: answer({ error: 'Seul le directeur peut modifier le logo.' }, 403) };
  const body = await readBoundedJson(request, limit);
  if (body.status === 413) return { refusal: answer({ error: 'Image trop lourde (500 Ko au plus).' }, 413) };
  if (body.status) return { refusal: answer({ error: 'Requête invalide.' }, body.status) };
  const expected = body.data?.expectedUpdatedAt;
  if (expected !== null && typeof expected !== 'string') return { refusal: answer({ error: 'Version manquante. Rechargez la page.' }, 400) };
  return { ...session, body: body.data, expected };
}

export async function POST(request) {
  const { supabase, body, expected, refusal } = await directorSession(request, BODY_LIMIT);
  if (refusal) return refusal;
  const data = body?.data;
  if (typeof data !== 'string' || !BASE64.test(data)) return answer({ error: 'Fichier illisible.' }, 400);
  const bytes = Buffer.from(data, 'base64');
  const info = inspectLogo(bytes);
  if (!info.ok) return answer({ error: info.error }, bytes.length > LOGO_MAX_BYTES ? 413 : 415);
  const { data: result, error } = await supabase.rpc('set_centre_logo', {
    p_bytes: '\\x' + bytes.toString('hex'), p_mime: info.mime, p_width: info.width, p_height: info.height,
    p_expected_updated_at: expected,
  });
  if (error) return commandRefusal(error);
  refreshCentreIdentity();
  return answer({ ok: true, logo: result }, 200);
}

export async function DELETE(request) {
  const { supabase, expected, refusal } = await directorSession(request, 1024);
  if (refusal) return refusal;
  if (typeof expected !== 'string') return answer({ error: 'Aucun logo à retirer.' }, 400);
  const { error } = await supabase.rpc('clear_centre_logo', { p_expected_updated_at: expected });
  if (error) return commandRefusal(error);
  refreshCentreIdentity();
  return answer({ ok: true }, 200);
}
