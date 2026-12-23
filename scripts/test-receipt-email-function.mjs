// sendReceiptEmail with the one template (plan RTP-r1, test strategy): the function's own
// index.ts runs in Node 22 (type stripping) with recorders standing in for Deno.env, Deno.serve,
// the REST calls and the provider package (scripts/record-receipt-template-baseline.mjs).
//   - Invariant 1 (e-mail): with the starting identity and receipt settings, every recorded shape
//     gives the recorded sender, recipients, subject, HTML and idempotency key, and the same status
//     update; the named difference: the fallback sender when the sending address is missing.
//   - Invariant 6: an identity or settings read that fails, or returns no usable row, sends
//     nothing and records the e-mail as failed (retryable), before the provider is contacted.
//   - Invariant 7: a second centre's e-mail carries only its own values.
//   - Plan EDL-r2 (PR 2): the programme's name comes from get_centre_lists() read at each send with
//     the service key; with the seed lists every shape equals the recording; a lists read that fails,
//     or answers no programme list, sends nothing and records the e-mail as failed (retryable); a
//     renamed programme shows its new name; a second centre's lists show only its own names.
// Limit (review note 3): this proves the function's code on Node; Production runs it on Deno,
// where toLocaleString('fr-MA') may format amounts differently. The Production proof is step R6.
//   node scripts/test-receipt-email-function.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMAIL_SHAPES, FIXTURE, FUNCTION_ENV, ROOT, runFunction, sendShape } from './record-receipt-template-baseline.mjs';

const baseline = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const seed = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/centre-identity-seed.json'), 'utf8'));
const FN = join(ROOT, 'supabase/functions/sendReceiptEmail');
// The rows the two functions return through PostgREST with the service key.
const IDENTITY_ROW = { ...seed, updated_at: '2026-12-15T11:45:00+00:00', logo_sha256: 'a'.repeat(64), logo_mime: 'image/png', logo_width: 677, logo_height: 369, logo_has_alpha: true, logo_updated_at: null };
const SETTINGS_ROW = { number_prefix: 'EH', header_line1: 'Language Center', header_line2: 'Centre Almaz, Casablanca', prefix_locked: true, updated_at: '2026-12-18T00:00:00+00:00' };
// get_centre_lists() as migration 149 answers it, built from the seed fixture (scripts/fixtures/english-hills-lists.json).
const SEED_LISTS = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/english-hills-lists.json'), 'utf8'));
const LISTS_ANSWER = { ...SEED_LISTS, programmes: SEED_LISTS.programmes.map(({ levels, ...p }) => ({ ...p, levels: (levels || []).map((level, i) => ({ level, active: true, min_age: null, max_age: null, sort_order: (i + 1) * 10, version: 1 })) })) };
const rpc = (identity = [IDENTITY_ROW], settings = [SETTINGS_ROW], lists = LISTS_ANSWER) => {
  const seen = [];
  const rest = async (url, init) => {
    const name = url.replace(`${FUNCTION_ENV.SUPABASE_URL}/rest/v1/rpc/`, '');
    seen.push({ name, method: init.method, auth: init.headers?.Authorization, apikey: init.headers?.apikey, body: init.body });
    const answer = name === 'get_centre_identity' ? identity : name === 'get_receipt_settings' ? settings : name === 'get_centre_lists' ? lists : null;
    if (answer instanceof Response) return answer;
    return answer === null ? new Response('unexpected', { status: 500 }) : Response.json(answer);
  };
  return { rest, seen };
};

// ── 1. English Hills: the recordings, shape by shape ─────────────────────────────
for (const [key, receipt] of Object.entries(EMAIL_SHAPES)) {
  const { rest, seen } = rpc();
  const record = await runFunction(FN, receipt, { rest });
  assert.equal(record.status, 200, `${key}: sent`);
  assert.deepEqual(sendShape(record), baseline.email[key].sends, `${key}: sender, recipients, subject, HTML and idempotency key equal the recording`);
  assert.deepEqual(record.patches, baseline.email[key].patches, `${key}: the same delivery status`);
  assert.deepEqual(seen.map((s) => s.name).sort(), ['get_centre_identity', 'get_centre_lists', 'get_receipt_settings'], `${key}: one read of each`);
  for (const s of seen) {
    assert.equal(s.method, 'POST'); assert.equal(s.auth, `Bearer ${FUNCTION_ENV.SUPABASE_SERVICE_ROLE_KEY}`); assert.equal(s.apikey, FUNCTION_ENV.SUPABASE_SERVICE_ROLE_KEY);
  }
}
console.log(`PASS e-mail with the seed: ${Object.keys(EMAIL_SHAPES).length} shapes equal the recordings (sender, recipients, subject, HTML, idempotency key, status)`);

// The named difference: the fallback sender, used only when RESEND_FROM_ADDRESS is missing.
{
  const { rest } = rpc();
  const record = await runFunction(FN, EMAIL_SHAPES.full, { rest, env: { ...FUNCTION_ENV, RESEND_FROM_ADDRESS: undefined } });
  const [got] = sendShape(record); const [want] = baseline.email.fullFallbackSender.sends;
  assert.equal(want.from, 'English Hills Language Center <onboarding@resend.dev>', 'the recorded fallback');
  assert.equal(got.from, 'Espace en ligne <onboarding@resend.dev>', 'the neutral fallback of src/lib/email.js');
  assert.deepEqual({ ...got, from: want.from }, want, 'everything else equal');
  console.log('PASS the fallback sender is the neutral one (named difference); the rest of that e-mail equals the recording');
}

// ── 2. Unreadable identity or settings: nothing sent, failed, retryable (invariant 6) ──
const failures = [
  ['identity answers 500', new Response('boom', { status: 500 }), [SETTINGS_ROW]],
  ['identity answers 401', new Response('no', { status: 401 }), [SETTINGS_ROW]],
  ['identity returns no row', [], [SETTINGS_ROW]],
  ['identity has no name', [{ ...IDENTITY_ROW, name: '' }], [SETTINGS_ROW]],
  ['settings answer 500', [IDENTITY_ROW], new Response('boom', { status: 500 })],
  ['settings return no row', [IDENTITY_ROW], []],
  ['settings without a prefix', [IDENTITY_ROW], [{ header_line1: '', header_line2: '' }]],
];
for (const [label, identity, settings] of failures) {
  const { rest } = rpc(identity, settings);
  const record = await runFunction(FN, EMAIL_SHAPES.full, { rest });
  assert.equal(record.sent.length, 0, `${label}: the provider is never contacted`);
  assert.equal(record.status, 500, `${label}: answered as failed`);
  assert.equal(record.body.delivery_status, 'failed', label);
  assert.equal(record.patches.length, 1, label);
  assert.equal(record.patches[0].email_delivery_status, 'failed', `${label}: recorded failed, so « Réessayer l’email » works`);
  assert.match(record.patches[0].email_last_error, /Receipt template/, `${label}: the error names the template read`);
  assert.doesNotMatch(record.patches[0].email_last_error, /English Hills|Casablanca|@/, `${label}: no identity value in the error`);
}
console.log(`PASS ${failures.length} unreadable identity or settings cases: nothing sent, e-mail recorded failed (retryable), no identity value in the error`);

// ── 2b. Unreadable lists (plan EDL-r2): nothing sent, failed, retryable ─────────────
const listFailures = [
  ['lists answer 500', new Response('boom', { status: 500 })],
  ['lists answer 401', new Response('no', { status: 401 })],
  ['lists answer null', null],
  ['lists without programmes', { age_bands: [], terms: [] }],
  ['lists answer an array', []],
];
for (const [label, lists] of listFailures) {
  const { rest } = rpc([IDENTITY_ROW], [SETTINGS_ROW], lists === null ? Response.json(null) : lists);
  const record = await runFunction(FN, EMAIL_SHAPES.full, { rest });
  assert.equal(record.sent.length, 0, `${label}: the provider is never contacted`);
  assert.equal(record.status, 500, `${label}: answered as failed`);
  assert.equal(record.body.delivery_status, 'failed', label);
  assert.equal(record.patches.length, 1, label);
  assert.equal(record.patches[0].email_delivery_status, 'failed', `${label}: recorded failed, so « Réessayer l’email » works`);
  assert.match(record.patches[0].email_last_error, /Centre lists/, `${label}: the error names the lists read`);
}
console.log(`PASS ${listFailures.length} unreadable lists cases: nothing sent, e-mail recorded failed (retryable)`);

// ── 2c. A renamed programme reads with its new name; no typed name remains ──────────
{
  const renamed = { ...LISTS_ANSWER, programmes: LISTS_ANSWER.programmes.map((p) => (p.code === EMAIL_SHAPES.full.session_type ? { ...p, label: 'Parcours renommé' } : p)) };
  const { rest } = rpc([IDENTITY_ROW], [SETTINGS_ROW], renamed);
  const [sent] = sendShape(await runFunction(FN, EMAIL_SHAPES.full, { rest }));
  const before = LISTS_ANSWER.programmes.find((p) => p.code === EMAIL_SHAPES.full.session_type).label;
  assert.ok(sent.html.includes('Parcours renommé') && !sent.html.includes(before), 'the e-mail shows the programme\'s current name');
  const source = readFileSync(join(FN, 'programmeLabels.mjs'), 'utf8') + readFileSync(join(FN, 'index.ts'), 'utf8');
  for (const p of SEED_LISTS.programmes.filter((x) => !['Other', 'Legacy', 'Online', 'Online One-to-One'].includes(x.code))) {
    assert.ok(!source.includes(`'${p.label}'`) && !source.includes(`'${p.code}'`), `no typed copy of « ${p.code} » in the function`);
  }
  console.log('PASS a renamed programme shows its new name in the e-mail; the function holds no typed programme name');
}
// ── 3. A second centre: only its own values (invariant 7) ─────────────────────────
{
  const identity = { ...IDENTITY_ROW, name: 'Institut Synthétique Atlas', short_name: 'Atlas', tagline: 'Apprendre ensemble', city: 'Rabat',
    email: 'contact@atlas.example', phone1: '', whatsapp: '', address: 'Rue Synthétique 1', website: '', hours_text: '' };
  const atlasLists = { programmes: [{ code: 'ATL-GEN', label: 'Anglais général Atlas', levels: [] }], age_bands: [], terms: [] };
  const { rest } = rpc([identity], [{ ...SETTINGS_ROW, number_prefix: 'ATL', header_line1: '', header_line2: 'Rabat' }], atlasLists);
  const record = await runFunction(FN, { ...EMAIL_SHAPES.full, receipt_number: 'ATL-2026-00001', session_type: 'ATL-GEN', service_description: 'ATL-GEN · 2026/2027' }, { rest });
  const [sent] = sendShape(record);
  assert.ok(sent.html.includes('Anglais général Atlas · 2026/2027'), 'second centre: its own programme name');
  for (const forbidden of ['English Hills', 'Casablanca', 'EH-', ...SEED_LISTS.programmes.filter((x) => !['Other', 'Legacy', 'Online', 'Online One-to-One'].includes(x.code)).map((x) => x.label)]) {
    assert.ok(!sent.html.includes(forbidden) && !sent.subject.includes(forbidden), `second centre: no « ${forbidden} »`);
  }
  assert.ok(sent.html.includes('<h1 style="margin:0;font-size:20px">Institut Synthétique Atlas</h1>'));
  assert.ok(sent.html.includes('Institut Synthétique Atlas — Rabat'));
  assert.equal(sent.subject, 'Confirmation de paiement — Reçu N° ATL-2026-00001');
  // Untrusted text is escaped.
  const { rest: rest2 } = rpc([{ ...identity, name: 'Atlas <script>"&\'' }], [SETTINGS_ROW]);
  const [escaped] = sendShape(await runFunction(FN, EMAIL_SHAPES.full, { rest: rest2 }));
  assert.ok(escaped.html.includes('Atlas &lt;script&gt;&quot;&amp;&#39;') && !escaped.html.includes('<script>'), 'identity values are escaped in the HTML');
  console.log('PASS second centre e-mail: only its own name and city, its own number; identity values escaped');
}
console.log('PASS receipt e-mail function (RTP-r1) — on Node 22; Production runs Deno (review note 3, proof at step R6)');
