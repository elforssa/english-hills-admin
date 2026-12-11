'use client';
// The centre's logo, sized by height with its proportions kept (plan BRC-r3, D4 = A).
// variant 'dark' (the three pages before sign-in): a PNG with a transparency channel is
// shown white, as today; any other picture in its own colours on a small white plate.
// With no logo, the short name is shown as text in its place. While the identity is not
// loaded (plan BRC-r4) the logo's place is kept free and empty, so nothing moves.
import { logoUrl } from './identity.mjs';

export default function CentreLogo({ identity, variant = 'light', className = 'h-14', textClassName = '' }) {
  if (identity?.status === 'loading') {
    return <span className={`inline-block ${className}`} style={{ minWidth: '6rem' }} aria-hidden="true" data-centre-logo="pending" />;
  }
  const src = logoUrl(identity);
  if (!src) {
    return (
      <span className={`inline-block font-semibold tracking-wide ${variant === 'dark' ? 'text-white' : ''} ${textClassName}`}
        data-centre-logo="text">
        {identity?.short_name}
      </span>
    );
  }
  const white = variant === 'dark' && identity.logo.has_alpha;
  const plate = variant === 'dark' && !identity.logo.has_alpha;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} alt={identity.short_name} data-centre-logo={white ? 'white' : plate ? 'plate' : 'own'}
    className={`${className} w-auto ${white ? 'brightness-0 invert opacity-95' : ''}`} />;
  return plate ? <span className="inline-block rounded-lg bg-white p-2">{img}</span> : img;
}
