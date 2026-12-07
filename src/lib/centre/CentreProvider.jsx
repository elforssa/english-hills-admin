'use client';
// Centre identity for client components (plan BRC-r3): the root layout reads the record on
// the server and passes the public fields here. No client code queries the database for it.
import { createContext, useContext } from 'react';
import { FALLBACK_IDENTITY } from './identity.mjs';

const CentreContext = createContext(FALLBACK_IDENTITY);

export function CentreProvider({ identity, children }) {
  return <CentreContext.Provider value={identity || FALLBACK_IDENTITY}>{children}</CentreContext.Provider>;
}

export function useCentre() {
  return useContext(CentreContext);
}
