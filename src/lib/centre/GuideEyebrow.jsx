'use client';
// The help guide's heading line (« <short name> · Espace Accueil »), from the provider with its
// three states (plan BRC-r4; moved from PR 2 to PR 1 so that acceptance 6 holds, coordinator
// decision 2026-12-11). While loading, the line keeps its place, empty.
import { useCentre } from './CentreProvider';

export default function GuideEyebrow() {
  const identity = useCentre();
  return (
    <p className="eyebrow" data-centre-state={identity.status}>
      {identity.short_name ? `${identity.short_name} · Espace Accueil` : ' '}
    </p>
  );
}
