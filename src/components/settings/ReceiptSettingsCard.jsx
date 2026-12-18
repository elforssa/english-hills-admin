'use client';
// Paramètres › « Reçus » (plan RTP-r1, D2 = A): the receipt number prefix and the two lines under
// the logo. Everyone who opens Paramètres sees them read-only; the director edits them. The
// prefix is fixed once the centre has issued a receipt (D1 = A): the field is then disabled with
// the reason. The lines refuse what the PDF cannot print, and the card warns when the centre's
// own name, short name, tagline or city contain such characters (D10 = A). Saving goes through
// set_receipt_settings with the version read; a stale version reloads (ADR-009).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Receipt, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { getBrowserClient } from '@/lib/supabase';
import { useCentre } from '@/lib/centre/CentreProvider';
import { isRecordConflict, recordConflictMessage } from '@/lib/conflictErrors.mjs';
import {
  PREFIX_FORMAT_HINT, PREFIX_LOCKED_MESSAGE, RECEIPT_SETTINGS_QUERY_KEY, receiptSettingsQuery, settingsChanges, unprintableIdentityFields,
} from '@/lib/receiptSettings.mjs';

const inputClass = 'w-full border border-border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-primary';
const inputReadOnly = 'w-full border border-border rounded-md px-3 py-2 text-sm bg-muted text-muted-foreground focus:outline-none';
const labelClass = 'block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1';

const FIELDS = [
  { key: 'number_prefix', label: 'Préfixe des numéros' },
  { key: 'header_line1', label: 'Ligne 1 sous le logo' },
  { key: 'header_line2', label: 'Ligne 2 sous le logo' },
];

export default function ReceiptSettingsCard({ isDirector }) {
  const queryClient = useQueryClient();
  const identity = useCentre();
  const query = useQuery(receiptSettingsQuery(getBrowserClient()));
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const settings = query.data;

  if (query.isError) return <div className="bg-card border border-border rounded-xl p-6 text-sm text-muted-foreground" role="alert">Réglages des reçus indisponibles. Réessayez plus tard.</div>;
  if (!settings) return <div className="bg-card border border-border rounded-xl p-6 text-sm text-muted-foreground">Chargement…</div>;

  const editing = isDirector && draft !== null;
  const data = editing ? draft : settings;
  const unprintable = isDirector && identity?.status === 'loaded' ? unprintableIdentityFields(identity) : [];

  const reload = () => queryClient.invalidateQueries({ queryKey: RECEIPT_SETTINGS_QUERY_KEY });
  const save = async () => {
    const { changes, errors: found } = settingsChanges(settings, draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!Object.keys(changes).length) { setDraft(null); return; }
    setBusy(true);
    const { error } = await getBrowserClient().rpc('set_receipt_settings', { p_data: changes, p_expected_updated_at: settings.updated_at });
    setBusy(false);
    if (error) {
      if (isRecordConflict(error)) { toast.error(recordConflictMessage()); setDraft(null); await reload(); return; }
      if (error.hint === 'receipts.prefix_locked') { toast.error(PREFIX_LOCKED_MESSAGE); setDraft(null); await reload(); return; }
      if (error.detail && FIELDS.some((f) => f.key === error.detail)) setErrors({ [error.detail]: error.message });
      toast.error(error.message || 'Enregistrement impossible.');
      return;
    }
    toast.success('Réglages des reçus mis à jour');
    setDraft(null);
    await reload();
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6" data-testid="receipt-settings-card">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Receipt size={18} style={{ color: 'var(--brand)' }} />
          <h2 className="font-semibold">Reçus</h2>
        </div>
        {isDirector && !editing && (
          <button type="button" onClick={() => { setErrors({}); setDraft({ ...settings }); }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted transition">
            <Edit2 size={13} /> Modifier
          </button>
        )}
        {editing && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={save} disabled={busy}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg transition bg-primary disabled:opacity-60">
              <Save size={13} /> Enregistrer
            </button>
            <button type="button" onClick={() => setDraft(null)} aria-label="Annuler" className="p-1.5 rounded-lg border border-border hover:bg-muted transition">
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {FIELDS.map(({ key, label }) => {
          const locked = key === 'number_prefix' && settings.prefix_locked;
          const writable = editing && !locked;
          return (
            <div key={key}>
              <label className={labelClass} htmlFor={`receipt-${key}`}>{label}</label>
              <input id={`receipt-${key}`} className={writable ? inputClass : inputReadOnly} value={data[key] ?? ''}
                readOnly={!writable} disabled={editing && locked} maxLength={key === 'number_prefix' ? 6 : 80}
                onChange={(e) => setDraft(d => ({ ...d, [key]: key === 'number_prefix' ? e.target.value.toUpperCase() : e.target.value }))} />
              {key === 'number_prefix' && (
                <p className="mt-1 text-xs text-muted-foreground" data-testid={locked ? 'prefix-locked' : 'prefix-format'}>
                  {locked ? PREFIX_LOCKED_MESSAGE : `Forme des numéros : ${(data.number_prefix || 'EH')}${PREFIX_FORMAT_HINT.slice(2)}`}
                </p>
              )}
              {errors[key] && <p className="mt-1 text-xs text-destructive" role="alert">{errors[key]}</p>}
            </div>
          );
        })}
      </div>
      {unprintable.length > 0 && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="status" data-testid="receipt-unprintable-warning">
          Le PDF des reçus ne peut pas imprimer certains caractères des informations du centre ({unprintable.join(', ')}) : ils y apparaîtront mal. Utilisez des lettres latines dans « Informations du centre ».
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Le préfixe se choisit avant le premier reçu ; il ne change plus ensuite. Les deux lignes s’impriment sous le logo de chaque reçu, réimpressions comprises.
      </p>
    </div>
  );
}
