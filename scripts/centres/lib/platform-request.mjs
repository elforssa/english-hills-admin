// One HTTPS request to Supabase's query interface, sent from a child process so that the database
// transport stays synchronous (plan NCS-r3, « Implementation record — hosted database transport »).
//
// The parent (transport.mjs) writes {url, body, timeoutMs} on standard input and gives the token in the
// child's environment only (never on a command line). The child sends the request ONCE (no retry, no
// redirect) and prints one JSON line: {status, text} when an answer came back whole, or
// {failure, detail} when it did not. `failure` is « unreachable » only when the request certainly never
// left (name not found, connection refused); every other failure is « lost »: the request may have
// reached the database, so its outcome is unknown and the caller must never send it again blindly.
// Nothing printed holds the token; error messages of the network library are never passed on.
import { pathToFileURL } from 'node:url';

export const QUERY_URL_PREFIX = 'https://api.supabase.com/v1/projects/';
const NOT_SENT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']);

export async function sendOnce({ url, body, token, timeoutMs = 570000, fetchImpl = globalThis.fetch }) {
  if (typeof url !== 'string' || !url.startsWith(QUERY_URL_PREFIX) || !/^\/?[a-z]{20}\/database\/query(\/read-only)?$/.test(url.slice(QUERY_URL_PREFIX.length))) {
    return { failure: 'unreachable', detail: 'not a query address of the platform; nothing was sent' };
  }
  if (!token) return { failure: 'unreachable', detail: 'no token; nothing was sent' };
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST', redirect: 'error', body,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const code = error?.cause?.code ?? error?.code;
    if (NOT_SENT.has(code)) return { failure: 'unreachable', detail: 'the platform could not be reached; nothing was sent' };
    return { failure: 'lost', detail: error?.name === 'TimeoutError' ? 'timeout' : 'connection lost' };
  }
  let text;
  try { text = await res.text(); } catch { return { failure: 'lost', status: res.status, detail: 'answer interrupted' }; }
  return { status: res.status, text };
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  let req;
  try { req = JSON.parse(input); } catch { req = {}; }
  const answer = await sendOnce({ url: req.url, body: req.body, timeoutMs: req.timeoutMs, token: process.env.SUPABASE_ACCESS_TOKEN });
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
