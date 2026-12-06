'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Blocks } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { getBrowserClient } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { MODULES } from '@/lib/modules.mjs';
import { isRecordConflict, recordConflictMessage } from '@/lib/conflictErrors.mjs';

// « Modules » (director only; plan MSW-r2, ADR-020, D6 = A). One line per optional module.
// Saves through set_module_switch (version check, journal entry). A module the supplier did
// not make available is greyed « Non inclus dans votre offre ». Turning a module off asks
// for confirmation; for teacher or family accounts it shows how many accounts exist (a
// count, no names). Nothing is deleted: data comes back when the module is turned on.
const ROLE_COUNTS = { teacher_portal: ['teacher'], family_portal: ['parent', 'student'] };

export default function ModulesCard() {
  const { reload } = useAuth();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState(null);
  const lock = useRef(false);

  const load = useCallback(async () => {
    const { data, error: readError } = await getBrowserClient().rpc('get_module_switches');
    if (readError || !Array.isArray(data)) { setFailed(true); return; }
    setFailed(false);
    setRows(Object.fromEntries(data.map(r => [r.module_key, r])));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function askOff(module) {
    setError(null);
    let accounts = null;
    if (ROLE_COUNTS[module.key]) {
      const { count, error: countError } = await getBrowserClient().from('profiles')
        .select('id', { count: 'exact', head: true }).in('role', ROLE_COUNTS[module.key]);
      accounts = countError ? null : count;
    }
    setConfirm({ module, accounts });
  }

  async function save(module, enabled) {
    if (lock.current) return;
    lock.current = true; setBusy(module.key); setError(null);
    try {
      const { error: saveError } = await getBrowserClient().rpc('set_module_switch', {
        p_key: module.key, p_enabled: enabled, p_expected_updated_at: rows[module.key].updated_at,
      });
      if (saveError) throw saveError;
      toast.success(enabled ? `${module.label} : activé` : `${module.label} : désactivé`);
      setConfirm(null);
      await load();
      // The menu and pages follow the new state at once for the director's own session.
      await reload({ silent: true });
    } catch (err) {
      setError({ key: module.key, message: isRecordConflict(err) ? recordConflictMessage() : 'Enregistrement impossible. Réessayez.' });
      if (isRecordConflict(err)) { setConfirm(null); await load(); }
    } finally { lock.current = false; setBusy(null); }
  }

  if (failed) return <p role="alert" className="text-sm text-red-800">Modules indisponibles. Rechargez la page.</p>;
  if (!rows) return <p className="text-sm text-muted-foreground">Chargement des modules…</p>;

  return <div className="max-w-3xl space-y-5 rounded-xl border border-border bg-card p-6" data-testid="modules-card">
    <div className="flex items-center gap-3"><Blocks size={18} style={{ color: 'var(--brand)' }} /><h2 className="font-semibold">Modules</h2></div>
    <p className="text-sm text-muted-foreground">Un module désactivé disparaît du menu et ses pages ne s’ouvrent plus. Ses données sont gardées et reviennent quand il est réactivé. L’essentiel (apprenants, groupes, présences, paiements, paramètres) n’a pas d’interrupteur.</p>
    <div className="divide-y divide-slate-100">
      {MODULES.map(module => {
        const row = rows[module.key];
        const available = row?.available === true;
        const on = available && row?.enabled === true;
        return <div key={module.key} className="space-y-2 py-3" data-testid={`module-${module.key}`}>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-48 flex-1">
              <p className={`font-medium ${available ? '' : 'text-muted-foreground'}`}>{module.label}</p>
              <p className="text-xs text-muted-foreground">{available ? module.description : 'Non inclus dans votre offre'}</p>
            </div>
            <Switch aria-label={`${module.label} ${on ? 'activé' : 'désactivé'}`} checked={on} disabled={!available || busy !== null || !row}
              onCheckedChange={next => (next ? save(module, true) : askOff(module))} />
          </div>
          {confirm?.module.key === module.key && <div role="alertdialog" aria-label={`Désactiver ${module.label}`} className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
            <p>Désactiver « {module.label} » ? {module.description}</p>
            {confirm.accounts !== null && <p>{confirm.accounts} compte(s) de ce type ne pourront plus se connecter (aucun compte n’est supprimé).</p>}
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="destructive" disabled={busy !== null} onClick={() => save(module, false)}>{busy === module.key ? 'Enregistrement…' : 'Désactiver'}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirm(null)}>Annuler</Button>
            </div>
          </div>}
          {error?.key === module.key && <p role="alert" className="text-sm text-red-800">{error.message}</p>}
        </div>;
      })}
    </div>
  </div>;
}
