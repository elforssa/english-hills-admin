import 'server-only';
import * as Sentry from '@sentry/nextjs';
import { getServiceRoleClient } from '@/lib/supabase-admin';
import { inquiryPost, inquiryOptions } from '@/lib/crm/website/endpoint.mjs';
import { serverModuleOn } from '@/lib/modules-server';
export const runtime = 'nodejs';
async function rpc(name, args) {
  const { data, error } = await getServiceRoleClient().rpc(name, args);
  if (error) { const failure = new Error('Inquiry storage unavailable'); failure.code = error.code; throw failure; }
  return data;
}
// Tags only (site, form, visitor reason); the scrubber redacts the visitor-token header.
const captureWarning = (message, tags) => Sentry.captureMessage(message, { level: 'warning', tags });
// Module switch (plan MSW-r2, layer 6): with the CRM off (or unreadable) the form answers as an
// unconfigured site does (no site found: « Formulaire indisponible. », 403), storing nothing.
const noSite = async (name, args) => (name === 'crm_get_website_site' ? null : rpc(name, args));
const rpcFor = async () => ((await serverModuleOn('crm')) === true ? rpc : noSite);
export async function POST(request) { return inquiryPost(request, { rpc: await rpcFor(), env: process.env, captureWarning }); }
export async function OPTIONS(request) { return inquiryOptions(request, await rpcFor()); }
