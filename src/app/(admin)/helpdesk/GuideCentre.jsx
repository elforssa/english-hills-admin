'use client';
// The help guide's centre facts (guideFacts.mjs) for the guide and its contents list. The guide
// reads only settings the signed-in session already holds: the module switches (AuthContext),
// the centre's lists (CentreListsProvider) and the receipt settings (get_receipt_settings, the
// query the receipts pages share). It writes nothing.
import { createContext, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';
import { getBrowserClient } from '@/lib/supabase';
import { receiptSettingsQuery, settingsStatus } from '@/lib/receiptSettings.mjs';
import {
  LOADING_FACTS, datesRuleParts, guideFacts, homePage, individualBracket, individualGroupName, noIndividual,
  numberWord, partLabel, receiptNumberText, sharedLabel, shortProgrammesBracket,
} from './guideFacts.mjs';

export const GuideFactsContext = createContext(LOADING_FACTS);

export default function GuideCentre({ children }) {
  const { modules } = useAuth();
  const lists = useCentreLists();
  const query = useQuery(receiptSettingsQuery(getBrowserClient()));
  const status = settingsStatus(query);
  const prefix = status === 'loaded' ? query.data.number_prefix : null;
  const facts = useMemo(() => guideFacts({ modules, lists, receipt: { status, prefix } }), [modules, lists, status, prefix]);
  return <GuideFactsContext.Provider value={facts}>{children}</GuideFactsContext.Provider>;
}

export const useGuide = () => useContext(GuideFactsContext);

/** Children only while the module is on. */
export function On({ m, children }) {
  return useGuide().on[m] ? children : null;
}
/** Children only while the module is off. */
export function Off({ m, children }) {
  return useGuide().on[m] ? null : children;
}
/** Children while at least one of the modules is on. */
export function AnyOn({ ms, children }) {
  const { on } = useGuide();
  return ms.some(m => on[m]) ? children : null;
}
/** Children unless the lists say the centre has no individual programme. */
export function IfIndividual({ children }) {
  return noIndividual(useGuide()) ? null : children;
}

export const PartLabel = () => partLabel(useGuide());
export const SharedLabel = () => sharedLabel(useGuide());
export const HomePage = () => homePage(useGuide());
export function DatesRule() {
  const [bold, rest] = datesRuleParts(useGuide());
  return <><b>{bold}</b>{rest}</>;
}
export const ShortProgrammes = () => shortProgrammesBracket(useGuide());
export const IndividualBracket = () => individualBracket(useGuide());
export const IndividualGroupName = () => individualGroupName(useGuide());
export const ReceiptNumber = () => receiptNumberText(useGuide());

/** « Les six réflexes »: the count follows the rules shown. */
export function RulesCount({ crm, always }) {
  const n = always + (useGuide().on.crm ? crm : 0);
  return numberWord(n);
}

/** Q8: « par exemple « Child 2 · Samedi après-midi » » with a level of the default programme. */
export function GroupNameExample() {
  const level = useGuide().groupNameLevel;
  return level ? <>, par exemple «&nbsp;{level} · Samedi après-midi&nbsp;»</> : null;
}

/** Q10: « (par exemple de Child 3 à Child 5) » with two levels of the default programme. */
export function LevelChangeExample() {
  const pair = useGuide().levelChange;
  const nb = name => name.replace(/ /g, '\u00a0');
  return pair ? <> (par exemple de {nb(pair[0])} à {nb(pair[1])})</> : null;
}

/** Écran par écran: « (pas de catégorie Adultes dans un programme pour enfants) ». */
export function AgeRule() {
  const band = useGuide().ageRule;
  return band ? <> (pas de catégorie «&nbsp;{band}&nbsp;» dans un programme pour enfants)</> : null;
}

/** Glossary rows for the programme codes shown on screen and the centre's level names. */
export function GlossaryProgrammes() {
  const { glossary, levelNames } = useGuide();
  return (
    <>
      {glossary.length > 0 && (
        <tr>
          <td>{glossary.map(p => p.code).join(', ')}</td>
          <td>{glossary.map(p => p.label).join(', ')}</td>
        </tr>
      )}
      {levelNames.length > 0 && (
        <tr>
          <td>{levelNames.join(', ')}</td>
          <td>Noms des niveaux&nbsp;: ils restent tels quels</td>
        </tr>
      )}
    </>
  );
}

/** Said once, under the title, when the lists or the receipt settings cannot be read. */
export function GuideNotice() {
  const { listsStatus, receiptStatus } = useGuide();
  if (listsStatus !== 'unavailable' && receiptStatus !== 'unavailable') return null;
  return (
    <div className="callout warn" role="status" data-guide-notice="unavailable" style={{ marginTop: '18px' }}>
      <strong>Réglages du centre indisponibles</strong><p>Le guide affiche les règles sans les noms des programmes ni le préfixe des reçus. Rechargez la page pour les voir.</p>
    </div>
  );
}
