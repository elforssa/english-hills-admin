// The hosting checks of `centres new` (N8 « check-hosting », the wait of N10, N11) and of the readiness
// proof (plan NCS-r3, N8, N10, « The readiness proof », security points 6 and 11, invariant 14).
//
// The hosting is only ever READ, with the centre's own hosting token (CENTRES_HOSTING_TOKEN_<KEY>): the
// transport of scripts/centres/lib/transport.mjs refuses any method but GET. Nothing here writes.
import { refuse } from '../lib/register.mjs';
import { hostingRequests } from '../lib/transport.mjs';

// N8: the token reaches only this project; each required setting exists for Production and for no other
// environment; no forbidden setting; no preview deployment; the rule for other branches is set; the
// production branch is main; the latest production deployment is Ready on the commit the script runs from.
export async function checkHosting(hosting, centre, { reference, commit }) {
  const reach = await hosting.listProjects();
  if (reach.length !== 1 || reach[0] !== centre.hosting_project) refuse('hosting-token-reach', `the hosting token of ${centre.key} reaches another project than its own`);
  const project = await hosting.project();
  const env = await hosting.envNames();
  const { required, optional, forbidden_prefixes: forbidden, environment } = reference.hosting;
  const outside = env.filter(e => e.targets.some(x => x !== environment));
  if (outside.length) refuse('hosting-outside-production', `${outside.length} hosting setting(s) exist for an environment other than Production`);
  const missing = required.filter(k => !env.some(e => e.key === k && e.targets.includes(environment)));
  if (missing.length) refuse('hosting-missing', `required hosting settings missing for Production: ${missing.join(', ')}`);
  const bad = env.filter(e => forbidden.some(p => e.key.startsWith(p)));
  if (bad.length) refuse('hosting-forbidden', `${bad.length} forbidden hosting setting(s) (${forbidden.map(p => `${p}*`).join(', ')})`);
  const unknown = env.filter(e => !required.includes(e.key) && !optional.includes(e.key));
  const previews = await hosting.deployments(project.id, 'preview');
  if (previews.length) refuse('hosting-preview', `the hosting project lists ${previews.length} preview deployment(s)`);
  if (project.productionBranch !== reference.hosting.production_branch) refuse('hosting-branch', 'the production branch is not main');
  if (!project.ignoreCommandSet) refuse('hosting-ignore-rule', 'no rule stops other branches from building');
  const [latest] = await hosting.deployments(project.id, 'production');
  if (!latest || latest.state !== 'READY' || latest.sha !== commit) refuse('hosting-deployment', 'the latest production deployment is not Ready on the commit the script runs from');
  return [
    'the hosting token reaches only this project',
    `${required.length} required setting(s) for Production only${unknown.length ? `; ${unknown.length} other name(s) present (reported, not refused)` : ''}`,
    'no forbidden setting, no preview deployment, production branch main, other branches never build',
    'the latest production deployment is Ready on this commit',
  ];
}

// The hosting's own technical address of the latest production deployment (published nowhere).
export async function technicalAddress(hosting) {
  const project = await hosting.project();
  const body = await hosting.request(hostingRequests.deployments(project.id, 'production'));
  const url = Array.isArray(body?.deployments) ? body.deployments[0]?.url : null;
  if (!url || !/^[a-z0-9.-]+$/i.test(url)) refuse('hosting-output', 'the technical address could not be read');
  return `https://${url}`;
}

const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
export const showsName = (html, name) => html.includes(name) || html.includes(escapeHtml(name)) || html.includes(escapeHtml(name).replace(/&#x27;/g, '&#39;'));

// Reads the sign-in page until it shows the centre's own name and the logo route answers.
export async function waitServed(web, sheet, { seconds = 360, every = 15, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const page = await web.get('/login');
    if (page.status === 200 && showsName(page.text, sheet.identity.name)) {
      const logo = await web.get('/api/branding/logo');
      if (logo.status === 200) return true;
    }
    if (Date.now() >= until) return false;
    await sleep(every * 1000);
  }
}

// Security point 11: a cookie set for a whole domain (a Domain attribute) would be shared with every
// sub-address of that domain. The centre's cookies are host-only.
export function wholeDomainCookies(setCookie) {
  if (!setCookie) return [];
  return String(setCookie).split(/,(?=\s*[A-Za-z0-9_.-]+=)/).filter(c => /;\s*domain\s*=/i.test(c)).map(c => c.split('=')[0].trim());
}
