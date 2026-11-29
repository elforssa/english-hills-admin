// Do Chrome and WebKit honour the room path's whiteboard source,
// https://*.zoom.us/web_client_whiteboard/ (a wildcard host WITH a path), for module
// scripts, the modules they import, and stylesheets? (Plan online-classroom-tools.md,
// OCT-r3, D2 as amended by the owner on 2026-11-29.)
//
// Local only, never in CI: it needs installed Chrome and Playwright's WebKit. It touches
// no network and no database: every address is answered by the test itself, so no
// request leaves the machine and nothing here is Zoom's code. The page is served with
// the room path's Content-Security-Policy EXACTLY as next.config.mjs ships it in
// Production; this script has no option to change it.
//
// What the specification says (CSP Level 3, https://www.w3.org/TR/CSP3/):
//   - § 6.7.2.10 host-part matching: a pattern that starts with « *. » matches a host
//     that ENDS with the rest (« .zoom.us »), so any subdomain, never zoom.us itself and
//     never a longer look-alike domain;
//   - § 6.7.2.12 path-part matching: a path that ends in « / » is a prefix, compared
//     segment by segment after percent-decoding;
//   - § 6.7.2.11 port-part matching: no port in the source means the scheme's default;
//   - § 6.7.2.8 step 3.6 and § 7.6: the path is compared only when the address was not
//     reached through a redirect; after a redirect the host alone decides (so a redirect
//     from the whiteboard path may end on another path of a Zoom subdomain, never on
//     another site). NOT tested here: the test answers requests itself and cannot
//     answer with a redirect;
//   - § 6.8.1 and § 6.8.3: a script request (a module and what it imports) is checked by
//     script-src-elem, a stylesheet by style-src-elem, each falling back to script-src /
//     style-src when absent, as in the room policy.
// WebKit here is Playwright's build, not Safari on a real iPhone.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium, webkit } from '@playwright/test';

process.env.NODE_ENV = 'production';
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
const { default: nextConfig, ZOOM_WHITEBOARD_SOURCES } = await import('../next.config.mjs');
const policy = Object.fromEntries((await nextConfig.headers()).filter(rule => rule.source === '/(.*)' || rule.source === '/online/room/:path*')
  .flatMap(rule => rule.headers.map(h => [h.key, h.value])))['Content-Security-Policy'];
assert.deepEqual(ZOOM_WHITEBOARD_SOURCES, ['https://*.zoom.us/web_client_whiteboard/']);
assert.ok(!policy.includes("'unsafe-eval'"), 'the Production policy');

const PAGE = 'https://room.test/online/room/3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
const W = 'web_client_whiteboard/mwo75s4m/dist';
// name → { kind, url, expect }.
const CASES = {
  // The Production evidence of 2026-11-29 and the other hosts the #194 review listed.
  'module on us06st1': { kind: 'module', url: `https://us06st1.zoom.us/${W}/es/whiteboard-sdk.js`, expect: 'loaded' },
  'module on us04st1': { kind: 'module', url: `https://us04st1.zoom.us/${W}/es/whiteboard-sdk.js`, expect: 'loaded' },
  'module on eu01st1': { kind: 'module', url: `https://eu01st1.zoom.us/${W}/es/whiteboard-sdk.js`, expect: 'loaded' },
  'module on a deeper subdomain': { kind: 'module', url: `https://a.b.zoom.us/${W}/es/whiteboard-sdk.js`, expect: 'loaded' },
  'classic script on us06st1': { kind: 'script', url: `https://us06st1.zoom.us/${W}/es/classic.js`, expect: 'loaded' },
  'stylesheet on us06st1': { kind: 'style', url: `https://us06st1.zoom.us/${W}/css/whiteboard-sdk.css`, expect: 'loaded' },
  'stylesheet on us05st1': { kind: 'style', url: `https://us05st1.zoom.us/${W}/css/whiteboard-sdk.css`, expect: 'loaded' },
  // Other paths on a Zoom host.
  'module outside the path': { kind: 'module', url: 'https://us06st1.zoom.us/other/whiteboard-sdk.js', expect: 'refused' },
  'module on a look-alike path': { kind: 'module', url: 'https://us06st1.zoom.us/web_client_whiteboard_evil/x.js', expect: 'refused' },
  'module at the root': { kind: 'module', url: 'https://us06st1.zoom.us/x.js', expect: 'refused' },
  'stylesheet outside the path': { kind: 'style', url: 'https://us06st1.zoom.us/other/whiteboard-sdk.css', expect: 'refused' },
  // Look-alike hosts.
  'module on zoom.us itself': { kind: 'module', url: 'https://zoom.us/web_client_whiteboard/x.js', expect: 'refused' },
  'module on zoom.us.evil.com': { kind: 'module', url: 'https://zoom.us.evil.com/web_client_whiteboard/x.js', expect: 'refused' },
  'module on us06st1.zoom.us.evil.com': { kind: 'module', url: 'https://us06st1.zoom.us.evil.com/web_client_whiteboard/x.js', expect: 'refused' },
  'module on evilzoom.us': { kind: 'module', url: 'https://evilzoom.us/web_client_whiteboard/x.js', expect: 'refused' },
  'module on zoom.com': { kind: 'module', url: 'https://us06st1.zoom.com/web_client_whiteboard/x.js', expect: 'refused' },
  'stylesheet on zoom.us.evil.com': { kind: 'style', url: 'https://zoom.us.evil.com/web_client_whiteboard/x.css', expect: 'refused' },
  // Another port.
  'module on another port': { kind: 'module', url: 'https://us06st1.zoom.us:8443/web_client_whiteboard/x.js', expect: 'refused' },
  // A module under the path that imports one outside it: the import is refused.
  'module that imports outside the path': { kind: 'module', url: `https://us06st1.zoom.us/${W}/es/imports-outside.js`, expect: 'import refused' },
};

const js = body => ({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body });
function answer(url) {
  const { pathname, href } = url;
  if (href === PAGE) return { status: 200, contentType: 'text/html', headers: { 'Content-Security-Policy': policy },
    body: '<!doctype html><meta charset="utf-8"><title>probe</title><body><p id="mark">probe</p><script>window.__loaded = []; window.__refused = []; document.addEventListener("securitypolicyviolation", e => window.__refused.push({ directive: e.effectiveDirective, blocked: e.blockedURI, disposition: e.disposition })); </script><script>try { Function(""); window.__evalRefused = false; } catch { window.__evalRefused = true; }</script></body>' };
  if (pathname.endsWith('/whiteboard-sdk.js')) return js(`import { dep } from './dep.js'; window.__loaded.push(import.meta.url, dep); import('./lazy.js').then(m => window.__loaded.push(m.lazy));`);
  if (pathname.endsWith('/dep.js')) return js('export const dep = import.meta.url;');
  if (pathname.endsWith('/lazy.js')) return js('export const lazy = import.meta.url;');
  if (pathname.endsWith('/imports-outside.js')) return js(`window.__loaded.push(import.meta.url); import('https://us06st1.zoom.us/other/outside-dep.js').then(() => window.__loaded.push('outside-dep ran'), () => window.__loaded.push('outside-dep refused'));`);
  if (pathname.endsWith('/classic.js')) return js('window.__loaded.push(document.currentScript.src);');
  if (pathname.endsWith('.css')) return { status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: `#mark { outline: 3px solid rgb(1, 2, 3); }` };
  return js('window.__loaded.push((typeof document !== "undefined" && document.currentScript && document.currentScript.src) || import.meta.url);');
}

async function probe(name, launcher, options) {
  const browser = await launcher.launch({ headless: true, ...options });
  const result = { browser: name, version: browser.version(), cases: {} };
  try {
    for (const [label, test] of Object.entries(CASES)) {
      const context = await browser.newContext();
      const fetched = [];
      await context.route('**/*', route => { const url = new URL(route.request().url()); fetched.push(url.href); return route.fulfill(answer(url)); });
      const page = await context.newPage();
      await page.goto(PAGE);
      const outcome = await page.evaluate(({ kind, url }) => new Promise(resolve => {
        const element = kind === 'style' ? Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url })
          : Object.assign(document.createElement('script'), { src: url, ...(kind === 'module' ? { type: 'module' } : {}) });
        element.crossOrigin = 'anonymous';
        const done = event => setTimeout(() => resolve({ event, loaded: window.__loaded, refused: window.__refused.filter(r => r.blocked !== 'eval'), evalRefusals: window.__refused.filter(r => r.blocked === 'eval').length,
          styled: getComputedStyle(document.getElementById('mark')).outlineColor === 'rgb(1, 2, 3)' }), 600);
        element.onload = () => done('load'); element.onerror = () => done('error');
        document.head.append(element);
        setTimeout(() => done('timeout'), 5000);
      }), test);
      // Eval stays refused on the room path. Asked by the page's own script when it loads
      // (a script the test tool injects is not subject to that part of the policy).
      const evalRefused = await page.evaluate(() => window.__evalRefused);
      result.cases[label] = { ...test, ...outcome, evalRefused, fetched: fetched.filter(href => href !== PAGE) };
      await context.close();
    }
  } finally { await browser.close(); }
  return result;
}

const git = args => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return null; } };
const report = { run: new Date().toISOString(), head: git(['rev-parse', 'HEAD']), workingTreeClean: git(['status', '--porcelain']) === '', policy, browsers: [] };
const wanted = (process.env.OL_CSP_BROWSERS || 'chrome,webkit').split(',');
if (wanted.includes('chrome')) report.browsers.push(await probe('installed Chrome', chromium, { channel: 'chrome' }));
if (wanted.includes('chromium')) report.browsers.push(await probe('Playwright Chromium', chromium, {}));
if (wanted.includes('webkit')) report.browsers.push(await probe('Playwright WebKit', webkit, {}));

let failed = 0;
const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`); if (!ok) failed++; };
for (const { browser, version, cases } of report.browsers) {
  for (const [label, c] of Object.entries(cases)) {
    const where = `${browser} ${version}: ${label}`;
    const directive = c.kind === 'style' ? 'style-src-elem' : 'script-src-elem';
    check(c.evalRefused === true, `${where}: eval is refused on the page`);
    if (c.expect === 'loaded') {
      const ran = c.kind === 'style' ? c.styled : c.kind === 'module'
        ? ['whiteboard-sdk.js', 'dep.js', 'lazy.js'].every(file => c.loaded.includes(c.url.replace('whiteboard-sdk.js', file))) : c.loaded.includes(c.url);
      check(c.event === 'load' && ran && c.refused.length === 0, `${where}: loaded${c.kind === 'module' ? ', with its static and its dynamic import' : c.kind === 'style' ? ' and applied' : ''}, no refusal`);
    } else if (c.expect === 'refused') {
      check(c.event === 'error' && c.loaded.length === 0 && !c.styled && c.refused.length === 1 && c.refused[0].directive === directive && c.refused[0].disposition === 'enforce',
        `${where}: refused by ${directive}, nothing ran (${JSON.stringify(c.refused.map(r => r.blocked))})`);
    } else {
      check(c.loaded.includes(c.url) && c.loaded.includes('outside-dep refused') && !c.loaded.includes('outside-dep ran') && c.refused.length === 1 && c.refused[0].directive === 'script-src-elem'
        && !c.fetched.some(href => href.includes('/other/')), `${where}: the module ran, its import outside the path was refused and never fetched`);
    }
  }
}
if (process.env.OL_CSP_REPORT) writeFileSync(process.env.OL_CSP_REPORT, JSON.stringify(report, null, 2));
if (failed) { console.error(`FAIL whiteboard source in browsers: ${failed} check(s)`); process.exit(1); }
console.log(`PASS whiteboard source in browsers (${report.browsers.map(b => `${b.browser} ${b.version}`).join(', ')}): any Zoom subdomain under the whiteboard path loads modules, their imports and stylesheets; other paths, look-alike hosts and another port are refused; eval is refused`);
