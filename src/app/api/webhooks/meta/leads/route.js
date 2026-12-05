import 'server-only';
import { webhookGet, webhookPost } from '@/lib/crm/meta/protocol.mjs';
import { metaRpc } from '@/lib/crm/meta/server';
import { serverModuleOn } from '@/lib/modules-server';
export const runtime = 'nodejs';
// Module switch (plan MSW-r2, layer 6): with the CRM off (or unreadable), Meta gets the answer
// of an unconfigured integration (503 « Unavailable »), so it retries later and nothing is stored.
const configured = async (value) => ((await serverModuleOn('crm')) === true ? value : undefined);
export async function GET(request) { return webhookGet(request, await configured(process.env.CRM_META_VERIFY_TOKEN)); }
export async function POST(request) {
  return webhookPost(request, { appSecret: await configured(process.env.CRM_META_APP_SECRET),
    persist: events => metaRpc('crm_accept_meta_events', { p_events: events }) });
}
