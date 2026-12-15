// Centre identity, server-side read (plan BRC-r3 as corrected by BRC-r4, ADR-021, ADR-022) —
// SERVER ONLY, imported by route handlers under src/app/api/ only (rendering rule R4).
//
// get_centre_identity() is executable by service_role only; the application reads it here
// with the privileged server client. No page or layout calls this module, so every page keeps
// its build-time rendering mode (rule R1, R3) and the build makes no database request.
// Cache: unstable_cache (next/cache) under the tag 'centre-identity', at most five minutes
// old, refreshed by revalidateTag after a save. The cached function throws when the read
// fails, so a failed read is never stored.
import 'server-only';
import { unstable_cache, revalidateTag } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase-admin';
import { identityFromRow } from './identity.mjs';

export const CENTRE_IDENTITY_TAG = 'centre-identity';

/** One uncached read: → the identity object, or throws. */
export async function readCentreIdentityUncached() {
  const { data, error } = await getServiceRoleClient().rpc('get_centre_identity');
  if (error) throw new Error(`get_centre_identity failed: ${error.code || error.message}`);
  const identity = identityFromRow(Array.isArray(data) ? data[0] : data);
  if (!identity) throw new Error('get_centre_identity returned no usable row');
  return identity;
}

/** The cached read (five minutes at most, dropped on save): → the identity, or throws. */
export const readCentreIdentityCached = unstable_cache(readCentreIdentityUncached, ['centre-identity-v1'],
  { tags: [CENTRE_IDENTITY_TAG], revalidate: 300 });

/** After a director's save: the server copy is dropped. */
export function refreshCentreIdentity() {
  revalidateTag(CENTRE_IDENTITY_TAG);
}
