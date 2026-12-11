'use client';
// Header and footer of the three dark pages before sign-in (login, /auth/confirm,
// /inscription-compte): logo, full name, tagline; the address underneath (D5 = A).
// While the identity is not loaded (plan BRC-r4) each line keeps its place, empty.
import CentreLogo from './CentreLogo';
import { addressLine, logoUrl } from './identity.mjs';
import { useCentre } from './CentreProvider';

const EMPTY = ' ';

export function CentreDarkHeader() {
  const identity = useCentre();
  const loading = identity.status === 'loading';
  return (
    <div className="text-center mb-8" data-centre-state={identity.status}>
      {logoUrl(identity) && !identity.logo.has_alpha
        ? <div className="mb-4"><CentreLogo identity={identity} variant="dark" className="h-14 mx-auto" /></div>
        : <CentreLogo identity={identity} variant="dark" className="h-14 mx-auto mb-4" textClassName="mb-4 text-lg" />}
      <p className="text-white/70 text-xs tracking-[0.25em] uppercase font-medium">
        {identity.name || EMPTY}
      </p>
      {(identity.tagline || loading) && (
        <p className="text-white/40 text-xs italic mt-1.5">
          {identity.tagline || EMPTY}
        </p>
      )}
    </div>
  );
}

export function CentreDarkFooter() {
  const identity = useCentre();
  const line = addressLine(identity);
  if (!line && identity.status !== 'loading') return null;
  return (
    <p className="text-center text-xs text-white/40 mt-6">
      {line || EMPTY}
    </p>
  );
}
