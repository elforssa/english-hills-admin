// Module switches for server routes (plan MSW-r2, layer 6) — SERVER ONLY.
// The switches are read with the privileged client, server-side, before any other work.
// A failed read fails closed: the route answers 503 and does nothing.
import 'server-only';
import { getServiceRoleClient } from '@/lib/supabase-admin';
import { effectiveModules, isModuleOn } from '@/lib/modules.mjs';

/** → true | false, or null when the switches cannot be read. */
export async function serverModuleOn(key) {
  try {
    const { data, error } = await getServiceRoleClient().rpc('get_module_switches');
    if (error || !Array.isArray(data)) return null;
    return isModuleOn(effectiveModules(data), key);
  } catch { return null; }
}

const noStore = { 'Cache-Control': 'no-store' };
export const moduleUnavailable = () => Response.json({ error: 'Service indisponible. Réessayez plus tard.' }, { status: 503, headers: noStore });
// A call made by a signed-in person: the module does not exist for this centre.
export const moduleOff = () => Response.json({ error: 'Module désactivé.' }, { status: 404, headers: noStore });
// A call made by a scheduler or worker token: a deliberate off is not a failure.
export const moduleSkipped = () => Response.json({ skipped: true, reason: 'module_off' }, { status: 200, headers: noStore });

/** For a route called by people: null when the module is on, else the answer to return. */
export async function personGate(key) {
  const on = await serverModuleOn(key);
  return on === null ? moduleUnavailable() : on ? null : moduleOff();
}
/** For a route called by a scheduler or worker: null when on, else the quiet skip. */
export async function schedulerGate(key) {
  const on = await serverModuleOn(key);
  return on === null ? moduleUnavailable() : on ? null : moduleSkipped();
}
