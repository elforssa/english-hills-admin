'use client';
// Header and footer of the three dark pages before sign-in (login, /auth/confirm,
// /inscription-compte): logo, full name, tagline; the address underneath (D5 = A).
import CentreLogo from './CentreLogo';
import { addressLine, logoUrl } from './identity.mjs';
import { useCentre } from './CentreProvider';

export function CentreDarkHeader() {
  const identity = useCentre();
  return (
    <div className="text-center mb-8">
      {logoUrl(identity) && !identity.logo.has_alpha
        ? <div className="mb-4"><CentreLogo identity={identity} variant="dark" className="h-14 mx-auto" /></div>
        : <CentreLogo identity={identity} variant="dark" className="h-14 mx-auto mb-4" textClassName="mb-4 text-lg" />}
      <p className="text-white/70 text-xs tracking-[0.25em] uppercase font-medium">
        {identity.name}
      </p>
      {identity.tagline && (
        <p className="text-white/40 text-xs italic mt-1.5">
          {identity.tagline}
        </p>
      )}
    </div>
  );
}

export function CentreDarkFooter() {
  const line = addressLine(useCentre());
  if (!line) return null;
  return (
    <p className="text-center text-xs text-white/40 mt-6">
      {line}
    </p>
  );
}
