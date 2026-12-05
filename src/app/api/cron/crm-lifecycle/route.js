import 'server-only';
import { schedulerGate } from '@/lib/modules-server';
import { runScheduledLifecycle } from '@/lib/crm/lifecycle/scheduler.mjs';
import { lifecycleLiveEnabled, lifecycleRpc } from '@/lib/crm/lifecycle/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request) {
  // Module switch (plan MSW-r2): CRM off → quiet skip for the scheduler, before any work.
  const off = await schedulerGate('crm');
  if (off) return off;
  return await runScheduledLifecycle(request, {
    env: process.env,
    rpc: lifecycleRpc,
    fetchImpl: fetch,
    liveGate: lifecycleLiveEnabled(process.env),
  });
}
