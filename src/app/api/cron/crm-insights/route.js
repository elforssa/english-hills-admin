import 'server-only';
import { schedulerGate } from '@/lib/modules-server';
import { runScheduledInsights } from '@/lib/crm/insights/scheduler.mjs';
import { insightsLiveEnabled, insightsRpc } from '@/lib/crm/insights/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request) {
  // Module switch (plan MSW-r2): CRM off → quiet skip for the scheduler, before any work.
  const off = await schedulerGate('crm');
  if (off) return off;
  // Supabase pg_cron (crm-insights-primary) supplies the dedicated scheduler bearer.
  // Live work additionally requires CRM_META_INSIGHTS_LIVE_ENABLED=true.
  return await runScheduledInsights(request, {
    env: process.env,
    rpc: insightsRpc,
    fetchImpl: fetch,
    liveGate: insightsLiveEnabled(process.env),
  });
}
