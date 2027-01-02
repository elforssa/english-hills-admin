'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { MODULE_OFF_MESSAGE, isModuleOffQuery } from '@/lib/modules.mjs';
import { closedByModule } from '@/lib/roleAccess.mjs';

// Walk-through finding 17: a page of a module that is off sends the person to their home (same
// target as before), and the home says why with one fixed French sentence. Two ways in:
//  • a page opened by its address: the middleware adds the marker; only the exact marker counts,
//    nothing from the address is displayed, and the marker is then removed from the address so a
//    reload or a shared link does not repeat the message;
//  • a move inside the app: ProtectedRoute (unchanged, no marker) sends the person home; this
//    component sees the closed page first and says the same sentence (closedByModule: the same
//    case as the middleware's marker).
// The sentence is a toast (mounted in providers.jsx beside the Toaster): it draws no box in
// the pages, so the admin layout and the boxes around the online room stay as they are.
export const MODULE_OFF_TOAST_ID = 'module-off';

export default function ModuleOffNotice() {
  const pathname = usePathname();
  const { user, role, modules, isLoading } = useAuth();
  const inAppMove = !isLoading && Boolean(user) && closedByModule(role, pathname, modules);

  useEffect(() => {
    const marked = isModuleOffQuery(window.location.search);
    if (!marked && !inAppMove) return undefined;
    if (marked) window.history.replaceState(window.history.state, '', window.location.pathname);
    // Next tick: the Toaster beside this component subscribes in its own effect. After an in-app
    // move the guard replaces the page at once, so that timer is not cancelled (one fixed id).
    const timer = window.setTimeout(() => {
      toast.info(MODULE_OFF_MESSAGE, { id: MODULE_OFF_TOAST_ID, duration: 12000, closeButton: true });
    }, 0);
    return marked ? () => window.clearTimeout(timer) : undefined;
  }, [pathname, inAppMove]);

  return null;
}
