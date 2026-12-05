// =============================================================================
// ProtectedRoute — wraps any page that requires a session.
//
// Behavior (mirrors src/components/ProtectedRoute.jsx from the Vite app,
// adapted to Next.js App Router):
//
//   • No session                       → redirect /login?returnTo=<path>
//   • Session, role='pending'           → redirect /unauthorized
//   • admin / director                  → access granted to any path
//   • teacher                           → access granted to TEACHER_ROUTES;
//                                         anything else → /teacher-portal
//   • parent / student                  → access granted to their portal, its
//                                         online section, /settings and the
//                                         lesson room; anything else → portal
//   • unknown role                      → /unauthorized
//
// Optional `allowedRoles` prop short-circuits the global map: when supplied,
// the component grants access iff the current role is in that list and
// redirects to /unauthorized otherwise.
// =============================================================================

'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { receptionistCanAccess, isDirectorAnalyticsPath, isDirectorLifecyclePath, ROLE_HOME, isOnlineRoomPath, familyCanAccess, homeFor } from '@/lib/roleAccess.mjs';
import { isRoleClosed, isPathClosed, NOT_ACTIVATED_PATH, NOT_ACTIVATED_QUERY } from '@/lib/modules.mjs';

const TEACHER_ROUTES = [
  '/teacher-portal', '/attendance', '/assessments', '/portfolios',
  '/groups', '/timetable', '/dashboard', '/', '/settings',
];

function matchesAny(path, allowedList) {
  return allowedList.some((r) => path === r || path.startsWith(`${r}/`));
}

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, role, modules, isLoading } = useAuth();
  const router    = useRouter();
  const pathname  = usePathname();

  // Decide before rendering: an effect-only redirect lets disallowed children
  // mount and start queries during the navigation window.
  const decided = (() => {
    if (isLoading) return null;

    // Not signed in
    if (!user) {
      const returnTo = encodeURIComponent(pathname || '/');
      return `/login?returnTo=${returnTo}`;
    }

    // Module switches (plan MSW-r2): a role whose whole space is off sees the « not
    // activated » page; the session loader never hands a real role without its switches.
    if (Object.hasOwn(ROLE_HOME, role) && isRoleClosed(role, modules)) return NOT_ACTIVATED_PATH + NOT_ACTIVATED_QUERY;
    const home = homeFor(role, modules);

    if (role !== 'director' && (isDirectorAnalyticsPath(pathname) || isDirectorLifecyclePath(pathname))) return ROLE_HOME[role] ? home : '/unauthorized';

    // An explicit allowlist cannot expand the receptionist operational surface.
    if (role === 'receptionist' && (!receptionistCanAccess(pathname) ||
      (pathname === '/settings' && typeof window !== 'undefined' &&
        (window.location.search || window.location.hash)))) return home;

    // Explicit per-route allowlist takes precedence
    if (Array.isArray(allowedRoles)) {
      return allowedRoles.includes(role) ? null : '/unauthorized';
    }

    // Pending / unknown
    if (!role || role === 'pending') {
      return '/unauthorized';
    }

    if (role === 'receptionist') return null;

    // Full-access roles
    if (role === 'admin' || role === 'director') return null;

    // Teacher
    if (role === 'teacher') {
      return matchesAny(pathname, TEACHER_ROUTES) || isOnlineRoomPath(pathname) ? null : '/teacher-portal';
    }

    // Parent — portal, its online section, settings and the lesson room
    if (role === 'parent') {
      return familyCanAccess('parent', pathname) ? null : '/parent-portal';
    }

    // Student — portal, its online section, settings and the lesson room
    if (role === 'student') {
      return familyCanAccess('student', pathname) ? null : '/student-portal';
    }

    // Unknown role
    return '/unauthorized';
  })();
  // After the role rules, a path owned by a module that is off goes home. Only ever closes.
  const redirectTo = decided || (!isLoading && user && Object.hasOwn(ROLE_HOME, role)
    && isPathClosed(pathname, modules) ? homeFor(role, modules) : null);

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  if (isLoading || !user || redirectTo) return null;
  return children;
}
