'use client';

import { importedStudentStatus } from '@/lib/enrollmentWorkflow.mjs';

// =============================================================================
// /students/import — bulk-create students from a CSV.
//
// Flow:
//   1. User pastes CSV text OR drops a .csv file. We parse client-side.
//   2. Each row is normalised + validated. Errors stay in the preview so
//      the admin can fix the file before committing.
//   3. On "Importer", rows are inserted one-by-one with createStudentOnce
//      (so per-row errors are isolated and the rest of the batch still
//      lands). Each row's learner id is derived from the file text and its
//      CSV line (REL-4): the same file re-sends the same ids, so rows that
//      already went in are replays. Only pending and failed rows are sent; a
//      finished import is locked until another file is chosen. On success we
//      invalidate the Student query cache so the list page picks up the rows.
//
// Column mapping is fixed (case-insensitive header match) — see HEADER_MAP.
// =============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { toast } from 'sonner';
import { ArrowLeft, Upload, FileText, CheckCircle, AlertTriangle, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { parseCsv } from '@/utils/parseCsv';
import { getBrowserClient } from '@/lib/supabase';
import { createStudentOnce } from '@/lib/studentCreate.mjs';
import { checkPhone } from '@/lib/phone.mjs';
import { strongMatches } from '@/lib/people.mjs';
import { IDENTICAL_FILE_WARNING, IMPORT_FINISHED, categoryProblem, csvLine, failedLines, importFailureReason, importFinished, importListValue, importSampleCsv, rowIdentities, rowStatus, rowsToSend } from '@/lib/studentImport.mjs';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';
import ListsNotice from '@/lib/lists/ListsNotice';
import { FREE_LINE, ageBandCodes, allLevels, defaultProgramme, levelsFor, listsRefusal, sessionTypes } from '@/lib/lists/centreLists.mjs';
import { invalidateAfterLearnerSave } from '@/lib/cacheInvalidation.mjs';
import { ageCategoryLabel, dossierLabel } from '@/lib/ui/presentation.mjs';

const STATUSES = ['Prospect','Enrolled','Trial','Inactive','Alumni'];

// Accept multiple header spellings so a teacher's spreadsheet works without
// renaming columns. Keys are normalised (lowercase, no spaces, no accents).
const HEADER_MAP = {
  nom:            'full_name',
  name:           'full_name',
  fullname:       'full_name',
  nomprenom:      'full_name',
  email:          'email',
  parentemail:    'parent_email',
  emailparent:    'parent_email',
  telephone:      'telephone',
  phone:          'telephone',
  tel:            'telephone',
  datenaissance:  'date_naissance',
  birthdate:      'date_naissance',
  niveau:         'niveau_cefr',
  level:          'niveau_cefr',
  cefr:           'niveau_cefr',
  niveaucefr:     'niveau_cefr',   // the template's own header (« niveau_cefr »)
  categorie:      'age_category',
  category:       'age_category',
  agecategorie:   'age_category',
  agecategory:    'age_category',  // the template's own header (« age_category »)
  session:        'session_type',
  sessiontype:    'session_type',
  statut:         'status',
  status:         'status',
  notes:          'notes',
};

function normaliseHeader(h) {
  return h
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/[^a-z0-9]/g, '');
}

// The row check reads the centre's lists (plan EDL-r2): a programme, a level and an age band of the lists.
const studentRow = (lists) => z.object({
  full_name:      z.string().min(1, 'Nom requis').max(120),
  email:          z.string().email('Email invalide').or(z.literal('')).optional(),
  parent_email:   z.string().email('Email parent invalide').or(z.literal('')).optional(),
  telephone:      z.string().max(40).optional(),
  date_naissance: z.string()
                    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format YYYY-MM-DD')
                    .or(z.literal('')).optional(),
  niveau_cefr:    z.enum([...new Set([...allLevels(lists), ...levelsFor(lists, FREE_LINE)])]).or(z.literal('')).optional(),
  age_category:   z.enum(ageBandCodes(lists)).or(z.literal('')).optional(),
  session_type:   z.enum(sessionTypes(lists)).or(z.literal('')).optional(),
  status:         z.enum(STATUSES).or(z.literal('')).optional(),
  notes:          z.string().max(2000).optional(),
}).superRefine((data, ctx) => {
  const session = data.session_type || defaultProgramme(lists);
  if (data.niveau_cefr && !levelsFor(lists, session).includes(data.niveau_cefr)) {
    ctx.addIssue({
      code: 'custom',
      path: ['niveau_cefr'],
      message: `Niveau incompatible avec la session ${session}`,
    });
  }
});

function rowsFromCsv(text) {
  const { headers, rows } = parseCsv(text);
  if (headers.length === 0) return { mapped: [], unknownHeaders: [], missingName: true };

  // Build header → student field map.
  const fieldFor = {};
  const unknown = [];
  headers.forEach(h => {
    const key = HEADER_MAP[normaliseHeader(h)];
    if (key) fieldFor[h] = key;
    else unknown.push(h);
  });

  if (!Object.values(fieldFor).includes('full_name')) {
    return { mapped: [], unknownHeaders: unknown, missingName: true };
  }

  const mapped = rows.map(raw => {
    const row = {};
    for (const [h, value] of Object.entries(raw)) {
      const field = fieldFor[h];
      if (field) row[field] = value;
    }
    return row;
  });

  return { mapped, unknownHeaders: unknown, missingName: false };
}

function validateRows(rawRows, lists) {
  // Lists loading or unreadable: every row says so and nothing is sent (invariant 11).
  const refusal = listsRefusal(lists);
  if (refusal) return rawRows.map((row, idx) => ({ idx, ok: false, data: row, errors: [refusal] }));
  const StudentRow = studentRow(lists);
  return rawRows.map((row, idx) => {
    const parsed = StudentRow.safeParse({ ...row, session_type: importListValue(lists, 'session_type', row.session_type), age_category: importListValue(lists, 'age_category', row.age_category) });
    if (parsed.success) {
      // Strip empty optional strings so they land as NULL in Postgres.
      const data = {};
      for (const [k, v] of Object.entries(parsed.data)) {
        if (v === '' || v === undefined) continue;
        data[k] = v;
      }
      // §5.1 (139): an invalid or placeholder phone is a row error, never stored.
      const phone = checkPhone(data.telephone);
      if (!phone.ok) return { idx, ok: false, data: row, errors: [`telephone: ${phone.error}`] };
      const category = categoryProblem(data, lists);
      if (category) return { idx, ok: false, data: row, errors: [category] };
      // D3-A: Enrolled/Trial rows import as Prospect; an enrollment confirms them.
      const requested = data.status;
      data.status = importedStudentStatus(requested);
      return { idx, ok: true, data, coerced: Boolean(requested) && requested !== data.status };
    }
    return {
      idx, ok: false, data: row,
      errors: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`),
    };
  });
}


export default function StudentImportPage() {
  const lists = useCentreLists();
  const [csvText, setCsvText]     = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress]   = useState({ done: 0, total: 0, failed: 0 });
  // Row ids for the current text, and per-line import status (reset by a new text).
  const [identity, setIdentity]   = useState(null);
  const [statuses, setStatuses]   = useState({});
  const fileRef = useRef(null);
  // §5.2 dry run: strong matches per line (same phone, or same name and birth date).
  // A line with matches is created only with an explicit « Créer quand même ».
  const [dryRun, setDryRun] = useState(null), [checking, setChecking] = useState(false), [choices, setChoices] = useState({});

  const queryClient = useQueryClient();

  const parsed = useMemo(() => {
    if (!csvText.trim()) return null;
    const { mapped, unknownHeaders, missingName } = rowsFromCsv(csvText);
    if (missingName) {
      return { fatal: 'Aucune colonne "Nom" / "full_name" détectée.', unknownHeaders };
    }
    return {
      unknownHeaders,
      rows: validateRows(mapped, lists),
    };
  }, [csvText, lists]);

  useEffect(() => {
    setStatuses({});
    setIdentity(null);
    setDryRun(null);
    setChoices({});
    if (!parsed?.rows) return undefined;
    let active = true;
    rowIdentities(csvText, parsed.rows).then(ids => { if (active) setIdentity({ text: csvText, ids }); })
      .catch(() => { if (active) toast.error('Identifiants d’import indisponibles dans ce navigateur.'); });
    return () => { active = false; };
  }, [csvText, parsed]);
  const ready = identity?.text === csvText;
  const finished = Boolean(parsed?.rows) && importFinished(parsed.rows, statuses);
  const failures = failedLines(statuses);

  const stats = useMemo(() => {
    if (!parsed?.rows) return null;
    return {
      total:   parsed.rows.length,
      valid:   parsed.rows.filter(r => r.ok).length,
      invalid: parsed.rows.filter(r => !r.ok).length,
    };
  }, [parsed]);

  function handleFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Fichier trop volumineux (max 5 Mo).');
      return;
    }
    const reader = new FileReader();
    reader.onload = e => setCsvText(String(e.target?.result || ''));
    reader.onerror = () => toast.error('Lecture du fichier échouée.');
    reader.readAsText(file, 'utf-8');
  }

  async function checkDuplicates() {
    if (!parsed?.rows) return;
    setChecking(true);
    const client = getBrowserClient();
    const found = {};
    try {
      for (const row of parsed.rows.filter(r => r.ok)) {
        const { data, error } = await client.rpc('find_people', { p_query: '', p_phone: row.data.telephone || null,
          p_name: row.data.full_name || null, p_birth: row.data.date_naissance || null, p_limit: 5 });
        if (error) throw error;
        const strong = strongMatches(data);
        if (strong.length) found[csvLine(row)] = strong;
      }
      setDryRun({ text: csvText, found });
    } catch { toast.error('Vérification des doublons impossible. Réessayez.'); }
    finally { setChecking(false); }
  }
  const checked = dryRun?.text === csvText;
  const held = line => checked && dryRun.found[line] && choices[line] !== 'create';

  async function handleImport() {
    if (listsRefusal(lists)) { toast.error(listsRefusal(lists)); return; }
    if (!parsed?.rows || stats.valid === 0 || !ready || finished || !checked) return;
    const pending = rowsToSend(parsed.rows, statuses).filter(row => !held(csvLine(row)));
    const client = getBrowserClient();
    setImporting(true);
    setProgress({ done: 0, total: pending.length, failed: 0 });

    let done = 0;
    let failed = 0;
    const next = { ...statuses };
    // Sequential rather than Promise.all so RLS / unique-constraint errors
    // don't take down the whole batch and so the progress bar advances.
    for (const row of pending) {
      const line = csvLine(row);
      try {
        next[line] = rowStatus(await createStudentOnce(client, identity.ids[line], row.data));
        // The explicit « Créer quand même » is recorded as « Personne différente ».
        if (next[line].state === 'imported' && dryRun.found[line]) {
          await client.rpc('record_person_match_decisions', { p_subject_kind: 'student', p_subject_id: identity.ids[line],
            p_decisions: dryRun.found[line].map(m => ({ kind: m.kind, id: m.id, decision: 'different_people' })) });
        }
      } catch (error) {
        next[line] = { state: 'failed', reason: importFailureReason(error) };
      }
      if (next[line].state === 'failed') failed += 1;
      done += 1;
      setStatuses({ ...next });
      setProgress({ done, total: pending.length, failed });
    }

    setImporting(false);
    invalidateAfterLearnerSave(queryClient);

    if (failed === 0) toast.success(`${done} apprenant(s) importé(s).`);
    else toast.error(`${done - failed} importé(s), ${failed} échec(s). Relancez l’import pour réessayer les lignes en échec.`);
  }

  const previewRows = parsed?.rows?.slice(0, 50) || [];

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Link href="/students" className="p-1.5 rounded-md hover:bg-muted text-muted-foreground">
          <ArrowLeft size={16} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold">Import en lot — Apprenants</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Importez plusieurs apprenants depuis un fichier CSV.
          </p>
        </div>
      </div>

      <ListsNotice lists={lists} className="mb-4" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <aside className="lg:col-span-1 space-y-4">
          <div className="bg-card border border-border rounded-xl p-4 text-xs space-y-2">
            <p className="font-semibold text-foreground text-sm flex items-center gap-2">
              <FileText size={14} /> Colonnes acceptées
            </p>
            <p className="text-muted-foreground">Une seule est requise: <code>full_name</code> (ou <code>Nom</code>).</p>
            <ul className="text-muted-foreground space-y-0.5">
              <li><code>email</code> · <code>parent_email</code></li>
              <li><code>telephone</code> · <code>date_naissance</code> (YYYY-MM-DD)</li>
              <li><code>niveau_cefr</code> · dépend de <code>session_type</code></li>
              <li><code>age_category</code> · {ageBandCodes(lists).map(c => `${c} (${ageCategoryLabel(c, lists)})`).join(' / ')}</li>
              <li><code>session_type</code> · {sessionTypes(lists).join(' / ')} (défaut : {defaultProgramme(lists)})</li>
              <li><code>status</code> · {STATUSES.map(st => `${st} (${dossierLabel(st)})`).join(' / ')} — Enrolled et Trial sont importés « {dossierLabel('Prospect')} » : le statut « {dossierLabel('Enrolled')} » suit une inscription</li>
              <li><code>notes</code></li>
            </ul>
            <button
              onClick={() => setCsvText(importSampleCsv(lists))}
              disabled={importing}
              className="text-xs font-semibold underline mt-1"
              style={{ color: 'var(--brand)' }}
            >
              Charger un exemple
            </button>
          </div>

          <div className="bg-card border border-border rounded-xl p-4">
            <p className="font-semibold text-sm mb-2 flex items-center gap-2">
              <Upload size={14} /> Fichier
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="text-xs w-full"
              disabled={importing}
              onChange={e => handleFile(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => { setCsvText(''); if (fileRef.current) fileRef.current.value = ''; }}
              className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <Trash2 size={12} /> Effacer
            </button>
          </div>
        </aside>

        <div className="lg:col-span-2 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
              CSV
            </label>
            <textarea
              value={csvText}
              onChange={e => setCsvText(e.target.value)}
              readOnly={importing}
              placeholder="Collez votre CSV ici ou utilisez le champ Fichier."
              className="w-full h-44 font-mono text-xs border border-border rounded-md p-3 bg-white focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {parsed?.fatal && (
            <div className="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-700 flex gap-2">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{parsed.fatal}</span>
            </div>
          )}

          {parsed && !parsed.fatal && (
            <>
              {parsed.unknownHeaders?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-xs text-amber-700">
                  Colonnes ignorées (non reconnues) :{' '}
                  <span className="font-mono">{parsed.unknownHeaders.join(', ')}</span>
                </div>
              )}

              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span>Total: <strong className="text-foreground">{stats.total}</strong></span>
                <span className="text-emerald-700">
                  Valides: <strong>{stats.valid}</strong>
                </span>
                <span className="text-red-600">
                  Erreurs: <strong>{stats.invalid}</strong>
                </span>
              </div>
              {parsed.rows.some(r => r.coerced) && (
                <p role="status" className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                  {parsed.rows.filter(r => r.coerced).length} ligne(s) « {dossierLabel('Enrolled')} » ou « {dossierLabel('Trial')} » seront importées « {dossierLabel('Prospect')} » :
                  le statut « {dossierLabel('Enrolled')} » suit une inscription confirmée (paiement ou affectation).
                </p>
              )}

              <div className="bg-card border border-border rounded-md overflow-hidden">
                <div className="px-3 py-2 border-b border-border text-xs font-semibold bg-muted">
                  Aperçu {stats.total > 50 ? '(50 premières lignes)' : ''}
                </div>
                <div className="max-h-80 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr>
                        <th className="text-left px-3 py-2">#</th>
                        <th className="text-left px-3 py-2">Nom</th>
                        <th className="text-left px-3 py-2">Email</th>
                        <th className="text-left px-3 py-2">Niveau</th>
                        <th className="text-left px-3 py-2">Catégorie</th>
                        <th className="text-left px-3 py-2">Statut</th>
                        <th className="text-left px-3 py-2">Doublons</th>
                        <th className="text-left px-3 py-2">État</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {previewRows.map(r => (
                        <tr key={r.idx} className={r.ok ? '' : 'bg-red-50'}>
                          <td className="px-3 py-1.5 text-muted-foreground">{csvLine(r)}</td>
                          <td className="px-3 py-1.5">{r.data.full_name || '—'}</td>
                          <td className="px-3 py-1.5">{r.data.email || '—'}</td>
                          <td className="px-3 py-1.5">{r.data.niveau_cefr || '—'}</td>
                          <td className="px-3 py-1.5">{r.data.age_category ? ageCategoryLabel(r.data.age_category, lists) : '—'}</td>
                          <td className="px-3 py-1.5">{r.data.status ? dossierLabel(r.data.status) : '—'}</td>
                          <td className="px-3 py-1.5">{!r.ok || !checked ? '—' : dryRun.found[csvLine(r)] ? <span className="block space-y-1">
                            <span className="block text-amber-800">{dryRun.found[csvLine(r)].map(m => m.name).join(', ')}</span>
                            <select aria-label={`Ligne ${csvLine(r)} : doublon possible`} className="rounded border px-1 py-0.5" value={choices[csvLine(r)] || ''} onChange={e => setChoices(c => ({ ...c, [csvLine(r)]: e.target.value }))}>
                              <option value="">Ne pas créer</option><option value="create">Créer quand même (personne différente)</option></select></span> : 'Aucun'}</td>
                          <td className="px-3 py-1.5">
                            {!r.ok
                              ? <span className="text-red-700" title={r.errors?.join(' · ')}>{r.errors?.[0]}</span>
                              : statuses[csvLine(r)]?.state === 'imported'
                                ? <span className="text-emerald-700 inline-flex items-center gap-1"><CheckCircle size={11} /> Importé</span>
                                : statuses[csvLine(r)]?.state === 'failed'
                                  ? <span className="text-red-700">{statuses[csvLine(r)].reason}</span>
                                  : <span className="text-emerald-700 inline-flex items-center gap-1"><CheckCircle size={11} /> OK</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">{IDENTICAL_FILE_WARNING}</p>
              <p role="status" className="text-xs text-muted-foreground">{checked ? `${Object.keys(dryRun.found).length} ligne(s) avec un doublon possible : elles ne sont créées qu’avec « Créer quand même ».` : 'Vérifiez les doublons avant d’importer : le même téléphone, ou le même nom et la même date de naissance.'}</p>

              {failures.length > 0 && !importing && (
                <div className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-700">
                  <p className="font-semibold mb-1">Lignes en échec — relancez l’import pour les réessayer :</p>
                  <ul className="space-y-0.5">
                    {failures.map(f => <li key={f.line}>Ligne {f.line} : {f.reason}</li>)}
                  </ul>
                </div>
              )}

              {importing && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    Import en cours… {progress.done}/{progress.total}
                    {progress.failed > 0 && ` · ${progress.failed} échec(s)`}
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 rounded-full bg-primary transition-all"
                      style={{ width: `${(progress.done / progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3">
                <Link
                  href="/students"
                  className="px-4 py-2 text-sm font-medium border border-border rounded-md hover:bg-muted"
                >
                  Annuler
                </Link>
                <button
                  onClick={checkDuplicates}
                  disabled={importing || checking || stats.valid === 0}
                  className="px-4 py-2 text-sm font-medium border border-border rounded-md hover:bg-muted disabled:opacity-50"
                >
                  {checking ? 'Vérification…' : checked ? 'Vérifier à nouveau' : 'Vérifier les doublons'}
                </button>
                <button
                  onClick={handleImport}
                  disabled={importing || stats.valid === 0 || !ready || finished || !checked}
                  className="px-5 py-2 text-sm font-semibold text-white rounded-md bg-primary hover:opacity-90 disabled:opacity-50"
                >
                  {importing ? 'Import…' : finished ? IMPORT_FINISHED
                    : failures.length > 0 ? `Réessayer ${rowsToSend(parsed.rows, statuses).length} ligne(s)`
                      : `Importer ${stats.valid} apprenant(s)`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
