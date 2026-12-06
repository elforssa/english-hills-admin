// The browser's profile resolution (plan SCG-r1, REL-9, owner decision D3 = B).
// A profile read that FAILS (network, timeout, server error) is a connection
// problem, never "no profile": it resolves to 'unavailable', grants no role and
// does not call recover_missing_profile. "No row" keeps the recovery safety net.

/** → { status: 'ok', profile } | { status: 'unavailable' }; profile may be null (pending). */
export async function resolveProfile(sb, authUser, log = () => {}) {
  const { data: existing, error: readErr } = await sb
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();
  if (readErr) {
    log('profiles read failed:', readErr);
    return { status: 'unavailable' };
  }
  if (existing) return { status: 'ok', profile: existing };

  // Authenticated clients cannot insert profiles under the current grants.
  // The narrow RPC derives the identity from auth.uid() and auth.users.
  const { error: recoveryErr } = await sb.rpc('recover_missing_profile');
  if (recoveryErr) {
    log('profiles recovery failed:', recoveryErr);
    return { status: 'ok', profile: null };
  }
  const { data: recovered, error: rereadErr } = await sb.from('profiles')
    .select('*').eq('id', authUser.id).maybeSingle();
  // A failed re-read is a failed profile read too.
  if (rereadErr) {
    log('profiles re-read failed:', rereadErr);
    return { status: 'unavailable' };
  }
  return { status: 'ok', profile: recovered };
}

/** The retry screen never covers the sign-in pages nor the e-mail link page (plan ELW-r3). */
export function showsUnavailable(unavailable, pathname = '') {
  return Boolean(unavailable) && !(pathname === '/login' || pathname.startsWith('/login/') || pathname === '/auth/confirm');
}

// Module switches (plan MSW-r2, layer 1). The role is decided first: for a pending,
// profile-less or unknown role the switch read is ignored without being examined (it is
// refused by design). For a real role a failed or refused read is a connection problem.
// One re-read covers a role that apply_pending_role made real after the parallel read.
const REAL_ROLES = new Set(['director', 'admin', 'receptionist', 'teacher', 'parent', 'student']);
export async function resolveModules(sb, role, firstRead, effective) {
  if (!REAL_ROLES.has(role)) return { status: 'ignored', modules: null };
  let read = firstRead;
  if (!read || read.error || !Array.isArray(read.data)) {
    try { read = await sb.rpc('get_module_switches'); } catch (error) { read = { data: null, error }; }
  }
  if (!read || read.error || !Array.isArray(read.data)) return { status: 'unavailable' };
  return { status: 'ok', modules: effective(read.data) };
}
