'use client';
// Centre identity for client components (plan BRC-r4, D11 = A; ADR-022). Every page stays
// prebuilt: the provider asks GET /api/branding/identity once per full page load and holds
// one of three states — 'loading' (empty places, no neutral text), 'loaded' (the record),
// 'unavailable' (the neutral fallback, logged). Moving between pages inside the application
// does not ask again. The settings card hands a director's saved values to setCentre().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FALLBACK_IDENTITY, LOADING_IDENTITY, identityFromRow, titleWithName } from './identity.mjs';

const CentreContext = createContext({ identity: LOADING_IDENTITY, setCentre: () => {} });

function fromAnswer(body) {
  const identity = body?.identity;
  if (!identity) return null;
  const logo = identity.logo;
  return identityFromRow({ ...identity, logo_sha256: logo?.sha256, logo_mime: logo?.mime, logo_width: logo?.width,
    logo_height: logo?.height, logo_has_alpha: logo?.has_alpha });
}

export function CentreProvider({ children }) {
  const [identity, setIdentity] = useState(LOADING_IDENTITY);

  useEffect(() => {
    let live = true;
    fetch('/api/branding/identity', { credentials: 'same-origin' })
      .then(response => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then(body => { const loaded = fromAnswer(body); if (!loaded) throw new Error('no identity'); if (live) setIdentity(loaded); })
      .catch(error => {
        // eslint-disable-next-line no-console
        console.error('[centre-identity] unavailable:', error?.message || error);
        if (live) setIdentity(FALLBACK_IDENTITY);
      });
    return () => { live = false; };
  }, []);

  // The prebuilt title is the same for every centre; once loaded, today's form with the
  // short name. The framework rewrites the title on each navigation, so it is watched.
  // The neutral title the page was served with is kept, so a later change of the short name
  // (the director's save) is applied to it rather than to the already named title.
  const titles = useRef({ base: null, applied: null });
  useEffect(() => {
    if (identity.status !== 'loaded') return undefined;
    const apply = () => {
      const current = document.title;
      if (current !== titles.current.applied) titles.current.base = current; // a new page's own title
      const next = titleWithName(titles.current.base, identity.short_name);
      titles.current.applied = next;
      if (next !== current) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [identity]);

  const setCentre = useCallback(next => { if (next?.status === 'loaded') setIdentity(next); }, []);
  const value = useMemo(() => ({ identity, setCentre }), [identity, setCentre]);
  return <CentreContext.Provider value={value}>{children}</CentreContext.Provider>;
}

/** → the identity, with status 'loading' | 'loaded' | 'unavailable'. */
export function useCentre() {
  return useContext(CentreContext).identity;
}

/** For the settings card: hands a saved identity to every component at once. */
export function useSetCentre() {
  return useContext(CentreContext).setCentre;
}
