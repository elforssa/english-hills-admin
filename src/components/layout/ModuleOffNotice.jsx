'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import { MODULE_OFF_MESSAGE, isModuleOffQuery } from '@/lib/modules.mjs';

// Walk-through finding 17: after the middleware sent the person from a page of a module that is off
// to their home (same target as before), the home says why with one fixed French sentence.
// ProtectedRoute adds no marker, so an in-app navigation to such a page shows no message.
// Only the exact marker counts; nothing from the address is displayed. The marker is then
// removed from the address so a reload or a shared link does not repeat the message.
// The sentence is a toast (mounted in providers.jsx beside the Toaster): it draws no box in
// the pages, so the admin layout and the boxes around the online room stay as they are.
export const MODULE_OFF_TOAST_ID = 'module-off';

export default function ModuleOffNotice() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isModuleOffQuery(window.location.search)) return undefined;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    // Next tick: the Toaster beside this component subscribes in its own effect.
    const timer = window.setTimeout(() => {
      toast.info(MODULE_OFF_MESSAGE, { id: MODULE_OFF_TOAST_ID, duration: 12000, closeButton: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}
