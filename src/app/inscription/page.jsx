import Link from 'next/link';
import { ArrowLeft, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import CentreLogo from '@/lib/centre/CentreLogo';
import { getCentreIdentity } from '@/lib/centre/server';
import { addressLines, safeLink, telHref, whatsappHref } from '@/lib/centre/identity.mjs';

// Online pre-registration is closed (plan Enrollment at payment, D4): an
// enrollment starts at the centre, with a payment. This public page only gives
// the centre's contact details, read from the centre's identity (plan BRC-r3).
export async function generateMetadata() {
  const identity = await getCentreIdentity();
  return {
    title: `Inscriptions au centre — ${identity.short_name}`,
    description: identity.available
      ? `Les inscriptions se font au centre ${identity.short_name}. Téléphone, WhatsApp, adresse et horaires.`
      : undefined,
  };
}

const linkClass = 'font-semibold text-primary underline hover:opacity-80';

export default async function PublicEnrollment() {
  const identity = await getCentreIdentity();
  const website = safeLink(identity.website);
  const phoneHref = telHref(identity.phone1);
  const whatsapp = whatsappHref(identity.whatsapp);
  const lines = addressLines(identity);
  return (
    <div className="min-h-screen py-10 px-4" style={{ backgroundColor: '#f0f4fa' }}>
      <div className="max-w-xl mx-auto">
        {website && (
          <div className="mb-4">
            <a href={website} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-800 transition-colors">
              <ArrowLeft size={14} /> Retour au site {identity.short_name}
            </a>
          </div>
        )}

        <div className="text-center mb-8">
          <CentreLogo identity={identity} className="h-14 mx-auto mb-4" textClassName="mb-4 text-lg text-primary" />
          <h1 className="text-2xl font-bold text-primary">Inscriptions au centre</h1>
          {identity.tagline && <p className="text-xs text-gray-400 mt-1 italic">&quot;{identity.tagline}&quot;</p>}
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-6 space-y-5 text-sm text-gray-700">
          <p>
            Les inscriptions en ligne sont fermées. L’inscription se fait au centre, avec notre équipe d’accueil&nbsp;:
            appelez-nous, écrivez-nous sur WhatsApp ou passez nous voir.
          </p>

          <ul className="space-y-4">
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
        </div>

        <p className="text-xs text-gray-500 text-center mt-4">
          <Link href="/privacy" className="underline hover:opacity-80">Politique de confidentialité</Link>
        </p>
      </div>
    </div>
  );
}
