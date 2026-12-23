'use client';

import ProtectedRoute from '@/components/ProtectedRoute';
import Sidebar from '@/components/layout/Sidebar';
import { CentreListsProvider } from '@/lib/lists/CentreListsProvider';

export default function AdminLayout({ children }) {
  return (
    <ProtectedRoute>
      <CentreListsProvider>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <main id="main-content" className="flex-1 overflow-auto min-w-0 lg:ml-0">
          <div className="pt-14 lg:pt-0" data-shell="top-bar-space">{children}</div>
        </main>
      </div>
      </CentreListsProvider>
    </ProtectedRoute>
  );
}
