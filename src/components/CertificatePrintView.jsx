'use client';
// A certificate as printed (plan BRC-r4 PR 2, group C): the centre's name, logo, address and
// e-mail come from the identity; the colours stay (D3). Nothing is printed from an identity
// that is not loaded (invariant 11): the document waits, or refuses with a French message.
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import CentreLogo from '@/lib/centre/CentreLogo';
import { identityRefusal, printedIdentity } from '@/lib/centre/documents.mjs';

export function CertificateDocument({ cert, identity }) {
  const centre = printedIdentity(identity);
  if (!centre) return null;
  return (
    <div className="border-8 rounded-2xl p-12 text-center max-w-2xl mx-auto" style={{ borderColor: 'var(--brand)' }}>
      <div className="mb-4 flex justify-center"><CentreLogo identity={identity} className="h-16" /></div>
      <p className="text-xs tracking-widest uppercase text-muted-foreground mb-6" style={{ color: '#B91C2E' }}>{centre.name}</p>
      <p className="text-sm uppercase tracking-widest text-muted-foreground mb-2">Certificat de réussite</p>
      <h1 className="text-3xl font-bold mb-6" style={{ color: 'var(--brand)' }}>Certificate of Achievement</h1>
      <p className="text-muted-foreground mb-2">This is to certify that</p>
      <p className="text-2xl font-bold mb-4">{cert.student_name}</p>
      <p className="text-muted-foreground mb-2">has successfully completed</p>
      <p className="text-xl font-bold mb-1" style={{ color: 'var(--brand)' }}>Level {cert.niveau_complete}</p>
      <p className="text-muted-foreground mb-8">{cert.terme} {cert.annee}</p>
      <div className="border-t border-border pt-6 mt-6">
        <p className="text-sm font-semibold">{cert.directeur}</p>
        <p className="text-xs text-muted-foreground">{centre.direction}</p>
        <p className="text-xs text-muted-foreground mt-1">{centre.address}</p>
        <p className="text-xs text-muted-foreground">{centre.email}</p>
        <p className="text-xs text-muted-foreground mt-4">Émis le {cert.date_emission}</p>
      </div>
    </div>
  );
}

export default function CertificatePrintView({ cert, identity }) {
  const refusal = identityRefusal(identity);
  const handlePrint = () => {
    const now = identityRefusal(identity);
    if (now) { toast.error(now); return; }
    window.print();
  };
  return (
    <div>
      <style>{`@media print { .no-print { display: none !important; } body { margin: 0; } }`}</style>
      <div className="no-print flex gap-2 mb-4">
        <button onClick={handlePrint} disabled={Boolean(refusal)} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-md bg-primary disabled:opacity-50">
          <Printer size={14} /> Imprimer
        </button>
      </div>
      {refusal
        ? <p role="status" data-centre-document="refused" className="text-sm text-muted-foreground">{refusal}</p>
        : <CertificateDocument cert={cert} identity={identity} />}
    </div>
  );
}
