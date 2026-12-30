'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { MODULE_OFF_MESSAGE, isModuleOffQuery } from '@/lib/modules.mjs';

// Walk-through finding 17: after the middleware sent the person from a page of a module that is off
// to their home (same target as before), the home says why with one fixed French sentence.
// ProtectedRoute adds no marker, so an in-app navigation to such a page shows no message.
// Only the exact marker counts; nothing from the address is displayed. The marker is then
// removed from the address so a reload or a shared link does not repeat the message.
export default function ModuleOffNotice() {
  const pathname = usePathname();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!isModuleOffQuery(window.location.search)) return;
    setShown(true);
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [pathname]);

  if (!shown) return null;
  return (
    <div role="status" data-testid="module-off-notice" className="mx-4 mt-4 flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 lg:mx-8">
      <p>{MODULE_OFF_MESSAGE}</p>
      <button type="button" aria-label="Fermer le message" className="shrink-0 rounded p-1 hover:bg-amber-100" onClick={() => setShown(false)}><X size={14} /></button>
    </div>
  );
}
