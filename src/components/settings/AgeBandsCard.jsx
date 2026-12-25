'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moveChanges, readAges, usageNotice, usageState, usageText } from './listCards.mjs';
import { ErrorLine, OrderButtons, RenameField, UsageNotice, control, smallButton, useListsAdmin } from './ListCardParts';

const ages = b => (b.max_age >= 120 ? `${b.min_age} ans et plus` : `${b.min_age}–${b.max_age} ans`);

// « Tranches d'âge » (director only; plan EDL-r2, PR 3). A band's name changes at any time; its
// stored code never does (D3). Its ages and « enfant » are fixed once a learner carries it. An
// « enfant » band has no learner account of its own (the parent is invited), appears on the
// dismissal screen and sends notices to the parent.
export default function AgeBandsCard() {
  const admin = useListsAdmin();
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  if (admin.lists.isPending) return <p className="text-sm text-muted-foreground">Chargement des tranches d’âge…</p>;
  if (admin.lists.isError || !admin.lists.data) return <p role="alert" className="text-sm text-red-800">Tranches d’âge indisponibles. Rechargez la page.</p>;
  const bands = admin.lists.data.age_bands || [];
  const offered = bands.filter(b => b.active);
  const retired = bands.filter(b => !b.active);
  // Until get_centre_list_usage() has answered, no band is shown as unused: ages and « Enfant » stay
  // locked and « Supprimer » is not offered.
  const usageStatus = usageState(admin.usage);
  const usageReady = usageStatus === 'ready';
  const usage = usageReady ? admin.usage.data.age_bands || {} : {};
  const busy = admin.busy !== null;
  const save = (b, changes, success) => admin.run(`b:${b.code}`, [['catalogue_save_age_band', { p_code: b.code, p_expected_version: b.version, p_changes: changes }]], success);
  const remove = b => admin.run(`b:${b.code}`, [['catalogue_delete_age_band', { p_code: b.code, p_expected_version: b.version }]], `${b.label} supprimée`);
  const move = (index, direction) => admin.run(`b:${offered[index].code}`,
    moveChanges(offered, index, direction).map(([b, order]) => ['catalogue_save_age_band', { p_code: b.code, p_expected_version: b.version, p_changes: { sort_order: order } }]), `${offered[index].label} déplacée`);

  return <div className="max-w-3xl space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" data-testid="age-bands-card">
    <div className="flex items-center gap-3"><Users size={18} style={{ color: 'var(--brand)' }} aria-hidden="true" /><h2 className="font-semibold">Tranches d’âge</h2></div>
    <p className="text-sm text-muted-foreground">Le nom affiché se change à tout moment. Les âges et « Enfant » ne changent plus dès qu’un apprenant porte la tranche. Un enfant n’a pas de compte apprenant : le parent est invité.</p>
    <UsageNotice state={usageStatus} />
    <ul className="divide-y divide-slate-100">
      {offered.map((b, i) => {
        const used = usageText(usage[b.code]);
        const expanded = open === b.code;
        return <li key={b.code} className="py-3" data-testid={`age-band-${b.code}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-48 flex-1"><span className="font-medium">{b.label}</span>
              {b.is_child && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Enfant</span>}
              <span className="block text-xs text-muted-foreground">{ages(b)}{used ? ` · Utilisée : ${used}` : ''}</span></span>
            <OrderButtons name={b.label} index={i} count={offered.length} disabled={busy} onMove={move} />
            <button type="button" className={smallButton} aria-expanded={expanded} onClick={() => { setOpen(expanded ? null : b.code); admin.clearError(); }}>
              {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}Modifier<span className="sr-only"> {b.label}</span>
            </button>
          </div>
          {expanded && <BandPanel band={b} used={used} usageStatus={usageStatus} busy={busy} save={save} remove={remove}
            onRefuse={message => admin.fail(`b:${b.code}`, message)} />}
          <ErrorLine message={admin.errorFor(`b:${b.code}`)} />
        </li>;
      })}
    </ul>
    {adding ? <AddBand admin={admin} busy={busy} onDone={() => setAdding(false)} />
      : <button type="button" className={smallButton} onClick={() => { setAdding(true); admin.clearError(); }}><Plus size={14} aria-hidden="true" />Ajouter une tranche d’âge</button>}
    {retired.length > 0 && <details className="rounded-lg border border-border p-3" data-testid="age-bands-retired">
      <summary className="cursor-pointer text-sm font-medium">Retirées ({retired.length})</summary>
      <ul className="mt-2 divide-y divide-slate-100">
        {retired.map(b => {
          const used = usageText(usage[b.code]);
          return <li key={b.code} className="flex flex-wrap items-center gap-3 py-2">
            <span className="min-w-48 flex-1 text-sm">{b.label}{used && <span className="block text-xs text-muted-foreground">Toujours utilisée : {used}</span>}</span>
            <button type="button" className={smallButton} disabled={busy} onClick={() => save(b, { active: true }, `${b.label} de nouveau proposée`)}>Rétablir<span className="sr-only"> {b.label}</span></button>
            {usageReady && !used && <button type="button" className={smallButton} disabled={busy} onClick={() => remove(b)}>Supprimer<span className="sr-only"> {b.label}</span></button>}
            <ErrorLine message={admin.errorFor(`b:${b.code}`)} />
          </li>;
        })}
      </ul>
    </details>}
  </div>;
}

function BandPanel({ band: b, used, usageStatus, busy, save, remove, onRefuse }) {
  const locked = usageStatus !== 'ready' || Boolean(used);
  const [rules, setRules] = useState({ min_age: String(b.min_age), max_age: String(b.max_age), is_child: b.is_child });
  const changed = rules.min_age !== String(b.min_age) || rules.max_age !== String(b.max_age) || rules.is_child !== b.is_child;
  return <div className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-3" data-testid={`age-band-panel-${b.code}`}>
    <RenameField key={b.label} label="Nom" value={b.label} disabled={busy} onSave={label => save(b, { label }, `Nom enregistré : ${label}`)} />
    <fieldset className="space-y-2" disabled={busy || locked}>
      <legend className="text-sm font-medium">Âges</legend>
      {usageStatus !== 'ready' && <p className="text-xs text-muted-foreground">{usageNotice(usageStatus)}</p>}
      {used && <p className="text-xs text-muted-foreground">Cette tranche est utilisée : ses âges et « Enfant » ne changent plus. Créez-en une autre.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">De <input type="number" min="0" max="120" className={`${control} w-20`} value={rules.min_age} onChange={e => setRules(r => ({ ...r, min_age: e.target.value }))} /> ans</label>
        <label className="flex items-center gap-2 text-sm">à <input type="number" min="0" max="120" className={`${control} w-20`} value={rules.max_age} onChange={e => setRules(r => ({ ...r, max_age: e.target.value }))} /> ans</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rules.is_child} onChange={e => setRules(r => ({ ...r, is_child: e.target.checked }))} />Enfant</label>
        {!locked && <button type="button" className={smallButton} disabled={!changed}
          onClick={() => {
            const read = readAges(rules.min_age, rules.max_age);
            if (read.refusal) { onRefuse(read.refusal); return; }
            save(b, { min_age: read.min_age, max_age: read.max_age, is_child: rules.is_child }, `Âges enregistrés : ${b.label}`);
          }}>Enregistrer les âges</button>}
      </div>
    </fieldset>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={smallButton} disabled={busy} onClick={() => save(b, { active: false }, `${b.label} retirée`)}>Retirer cette tranche</button>
      {!locked && <button type="button" className={smallButton} disabled={busy} onClick={() => remove(b)}>Supprimer cette tranche</button>}
    </div>
  </div>;
}

function AddBand({ admin, busy, onDone }) {
  const [form, setForm] = useState({ label: '', min_age: '', max_age: '', is_child: false });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function submit(e) {
    e.preventDefault();
    const read = readAges(form.min_age, form.max_age);
    if (read.refusal) { admin.fail('add-band', read.refusal); return; }
    const data = { label: form.label.trim(), min_age: read.min_age, max_age: read.max_age, is_child: form.is_child };
    if (await admin.run('add-band', [['catalogue_add_age_band', { p_data: data }]], `Tranche d’âge ajoutée : ${data.label}`)) onDone();
  }
  return <form onSubmit={submit} className="space-y-3 rounded-lg border border-border p-3" data-testid="add-age-band">
    <h3 className="text-sm font-medium">Nouvelle tranche d’âge</h3>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">Nom <input className={`${control} w-56 max-w-full`} value={form.label} maxLength={40} required disabled={busy} onChange={e => set('label', e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm">De <input type="number" min="0" max="120" className={`${control} w-20`} value={form.min_age} disabled={busy} onChange={e => set('min_age', e.target.value)} /> ans</label>
      <label className="flex items-center gap-2 text-sm">à <input type="number" min="0" max="120" className={`${control} w-20`} value={form.max_age} disabled={busy} onChange={e => set('max_age', e.target.value)} /> ans</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_child} disabled={busy} onChange={e => set('is_child', e.target.checked)} />Enfant</label>
    </div>
    <ErrorLine message={admin.errorFor('add-band')} />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm" disabled={busy}>Ajouter la tranche</Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDone}>Annuler</Button>
    </div>
  </form>;
}
