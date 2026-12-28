import './helpdesk.css';
import GuideCentre from './GuideCentre';
import GuideContent from './GuideContent';
import HelpdeskNav from './HelpdeskNav';
import ImageZoom from './ImageZoom';

export const metadata = {
  // Prebuilt, the same for every centre (plan BRC-r4): the provider adds the short name.
  title: 'Guide Accueil',
  description: 'Guide d’utilisation de l’espace Accueil : prospects (CRM), apprenants, paiements, groupes, présences et enseignants.',
};

// Static, read-only help for staff. Access is decided by roleAccess.mjs (canViewHelp) in the middleware,
// ProtectedRoute and the sidebar. The page writes nothing; what depends on the centre (module switches,
// lists, receipt prefix) comes from GuideCentre, which reads only the settings the session holds.
export default function HelpdeskPage() {
  return (
    <div className="hd-scroll">
      <div className="hd">
        <div className="shell" lang="fr">
          <GuideCentre>
            <HelpdeskNav />
            <ImageZoom>
              <article>
                <GuideContent />
              </article>
            </ImageZoom>
          </GuideCentre>
        </div>
      </div>
    </div>
  );
}
