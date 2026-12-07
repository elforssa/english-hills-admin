// Centre identity, server-side read (plan BRC-r3, ADR-021) — SERVER ONLY.
//
// get_centre_identity() is executable by service_role only; the application reads it here
// with the privileged server client and places public fields in the page. No browser ever
// asks the database for the record.
//
// Rendering at request time: connection() (next/server, Next 15.5) never resolves while
// the build prerenders, so every page that calls the reader is rendered per request and the
// build makes no database request (plan prerequisite 5, invariant 9).
// Cache: unstable_cache (next/cache) under the tag 'centre-identity', at most five minutes
// old, refreshed by revalidateTag after a save. The cached function throws when the read
// fails, so a failed read is never stored; the neutral fallback is applied outside the
// cache, for that one render.
import 'server-only';
import { connection } from 'next/server';
import { unstable_cache, revalidateTag } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase-admin';
import { FALLBACK_IDENTITY, identityFromRow } from './identity.mjs';

export const CENTRE_IDENTITY_TAG = 'centre-identity';

/** One uncached read: → the identity object, or throws. */
export async function readCentreIdentityUncached() {
  const { data, error } = await getServiceRoleClient().rpc('get_centre_identity');
  if (error) throw new Error(`get_centre_identity failed: ${error.code || error.message}`);
  const identity = identityFromRow(Array.isArray(data) ? data[0] : data);
  if (!identity) throw new Error('get_centre_identity returned no usable row');
  return identity;
}

const cachedRead = unstable_cache(readCentreIdentityUncached, ['centre-identity-v1'],
  { tags: [CENTRE_IDENTITY_TAG], revalidate: 300 });

/** For pages, layouts and routes: → the identity, or the neutral fallback (never throws). */
export async function getCentreIdentity() {
  await connection();
  try {
    return await cachedRead();
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[centre-identity] read failed; neutral fallback for this render:', error?.message || error);
    return FALLBACK_IDENTITY;
  }
}

/** After a director's save: everyone sees the change at their next page load. */
export function refreshCentreIdentity() {
  revalidateTag(CENTRE_IDENTITY_TAG);
}
