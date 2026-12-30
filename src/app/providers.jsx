'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/context/AuthContext';
import { queryClientInstance } from '@/lib/query-client';
import { CentreProvider } from '@/lib/centre/CentreProvider';
import ModuleOffNotice from '@/components/layout/ModuleOffNotice';

export default function Providers({ children }) {
  return (
    <CentreProvider>
    <QueryClientProvider client={queryClientInstance}>
      <AuthProvider>
        {children}
        <Toaster
          richColors
          position="top-right"
          toastOptions={{
            // Screen readers announce error toasts immediately, success/info
            // politely. Sonner sets role + aria-live on each toast.
            classNames: { toast: 'group' },
          }}
        />
        {/* Finding 17: one fixed sentence after a module-off redirect (a toast, no box). */}
        <ModuleOffNotice />
      </AuthProvider>
    </QueryClientProvider>
    </CentreProvider>
  );
}
