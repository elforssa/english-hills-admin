import Link from 'next/link';
import { InscriptionContacts, PublicBackToSite, PublicLogo, PublicTagline } from '@/lib/centre/PublicIdentity';

// Online pre-registration is closed (plan Enrollment at payment, D4): an
// enrollment starts at the centre, with a payment. This public page only gives
// the centre's contact details, from the centre's identity (plan BRC-r3); the page is
// prebuilt and its identity lines are client components of src/lib/centre (plan BRC-r4).
export const metadata = {
  // Prebuilt, the same for every centre (plan BRC-r4): the provider adds the short name.
  title: 'Inscriptions au centre',
  description: 'Les inscriptions se font au centre. Téléphone, WhatsApp, adresse et horaires.',
};

export default function PublicEnrollment() {
  return (
    <div className="min-h-screen py-10 px-4" style={{ backgroundColor: '#f0f4fa' }}>
      <div className="max-w-xl mx-auto">
        <PublicBackToSite />

        <div className="text-center mb-8">
          <PublicLogo />
          <h1 className="text-2xl font-bold text-primary">Inscriptions au centre</h1>
          <PublicTagline className="text-xs text-gray-400 mt-1 italic" />
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-6 space-y-5 text-sm text-gray-700">
          <p>
            Les inscriptions en ligne sont fermées. L’inscription se fait au centre, avec notre équipe d’accueil&nbsp;:
            appelez-nous, écrivez-nous sur WhatsApp ou passez nous voir.
          </p>

          <InscriptionContacts />
        </div>

        <p className="text-xs text-gray-500 text-center mt-4">
          <Link href="/privacy" className="underline hover:opacity-80">Politique de confidentialité</Link>
        </p>
      </div>
    </div>
  );
}
