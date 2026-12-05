import 'server-only';
import { schedulerGate } from '@/lib/modules-server';
import { runScheduledIntake } from '@/lib/crm/intake/scheduler.mjs';
import { metaRpc } from '@/lib/crm/meta/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request) {
  // Module switch (plan MSW-r2): CRM off → quiet skip for the scheduler, before any work.
  const off = await schedulerGate('crm');
  if (off) return off;
  // Supabase pg_cron (primary) and GitHub Actions (backup) supply the same
  // dedicated scheduler bearer. It stays separate from the worker credential.
  return await runScheduledIntake(request, {
    env: process.env,
    rpc: metaRpc,
    fetchImpl: fetch,
  });
}
