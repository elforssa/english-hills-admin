'use client';

import { useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { moveChanges, usageState, usageText } from './listCards.mjs';
import { ErrorLine, OrderButtons, RenameField, UsageNotice, control, smallButton, useListsAdmin } from './ListCardParts';

// « Termes » (director only; plan EDL-r2, PR 3, D9 = A): replaces the « Terme actuel » tab. One
// term is « en cours »: the notes, portfolio and certificate forms open on it. A term's name is
// corrected while nothing uses it (D3); later it is retired and a new one added. The school year
// is not a list (D7).
export default function TermsCard() {
  const admin = useListsAdmin();
  const [name, setName] = useState('');
  if (admin.lists.isPending) return <p className="text-sm text-muted-foreground">Chargement des termes…</p>;
  if (admin.lists.isError || !admin.lists.data) return <p role="alert" className="text-sm text-red-800">Termes indisponibles. Rechargez la page.</p>;
  const terms = admin.lists.data.terms || [];
  const offered = terms.filter(t => t.active);
  const retired = terms.filter(t => !t.active);
  // Until get_centre_list_usage() has answered, no term is shown as unused: no rename (allowed only
  // while unused) and no « Supprimer ».
  const usageStatus = usageState(admin.usage);
  const usageReady = usageStatus === 'ready';
  const usage = usageReady ? admin.usage.data.terms || {} : {};
  const busy = admin.busy !== null;
  const save = (t, changes, success) => admin.run(`t:${t.name}`, [['catalogue_save_term', { p_name: t.name, p_expected_version: t.version, p_changes: changes }]], success);
  const remove = t => admin.run(`t:${t.name}`, [['catalogue_delete_term', { p_name: t.name, p_expected_version: t.version }]], `${t.name} supprimé`);
  const move = (index, direction) => admin.run(`t:${offered[index].name}`,
    moveChanges(offered, index, direction).map(([t, order]) => ['catalogue_save_term', { p_name: t.name, p_expected_version: t.version, p_changes: { sort_order: order } }]), `${offered[index].name} déplacé`);

  return <div className="max-w-3xl space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" data-testid="terms-card">
    <div className="flex items-center gap-3"><CalendarDays size={18} style={{ color: 'var(--brand)' }} aria-hidden="true" /><h2 className="font-semibold">Termes</h2></div>
    <p className="text-sm text-muted-foreground">Le terme « en cours » est celui que proposent les formulaires de notes, de portfolios et de certificats. Le nom d’un terme se corrige tant que rien ne l’utilise ; ensuite, retirez-le et ajoutez-en un nouveau.</p>
    <UsageNotice state={usageStatus} />
    <ul className="divide-y divide-slate-100">
      {offered.map((t, i) => {
        const used = usageText(usage[t.name]);
        return <li key={t.name} className="flex flex-wrap items-center gap-3 py-3" data-testid={`term-${t.name}`}>
          <span className="min-w-40 flex-1"><span className="font-medium">{t.name}</span>
            {t.is_current && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">En cours</span>}
            {used && <span className="block text-xs text-muted-foreground">Utilisé : {used}</span>}</span>
          <OrderButtons name={t.name} index={i} count={offered.length} disabled={busy} onMove={move} />
          {usageReady && !used && <RenameField key={t.name} label="" value={t.name} maxLength={40} disabled={busy} onSave={next => save(t, { name: next }, `Terme renommé : ${next}`)} />}
          {!t.is_current && <button type="button" className={smallButton} disabled={busy} onClick={() => save(t, { is_current: true }, `${t.name} est le terme en cours`)}>Mettre en cours<span className="sr-only"> {t.name}</span></button>}
          {!t.is_current && <button type="button" className={smallButton} disabled={busy} onClick={() => save(t, { active: false }, `${t.name} retiré`)}>Retirer<span className="sr-only"> {t.name}</span></button>}
          {!t.is_current && usageReady && !used && <button type="button" className={smallButton} disabled={busy} onClick={() => remove(t)}>Supprimer<span className="sr-only"> {t.name}</span></button>}
          <ErrorLine message={admin.errorFor(`t:${t.name}`)} />
        </li>;
      })}
    </ul>
    <form className="flex flex-wrap items-center gap-2" onSubmit={async e => {
      e.preventDefault();
      if (!name.trim()) return;
      if (await admin.run('add-term', [['catalogue_add_term', { p_data: { name: name.trim() } }]], `Terme ajouté : ${name.trim()}`)) setName('');
    }}>
      <label className="flex items-center gap-2 text-sm">Nouveau terme
        <input className={`${control} w-48`} value={name} maxLength={40} disabled={busy} onChange={e => setName(e.target.value)} />
      </label>
      <button type="submit" className={smallButton} disabled={busy || !name.trim()}><Plus size={14} aria-hidden="true" />Ajouter le terme</button>
      <ErrorLine message={admin.errorFor('add-term')} />
    </form>
    {retired.length > 0 && <details className="rounded-lg border border-border p-3" data-testid="terms-retired">
      <summary className="cursor-pointer text-sm font-medium">Retirés ({retired.length})</summary>
      <ul className="mt-2 divide-y divide-slate-100">
        {retired.map(t => {
          const used = usageText(usage[t.name]);
          return <li key={t.name} className="flex flex-wrap items-center gap-3 py-2">
            <span className="min-w-40 flex-1 text-sm">{t.name}{used && <span className="block text-xs text-muted-foreground">Toujours utilisé : {used}</span>}</span>
            <button type="button" className={smallButton} disabled={busy} onClick={() => save(t, { active: true }, `${t.name} de nouveau proposé`)}>Rétablir<span className="sr-only"> {t.name}</span></button>
            {usageReady && !used && <button type="button" className={smallButton} disabled={busy} onClick={() => remove(t)}>Supprimer<span className="sr-only"> {t.name}</span></button>}
            <ErrorLine message={admin.errorFor(`t:${t.name}`)} />
          </li>;
        })}
      </ul>
    </details>}
  </div>;
}
