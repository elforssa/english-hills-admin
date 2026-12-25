'use client';
// Shared by the three list cards (plan EDL-r2, PR 3): the raw read of the lists with their versions,
// what uses each item, one command at a time, and the re-read after every change. Both reads sit
// under the provider's key (CENTRE_LISTS_KEY), so one invalidation refreshes the cards and every
// open screen's lists at once (CentreListsProvider, useRefreshCentreLists).
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getBrowserClient } from '@/lib/supabase';
import { CENTRE_LISTS_KEY, useRefreshCentreLists } from '@/lib/lists/CentreListsProvider';
import { crmRpc, useCrmRefresh } from '@/lib/crm/queries';
import { listErrorMessage, runListCommands, usageNotice } from './listCards.mjs';

export const control = 'min-h-9 rounded-md border border-border bg-white px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const smallButton = 'inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-white px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

async function read(name) {
  const { data, error } = await getBrowserClient().rpc(name);
  if (error) throw error;
  return data;
}

/** The lists as get_centre_lists() returns them (with versions), what uses each item, and `run`. */
export function useListsAdmin() {
  const { user, role } = useAuth();
  const enabled = Boolean(user) && role === 'director';
  const lists = useQuery({ queryKey: [...CENTRE_LISTS_KEY, 'cards', user?.id], queryFn: () => read('get_centre_lists'), enabled, staleTime: 0, retry: false });
  const usage = useQuery({ queryKey: [...CENTRE_LISTS_KEY, 'usage', user?.id], queryFn: () => read('get_centre_list_usage'), enabled, staleTime: 0, retry: false });
  const refreshLists = useRefreshCentreLists();
  const refreshCrm = useCrmRefresh();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const lock = useRef(false);

  // One command (or a short sequence, for a move) at a time; afterwards every reader of the lists
  // is re-read: the provider (every open screen), these cards, and get_catalogue() (the CRM).
  async function run(key, calls, success) {
    if (lock.current) return false;
    lock.current = true; setBusy(key); setError(null);
    const { ok, error: err, reread } = await runListCommands(calls, crmRpc);
    if (ok) { if (success) toast.success(success); } else setError({ key, message: listErrorMessage(err) });
    if (!reread) { lock.current = false; setBusy(null); return false; }
    try { await Promise.all([refreshLists(), refreshCrm()]); } finally { lock.current = false; setBusy(null); }
    return ok;
  }
  const errorFor = key => (error && error.key === key ? error.message : null);
  return { lists, usage, run, busy, errorFor, clearError: () => setError(null), fail: (key, message) => setError({ key, message }) };
}

/** While get_centre_list_usage() is pending or has failed: a plain French line (nothing otherwise). */
export function UsageNotice({ state }) {
  const message = usageNotice(state);
  if (!message) return null;
  return <p role={state === 'unavailable' ? 'alert' : 'status'} className={`text-xs ${state === 'unavailable' ? 'text-red-800' : 'text-muted-foreground'}`} data-testid="usage-notice">{message}</p>;
}

export function ErrorLine({ message }) {
  if (!message) return null;
  return <p role="alert" className="basis-full text-sm text-red-800">{message}</p>;
}

/** Up and down buttons with names a screen reader reads (« Monter Programme annuel »). */
export function OrderButtons({ name, index, count, disabled, onMove }) {
  return <span className="inline-flex gap-1">
    <button type="button" className={smallButton} aria-label={`Monter ${name}`} title="Monter" disabled={disabled || index === 0} onClick={() => onMove(index, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
    <button type="button" className={smallButton} aria-label={`Descendre ${name}`} title="Descendre" disabled={disabled || index === count - 1} onClick={() => onMove(index, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
  </span>;
}

/** A small « rename » form: a labelled field and its button; Enter saves. */
export function RenameField({ label, value, disabled, onSave, testId, maxLength = 80 }) {
  const [draft, setDraft] = useState(value);
  const changed = draft.trim() !== '' && draft.trim() !== value;
  return <form className="flex flex-wrap items-center gap-2" data-testid={testId} onSubmit={e => { e.preventDefault(); if (changed) onSave(draft.trim()); }}>
    <label className="flex items-center gap-2 text-sm">{label}
      <input className={`${control} w-56 max-w-full`} aria-label={`Nouveau nom de ${value}`} value={draft} maxLength={maxLength} disabled={disabled} onChange={e => setDraft(e.target.value)} />
    </label>
    <button type="submit" className={smallButton} disabled={disabled || !changed}>Renommer</button>
  </form>;
}
