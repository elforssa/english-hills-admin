// Shared answers of the centre identity routes (plan BRC-r3). Server only.
import 'server-only';
import { getServerClient } from '@/lib/supabase';

export const noStore = { 'Cache-Control': 'no-store' };
export const answer = (body, status) => Response.json(body, { status, headers: noStore });

/** The caller's own session client and role, or a refusal. Director rights are decided by the database. */
export async function callerSession() {
  const supabase = await getServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { refusal: answer({ error: 'Non connecté.' }, 401) };
  const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profileError) return { refusal: answer({ error: 'Service indisponible. Réessayez plus tard.' }, 503) };
  if (!profile?.role || profile.role === 'pending') return { refusal: answer({ error: 'Accès refusé.' }, 403) };
  return { supabase, role: profile.role };
}

/** A database refusal → its HTTP answer (ADR-009: a stale version is never retried). */
export function commandRefusal(error) {
  if (error?.code === 'PT409') {
    return answer({ error: 'Les informations ont été modifiées entre-temps. Rechargez la page.', reason: 'centre.stale' }, 409);
  }
  if (error?.code === '42501') return answer({ error: 'Seul le directeur peut modifier ces informations.' }, 403);
  if (error?.code === '22023') {
    return answer({ error: error.message || 'Valeur invalide.', reason: error.hint || null, field: error.details || null }, 400);
  }
  // eslint-disable-next-line no-console
  console.error('[centre-identity] command failed:', error?.code || error?.message || error);
  return answer({ error: 'Service indisponible. Réessayez plus tard.' }, 503);
}
