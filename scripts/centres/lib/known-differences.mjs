// Known differences from a clean build (plan NCS-r3, « Implementation record — known trigger difference »,
// 2026-12-27, and « Implementation record — the known difference on a centre of any kind », 2026-12-27).
// ONE rule, in this file only: every comparison of the catalogue with a clean build (status, baseline,
// centres update U0/U3/U4–U7 and the « upgraded » completion, the wrapper's R2_PRE_DIGEST and
// R2_POST_DIGEST, centres new's build at every ceiling, catch-up and proof) takes it from here, and the
// wrapper's SQL is rendered from it.
//
// Decisions (plan record and OWNER_DECISIONS, 2026-12-27). Asked by the coordinator to accept exactly these
// three rules as a known difference on the home centre and still stop for anything else, the owner answered
// « Yes, start it ». Asked « Accept the three storage rules on new centres too, and start that fix? », the
// owner answered « Yes, start it ». Migration 077 creates the trigger receptionist_no_truncate on every
// table of public and storage on which `authenticated` holds TRUNCATE. Whether a platform grants that on
// storage depends on the platform: the hosted platform did when the home centre received 077, the local
// image of 2026-12-27 does not, GitHub Verify's fresh stack does. A centre built on a granting platform
// therefore holds the three from 077 on, whatever its kind. The triggers are wanted (they stop a
// receptionist from emptying a table): they are never removed.
//
// What is accepted, and only that:
//   - for a centre of a known kind (home, demo or client); a missing or unknown kind is refused;
//   - the trigger digest holding exactly these three entries, each with its exact definition (table,
//     event, function) and enabled state `O` (enabled, origin), and everything else of that digest equal to
//     the clean build (count and MD5 of the other entries);
//   - reported on its own line, never silently.
// A centre without them equals the clean build exactly. Anything else stays a difference: another trigger,
// one of the three disabled or altered, only one or two of them, or a difference in another digest. A
// release that adds, removes or changes one of the three is caught: the wrapper keeps the form found before
// the migration and refuses another after it (R2_POST_DIGEST), and update's own comparisons do the same.
// Once a state record exists, a loss, disabling or change of a guard is a drift against it, on every kind.
import { createHash } from 'node:crypto';

const md5 = text => createHash('md5').update(text).digest('hex');

const guard = table => Object.freeze({
  identity: `storage.${table}.receptionist_no_truncate`,
  table: `storage.${table}`,
  event: 'BEFORE TRUNCATE, FOR EACH STATEMENT',
  function: 'role_security.block_receptionist_truncate()',
  enabled: 'O',
  // pg_get_triggerdef under the digest's search path (pg_catalog, pg_temp), read on a private local stack
  // (2026-12-27) after creating the trigger exactly as 077 does; restore_post.sql recreates the same three.
  definition: `CREATE TRIGGER receptionist_no_truncate BEFORE TRUNCATE ON storage.${table} FOR EACH STATEMENT EXECUTE FUNCTION role_security.block_receptionist_truncate()`,
});

export const KNOWN_TRIGGERS = Object.freeze({
  what: 'the three storage TRUNCATE guards of migration 077',
  decided: 'owner, 2026-12-27',
  // Every kind the register knows (lib/register.mjs): the list stays so that a centre without a kind, or
  // with a kind the register does not know, is never accepted.
  kinds: Object.freeze(['home', 'demo', 'client']),
  digest: 'triggers',
  entries: Object.freeze(['buckets', 'buckets_analytics', 'objects'].map(guard)),
});

// Each entry as the trigger digest prints it: « <schema>.<table>.<trigger>=<md5 of the definition>|<enabled> ».
export const KNOWN_LINES = Object.freeze(KNOWN_TRIGGERS.entries.map(e => `${e.identity}=${md5(e.definition)}|${e.enabled}`));
const IDENTITIES = KNOWN_TRIGGERS.entries.map(e => e.identity);

export const knownAllowed = centre => KNOWN_TRIGGERS.kinds.includes(centre?.kind);

// The trigger digest's entries, in its own order, checked against its count and MD5 (the digest prints both
// from the same rows; a mismatch is refused by the caller).
export const entriesAgree = d => Array.isArray(d?.entries) && d.entries.length === d.count && md5(d.entries.join('\n')) === d.md5;

// The trigger digest without the three entries, when all three are there exactly; otherwise null.
export function withoutKnown(d) {
  if (!Array.isArray(d?.entries) || !KNOWN_LINES.every(l => d.entries.includes(l))) return null;
  const rest = d.entries.filter(l => !KNOWN_LINES.includes(l));
  return { count: rest.length, md5: md5(rest.join('\n')) };
}

// The trigger digest of a clean build WITH the three entries added (for a record taken on a centre that
// holds them), from the clean build's own entries; null when the clean build's file has no entries.
export function withKnown(reference) {
  if (!Array.isArray(reference?.entries)) return null;
  const key = l => l.slice(0, l.indexOf('='));
  const all = [...reference.entries, ...KNOWN_LINES].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return { count: all.length, md5: md5(all.join('\n')) };
}

// The trigger digest against a clean build. Returns { equal, known, note }: equal when it is the clean build
// exactly, or (allowKnown) the clean build plus exactly the three entries; `known` says which; `note`
// explains a refusal that involves the three.
export function compareTriggers(observed, reference, { allowKnown = false } = {}) {
  if (observed.count === reference.count && observed.md5 === reference.md5) return { equal: true, known: false };
  if ((reference.keys || []).some(k => IDENTITIES.includes(k))) return { equal: false, known: false };
  const rest = withoutKnown(observed);
  const restEqual = rest && rest.count === reference.count && rest.md5 === reference.md5;
  if (restEqual && allowKnown) return { equal: true, known: true };
  if (restEqual) return { equal: false, known: false, note: `it holds ${KNOWN_TRIGGERS.what}, a known difference accepted only for a centre of a known kind (home, demo, client)` };
  const present = IDENTITIES.filter(k => (observed.keys || []).includes(k));
  const exact = Array.isArray(observed.entries) ? KNOWN_LINES.filter(l => observed.entries.includes(l)).length : 0;
  if (present.length) return { equal: false, known: false, note: `${present.length} of the three storage TRUNCATE guards present, ${exact} exact (definition and enabled state): the known difference is accepted only whole and exact, with nothing else different` };
  return { equal: false, known: false };
}

export const knownLine = () => `digest triggers holds ${KNOWN_TRIGGERS.what} (${KNOWN_TRIGGERS.entries.map(e => e.table).join(', ')}), each exact and enabled: a known difference (${KNOWN_TRIGGERS.decided}); everything else equals the clean build`;

// The same rule inside the wrapper (plpgsql, in a DO block declaring v_digest jsonb and v_known boolean).
// When all three entries are there exactly, the digest is compared without them and v_known is true. Only
// rendered when the clean build itself holds none of the three (`reference` keys).
const lit = s => `'${String(s).replace(/'/g, "''")}'`;
export function knownTriggersSql(reference, indent) {
  if ((reference.keys || []).some(k => IDENTITIES.includes(k))) return `${indent}v_known := false;`;
  const set = `array[${KNOWN_LINES.map(lit).join(', ')}]::text[]`;
  return `${indent}-- the known difference (${KNOWN_TRIGGERS.decided}): ${KNOWN_TRIGGERS.what}, exactly, compared without them
${indent}v_known := (select count(*) from jsonb_array_elements_text(v_digest->'entries') e where e = any(${set})) = ${KNOWN_LINES.length};
${indent}if v_known then
${indent}  v_digest := jsonb_build_object('count', (v_digest->>'count')::bigint - ${KNOWN_LINES.length}, 'md5', md5(coalesce((select string_agg(e, E'\\n' order by i)
${indent}    from jsonb_array_elements_text(v_digest->'entries') with ordinality x(e, i) where e <> all(${set})), '')));
${indent}end if;`;
}

// The tables of public and storage on which `authenticated` holds TRUNCATE with no enabled guard: what
// 077 protects. Any such table is a difference (never accepted): a receptionist could empty it.
export const UNGUARDED_SQL = `set transaction read only;
select coalesce(json_agg(format('%I.%I', n.nspname, c.relname) order by n.nspname, c.relname), '[]'::json)::text
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage') and c.relkind = 'r' and pg_catalog.has_table_privilege('authenticated', c.oid, 'TRUNCATE')
  and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = 'receptionist_no_truncate' and t.tgenabled <> 'D');`;
