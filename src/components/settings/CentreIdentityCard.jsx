'use client';
// Paramètres › « Informations du centre » (plan BRC-r3): the centre's identity record.
// Everyone who opens Paramètres sees it read-only; the director edits it (D2). Saving goes
// through /api/admin/centre-identity, which calls set_centre_identity with the director's
// own session; a conflict shows the refresh message (ADR-009). The logo (D4 = A): PNG or
// JPEG, 500 KB at most, previewed on a light and on the dark background of the sign-in page.
import { useCallback, useEffect, useState } from 'react';
import { Building2, Edit2, ImageUp, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import CentreLogo from '@/lib/centre/CentreLogo';
import { useSetCentre } from '@/lib/centre/CentreProvider';
import { EDITABLE_FIELDS, fieldError, normaliseField } from '@/lib/centre/identity.mjs';
import { inspectLogo, LOGO_MAX_BYTES } from '@/lib/centre/logoImage.mjs';

const inputClass = 'w-full border border-border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-primary';
const inputReadOnly = 'w-full border border-border rounded-md px-3 py-2 text-sm bg-muted text-muted-foreground focus:outline-none';
const labelClass = 'block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1';

const FIELDS = [
  { key: 'name', label: 'Nom du centre', wide: true },
  { key: 'short_name', label: 'Nom court (objets d’e-mails, titres)' },
  { key: 'tagline', label: 'Tagline' },
  { key: 'email', label: 'Email' },
  { key: 'website', label: 'Site web', placeholder: 'https://' },
  { key: 'phone1', label: 'Téléphone 1' },
  { key: 'phone2', label: 'Téléphone 2' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'hours_text', label: 'Horaires affichés au public' },
  { key: 'address', label: 'Adresse', wide: true, multiline: true },
  { key: 'city', label: 'Ville' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://' },
];

async function call(path, method, body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  let data = null;
  try { data = await response.json(); } catch { /* empty answer */ }
  return { ok: response.ok, status: response.status, data };
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export default function CentreIdentityCard({ isDirector }) {
  const [identity, setIdentity] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // { bytes, previewUrl, hasAlpha }

  const setCentre = useSetCentre();
  // The card reads the record uncached; each read is handed to the provider, so after a save
  // the director's own screen (menu, title) shows the change at once (plan BRC-r4).
  const load = useCallback(async () => {
    const result = await call('/api/admin/centre-identity', 'GET');
    if (result.ok && result.data?.identity) { setIdentity(result.data.identity); setCentre(result.data.identity); setLoadError(null); }
    else setLoadError(result.data?.error || 'Informations indisponibles. Réessayez plus tard.');
  }, [setCentre]);
  useEffect(() => { load(); }, [load]);
  // After a save, an upload or a removal, this browser's saved copy of the read route (kept five
  // minutes) is replaced, so a full reload shows the new values too (review I2 of PR #256).
  const refreshSavedCopy = () => fetch('/api/branding/identity', { cache: 'reload', credentials: 'same-origin' }).catch(() => {});
  useEffect(() => () => { if (pending?.previewUrl) URL.revokeObjectURL(pending.previewUrl); }, [pending]);

  const afterConflict = (result) => {
    toast.error(result.data?.error || 'Enregistrement impossible.');
    if (result.status === 409) { setDraft(null); setPending(null); load(); }
  };

  const save = async () => {
    const values = {};
    const found = {};
    for (const key of EDITABLE_FIELDS) {
      const value = normaliseField(key, draft[key] ?? '');
      const error = fieldError(key, value);
      if (error) found[key] = error;
      if (value !== identity[key]) values[key] = value;
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!Object.keys(values).length) { setDraft(null); return; }
    setBusy(true);
    const result = await call('/api/admin/centre-identity', 'POST', { values, expectedUpdatedAt: identity.updated_at });
    setBusy(false);
    if (!result.ok) {
      if (result.data?.field) setErrors({ [result.data.field]: result.data.error });
      return afterConflict(result);
    }
    toast.success('Informations du centre mises à jour');
    setDraft(null);
    await Promise.all([load(), refreshSavedCopy()]);
  };

  const pickLogo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > LOGO_MAX_BYTES) { toast.error('Image trop lourde (500 Ko au plus).'); return; }
    const bytes = await readFile(file);
    const info = inspectLogo(bytes);
    if (!info.ok) { toast.error(info.error); return; }
    setPending({ bytes, hasAlpha: info.hasAlpha, previewUrl: URL.createObjectURL(new Blob([bytes], { type: info.mime })) });
  };

  const uploadLogo = async () => {
    setBusy(true);
    const result = await call('/api/admin/centre-identity/logo', 'POST',
      { data: toBase64(pending.bytes), expectedUpdatedAt: identity.logo?.updated_at ?? null });
    setBusy(false);
    if (!result.ok) return afterConflict(result);
    toast.success('Logo enregistré');
    setPending(null);
    await Promise.all([load(), refreshSavedCopy()]);
  };

  const removeLogo = async () => {
    if (!window.confirm('Retirer le logo ? Le nom court sera affiché à sa place.')) return;
    setBusy(true);
    const result = await call('/api/admin/centre-identity/logo', 'DELETE', { expectedUpdatedAt: identity.logo?.updated_at ?? null });
    setBusy(false);
    if (!result.ok) return afterConflict(result);
    toast.success('Logo retiré');
    await Promise.all([load(), refreshSavedCopy()]);
  };

  if (loadError) return <div className="bg-card border border-border rounded-xl p-6 text-sm text-muted-foreground" role="alert">{loadError}</div>;
  if (!identity) return <div className="bg-card border border-border rounded-xl p-6 text-sm text-muted-foreground">Chargement…</div>;

  const editing = isDirector && draft !== null;
  const data = editing ? draft : identity;
  const cls = editing ? inputClass : inputReadOnly;
  const preview = pending
    ? { short_name: identity.short_name, logo: { sha256: 'pending', has_alpha: pending.hasAlpha }, previewUrl: pending.previewUrl }
    : identity;

  return (
    <div className="bg-card border border-border rounded-xl p-6" data-testid="centre-identity-card">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Building2 size={18} style={{ color: 'var(--brand)' }} />
          <h2 className="font-semibold">Informations du centre</h2>
        </div>
        {isDirector && !editing && (
          <button type="button" onClick={() => { setErrors({}); setDraft({ ...identity }); }}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {FIELDS.map(({ key, label, wide, multiline, placeholder }) => (
          <div key={key} className={wide ? 'sm:col-span-2' : ''}>
            <label className={labelClass} htmlFor={`centre-${key}`}>{label}</label>
            {multiline
              ? <textarea id={`centre-${key}`} rows={2} className={cls} value={data[key] ?? ''} readOnly={!editing}
                onChange={(e) => setDraft(d => ({ ...d, [key]: e.target.value }))} />
              : <input id={`centre-${key}`} className={cls} value={data[key] ?? ''} readOnly={!editing} placeholder={editing ? placeholder : undefined}
                onChange={(e) => setDraft(d => ({ ...d, [key]: e.target.value }))} />}
            {errors[key] && <p className="mt-1 text-xs text-destructive" role="alert">{errors[key]}</p>}
          </div>
        ))}
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <p className={labelClass}>Logo</p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-20 min-w-32 items-center justify-center rounded-lg border border-border bg-white px-4" data-testid="logo-preview-light">
            <PreviewLogo identity={preview} variant="light" />
          </div>
          <div className="flex h-20 min-w-32 items-center justify-center rounded-lg px-4" style={{ backgroundColor: 'var(--brand-deep)' }} data-testid="logo-preview-dark">
            <PreviewLogo identity={preview} variant="dark" />
          </div>
          {isDirector && (
            <div className="flex flex-wrap items-center gap-2">
              {pending ? (
                <>
                  <button type="button" onClick={uploadLogo} disabled={busy}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg bg-primary disabled:opacity-60">
                    <Save size={13} /> Enregistrer le logo
                  </button>
                  <button type="button" onClick={() => setPending(null)} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted">
                    Annuler
                  </button>
                </>
              ) : (
                <>
                  <label className="flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted">
                    <ImageUp size={13} /> Remplacer
                    <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={pickLogo} data-testid="logo-input" />
                  </label>
                  {identity.logo && (
                    <button type="button" onClick={removeLogo} disabled={busy}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted disabled:opacity-60">
                      <Trash2 size={13} /> Retirer
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          PNG ou JPEG, 500 Ko au plus, 64 à 2 000 pixels de côté. Un PNG à fond transparent est affiché en blanc sur les pages de connexion ; toute autre image y est affichée sur un cadre blanc.
        </p>
      </div>
    </div>
  );
}

// The saved logo through CentreLogo; a picked file through the same rules, from its local preview.
function PreviewLogo({ identity, variant }) {
  if (!identity.previewUrl) return <CentreLogo identity={identity} variant={variant} className="h-12" />;
  const white = variant === 'dark' && identity.logo.has_alpha;
  const plate = variant === 'dark' && !identity.logo.has_alpha;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={identity.previewUrl} alt="Aperçu du logo" className={`h-12 w-auto ${white ? 'brightness-0 invert opacity-95' : ''}`} />;
  return plate ? <span className="inline-block rounded-lg bg-white p-2">{img}</span> : img;
}
