'use client';

import { useEffect, useRef, useState } from 'react';
import { useGuide } from './GuideCentre';
import { partLabel, sharedLabel } from './guideFacts.mjs';

// Entries mirror the section ids in GuideContent.jsx; scripts/test-helpdesk-content.mjs keeps them in sync.
// An entry with `module` is shown only while that module is on; `label` functions follow the centre (tocFor).
export const TOC = [
  { group: 'Pour démarrer' },
  { id: 'prise-en-main', label: 'Prise en main' },
  { id: 'journee', label: 'Une journée type' },
  { group: 'Partie 1 · Prospects (CRM)', module: 'crm' },
  { id: 'c1', label: 'C1 · Un nouveau prospect', sub: true, module: 'crm' },
  { id: 'c2', label: 'C2 · J’appelle un prospect', sub: true, module: 'crm' },
  { id: 'c3', label: 'C3 · On a parlé : noter un échange', sub: true, module: 'crm' },
  { id: 'c4', label: 'C4 · Rendez-vous et test de niveau', sub: true, module: 'crm' },
  { id: 'c5', label: 'C5 · Changer la prochaine action', sub: true, module: 'crm' },
  { id: 'c6', label: 'C6 · Inscrire un prospect', sub: true, module: 'crm' },
  { id: 'c7', label: 'C7 · Clôturer ou rouvrir', sub: true, module: 'crm' },
  { id: 'c8', label: 'C8 · Une famille, du test à l’inscription', sub: true, module: 'crm' },
  { group: partLabel },
  { id: 'q1', label: 'Q1 · Retrouver un apprenant', sub: true },
  { id: 'q2', label: 'Q2 · Créer ou compléter un dossier', sub: true },
  { id: 'q3', label: 'Q3 · Un visiteur au guichet', sub: true },
  { id: 'q4', label: 'Q4 · Acompte ou solde', sub: true },
  { id: 'q5', label: 'Q5 · Suivre les impayés', sub: true },
  { id: 'q6', label: 'Q6 · Reçus : retrouver, imprimer', sub: true },
  { id: 'q7', label: 'Q7 · Inscrire depuis la fiche', sub: true },
  { id: 'q8', label: 'Q8 · Créer ou modifier un groupe', sub: true },
  { id: 'q9', label: 'Q9 · Affecter un groupe', sub: true },
  { id: 'q10', label: 'Q10 · Changer de groupe, retirer', sub: true },
  { id: 'q11', label: 'Q11 · Prendre les présences', sub: true },
  { id: 'q12', label: 'Q12 · Enseignants', sub: true },
  { id: 'q13', label: f => (f.on.assessments ? 'Q13 · Emploi du temps et notes' : 'Q13 · Emploi du temps'), sub: true },
  { id: 'q14', label: 'Q14 · Rentrée et fin de mois', sub: true },
  { group: sharedLabel },
  { id: 'err', label: 'J’ai fait une erreur', sub: true },
  { group: 'Référence' },
  { id: 'ecrans', label: 'Écran par écran' },
  { id: 'comprendre', label: 'Comprendre les statuts' },
  { id: 'coince', label: 'Quand ça coince' },
  { id: 'direction', label: 'Réservé à la direction' },
  { id: 'memo', label: 'Aide-mémoire' },
];

/** The contents list for the centre: entries of switched-off modules left out, labels resolved. */
export function tocFor(facts) {
  const text = value => (typeof value === 'function' ? value(facts) : value);
  return TOC.filter(item => !item.module || facts.on[item.module])
    .map(item => ({ ...item, ...(item.group ? { group: text(item.group) } : { label: text(item.label) }) }));
}

function List({ items, active, onPick }) {
  return (
    <ol>
      {items.map((item, i) => item.group
        ? <li key={`g${i}`} className="grp">{item.group}</li>
        : (
          <li key={item.id} className={item.sub ? 'sub' : undefined}>
            <a href={`#${item.id}`} className={active === item.id ? 'on' : undefined}
              aria-current={active === item.id ? 'location' : undefined} onClick={onPick}>{item.label}</a>
          </li>
        ))}
    </ol>
  );
}

export default function HelpdeskNav() {
  const [active, setActive] = useState(null);
  const mobile = useRef(null);
  const facts = useGuide();
  const items = tocFor(facts);

  useEffect(() => {
    const root = document.querySelector('.hd-scroll');
    const targets = items.filter(t => t.id).map(t => document.getElementById(t.id)).filter(Boolean);
    if (!root || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver((entries) => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActive(hit.target.id);
    }, { root, rootMargin: '-10% 0px -75% 0px', threshold: 0 });
    targets.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [facts]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeMobile = () => { if (mobile.current) mobile.current.open = false; };

  return (
    <nav className="toc" aria-label="Sommaire du guide">
      <details className="toc-m" ref={mobile}>
        <summary>Sommaire</summary>
        <List items={items} active={active} onPick={closeMobile} />
      </details>
      <div className="toc-d">
        <div className="toc-title">Guide Accueil</div>
        <List items={items} active={active} />
      </div>
    </nav>
  );
}
