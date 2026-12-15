'use client';
// Identity lines of the two prebuilt public server pages, /inscription and /privacy (plan
// BRC-r4: those pages stay server components without client code of their own). Each piece
// reads the provider: empty kept places while loading, the record once loaded, the neutral
// fallback when the read route is unavailable (contact lines omitted).
import { ArrowLeft, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import CentreLogo from './CentreLogo';
import { useCentre } from './CentreProvider';
import { addressLine, addressLines, mailtoHref, safeLink, telHref, whatsappHref } from './identity.mjs';

const EMPTY = ' ';
const linkClass = 'font-semibold text-primary underline hover:opacity-80';

export function PublicLogo({ className = 'h-14 mx-auto mb-4', textClassName = 'mb-4 text-lg text-primary' }) {
  return <CentreLogo identity={useCentre()} className={className} textClassName={textClassName} />;
}

export function PublicTagline({ className }) {
  const identity = useCentre();
  if (!identity.tagline && identity.status !== 'loading') return null;
  return <p className={className}>{identity.tagline ? <>&quot;{identity.tagline}&quot;</> : EMPTY}</p>;
}

export function PublicBackToSite() {
  const identity = useCentre();
  const website = safeLink(identity.website);
  if (!website) return identity.status === 'loading' ? <div className="mb-4 h-5" aria-hidden="true" /> : null;
  return (
    <div className="mb-4">
      <a href={website} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-800 transition-colors">
        <ArrowLeft size={14} /> Retour au site {identity.short_name}
      </a>
    </div>
  );
}

/** /inscription: phone, WhatsApp, address, hours, and the site's contact page. */
export function InscriptionContacts() {
  const identity = useCentre();
  if (identity.status === 'loading') return <div className="min-h-48" aria-hidden="true" data-centre-state="loading" />;
  const website = safeLink(identity.website);
  const phoneHref = telHref(identity.phone1);
  const whatsapp = whatsappHref(identity.whatsapp);
  const lines = addressLines(identity);
  return (
    <>
      <ul className="space-y-4" data-centre-state={identity.status}>
        {phoneHref && (
          <li className="flex items-start gap-3">
            <Phone size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">Téléphone</p>
              <a href={phoneHref} className={linkClass}>{identity.phone1}</a>
            </div>
          </li>
        )}
        {whatsapp && (
          <li className="flex items-start gap-3">
            <MessageCircle size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">WhatsApp</p>
              {/* A neutral WhatsApp chat with the centre's number (not a campaign redirect). */}
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>Discuter sur WhatsApp</a>
            </div>
          </li>
        )}
        {(lines.length > 0 || identity.city) && (
          <li className="flex items-start gap-3">
            <MapPin size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">Adresse</p>
              <p>
                {identity.name}
                {lines.map(line => <span key={line}><br />{line}</span>)}
                {identity.city && <><br />{identity.city}, Maroc</>}
              </p>
            </div>
          </li>
        )}
        {identity.hours_text && (
          <li className="flex items-start gap-3">
            <Clock size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">Horaires</p>
              <p>{identity.hours_text}</p>
            </div>
          </li>
        )}
      </ul>
      {website && (
        <p className="border-t border-gray-200 pt-4">
          Une question&nbsp;? Écrivez-nous depuis la <a href={`${website.replace(/\/+$/, '')}/contact`} className={linkClass}>page contact du site</a>.
        </p>
      )}
    </>
  );
}

/** /privacy, section 1: the centre named as data controller. */
export function PrivacyController() {
  const identity = useCentre();
  if (identity.status === 'loading') return <>{EMPTY}</>;
  const address = addressLine({ address: identity.address });
  return <>{identity.name}{address || identity.city ? `, sis à ${[address, identity.city].filter(Boolean).join(', ')}, Maroc` : ''},</>;
}

/** /privacy, section 8: where to send a request. */
export function PrivacyRightsAddress() {
  const identity = useCentre();
  const mailto = mailtoHref(identity.email);
  return (
    <p className="font-medium" data-centre-state={identity.status}>
      {identity.name || EMPTY}<br />
      {addressLines(identity).map(line => <span key={line}>{line}<br /></span>)}
      {identity.city && <>{identity.city}, Maroc<br /></>}
      {mailto && <>Email&nbsp;: <a href={mailto} className="text-primary underline">{identity.email}</a></>}
    </p>
  );
}

export function PrivacyFooter() {
  const identity = useCentre();
  return <>{[identity.name, addressLine(identity)].filter(Boolean).join(' · ') || EMPTY}</>;
}
