'use client';

import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCatalogue } from '@/lib/useCatalogue';
import { DEFAULT_SCHOOL_YEAR, SCHOOL_YEAR_OPTIONS } from '@/lib/receiptPresentation';
import { useAuth } from '@/context/AuthContext';
import { isModuleOn } from '@/lib/modules.mjs';
import { AUDIENCES, audienceLabel, isUsed, moveChanges, programmeNameRefusal, usageNotice, usageState, usageText } from './listCards.mjs';
import { ErrorLine, OrderButtons, RenameField, UsageNotice, control, smallButton, useListsAdmin } from './ListCardParts';

const mad = value => `${Number(value).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} MAD`;

// « Catalogue » (director only, RWR-r5 §5.4; plan EDL-r2, PR 3). Owner decision (2026-11-26,
// replacing OD-16): a price is optional; while it is empty, staff type the amount by hand. Once
// filled here it pre-fills both payment screens (still editable). Each price change is a new row.
// Since PR 3 the card also edits the programmes and their levels (migration 149's commands): name,
// order, offered or retired, default, the public and the two rules while unused (D6), levels.
// The history line « Ancien solde » is not shown; the online lines keep only their price and
// « Proposé aux prospects »; the free line keeps its name, order, state and levels.
export default function CatalogueCard() {
  const catalogue = useCatalogue();
  // The catalogue is core; « Proposé aux prospects » is CRM only (plan MSW-r2).
  const crmOn = isModuleOn(useAuth().modules, 'crm');
  const admin = useListsAdmin();
  const [year, setYear] = useState(DEFAULT_SCHOOL_YEAR);
  const [drafts, setDrafts] = useState({});
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);

  if (catalogue.isPending || admin.lists.isPending) return <p className="text-sm text-muted-foreground">Chargement du catalogue…</p>;
  if (catalogue.isError || !catalogue.data || admin.lists.isError || !admin.lists.data) return <p role="alert" className="text-sm text-red-800">Catalogue indisponible. Rechargez la page.</p>;

  // Until get_centre_list_usage() has answered, nothing is shown as unused (no « Jamais utilisé »,
  // rules locked, no « Supprimer »): `usageReady` gates every action that needs « unused ».
  const usageStatus = usageState(admin.usage);
  const usageReady = usageStatus === 'ready';
  const usage = usageReady ? admin.usage.data : null;
  const all = (admin.lists.data.programmes || []).filter(p => p.system_line !== 'history');
  const offered = all.filter(p => p.active);
  const retired = all.filter(p => !p.active);
  // Only programmes that are not online lines can be ordered: migration 149 changes nothing of an
  // online line but « Proposé aux prospects ». (The staff pickers built by sessionTypes() list them
  // after the others; the CRM's marketing filter leaves them out.)
  const orderable = offered.filter(p => p.system_line !== 'online');
  const busy = admin.busy !== null;
  const priced = code => catalogue.data.programmes.find(p => p.code === code) || null;

  const save = (p, changes, success, key = `p:${p.code}`) => admin.run(key, [['catalogue_save_programme', { p_code: p.code, p_expected_version: p.version, p_changes: changes }]], success);
  const move = (index, direction) => {
    const changes = moveChanges(orderable, index, direction);
    admin.run(`p:${orderable[index].code}`, changes.map(([p, order]) => ['catalogue_save_programme', { p_code: p.code, p_expected_version: p.version, p_changes: { sort_order: order } }]),
      `${orderable[index].label} déplacé`);
  };

  const savePrice = (programme, current, amount) => {
    const text = String(amount ?? '').trim().replace(',', '.');
    if (text !== '' && !/^\d+(\.\d{1,2})?$/.test(text)) { admin.fail(programme.code, 'Saisissez un prix positif (deux décimales au plus).'); return; }
    admin.run(programme.code, [['catalogue_set_price', {
      p_programme: programme.code, p_school_year: year, p_amount: text === '' ? null : Number(text),
      p_label: null, p_expected_price_id: current?.id ?? null,
    }]], text === '' ? `Prix retiré : ${programme.label}` : `Prix enregistré : ${programme.label}`)
      .then(ok => { if (ok) setDrafts(d => { const next = { ...d }; delete next[programme.code]; return next; }); });
  };

  const toggleSelectable = programme => admin.run(`sel:${programme.code}`, [['catalogue_save_programme', {
    p_code: programme.code, p_expected_version: programme.version, p_changes: { crm_selectable: !programme.crm_selectable },
  }]], programme.crm_selectable ? `${programme.label} n’est plus proposé aux prospects` : `${programme.label} est proposé aux prospects`);

  return <div className="max-w-3xl space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6" data-testid="catalogue-card">
    <div className="flex items-center gap-3"><BookOpen size={18} style={{ color: 'var(--brand)' }} aria-hidden="true" /><h2 className="font-semibold">Catalogue des programmes</h2></div>
    <p className="text-sm text-muted-foreground">Le prix est facultatif. Sans prix, l’équipe saisit le montant à la main ; avec un prix, il est proposé dans « Encaisser » et « Inscrire et encaisser » (toujours modifiable). Les reçus déjà émis ne changent pas.</p>
    <p className="text-sm text-muted-foreground">« Modifier » ouvre le nom, l’ordre, les niveaux et l’état d’un programme. Un programme retiré n’est plus proposé pour un nouveau choix ; ce qui l’utilise déjà continue (groupes, apprenants, soldes). Seul un programme jamais utilisé se supprime.</p>
    <UsageNotice state={usageStatus} />
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Année scolaire
      <select aria-label="Année scolaire du catalogue" className={control} value={year} onChange={e => { setYear(e.target.value); setDrafts({}); admin.clearError(); }}>
        {SCHOOL_YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
    <div className="divide-y divide-slate-100">
      {offered.map(programme => {
        const prices = priced(programme.code);
        const current = prices?.prices?.find(p => p.school_year === year) || null;
        const draft = drafts[programme.code];
        const value = draft ?? (current?.amount != null ? String(current.amount) : '');
        const changed = draft !== undefined && draft.trim() !== (current?.amount != null ? String(current.amount) : '');
        const online = programme.system_line === 'online';
        const expanded = open === programme.code;
        return <div key={programme.code} className="py-3" data-testid={`catalogue-${programme.code}`}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-48 flex-1">
              <p className="font-medium">{programme.label}
                {programme.is_default && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Par défaut</span>}
                {programme.system_line && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Ligne du système</span>}
              </p>
              <p className="text-xs text-muted-foreground">{current?.amount != null ? `Prix ${year} : ${mad(current.amount)}` : `Sans prix pour ${year} : saisie à la main`}</p>
            </div>
            {programme.enrollable && <>
              <input aria-label={`Prix ${programme.label} ${year}`} inputMode="decimal" placeholder="Montant (MAD)" className={`${control} w-36`} value={value}
                onChange={e => setDrafts(d => ({ ...d, [programme.code]: e.target.value }))} disabled={busy} />
              <Button type="button" size="sm" disabled={!changed || busy} onClick={() => savePrice(programme, current, value)}>{admin.busy === programme.code ? 'Enregistrement…' : 'Enregistrer'}</Button>
              {current?.amount != null && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => savePrice(programme, current, '')}>Retirer le prix</Button>}
            </>}
            {crmOn && <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={programme.crm_selectable} disabled={busy} onChange={() => toggleSelectable(programme)} />
              Proposé aux prospects
            </label>}
            {!online && <button type="button" className={smallButton} aria-expanded={expanded} aria-controls={`programme-${programme.code}-panel`}
              onClick={() => { setOpen(expanded ? null : programme.code); admin.clearError(); }}>
              {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}Modifier<span className="sr-only"> {programme.label}</span>
            </button>}
            <ErrorLine message={admin.errorFor(programme.code) || admin.errorFor(`sel:${programme.code}`) || (!expanded && admin.errorFor(`p:${programme.code}`))} />
          </div>
          {online && <p className="mt-1 text-xs text-muted-foreground">Ligne du système (cours en ligne) : seuls le prix et « Proposé aux prospects » se modifient.</p>}
          {expanded && <ProgrammePanel programme={programme} admin={admin} usage={usage} usageStatus={usageStatus} busy={busy} save={save}
            index={orderable.indexOf(programme)} count={orderable.length} onMove={move} />}
        </div>;
      })}
    </div>
    {adding ? <AddProgramme admin={admin} crmOn={crmOn} busy={busy} onDone={() => setAdding(false)} />
      : <button type="button" className={smallButton} onClick={() => { setAdding(true); admin.clearError(); }}><Plus size={14} aria-hidden="true" />Ajouter un programme</button>}
    {retired.length > 0 && <details className="rounded-lg border border-border p-3" data-testid="catalogue-retired">
      <summary className="cursor-pointer text-sm font-medium">Retirés ({retired.length})</summary>
      <p className="mt-2 text-xs text-muted-foreground">Plus proposés pour un nouveau choix. Les groupes, apprenants et soldes qui les portent continuent.</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {retired.map(p => {
          const used = usageText(usage?.programmes?.[p.code]);
          return <li key={p.code} className="flex flex-wrap items-center gap-3 py-2" data-testid={`catalogue-retired-${p.code}`}>
            <span className="min-w-48 flex-1 text-sm">{p.label}{used && <span className="block text-xs text-muted-foreground">Toujours utilisé : {used}</span>}</span>
            <button type="button" className={smallButton} disabled={busy} onClick={() => save(p, { active: true }, `${p.label} est de nouveau proposé`)}>Rétablir<span className="sr-only"> {p.label}</span></button>
            {usageReady && !used && p.system_line == null && <button type="button" className={smallButton} disabled={busy}
              onClick={() => admin.run(`p:${p.code}`, [['catalogue_delete_programme', { p_code: p.code, p_expected_version: p.version }]], `${p.label} supprimé`)}>Supprimer<span className="sr-only"> {p.label}</span></button>}
            <ErrorLine message={admin.errorFor(`p:${p.code}`)} />
          </li>;
        })}
      </ul>
    </details>}
  </div>;
}

function ProgrammePanel({ programme: p, admin, usage, usageStatus, busy, save, index, count, onMove }) {
  const usageReady = usageStatus === 'ready';
  const used = usageText(usage?.programmes?.[p.code]);
  const free = p.system_line === 'free';
  const rulesLocked = !usageReady || Boolean(used);
  const [rules, setRules] = useState({ audience: p.audience, dates_required: p.dates_required, individual: p.individual });
  const rulesChanged = rules.audience !== p.audience || rules.dates_required !== p.dates_required || rules.individual !== p.individual;
  return <div id={`programme-${p.code}-panel`} className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-3" data-testid={`programme-panel-${p.code}`}>
    <p className="text-xs text-muted-foreground">{!usageReady ? usageNotice(usageStatus) : used ? `Utilisé : ${used}.` : 'Jamais utilisé.'}</p>
    <ProgrammeRename programme={p} busy={busy} save={save} admin={admin} />
    <div className="flex flex-wrap items-center gap-2 text-sm">Ordre <OrderButtons name={p.label} index={index} count={count} disabled={busy} onMove={onMove} /></div>
    {!free && <fieldset className="space-y-2" disabled={busy || rulesLocked}>
      <legend className="text-sm font-medium">Public et règles</legend>
      {used && <p className="text-xs text-muted-foreground">Ce programme est utilisé : son public et ses règles ne changent plus. Créez un autre programme pour d’autres règles.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">Public
          <select className={control} value={rules.audience} onChange={e => setRules(r => ({ ...r, audience: e.target.value }))}>
            {AUDIENCES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rules.dates_required} onChange={e => setRules(r => ({ ...r, dates_required: e.target.checked }))} />Dates obligatoires</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rules.individual} onChange={e => setRules(r => ({ ...r, individual: e.target.checked }))} />Cours individuel</label>
        {!rulesLocked && <button type="button" className={smallButton} disabled={!rulesChanged} onClick={() => save(p, rules, `Règles enregistrées : ${p.label}`)}>Enregistrer les règles</button>}
      </div>
    </fieldset>}
    {!free && !p.is_default && <button type="button" className={smallButton} disabled={busy || !p.enrollable}
      onClick={() => save(p, { is_default: true }, `${p.label} est le programme par défaut`)}>Choisir comme programme par défaut</button>}
    {p.is_default
      ? <p className="text-xs text-muted-foreground">Programme par défaut : il ne se retire pas. Choisissez d’abord un autre programme par défaut.</p>
      : <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={smallButton} disabled={busy} onClick={() => save(p, { active: false }, `${p.label} retiré`)}>Retirer ce programme</button>
        {usageReady && !used && !p.system_line && <button type="button" className={smallButton} disabled={busy}
          onClick={() => admin.run(`p:${p.code}`, [['catalogue_delete_programme', { p_code: p.code, p_expected_version: p.version }]], `${p.label} supprimé`)}>Supprimer ce programme</button>}
      </div>}
    <ErrorLine message={admin.errorFor(`p:${p.code}`)} />
    <LevelsEditor programme={p} admin={admin} usage={usage} usageReady={usageReady} busy={busy} />
  </div>;
}

function ProgrammeRename({ programme: p, busy, save, admin }) {
  const [refusal, setRefusal] = useState(null);
  return <div>
    <RenameField key={p.label} label="Nom" value={p.label} disabled={busy} testId={`programme-rename-${p.code}`}
      onSave={label => { const r = programmeNameRefusal(label); setRefusal(r); if (!r) save(p, { label }, `Nom enregistré : ${label}`); else admin.clearError(); }} />
    <ErrorLine message={refusal} />
  </div>;
}

function LevelsEditor({ programme: p, admin, usage, usageReady, busy }) {
  const [name, setName] = useState('');
  const levels = p.levels || [];
  const key = `l:${p.code}`;
  const sharedWith = level => (admin.lists.data.programmes || []).some(o => o.code !== p.code && (o.levels || []).some(l => l.level === level));
  const moveLevel = (index, direction) => {
    const changes = moveChanges(levels, index, direction);
    admin.run(key, changes.map(([l, order]) => ['catalogue_save_level', { p_programme: p.code, p_level: l.level, p_expected_version: l.version, p_changes: { sort_order: order } }]), `${levels[index].level} déplacé`);
  };
  const saveLevel = (l, changes, success) => admin.run(key, [['catalogue_save_level', { p_programme: p.code, p_level: l.level, p_expected_version: l.version, p_changes: changes }]], success);
  return <div className="space-y-2">
    <h3 className="text-sm font-medium">Niveaux</h3>
    <p className="text-xs text-muted-foreground">Le nom d’un niveau se corrige tant que rien ne l’utilise ; ensuite, retirez-le et ajoutez-en un nouveau.</p>
    <ul className="divide-y divide-slate-100 rounded-md border border-border bg-white" aria-label={`Niveaux de ${p.label}`}>
      {levels.map((l, i) => {
        const pairUsed = usageText(usage?.programme_levels?.[`${p.code} · ${l.level}`]);
        const nameLocked = !usageReady || isUsed(usage?.levels?.[l.level]) || sharedWith(l.level);
        return <li key={l.level} className="flex flex-wrap items-center gap-2 px-2 py-2" data-testid={`level-${p.code}-${l.level}`}>
          <span className={`min-w-32 flex-1 text-sm ${l.active ? '' : 'text-muted-foreground line-through'}`}>{l.level}{!l.active && <span className="sr-only"> (retiré)</span>}
            {pairUsed && <span className="block text-xs text-muted-foreground no-underline">Utilisé : {pairUsed}</span>}</span>
          <OrderButtons name={l.level} index={i} count={levels.length} disabled={busy} onMove={moveLevel} />
          {!nameLocked && <RenameField key={l.level} label="" value={l.level} maxLength={40} disabled={busy} testId={`level-rename-${p.code}-${l.level}`}
            onSave={next => saveLevel(l, { name: next }, `Niveau renommé : ${next}`)} />}
          {l.active
            ? <button type="button" className={smallButton} disabled={busy} onClick={() => saveLevel(l, { active: false }, `${l.level} retiré de ${p.label}`)}>Retirer<span className="sr-only"> {l.level}</span></button>
            : <button type="button" className={smallButton} disabled={busy} onClick={() => saveLevel(l, { active: true }, `${l.level} de nouveau proposé`)}>Rétablir<span className="sr-only"> {l.level}</span></button>}
          {usageReady && !pairUsed && <button type="button" className={smallButton} disabled={busy}
            onClick={() => admin.run(key, [['catalogue_remove_level', { p_programme: p.code, p_level: l.level, p_expected_version: l.version }]], `${l.level} supprimé de ${p.label}`)}>Supprimer<span className="sr-only"> {l.level}</span></button>}
        </li>;
      })}
      {levels.length === 0 && <li className="px-2 py-2 text-sm text-muted-foreground">Aucun niveau.</li>}
    </ul>
    <form className="flex flex-wrap items-center gap-2" onSubmit={async e => {
      e.preventDefault();
      if (!name.trim()) return;
      if (await admin.run(key, [['catalogue_add_level', { p_programme: p.code, p_expected_version: p.version, p_level: name.trim() }]], `Niveau ajouté : ${name.trim()}`)) setName('');
    }}>
      <label className="flex items-center gap-2 text-sm">Nouveau niveau
        <input className={`${control} w-48`} aria-label={`Nouveau niveau de ${p.label}`} value={name} maxLength={40} disabled={busy} onChange={e => setName(e.target.value)} />
      </label>
      <button type="submit" className={smallButton} disabled={busy || !name.trim()}><Plus size={14} aria-hidden="true" />Ajouter le niveau</button>
    </form>
    <ErrorLine message={admin.errorFor(key)} />
  </div>;
}

function AddProgramme({ admin, crmOn, busy, onDone }) {
  const [form, setForm] = useState({ label: '', audience: '', dates_required: false, individual: false, crm_selectable: true, enrollable: true });
  const [refusal, setRefusal] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function submit(e) {
    e.preventDefault();
    const label = form.label.trim();
    const r = programmeNameRefusal(label) || (!form.audience ? 'Choisissez le public du programme.' : null);
    setRefusal(r);
    if (r) return;
    const data = { label, audience: form.audience, dates_required: form.dates_required, individual: form.individual, enrollable: form.enrollable };
    if (crmOn) data.crm_selectable = form.crm_selectable;
    if (await admin.run('add-programme', [['catalogue_add_programme', { p_data: data }]], `Programme ajouté : ${label}`)) onDone();
  }
  return <form onSubmit={submit} className="space-y-3 rounded-lg border border-border p-3" data-testid="add-programme">
    <h3 className="text-sm font-medium">Nouveau programme</h3>
    <p className="text-xs text-muted-foreground">Le premier nom devient le code enregistré du programme : il ne change plus, même si le nom affiché change ensuite.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">Nom
        <input className={`${control} w-56 max-w-full`} value={form.label} maxLength={40} required disabled={busy} onChange={e => set('label', e.target.value)} />
      </label>
      <label className="flex items-center gap-2 text-sm">Public
        <select className={control} value={form.audience} disabled={busy} onChange={e => set('audience', e.target.value)}>
          <option value="">— Choisir —</option>
          {AUDIENCES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.dates_required} disabled={busy} onChange={e => set('dates_required', e.target.checked)} />Dates obligatoires</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.individual} disabled={busy} onChange={e => set('individual', e.target.checked)} />Cours individuel</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.enrollable} disabled={busy} onChange={e => set('enrollable', e.target.checked)} />Ouvert aux inscriptions</label>
      {crmOn && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.crm_selectable} disabled={busy} onChange={e => set('crm_selectable', e.target.checked)} />Proposé aux prospects</label>}
    </div>
    <ErrorLine message={refusal || admin.errorFor('add-programme')} />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm" disabled={busy}>{admin.busy === 'add-programme' ? 'Ajout…' : 'Ajouter le programme'}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDone}>Annuler</Button>
    </div>
    <p className="text-xs text-muted-foreground">Public : {audienceLabel(form.audience)}. Ensuite, ouvrez « Modifier » pour ajouter ses niveaux.</p>
  </form>;
}
