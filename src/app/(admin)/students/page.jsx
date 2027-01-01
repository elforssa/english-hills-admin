'use client';
import { formatCentre } from '@/lib/centreClock.mjs';
import { useAuth } from '@/context/AuthContext';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleDollarSign, Plus, Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import EnrollmentModal from '@/components/students/EnrollmentModal';
import Pagination from '@/components/ui/pagination';
import PageFrame from '@/components/operational/PageFrame';
import PageHeader from '@/components/operational/PageHeader';
import SearchField from '@/components/operational/SearchField';
import FilterBar from '@/components/operational/FilterBar';
import FormField from '@/components/operational/FormField';
import ReadState from '@/components/operational/ReadState';
import { queryReadState, DOSSIER_FILTER_STATUSES, DOSSIER_LABELS, ENROLLMENT_LABELS, displayLabel, programmeLabel, ageCategoryLabel, dossierLabel } from '@/lib/ui/presentation.mjs';
import { ORIGINS, originLabel, studentOriginCode } from '@/lib/catalogue.mjs';
import { exportToCsv } from '@/utils/exportCsv';
import { useEntityUpdate, useEntityAll } from '@/lib/queries';
import { getBrowserClient } from '@/lib/supabase';
import { isRecordConflict, recordConflictMessage } from '@/lib/conflictErrors.mjs';
import { toast } from 'sonner';
import { STUDENT_STATUS_COLORS, SESSION_TYPE_COLORS, PAYMENT_STATUS_COLORS } from '@/lib/statusColors';
import ProgrammePill from '@/components/operational/ProgrammePill';
import { currentSchoolYear, fileAwaitsGroup, LIVE_ENROLLMENT_STATUSES } from '@/lib/enrollmentWorkflow.mjs';
import { closeSchoolYearPreview, programmeBreakdown, yearCloseHasWork } from '@/lib/academic/courseClose.mjs';
import { PILL_CLASS, PILL_SELECT_CLASS } from '@/lib/ui/pill.mjs';
import { money } from '@/lib/receiptFinance';
import { listHref, recordHref } from '@/lib/navigation.mjs';
import { hasCapability } from '@/lib/roleAccess.mjs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { closeSchoolYear, listArchivedStudents, membershipErrorMessage, restoreStudent } from '@/lib/academic/membershipActions.mjs';
import { invalidateAfterLearnerSave } from '@/lib/cacheInvalidation.mjs';
import { formatPhoneFr } from '@/lib/phone.mjs';
import { createdLearnerText, takeCreatedLearner } from '@/lib/createdLearner.mjs';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';
import { ageBandCodes, defaultProgramme, filterLevels, levelsFor, sessionTypes } from '@/lib/lists/centreLists.mjs';

// Director (ACA-8): archived files, restored with their enrollments kept Ended.
function ArchivedStudentsDialog({ onClose, onRestored }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['Student', 'archived', page],
    queryFn: async () => {
      const { data: result, error } = await listArchivedStudents(getBrowserClient(), page, 20);
      if (error) throw error;
      return result;
    },
  });
  const restore = async (student) => {
    if (!confirm(`Restaurer le dossier de ${student.full_name} ? Ses inscriptions restent terminées.`)) return;
    const { error } = await restoreStudent(getBrowserClient(), student.id);
    if (error) { toast.error(membershipErrorMessage(error)); refetch(); return; }
    toast.success('Dossier restauré');
    refetch();
    onRestored();
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Dossiers archivés</DialogTitle></DialogHeader>
      {isLoading ? <p role="status" className="text-sm">Chargement…</p>
        : isError ? <p role="alert" className="text-sm">Impossible de charger les dossiers archivés. <button className="text-primary underline" onClick={() => refetch()}>Réessayer</button></p>
        : data.rows.length === 0 ? <p className="text-sm text-muted-foreground">Aucun dossier archivé.</p>
        : <ul className="divide-y divide-border text-sm">{data.rows.map(row => <li key={row.id} className="flex items-center justify-between gap-2 py-2">
          <span>{row.full_name}<span className="block text-xs text-muted-foreground">Archivé le {formatCentre(row.deleted_at, 'fr-FR')}</span></span>
          <button className="text-xs font-semibold text-primary hover:underline" onClick={() => restore(row)}>Restaurer</button>
        </li>)}</ul>}
      {data && data.count > 20 && <Pagination page={page} total={data.count} pageSize={20} onChange={setPage} />}
    </DialogContent>
  </Dialog>;
}

// Director (D2-B, moved here from the retired pre-registration page, EAP Q7 = A):
// ends the live enrollments of a finished school year; learners left with nothing
// active become Ancien apprenant. CDC (D5): the preview gives what close_school_year
// counts (to_end), spares the courses that end later and leaves waiting the paid
// learners whose course has not ended; the database refuses if the count changed.
function YearCloseDialog({ onClose, onDone }) {
  const lists = useCentreLists();
  const [year, setYear] = useState(() => { const [start] = currentSchoolYear().split('/'); return `${Number(start) - 1}/${start}`; });
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const valid = /^[0-9]{4}\/[0-9]{4}$/.test(year);
  useEffect(() => {
    setPreview(null);
    if (!valid) return;
    let active = true;
    closeSchoolYearPreview(getBrowserClient(), year)
      .then(({ data, error }) => { if (active) setPreview(error ? undefined : data); });
    return () => { active = false; };
  }, [year, valid]);
  const count = preview ? Number(preview.to_end || 0) : null;
  const waiting = Number(preview?.kept_waiting_unplaced?.total || 0);
  const carried = Number(preview?.carried_over_waiting?.total || 0);
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    const { data, error } = await closeSchoolYear(getBrowserClient(), { schoolYear: year, expectedCount: count, reason: reason.trim() });
    setSaving(false);
    if (error) { toast.error(membershipErrorMessage(error)); onDone(); return; }
    toast.success(`${data} inscription(s) de ${year} terminée(s).`);
    onDone();
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Clôturer l’année scolaire</DialogTitle></DialogHeader>
      <form className="space-y-3" onSubmit={submit}>
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Année scolaire
          <input className="mt-1 w-full rounded-md border border-border bg-white px-3 py-2 text-sm" value={year} pattern="[0-9]{4}/[0-9]{4}" required onChange={e => setYear(e.target.value)} /></label>
        {preview === null ? <p className="text-sm" role="status">Calcul…</p>
          : preview === undefined ? <p className="text-sm" role="status">Impossible de calculer la clôture.</p>
          : <div className="space-y-1 text-sm" role="status">
            <p>{count} inscription(s) active(s) seront terminées. Les apprenants sans autre inscription deviennent « Ancien apprenant ». Paiements et soldes ne changent pas.</p>
            {Number(preview.kept_in_later_courses) > 0 && <p>{preview.kept_in_later_courses} inscription(s) d’un cours qui se termine plus tard restent en cours.</p>}
            {waiting > 0 && <p>{waiting} inscription(s) payée(s) sans groupe restent en attente de leur cours ({programmeBreakdown(preview.kept_waiting_unplaced?.by_programme, lists)}) (<Link href="/students?group=unassigned" className="text-primary underline">Groupe à affecter</Link>).</p>}
            {carried > 0 && <p className="text-amber-700">{carried} inscription(s) payée(s) sans groupe d’une année scolaire précédente attendent toujours un groupe ({programmeBreakdown(preview.carried_over_waiting?.by_programme, lists)}).</p>}
            <p>{Number(preview.groups_to_mark || 0)} groupe(s) seront marqués clôturés.</p>
          </div>}
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Motif *
          <input className="mt-1 w-full rounded-md border border-border bg-white px-3 py-2 text-sm" maxLength={200} required value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving || !yearCloseHasWork(preview) || !reason.trim()}>{saving ? '…' : 'Clôturer'}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

const PAGE_SIZE = 20;

// RWR-r5 §5.4: the source filter is the origin list (a file D4 has not mapped yet
// is found by its old answer, server side).
const SOURCES = ORIGINS.map(o => o.code);

// Compact borderless dropdown for editing a single field directly in a table
// row. `empty` (when provided) renders a "clear" option that maps to null.
function InlineSelect({ value, options, onChange, empty, label, className = '', base = 'operational-control cursor-pointer', labelOf }) {
  return (
    <select
      value={value ?? ''}
      aria-label={label}
      onChange={e => onChange(e.target.value)}
      className={`${base} ${className}`}
    >
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map(o => <option key={o} value={o}>{labelOf(o)}</option>)}
    </select>
  );
}

export default function StudentsPage() {
  const lists = useCentreLists();
  const { role, user } = useAuth();
  const canEditProgramme = hasCapability(role, 'canEditStudentProgramme');
  // RPW-r2 (item 2): without direct learner writes, the reception command saves.
  const viaCommand = !hasCapability(role, 'canWriteStudentRecords');
  const canImport = hasCapability(role, 'canImportStudents');
  const canExport = hasCapability(role, 'canExportStudents');
  const update = useEntityUpdate('Student');
  const queryClient = useQueryClient();
  const [placement, setPlacement] = useState(null);
  const [archived, setArchived] = useState(false);
  const [yearClose, setYearClose] = useState(false);
  const { data: groups = [], isLoading: groupsLoading, isError: groupsError, refetch: reloadGroups } = useEntityAll('Group', 'name', { enabled: Boolean(placement && !placement.choices) });

  // Keep the current server value visible until persistence succeeds.
  const patchStudentFields = async (student, data) => {
    try {
      if (viaCommand) {
        const { error } = await getBrowserClient().rpc('save_receptionist_student', {
          p_student: student.id, p_expected_updated_at: student.updated_at, p_changes: data,
        });
        if (error) throw error;
      } else await update.mutateAsync({ id: student.id, data });
      await invalidateAfterLearnerSave(queryClient);
    } catch (error) {
      if (!viaCommand) return;
      // Changed in the meantime (ADR-009): reload the list for review.
      if (isRecordConflict(error)) { toast.error(recordConflictMessage()); await invalidateAfterLearnerSave(queryClient); }
      else toast.error(membershipErrorMessage(error));
    }
  };
  const patchStudent = (student, field, value) => patchStudentFields(student, { [field]: value === '' ? null : value });

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterLevel, setFilterLevel] = useState('');
  const [filterSession, setFilterSession] = useState('');
  const [filterIncomplete, setFilterIncomplete] = useState(false);
  const [filterSource, setFilterSource] = useState('');
  const [filterPayment, setFilterPayment] = useState('');
  const [page, setPage] = useState(1);
  // RWR-r5 §6.4: the former « Annuaire » is this list's cards view (/students-directory redirects here).
  const [view, setView] = useState('table');
  const [urlReady, setUrlReady] = useState(false);
  // Finding 20: a learner just added from « Ajouter un apprenant » (a one-time note of the form).
  const [created, setCreated] = useState(null);
  useEffect(() => { setCreated(takeCreatedLearner(window.sessionStorage)); }, []);

  useEffect(() => {
    const restore = () => {
    const params = new URLSearchParams(window.location.search);
    setSearch(params.get('q') || '');
    setFilterStatus(params.get('status') || '');
    setFilterGroup(params.get('group') || '');
    setFilterCat(params.get('category') || '');
    setFilterLevel(params.get('level') || '');
    setFilterSession(params.get('session') || '');
    setFilterIncomplete(params.get('incomplete') === '1');
    setFilterSource(params.get('source') || '');
    const payment = params.get('payment') || '';
    setFilterPayment(['', 'due', 'unpaid', 'partial', 'overdue', 'paid', 'none'].includes(payment) ? payment : '');
    setPage(Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1));
    setView(params.get('view') === 'cards' ? 'cards' : 'table');
    setUrlReady(true);
    };
    restore();
    window.addEventListener('popstate',restore);
    return () => window.removeEventListener('popstate',restore);
  }, []);

  const listUrl = listHref('/students', { q: search, status: filterStatus, group: filterGroup,
    category: filterCat, level: filterLevel, session: filterSession,
    incomplete: filterIncomplete ? '1' : '', source: filterSource,
    payment: filterPayment, page, view: view === 'cards' ? 'cards' : '' });
  useEffect(() => { if (urlReady) window.history.replaceState(window.history.state, '', listUrl); }, [urlReady, listUrl]);
  const studentHref = (id) => recordHref(`/students/${id}`, listUrl);

  const filters = {
    p_search: search, p_status: filterStatus, p_age_category: filterCat,
    p_session: filterSession, p_level: filterLevel, p_incomplete: filterIncomplete,
    p_source: filterSource, p_group: filterGroup,
    p_payment: filterPayment,
  };
  const listRead = useQuery({
    queryKey: ['Student', 'page', user?.id, role, filters, page],
    enabled: urlReady,
    queryFn: async () => {
      const { data, error } = await getBrowserClient().rpc('search_students_page', {
        ...filters, p_page: page, p_page_size: PAGE_SIZE,
      });
      if (error) throw error;
      if (!data || !Array.isArray(data.rows) || !Number.isSafeInteger(data.count) || data.count < 0 || !Number.isSafeInteger(data.total) || data.total < 0) return null;
      return data;
    },
  });
  const { data: result, isLoading: queryLoading, isError, refetch } = listRead;
  const loading = !urlReady || queryLoading;
  const paged = result?.rows || [];
  const matchedCount = Number(result?.count || 0);
  const studentIds = paged.map(student => student.id);
  const { data: pageEnrollments = [], isFetching: enrollmentsLoading, isError: enrollmentsError, refetch: reloadEnrollments } = useQuery({
    queryKey: ['Student', 'placement-enrollments', studentIds],
    enabled: role === 'receptionist' && studentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await getBrowserClient().from('enrollments')
        .select('id,student_id,status,group_id,session_type,level,school_year,date_inscription,notes,created_at,updated_at')
        .in('student_id', studentIds)
        .in('status', LIVE_ENROLLMENT_STATUSES)
        .order('created_at', { ascending: true }).order('id', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // Main group plus the number of further memberships (a second programme, DAT-1).
  const groupLabel = (student) => <span>{student.group_name || 'Groupe affecté'}
    {Number(student.extra_group_count) > 0 && <span className="ml-1 text-xs font-semibold text-muted-foreground">+{student.extra_group_count}</span>}</span>;
  const renderGroup = (student) => {
    if (role !== 'receptionist') return <div className="space-y-1">
      {student.groupe_id && groupLabel(student)}
      {(student.pending_enrollments || []).map(enrollment => (
        <button key={enrollment.id} className="block text-left text-xs font-semibold text-primary hover:underline"
          onClick={() => setPlacement({ student, enrollment })}>
          Groupe à affecter · {programmeLabel(enrollment.session_type || student.session_type, lists)}{enrollment.school_year ? ` · ${enrollment.school_year}` : ''}
        </button>
      ))}
      {!student.groupe_id && !student.pending_enrollments?.length && (fileAwaitsGroup(student)
        ? <Link data-touch-target href={`/students/${student.id}`} className="text-xs font-semibold text-primary hover:underline">Groupe à affecter</Link>
        : <span aria-label="Aucun groupe">—</span>)}
    </div>;

    if (enrollmentsLoading) return <span className="text-xs text-muted-foreground">Chargement des inscriptions…</span>;
    if (enrollmentsError) return <button className="text-xs text-primary underline" onClick={() => reloadEnrollments()}>Réessayer le chargement des inscriptions</button>;
    const relevant = pageEnrollments.filter(enrollment => enrollment.student_id === student.id);
    const awaitingGroup = relevant.filter(enrollment => !enrollment.group_id);
    return <div className="space-y-1">
      {student.groupe_id && groupLabel(student)}
      {awaitingGroup.length === 1 && <button className="block text-left text-xs font-semibold text-primary hover:underline"
        onClick={() => setPlacement({ student, enrollment: awaitingGroup[0] })}>
        Groupe à affecter · {programmeLabel(awaitingGroup[0].session_type || student.session_type, lists)}{awaitingGroup[0].school_year ? ` · ${awaitingGroup[0].school_year}` : ''}
      </button>}
      {awaitingGroup.length > 1 && <button className="text-xs font-semibold text-primary hover:underline"
        onClick={() => setPlacement({ student, choices: awaitingGroup })}>Choisir l’inscription à affecter ({awaitingGroup.length})</button>}
      {/* EAP (Q3 = B): reception places a paid enrollment only; without one, enrol and collect first. */}
      {!student.groupe_id && relevant.length === 0 && (fileAwaitsGroup(student)
        ? <Link data-touch-target href={`/receipts/new?student_id=${student.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          title="Aucune inscription payée : inscrivez et encaissez avant d’affecter un groupe"><CircleDollarSign size={12} />Inscrire et encaisser</Link>
        : <span aria-label="Aucun groupe">—</span>)}
      {!student.groupe_id && relevant.length > 0 && awaitingGroup.length === 0 && <Link data-touch-target href={`/students/${student.id}`} className="text-xs text-primary underline">Voir les inscriptions affectées</Link>}
    </div>;
  };

  const exportStudents = async () => {
    try {
      const { data, error } = await getBrowserClient().rpc('search_students_page', {
        ...filters, p_page: 1, p_page_size: 0,
      });
      if (error) throw error;
      const rows = data?.rows || [];
      if (rows.length !== Number(data?.count)) throw new Error('Incomplete student export');
      exportToCsv(rows.map(s => ({
        Nom: s.full_name,
        Email: s.email || '',
        Téléphone: s.telephone ? formatPhoneFr(s.telephone) : '',
        Catégorie: s.age_category ? ageCategoryLabel(s.age_category, lists) : '',
        Groupe: s.group_name ? `${s.group_name}${Number(s.extra_group_count) > 0 ? ` +${s.extra_group_count}` : ''}` : 'À affecter',
        Session: s.session_type ? programmeLabel(s.session_type, lists) : '',
        Niveau: s.niveau_cefr || '',
        Statut: s.status ? dossierLabel(s.status) : '',
        'Statut paiement': s.payment_status || 'Aucun engagement',
        'Solde restant (MAD)': Number(s.payment_balance || 0),
        Origine: studentOriginCode(s) ? originLabel(studentOriginCode(s)) : '',
        'Date naissance': s.date_naissance || '',
      })), `apprenants-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch { toast.error('Export impossible. Aucun fichier CSV créé.'); }
  };

  const activeFilterCount = [search,filterStatus,filterGroup,filterCat,filterLevel,filterSession,filterIncomplete,filterSource,filterPayment].filter(Boolean).length;
  function resetFilters() {
    setSearch(''); setFilterStatus(''); setFilterGroup(''); setFilterCat(''); setFilterLevel(''); setFilterSession(''); setFilterIncomplete(false); setFilterSource(''); setFilterPayment(''); setPage(1);
  }
  return (
    <PageFrame>
      <PageHeader title="Apprenants" description={<>{loading || isError || !result ? '—' : matchedCount} apprenants correspondants · {loading || isError || !result ? '—' : result?.total} au total</>} actions={<>
          <div role="group" aria-label="Affichage" className="flex rounded-md border border-border">
            {[['table', 'Tableau'], ['cards', 'Cartes']].map(([key, text]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`min-h-11 px-3 text-sm font-medium first:rounded-l-md last:rounded-r-md ${view === key ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'}`}>{text}</button>)}
          </div>
          {canExport && <button
            onClick={exportStudents}
            disabled={loading || isError || !result}
            className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium border border-border rounded-md hover:bg-muted disabled:opacity-50"
          >
            <Download size={15} /> CSV
          </button>}
          {canImport && <Link
            href="/students/import"
            className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium border border-border rounded-md hover:bg-muted"
          >
            <Upload size={15} /> Import CSV
          </Link>}
          {role === 'director' && <button onClick={() => setArchived(true)}
            className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium border border-border rounded-md hover:bg-muted">Dossiers archivés</button>}
          {role === 'director' && <button onClick={() => setYearClose(true)}
            className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium border border-border rounded-md hover:bg-muted">Clôturer l’année</button>}
          <Button asChild>
            <Link data-touch-target href="/students/new">
              <Plus size={15} /> Ajouter
            </Link>
          </Button>
      </>}/>
      {archived && <ArchivedStudentsDialog onClose={() => setArchived(false)} onRestored={() => invalidateAfterLearnerSave(queryClient)} />}
      {yearClose && <YearCloseDialog onClose={() => setYearClose(false)} onDone={() => { setYearClose(false); invalidateAfterLearnerSave(queryClient); }} />}
      {created && <div role="status" data-testid="created-learner" className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        <p className="min-w-0 flex-1"><strong>{created.name}</strong> {createdLearnerText(created)}</p>
        <span className="flex flex-wrap items-center gap-3">
          <Link data-touch-target href={`/students/${created.id}`} className="font-semibold text-primary underline">Ouvrir sa fiche</Link>
          {!created.placed && filterStatus !== 'Prospect' && <button type="button" className="font-semibold text-primary underline" onClick={() => { setFilterStatus('Prospect'); setPage(1); }}>Afficher les dossiers « {dossierLabel('Prospect')} »</button>}
          <button type="button" aria-label="Fermer le message" className="text-emerald-800 hover:underline" onClick={() => setCreated(null)}>Fermer</button>
        </span>
      </div>}
      <FilterBar activeCount={activeFilterCount} onReset={resetFilters} search={<SearchField label="Rechercher un apprenant" className="flex-1 basis-60" placeholder="Nom ou téléphone…" maxLength={120} value={search} onChange={value=>{setSearch(value);setPage(1);}}/>} more={<>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par paiement"><select aria-label="Filtrer par paiement" className="operational-control" value={filterPayment} onChange={e => { setFilterPayment(e.target.value); setPage(1); }}>
          <option value="">Paiements : tous</option>
          <option value="due">Reste à payer (tous)</option>
          <option value="unpaid">En attente</option>
          <option value="partial">Acompte versé</option>
          <option value="overdue">En retard</option>
          <option value="paid">Soldé</option>
          <option value="none">Aucun engagement</option>
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par catégorie"><select aria-label="Filtrer par catégorie" className="operational-control" value={filterCat} onChange={e => { setFilterCat(e.target.value); setPage(1); }}>
          <option value="">Toutes catégories</option>
          {ageBandCodes(lists).map(c => <option key={c} value={c}>{ageCategoryLabel(c, lists)}</option>)}
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par affectation de groupe"><select aria-label="Filtrer par affectation de groupe" className="operational-control" value={filterGroup} onChange={e => { setFilterGroup(e.target.value); setPage(1); }}>
          <option value="">Groupes : tous</option>
          <option value="unassigned">Groupe à affecter</option>
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par session"><select aria-label="Filtrer par session" className="operational-control" value={filterSession} onChange={e => { setFilterSession(e.target.value); setPage(1); }}>
          <option value="">Toutes sessions</option>
          {sessionTypes(lists).map(s => <option key={s} value={s}>{programmeLabel(s, lists)}</option>)}
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par niveau"><select aria-label="Filtrer par niveau" className="operational-control" value={filterLevel} onChange={e => { setFilterLevel(e.target.value); setPage(1); }}>
          <option value="">Tous les niveaux</option>
          {(filterSession ? levelsFor(lists, filterSession) : filterLevels(lists)).map(l => <option key={l}>{l}</option>)}
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par complétude"><select aria-label="Filtrer par complétude" className="operational-control" value={filterIncomplete ? 'incomplete' : ''} onChange={e => { setFilterIncomplete(e.target.value === 'incomplete'); setPage(1); }}>
          <option value="">Complétude : tous</option>
          <option value="incomplete">À compléter (sans email)</option>
        </select></FormField></div>
<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par origine"><select aria-label="Filtrer par origine" className="operational-control" value={filterSource} onChange={e => { setFilterSource(e.target.value); setPage(1); }}>
          <option value="">Origine : toutes</option>
          {SOURCES.map(s => <option key={s} value={s}>{originLabel(s)}</option>)}
        </select></FormField></div>
      </>}>{<div className="min-w-0 flex-1 basis-48"><FormField label="Filtrer par statut"><select aria-label="Filtrer par statut" className="operational-control" value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
          <option value="">Dossiers actifs</option>
          <option value="all_shown">Tous les statuts</option>
          {DOSSIER_FILTER_STATUSES.map(s => <option key={s} value={s}>{displayLabel(DOSSIER_LABELS,s)}</option>)}
        </select></FormField></div>}</FilterBar>

      {placement && (placement.choices ? <EnrollmentChoiceDialog student={placement.student} enrollments={placement.choices}
        onSelect={enrollment => setPlacement({ student: placement.student, enrollment })} onClose={() => setPlacement(null)} />
        : groupsLoading ? <p role="status" className="mb-4 text-sm">Chargement des groupes…</p>
        : groupsError ? <div role="alert" className="mb-4 text-sm">Impossible de charger les groupes. <button className="text-primary underline" onClick={() => reloadGroups()}>Réessayer</button> <button onClick={() => setPlacement(null)}>Annuler</button></div>
          : <EnrollmentModal key={placement.enrollment.id} assignmentOnly enrollment={placement.enrollment} students={[placement.student]} groups={groups}
            onClose={() => setPlacement(null)} onSave={() => {
              setPlacement(null);
              invalidateAfterLearnerSave(queryClient);
            }} />)}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <ReadState state={!urlReady ? 'loading' : queryReadState(listRead, {empty: matchedCount === 0, filtered: activeFilterCount > 0})} message={result && matchedCount === 0 && !isError && !loading ? activeFilterCount ? 'Aucun apprenant correspondant à ces filtres.' : 'Aucun dossier dans le périmètre actif. Choisissez Tous les statuts ou ajoutez un apprenant.' : undefined} onRetry={isError || (!result && !loading) ? refetch : undefined} onReset={activeFilterCount ? resetFilters : undefined}>
          {paged.length > 0 && <>
            <div data-testid="students-cards" className={view === 'cards' ? 'grid grid-cols-1 gap-px bg-border sm:grid-cols-2 xl:grid-cols-3' : 'sm:hidden divide-y divide-border'}>
              {paged.map(s => (
                <div key={s.id} className="flex items-center justify-between bg-card px-3 py-3 hover:bg-muted/40">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 break-words text-sm font-semibold [overflow-wrap:anywhere]"><Link data-touch-target href={studentHref(s.id)} className="inline-flex min-h-11 min-w-11 items-center text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded">{s.full_name}</Link></p>
                    <p className="text-xs text-muted-foreground mt-0.5">{ageCategoryLabel(s.age_category, lists)} · <ProgrammePill sessionType={s.session_type} /> {s.niveau_cefr ? `· ${s.niveau_cefr}` : ''}</p>
                    {renderGroup(s)}
                    <p className="text-xs text-muted-foreground">{s.telephone ? formatPhoneFr(s.telephone) : '—'}</p>
                    <p className="mt-1 text-xs"><span className={`inline-block whitespace-nowrap rounded-full px-2 py-1 font-semibold ${PAYMENT_STATUS_COLORS[s.payment_status] || PAYMENT_STATUS_COLORS['Aucun engagement']}`}>{s.payment_status || 'Aucun engagement'}</span>{Number(s.payment_balance) > 0 && <span className="ml-2 font-semibold">{money(s.payment_balance)} MAD · solde restant actuel</span>}</p>
                  </div>
                  <span className={`${PILL_CLASS} ml-3 ${STUDENT_STATUS_COLORS[s.status] || 'bg-slate-100 text-slate-700'}`}>{displayLabel(DOSSIER_LABELS,s.status)}</span>
                </div>
              ))}
            </div>
            {view === 'table' && <div role="region" tabIndex={0} aria-label="Tableau des apprenants, défilement horizontal" className="hidden sm:block overflow-x-auto max-w-full transition-none focus:outline focus:outline-2 focus:outline-ring focus:outline-offset-2">
              <table aria-label="Dossiers apprenants" className="w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border">
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Nom</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Catégorie</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Groupe</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Programme</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Niveau</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Téléphone</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Statut</th>
                    <th scope="col" className="text-left px-3 py-3 font-semibold text-muted-foreground">Paiement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paged.map(s => (
                    <tr key={s.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-3 py-3 font-medium text-foreground">
                        <span className="inline-flex min-w-0 max-w-64 flex-wrap items-center gap-1.5 break-words"><Link data-touch-target href={studentHref(s.id)} className="inline-flex min-h-11 min-w-11 items-center text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded">{s.full_name}</Link></span>
                      </td>
                      {/* §6.4: the category is edited in the file, where it is checked against the programme. */}
                      <td className="px-3 py-3 text-muted-foreground">{s.age_category ? ageCategoryLabel(s.age_category, lists) : 'Non définie'}</td>
                      <td className="px-3 py-3 text-muted-foreground">{renderGroup(s)}</td>
                      <td className="px-3 py-3">
                        {/* ACA-7: in a group, programme and level follow the group; edit from the enrollment. */}
                        {canEditProgramme && !s.groupe_id ? <InlineSelect
                          value={s.session_type}
                          label={`Session de ${s.full_name}`}
                          options={sessionTypes(lists, s.session_type)}
                          labelOf={v => programmeLabel(v, lists)}
                          base={PILL_SELECT_CLASS}
                          className={SESSION_TYPE_COLORS[s.session_type] || 'bg-slate-100 text-slate-700'}
                          onChange={v => patchStudentFields(s, { session_type: v, niveau_cefr: null })}
                        /> : <ProgrammePill sessionType={s.session_type}
                          href={canEditProgramme ? studentHref(s.id) : undefined}
                          title={canEditProgramme ? 'Le programme suit le groupe : modifiez l’inscription' : undefined} />}
                      </td>
                      <td className="px-3 py-3">
                        {canEditProgramme && !s.groupe_id ? <InlineSelect
                          value={s.niveau_cefr}
                          label={`Niveau de ${s.full_name}`}
                          options={levelsFor(lists, s.session_type || defaultProgramme(lists), s.niveau_cefr)}
                          labelOf={v => v}
                          empty="—"
                          className="font-semibold"
                          onChange={v => patchStudentFields(s, { niveau_cefr: v || null })}
                        /> : canEditProgramme ? <Link data-touch-target href={studentHref(s.id)} title="Le niveau suit le groupe : modifiez l’inscription"
                          className="font-semibold hover:underline">{s.niveau_cefr || '—'}</Link>
                          : <span className="font-semibold">{s.niveau_cefr || '—'}</span>}
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">{s.telephone ? formatPhoneFr(s.telephone) : '—'}</td>
                      <td className="px-3 py-3">
                        <span className={`${PILL_CLASS} ${STUDENT_STATUS_COLORS[s.status] || 'bg-slate-100 text-slate-700'}`}>{displayLabel(DOSSIER_LABELS,s.status)}</span>
                      </td>
                      <td className="px-3 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${PAYMENT_STATUS_COLORS[s.payment_status] || PAYMENT_STATUS_COLORS['Aucun engagement']}`}>{s.payment_status || 'Aucun engagement'}</span>{Number(s.payment_balance) > 0 && <span className="block mt-1 text-xs font-semibold text-foreground">{money(s.payment_balance)} MAD · solde restant actuel</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
          </>
        }</ReadState>
        {result && <Pagination pending={listRead.isFetching || isError} page={page} total={matchedCount} pageSize={PAGE_SIZE} onChange={setPage} />}
      </div>
    </PageFrame>
  );
}

function EnrollmentChoiceDialog({ student, enrollments, onSelect, onClose }) {
  const lists = useCentreLists();
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Choisir une inscription pour {student.full_name}</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Sélectionnez l’inscription à laquelle affecter le groupe.</p>
      <div className="space-y-2">
        {enrollments.map(enrollment => <button key={enrollment.id} type="button" className="block w-full rounded-md border border-border p-3 text-left text-sm hover:border-primary"
          onClick={() => onSelect(enrollment)}>
          <span className="block font-semibold">{displayLabel(ENROLLMENT_LABELS,enrollment.status)} · {programmeLabel(enrollment.session_type || student.session_type, lists)} · {enrollment.level || 'Niveau à définir'}</span>
          <span className="text-xs text-muted-foreground">{enrollment.school_year || 'Année non renseignée'} · Réf. {enrollment.id.slice(0, 8)}</span>
        </button>)}
      </div>
    </DialogContent>
  </Dialog>;
}
