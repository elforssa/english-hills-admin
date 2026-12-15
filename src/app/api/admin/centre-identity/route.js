// /api/admin/centre-identity (plan BRC-r3, « The settings card »).
// GET: the current record, uncached, for the settings card of a signed-in person with a real
// role (no anonymous answer). POST: the director saves; set_centre_identity is called with the
// caller's own session, so the database decides who may write; then the server cache is
// refreshed so every page shows the change at its next load.
import { rejectCrossOrigin } from '@/lib/http/requestOrigin.mjs';
import { readBoundedJson } from '@/lib/boundedJson.mjs';
import { validateIdentityInput } from '@/lib/centre/identity.mjs';
import { readCentreIdentityUncached, refreshCentreIdentity } from '@/lib/centre/server';
import { answer, callerSession, commandRefusal } from './answers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { refusal } = await callerSession();
  if (refusal) return refusal;
  try {
    return answer({ identity: await readCentreIdentityUncached() }, 200);
  } catch {
    return answer({ error: 'Service indisponible. Réessayez plus tard.' }, 503);
  }
}

export async function POST(request) {
  const refused = rejectCrossOrigin(request);
  if (refused) return refused;
  const { supabase, role, refusal } = await callerSession();
  if (refusal) return refusal;
  if (role !== 'director') return answer({ error: 'Seul le directeur peut modifier ces informations.' }, 403);
  const body = await readBoundedJson(request, 16 * 1024);
  if (body.status) return answer({ error: 'Requête invalide.' }, body.status);
  const { values, expectedUpdatedAt } = body.data || {};
  if (typeof expectedUpdatedAt !== 'string') return answer({ error: 'Version manquante. Rechargez la page.' }, 400);
  const { data, errors } = validateIdentityInput(values);
  const [field] = Object.keys(errors);
  if (field) return answer({ error: errors[field], field }, 400);
  const { data: result, error } = await supabase.rpc('set_centre_identity', { p_data: data, p_expected_updated_at: expectedUpdatedAt });
  if (error) return commandRefusal(error);
  refreshCentreIdentity();
  return answer({ ok: true, updated_at: result?.updated_at ?? null, changed: result?.changed ?? [] }, 200);
}
