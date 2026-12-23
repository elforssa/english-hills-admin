import { Resend } from 'npm:resend@4.0.0';
import { deliverReceiptEmail } from './deliveryWorkflow.mjs';
import { programmeLabelsFrom, programmeReaders } from './programmeLabels.mjs';
import { RECEIPT_FALLBACK_SENDER, receiptBranding, receiptEmail } from './receiptTemplate.mjs';
function safeEqual(a: string, b: string) { if (a.length !== b.length) return false; let mismatch = 0; for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i); return mismatch === 0; }

async function track(id: string | undefined, status: 'sent' | 'failed' | 'skipped', error?: string) {
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!id || !url || !key) throw new Error('Receipt delivery status persistence is not configured');
  // Never let a delayed/erroring worker rewrite historical-unknown or already
  // sent rows into a retryable status. The RPC applies the same invariant.
  const mutableStatuses = '&email_delivery_status=in.(pending,queued,failed)';
  const activeFilter = status === 'skipped' ? '' : '&voided_at=is.null&deleted_at=is.null';
  const response = await fetch(`${url}/rest/v1/receipts?id=eq.${encodeURIComponent(id)}${mutableStatuses}${activeFilter}&select=id`, {
    method: 'PATCH',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ email_delivery_status: status, email_last_error: error || null }),
  });
  if (!response.ok) throw new Error(`Receipt status persistence failed (${response.status})`);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Receipt status persistence was not confirmed');
}

async function loadCurrentReceipt(id: string) {
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase receipt lookup is not configured');
  const response = await fetch(`${url}/rest/v1/receipts?id=eq.${encodeURIComponent(id)}&select=*`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error(`Receipt lookup failed (${response.status})`);
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows[0]) throw new Error('Receipt not found');
  return rows[0] as Record<string, unknown>;
}

// The centre's identity (migration 147) and the receipt settings (148), read at each send with the
// service key (plan RTP-r1). Any failure raises before the provider is contacted: the delivery
// workflow then records the e-mail as failed, and « Réessayer l’email » works later.
async function readOne(name: string) {
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase receipt template lookup is not configured');
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) throw new Error(`Receipt template read failed (${name}, ${response.status})`);
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row || typeof row !== 'object') throw new Error(`Receipt template read returned no row (${name})`);
  return row as Record<string, unknown>;
}

// The programmes' names (migration 149, plan EDL-r2), read at each send with the service key. A
// failure raises before the provider is contacted, like the template reads: the e-mail is recorded
// failed and « Réessayer l’email » works later.
async function loadProgrammeReaders() {
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase centre lists lookup is not configured');
  const response = await fetch(`${url}/rest/v1/rpc/get_centre_lists`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) throw new Error(`Centre lists read failed (${response.status})`);
  return programmeReaders(programmeLabelsFrom(await response.json()));
}

async function loadReceiptBranding() {
  const [identity, settings] = await Promise.all([readOne('get_centre_identity'), readOne('get_receipt_settings')]);
  const branding = receiptBranding({ ...identity, status: 'loaded', available: true, logo: null }, settings);
  if (!branding) throw new Error('Receipt template values are not usable');
  return branding;
}

Deno.serve(async (request) => {
  try {
    const expected = Deno.env.get('FUNCTION_AUTH_TOKEN') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const presented = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/, '');
    if (!expected || !presented || !safeEqual(presented, expected)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const payload = await request.json();
    const submitted = payload.record ?? payload.data ?? payload;
    const receiptId = String(submitted?.id || '');
    if (!receiptId) return Response.json({ error: 'Receipt id is required' }, { status: 400 });
    const outcome = await deliverReceiptEmail(receiptId, {
      loadReceipt: loadCurrentReceipt,
      persistStatus: track,
      sendReceipt: async (receipt: Record<string, unknown>) => {
        const apiKey = Deno.env.get('RESEND_API_KEY');
        if (!apiKey) throw new Error('RESEND_API_KEY is not configured');
        const [branding, { programmeName, serviceLine }] = await Promise.all([loadReceiptBranding(), loadProgrammeReaders()]);
        const { subject, html } = receiptEmail(receipt, branding, { programmeName, serviceLine, schoolYear: receipt.school_year_snapshot });
        const resend = new Resend(apiKey);
        const { data, error } = await resend.emails.send({ from: Deno.env.get('RESEND_FROM_ADDRESS') || RECEIPT_FALLBACK_SENDER, to: [String(receipt.email)], subject, html }, { idempotencyKey: `receipt/${receipt.id}` });
        if (error) throw new Error(error.message);
        return data;
      },
    });
    if (outcome.status === 'skipped') return Response.json({ skipped: true, reason: outcome.reason });
    if (outcome.status === 'failed') return Response.json({ error: outcome.error, delivery_status: 'failed' }, { status: 500 });
    if (outcome.status === 'unknown') return Response.json({ error: outcome.error, delivery_status: 'unknown' }, { status: 503 });
    return Response.json({ success: true, sent_to: outcome.receipt.email, id: outcome.providerResult?.id });
  } catch (error) {
    // Lookup/parse failures do not establish the current delivery state, so
    // they are reported without mutating unknown/sent receipts.
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});
