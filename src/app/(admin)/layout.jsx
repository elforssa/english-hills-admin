'use client';

import ProtectedRoute from '@/components/ProtectedRoute';
import Sidebar from '@/components/layout/Sidebar';
import ModuleOffNotice from '@/components/layout/ModuleOffNotice';
import { CentreListsProvider } from '@/lib/lists/CentreListsProvider';

// The centre's lists (plan EDL-r2) are read once per signed-in session; the provider
// reads nothing until the profile has a role (it waits on the same session as ProtectedRoute).
export default function AdminLayout({ children }) {
  return (
    <CentreListsProvider>
    <ProtectedRoute>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <main id="main-content" className="flex-1 overflow-auto min-w-0 lg:ml-0">
          <div className="pt-14 lg:pt-0" data-shell="top-bar-space"><ModuleOffNotice />{children}</div>
        </main>
      </div>
    </ProtectedRoute>
    </CentreListsProvider>
  );
}
