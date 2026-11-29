import { withSentryConfig } from '@sentry/nextjs';

/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production';
const localSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const isLocalSupabase = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/.test(localSupabaseUrl);
const localSupabaseConnect = !isProd || isLocalSupabase
  ? ' http://127.0.0.1:54321 ws://127.0.0.1:54321 http://localhost:54321 ws://localhost:54321'
  : '';
// Content-Security-Policy — locks down what scripts, styles, images, and
// network destinations the browser will accept. Tighten further once we move
// inline styles into Tailwind-only classes and inline scripts out of Next's
// hydration shim.
//
// connect-src: Supabase (REST + Realtime + Storage) and Resend (rare client
// fetches) — adjust if a new third-party API is added.
// frame-ancestors 'none' replaces / hardens X-Frame-Options: DENY.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Next.js needs 'unsafe-inline' for its hydration runtime; 'unsafe-eval'
  // only in dev for fast refresh. Strip it in prod.
  // Cloudflare Turnstile script loads from challenges.cloudflare.com.
  isProd
    ? "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com",
  // Tailwind ships static CSS, but Radix / shadcn / chart.jsx use inline style
  // attributes — those need 'unsafe-inline' until we move them to CSS vars.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Supabase project + Resend API + Cloudflare Turnstile siteverify
  // (server fetches it; the browser does not, but keeping connect-src loose
  // for the iframe is harmless).
  // Sentry events are tunnelled through /monitoring (same-origin), so 'self'
  // covers the browser; the ingest hosts are listed as a fallback.
  `connect-src 'self'${localSupabaseConnect} https://*.supabase.co wss://*.supabase.co https://api.resend.com https://challenges.cloudflare.com https://*.ingest.de.sentry.io https://*.sentry.io`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  // Turnstile renders its challenge inside an iframe from this origin.
  "frame-src 'self' https://challenges.cloudflare.com",
  isProd && !isLocalSupabase ? 'upgrade-insecure-requests' : '',
].filter(Boolean).join('; ');

// Online lesson room (/online/room/<lesson>; plan online-learning.md, OL-r6 decisions
// A6 and A7). Only this path may use the camera and microphone and reach the Zoom
// Video SDK: its workers and WebAssembly come from source.zoom.us, the ring tone from
// st1.zoom.us, signalling and media from zoom.us hosts over https and wss. A7-record:
// the acceptance run of 2026-10-23 showed that Zoom chooses regional signalling hosts
// per session (rwc<region>.<region>.zoom.us) and pings them over https before the
// websocket opens, so an explicit host list cannot be enumerated and broke the join;
// connect-src therefore admits *.zoom.us, which also admits the toolkit's telemetry
// host (us.telemetry.zoom.us). No telemetry id is ever set, and the acceptance run
// records what that telemetry carries. The entry sits after the catch-all on purpose:
// Next.js applies both and the later value wins for the same header name. Entering
// and leaving the room are full document navigations.
export const ZOOM_SCRIPT_HOSTS = ['https://source.zoom.us'];
export const ZOOM_CONNECT_HOSTS = ['https://zoom.us', 'https://*.zoom.us', 'wss://*.zoom.us'];
export const ZOOM_MEDIA_HOSTS = ['https://st1.zoom.us'];
// Whiteboard (plan online-classroom-tools.md, OCT-r3, decision D2 as amended by the
// owner on 2026-11-29; amends A6/A7). Zoom's whiteboard program is a set of module
// scripts and one stylesheet whose host and build segment Zoom's server sends at the
// join, so it cannot be preloaded from source.zoom.us. Zoom picks the host per session
// (us04st1 on 2026-11-15 and 2026-11-22, us06st1 on 2026-11-29 for the same Production
// key; us05st1 for the development key), so exact hosts cannot work. Exactly one source,
// in script-src and style-src only: any Zoom subdomain, and only under the whiteboard
// path (a source that ends in « / » matches addresses under that path only; after a
// redirect the browser compares the host alone, so a redirect can end on another path
// of a Zoom subdomain, never on another site). This is the only wildcard in script-src
// or style-src; widening the host, the path or the directives needs a new owner
// decision. The whiteboard also fetches a blob: URL it created in the page, so
// connect-src gains blob: and nothing else. script-src never gets blob: or
// 'unsafe-eval'; worker-src is unchanged.
export const ZOOM_WHITEBOARD_SOURCES = ['https://*.zoom.us/web_client_whiteboard/'];
const roomCsp = csp.split('; ').map(directive => {
  if (directive.startsWith('script-src ')) return `${directive} 'wasm-unsafe-eval' ${ZOOM_SCRIPT_HOSTS.join(' ')} ${ZOOM_WHITEBOARD_SOURCES.join(' ')}`;
  if (directive.startsWith('style-src ')) return `${directive} ${ZOOM_WHITEBOARD_SOURCES.join(' ')}`;
  if (directive.startsWith('connect-src ')) return `${directive} ${ZOOM_CONNECT_HOSTS.join(' ')} blob:`;
  if (directive.startsWith('worker-src ')) return `${directive} ${ZOOM_SCRIPT_HOSTS.join(' ')}`;
  if (directive.startsWith('media-src ')) return `${directive} ${ZOOM_MEDIA_HOSTS.join(' ')}`;
  return directive;
}).join('; ');
export const ROOM_PERMISSIONS_POLICY = 'camera=(self), microphone=(self), geolocation=()';
export const GLOBAL_PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=()';

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: GLOBAL_PERMISSIONS_POLICY },
          // HSTS — only meaningful over HTTPS, harmless on http://localhost.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
      {
        // After the catch-all: the room page alone gets camera, microphone and the Zoom hosts.
        source: '/online/room/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: roomCsp },
          { key: 'Permissions-Policy', value: ROOM_PERMISSIONS_POLICY },
        ],
      },
    ];
  },
};

// Wrap with Sentry. Build-time source-map upload only runs when an auth token
// is present (i.e. in CI / Vercel), so local builds stay quiet. Runtime error
// reporting is gated separately by the DSN env vars in the sentry.*.config.js
// files, so this is a no-op until you set NEXT_PUBLIC_SENTRY_DSN.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  // Same-origin tunnel: keeps events flowing past ad-blockers and a strict CSP.
  tunnelRoute: '/monitoring',
  widenClientFileUpload: true,
  // Skip source-map upload entirely when there's no auth token (local dev).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  // Errors only (tracesSampleRate 0, no Session Replay, no `debug`): tree-shake
  // the SDK code for those features out of every bundle. Revisit before ever
  // enabling Sentry tracing or Replay.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
    excludeReplayShadowDom: true,
    excludeReplayIframe: true,
  },
});
