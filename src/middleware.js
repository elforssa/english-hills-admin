// Next.js middleware — refreshes the Supabase session cookie on every
// request AND enforces server-side route protection (auth + role gate).
//
// The role rules mirror src/components/ProtectedRoute.jsx so that disabling
// JavaScript or hitting a route directly cannot bypass the client-side
// guard. Anything the client-side guard would redirect we redirect here
// too, before any page code runs.

import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { receptionistCanAccess, isDirectorAnalyticsPath, isDirectorLifecyclePath, ROLE_HOME, isOnlineRoomPath, familyCanAccess, homeFor } from './lib/roleAccess.mjs';
import { effectiveModules, isRoleClosed, isPathClosed, MODULE_OFF_QUERY, NOT_ACTIVATED_PATH, NOT_ACTIVATED_QUERY } from './lib/modules.mjs';

// Paths that are reachable without a session.
const PUBLIC_PATHS = new Set([
  '/login',
  '/login/callback',
  '/inscription',
  '/inscription-compte',
  // Landing page of every Auth e-mail link (plan ELW-r3, ADR-017): exact path only;
  // /auth, /auth/confirmx and /auth/confirm/x stay gated.
  '/auth/confirm',
  '/privacy',
  '/unauthorized',
]);

// Per-role allowlists for non-admin/director roles. Anything outside the
// list bounces to the role's home portal. Keep in sync with
// src/components/ProtectedRoute.jsx.
const TEACHER_ROUTES = [
  '/teacher-portal', '/attendance', '/assessments', '/portfolios',
  '/groups', '/timetable', '/dashboard',
  '/', '/settings',
];

function matchesAny(path, allowed) {
  return allowed.some((r) => path === r || path.startsWith(`${r}/`));
}

function isPublic(pathname) {
  if (PUBLIC_PATHS.has(pathname)) return true;
  // /login/callback already in the set; also allow any nested login pages.
  if (pathname.startsWith('/login/')) return true;
  return false;
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  let response = NextResponse.next({ request });

  // A redirect is a new response: carry over every cookie written by Auth
  // refresh, including chunked session cookies and cookie deletions.
  const redirect = (url) => {
    const redirected = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
    return redirected;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          const previousCookies = response.cookies.getAll();
          response = NextResponse.next({ request });
          previousCookies.forEach((cookie) => response.cookies.set(cookie));
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // A failed read is a connection problem, not "signed out" or "no profile"
  // (plan SCG-r1, REL-9): answer 503 with a retry page that renders no
  // protected page and grants no role. It carries the refreshed cookies.
  const unavailable = () => {
    const page = '<!doctype html><html lang="fr"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="15">'
      + '<title>Connexion impossible</title></head><body style="font-family:system-ui,sans-serif;margin:0;'
      + 'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f8fafc">'
      + '<main style="max-width:28rem;text-align:center"><h1 style="font-size:1.125rem">Connexion impossible, nouvel essai…</h1>'
      + '<p style="color:#475569;font-size:.875rem">La page n’a pas pu vérifier votre compte à cause d’un problème de connexion. '
      + 'Vos accès ne sont pas modifiés. Nouvel essai automatique dans quelques secondes.</p>'
      + '<p><a href="" style="color:#1d4ed8;font-weight:600">Réessayer maintenant</a></p></main></body></html>';
    const failed = new NextResponse(page, { status: 503, headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '5' } });
    response.cookies.getAll().forEach((cookie) => failed.cookies.set(cookie));
    return failed;
  };
  // Auth answered and refused (4xx: no or invalid session) versus could not
  // answer (network, 5xx, rate limit 429).
  const authUnreachable = (error) => Boolean(error) && (error.name === 'AuthRetryableFetchError'
    || error.status === 429 || !(error.status >= 400 && error.status < 500));

  // Always refresh the session — keeps the cookie alive even on public
  // pages so the client picks up a fresh access token.
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  // Public routes: let through without further checks.
  if (isPublic(pathname)) {
    // The link page's address carries the token: no Referer leaves it, set before
    // any script runs (plan ELW-r3, section 5).
    if (pathname === '/auth/confirm') response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }

  // API routes authenticate themselves per-handler (POST /api/email/send
  // already does this). Skip the role gate here so handlers can return
  // proper JSON 401s instead of HTML redirects.
  if (pathname.startsWith('/api/')) {
    return response;
  }

  if (!user && authUnreachable(userError)) return unavailable();

  // Not signed in → bounce to /login with returnTo.
  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?returnTo=${encodeURIComponent(pathname)}`;
    return redirect(url);
  }

  // Signed in — look up the role. profiles.id == auth.users.id (migration 002).
  // The module switches (plan MSW-r2, layer 1) are read at the same moment; their result
  // is looked at only once the role is known and is a real role.
  const [{ data: profile, error: profileError }, switchRead] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    Promise.resolve().then(() => supabase.rpc('get_module_switches'))
      .then((r) => r, (error) => ({ data: null, error })),
  ]);

  // An error is never "no profile": no row is pending, a failed read is a 503.
  if (profileError) return unavailable();
  const role = profile?.role || 'pending';

  // Pending / profile-less / unknown → /unauthorized, as before; the switch read (refused
  // for them by design) is discarded without being examined (MSW-r2 I1).
  if (!Object.hasOwn(ROLE_HOME, role)) {
    if (role === 'pending' && pathname === '/unauthorized') return response;
    const url = request.nextUrl.clone();
    url.pathname = '/unauthorized';
    url.search = '';
    return redirect(url);
  }

  // A real role: a failed or refused switch read is a connection problem (fail closed).
  if (!switchRead || switchRead.error || !Array.isArray(switchRead.data)) return unavailable();
  const modules = effectiveModules(switchRead.data);
  const home = homeFor(role, modules);

  // A role whose whole space is off (teacher, parent, learner): « Cet espace n'est pas activé ».
  if (isRoleClosed(role, modules)) {
    const url = request.nextUrl.clone();
    url.pathname = NOT_ACTIVATED_PATH;
    url.search = NOT_ACTIVATED_QUERY;
    return redirect(url);
  }

  const goHome = (search = '') => {
    const url = request.nextUrl.clone();
    url.pathname = home;
    url.search = search;
    return redirect(url);
  };

  if (role !== 'director' && (isDirectorAnalyticsPath(pathname) || isDirectorLifecyclePath(pathname))) return goHome();

  // After the role rules, a path owned by a module that is off goes home. Only ever closes.
  // The same home, with a fixed marker so it can say why (finding 17); never the old query.
  const open = () => (isPathClosed(pathname, modules) ? goHome(MODULE_OFF_QUERY) : response);

  if (role === 'receptionist') {
    if (receptionistCanAccess(pathname) &&
      (pathname !== '/settings' || !request.nextUrl.search)) return open();
    return goHome();
  }

  // Full-access roles.
  if (role === 'admin' || role === 'director') {
    return open();
  }

  if (role === 'teacher') {
    if (matchesAny(pathname, TEACHER_ROUTES) || isOnlineRoomPath(pathname)) return open();
    const url = request.nextUrl.clone();
    url.pathname = '/teacher-portal';
    url.search = '';
    return redirect(url);
  }

  if (role === 'parent') {
    if (familyCanAccess('parent', pathname)) return open();
    const url = request.nextUrl.clone();
    url.pathname = '/parent-portal';
    url.search = '';
    return redirect(url);
  }

  if (role === 'student') {
    if (familyCanAccess('student', pathname)) return open();
    const url = request.nextUrl.clone();
    url.pathname = '/student-portal';
    url.search = '';
    return redirect(url);
  }

  // Unknown role.
  const url = request.nextUrl.clone();
  url.pathname = '/unauthorized';
  url.search = '';
  return redirect(url);
}

export const config = {
  matcher: [
    // `monitoring` is the Sentry tunnel route — must bypass auth so error
    // reports send even from unauthenticated pages (e.g. /login).
    // `_vercel/` is Vercel's platform prefix (Speed Insights script and vitals
    // beacon). No application route can live there: `_`-prefixed app folders
    // are private and never routable. `monitoring` is anchored and the image
    // exemption covers only the real files in public/ (the staff guide
    // screenshots), so look-alikes such as /monitoringx or /students/abc.png
    // stay gated (plan PRF-r2 D13). The centre's logo is served by
    // /api/branding/logo/<digest>; the old fixed logo file is gone (plan RTP-r1 D8).
    '/((?!_next/static|_next/image|_vercel/|monitoring(?:/|$)|favicon\\.ico$|helpdesk/[^/]+\\.(?:jpg|png)$).*)',
  ],
};
