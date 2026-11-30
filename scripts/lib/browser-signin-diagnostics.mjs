// Sign-in failure diagnostics for the browser test scripts (test-side only; Tier 2).
//
// recordSignInDiagnostics(browser) listens on every Playwright BrowserContext the browser opens and keeps,
// in memory, what would explain a failed sign-in: console errors and warnings, page errors,
// failed requests and every non-2xx response from /rest/v1/profiles and /auth/v1/*.
// printSignInDiagnostics() prints that record, the final URL of every open page and which
// screen was showing; scripts call it from their failure path only, so a passing run prints
// nothing. Neither function changes navigation, waits, timeouts or assertions, and the print
// never throws: a failing run still fails with its original error.
//
// The output goes to CI logs, so it is redacted rather than trusted: no headers or cookies
// are ever read, query-string values are dropped, and tokens, JWTs and e-mail addresses are
// masked. Response bodies contribute only their error fields (code, message, hint, …).

const MAX_EVENTS = 200;
const TEXT_LIMIT = 300;
const BODY_LIMIT = 200;
const recorded = new Set();

const SIGNIN_PATH = /^\/(rest\/v1\/profiles\/?$|auth\/v1\/)/;
const ERROR_FIELDS = ['code', 'error_code', 'error', 'error_description', 'msg', 'message', 'hint', 'details'];

// Path plus query keys only: « /rest/v1/profiles?select=…&id=… ».
export function safeUrl(raw) {
  try {
    const url = new URL(raw);
    const keys = [...new Set(url.searchParams.keys())];
    return url.host + url.pathname + (keys.length ? '?' + keys.map(key => redact(key) + '=…').join('&') : '');
  } catch {
    return '[unparsable url]';
  }
}

export function redact(value, limit = TEXT_LIMIT) {
  let text = String(value ?? '');
  text = text.replace(/https?:\/\/[^\s"'<>)]+/g, match => safeUrl(match));
  text = text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]*)?/g, '[jwt]');
  text = text.replace(/\b(bearer|basic)\s+[^\s"',;]+/gi, '$1 [redacted]');
  text = text.replace(/\b(access_token|refresh_token|provider_token|token|apikey|api_key|password|authorization|cookie)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi, '$1$2[redacted]');
  text = text.replace(/\bsb-[A-Za-z0-9-]*-auth-token[^\s;,]*/g, '[auth-cookie]');
  // Personal fields an app log line may echo from a response body (« full_name: … »).
  text = text.replace(/\b(full_name|display_name|first_name|last_name|learner_name|email|phone|phone_number)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^,;}\]\n]*)/gi, '$1$2[redacted]');
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
  text = text.replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[opaque]');
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > limit ? text.slice(0, limit) + '…' : text;
}

function bodyExcerpt(text) {
  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const picked = Object.fromEntries(ERROR_FIELDS.filter(key => data[key] != null).map(key => [key, typeof data[key] === 'object' ? JSON.stringify(data[key]) : data[key]]));
      return Object.keys(picked).length ? redact(JSON.stringify(picked), BODY_LIMIT) : '[json without error fields]';
    }
    return '[json ' + (Array.isArray(data) ? 'array' : typeof data) + ']';
  } catch {
    return text ? redact(text, BODY_LIMIT) : '[empty]';
  }
}

const pagePath = page => {
  try { return new URL(page.url()).pathname; } catch { return '?'; }
};

// Accepts a Browser (every context it opens from now on is recorded; returns the browser) or
// a BrowserContext (recorded at once; returns the context). Nothing about either changes.
export function recordSignInDiagnostics(target, label) {
  if (typeof target?.newContext === 'function') {
    const name = label || target.browserType().name();
    const newContext = target.newContext.bind(target);
    target.newContext = async (...args) => recordContext(await newContext(...args), name);
    return target;
  }
  return recordContext(target, label || 'browser');
}

function recordContext(context, label) {
  const entry = { label, context, started: Date.now(), events: [], dropped: 0, statuses: {}, pending: new Set() };
  const push = (kind, text, at = Date.now() - entry.started) => {
    entry.events.push({ at, text: `+${at}ms ${kind} ${text}` });
    if (entry.events.length > MAX_EVENTS) { entry.events.shift(); entry.dropped++; }
  };
  const guard = handler => (...args) => { try { handler(...args); } catch (error) { push('diagnostics-error', redact(error?.message)); } };
  context.on('console', guard(message => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const page = message.page();
    push('console.' + type, (page ? pagePath(page) + ' ' : '') + redact(message.text()));
  }));
  context.on('weberror', guard(webError => {
    const error = webError.error();
    const page = webError.page();
    push('pageerror', (page ? pagePath(page) + ' ' : '') + redact(`${error?.name || 'Error'}: ${error?.message || error}`));
  }));
  context.on('requestfailed', guard(request => {
    push('requestfailed', `${request.method()} ${safeUrl(request.url())} ${redact(request.failure()?.errorText || 'unknown')}`);
  }));
  context.on('response', guard(response => {
    let path;
    try { path = new URL(response.url()).pathname; } catch { return; }
    if (!SIGNIN_PATH.test(path)) return;
    const status = response.status();
    const key = `${response.request().method()} ${path.startsWith('/auth/') ? path : '/rest/v1/profiles'} ${status}`;
    entry.statuses[key] = (entry.statuses[key] || 0) + 1;
    if (status >= 200 && status < 300) return;
    const at = Date.now() - entry.started;
    const method = response.request().method();
    const work = response.text().then(bodyExcerpt, () => '[body unavailable]')
      .then(excerpt => push('response', `${method} ${safeUrl(response.url())} ${status} ${excerpt}`, at));
    entry.pending.add(work);
    work.finally(() => entry.pending.delete(work));
  }));
  context.on('close', () => recorded.delete(entry));
  recorded.add(entry);
  return context;
}

const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(undefined), ms).unref())]);

async function screenState(page) {
  return within(page.evaluate(() => {
    const headings = [...document.querySelectorAll('h1')].map(node => node.textContent.trim());
    const connection = headings.find(text => text.startsWith('Connexion impossible'));
    return {
      connection: connection ? (connection.includes('nouvel essai') ? 'middleware retry page' : '« Connexion impossible » screen') : null,
      loginForm: Boolean(document.querySelector('input[type="password"]')),
      alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.innerText.trim()).filter(Boolean),
    };
  }).catch(error => ({ error: error?.message })), 3000);
}

export async function printSignInDiagnostics() {
  try {
    for (const entry of recorded) {
      await within(Promise.allSettled([...entry.pending]), 3000);
      const lines = [`SIGNIN_DIAGNOSTICS ${entry.label}: ${entry.events.length} event(s)${entry.dropped ? `, ${entry.dropped} older dropped` : ''}`];
      const statuses = Object.entries(entry.statuses).map(([key, count]) => `${key} ×${count}`);
      lines.push('  profiles/auth responses: ' + (statuses.length ? statuses.join(', ') : 'none'));
      for (const page of entry.context.pages()) {
        if (page.isClosed()) continue;
        const state = await screenState(page);
        lines.push(`  page: final URL ${safeUrl(page.url())}`);
        if (!state) lines.push('  page: screen state timed out');
        else if (state.error) lines.push('  page: screen state unavailable: ' + redact(state.error));
        else lines.push(`  page: connection screen: ${state.connection || 'no'}; login form: ${state.loginForm ? 'yes' : 'no'}${state.alerts.length ? '; alerts: ' + state.alerts.map(text => redact(text, 160)).join(' | ') : ''}`);
      }
      for (const event of [...entry.events].sort((a, b) => a.at - b.at)) lines.push('  ' + event.text);
      console.error(lines.join('\n'));
    }
  } catch (error) {
    console.error('SIGNIN_DIAGNOSTICS unavailable:', redact(error?.message));
  }
}
