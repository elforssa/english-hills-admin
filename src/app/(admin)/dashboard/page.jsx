'use client';

import { formatCentre } from '@/lib/centreClock.mjs';
import { useAuth } from '@/context/AuthContext';
import ReadState from '@/components/operational/ReadState';
import { financeReadResult, failedRead } from '@/lib/ui/readResults.mjs';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { entities, reportError } from '@/lib/entities';
import { Users, GraduationCap, BookOpen, TrendingUp, Clock, CheckCircle, ArrowRight, FileText, UserPlus, ClipboardCheck, LogOut, Lock } from 'lucide-react';
import { getBrowserClient } from '@/lib/supabase';
import { ACTIVE_STUDENT_STATUSES, currentSchoolYear } from '@/lib/enrollmentWorkflow.mjs';
import { coursesToCloseCount, listCoursesToClose } from '@/lib/academic/courseClose.mjs';
import { PROGRAMMES_WITHOUT_GROUPS } from '@/lib/programCatalog.mjs';
import { businessMonthStart, money, receiptAmounts, receiptStatus } from '@/lib/receiptFinance';
import { receiptServiceDescription, receiptServiceSummary } from '@/lib/receiptPresentation';
import { recordHref } from '@/lib/navigation.mjs';
import ContextLink from '@/components/ContextLink';
import { hasCapability } from '@/lib/roleAccess.mjs';
import { getTeacherOperations } from '@/lib/teacher-directory';
import { isPathClosed } from '@/lib/modules.mjs';
import { useCentre } from '@/lib/centre/CentreProvider';
import { addressLine } from '@/lib/centre/identity.mjs';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';

// A failed count reports like the entity reads it replaces (console + error toast).
async function countRows(entityName, query) {
  try {
    const { count, error } = await query;
    if (error) throw error;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Incomplete count response');
    return count;
  } catch (error) {
    reportError('count', entityName, error);
    throw error;
  }
}

export default function Dashboard() {
  const lists = useCentreLists();
  const centre = useCentre(); // the address line under the title (plan BRC-r4 PR 2, group B)
  const router = useRouter();
  const { user, role, modules } = useAuth();
  const identity = `${user?.id}:${role}`;
  const hasUser = Boolean(user);
  const [authScope, setAuthScope] = useState(null);
  const [authError, setAuthError] = useState(false);
  const [authRetry, setAuthRetry] = useState(0);
  const [userRole, setUserRole] = useState('');
  const [stats, setStats] = useState({ students: 0, teachers: 0, groups: 0, totalEncaisse: 0, awaitingGroup: 0, awaitingCarriedOver: 0, coursesToClose: null, testsPlanifies: 0 });
  const [recentReceipts, setRecentReceipts] = useState([]);
  const [monthlyRead, setMonthlyRead] = useState({state:'loading'});
  const [financeRead, setFinanceRead] = useState({state:'loading'});
  const [readError, setReadError] = useState(false);
  const [reload, setReload] = useState(0);
  const monthlyData = monthlyRead.data;
  const [loading, setLoading] = useState(true);
  // True until we know the viewer belongs here. Non-admin roles are redirected
  // to their portal; we render a neutral loader (not the admin shell) until the
  // navigation lands, so there's no flash of admin content.
  const [redirecting, setRedirecting] = useState(true);

  // RPW-r2 item 26: finance panels by capability; the operational shortcuts for every operations role.
  const isAdmin = hasCapability(userRole, 'canViewFinanceAnalytics');
  const isOperations = hasCapability(userRole, 'canManageFinanceOperations');

  // The session identity and stored role come from AuthContext, which the admin
  // layout resolves before rendering this page; re-reading them here would only
  // repeat the same Auth and profile requests.
  useEffect(() => {
    setRedirecting(true); setAuthError(false);
    if (!hasUser) { setAuthError(true); setRedirecting(false); setLoading(false); return; }
    if (role === 'parent') { router.replace('/parent-portal'); return; }
    if (role === 'student') { router.replace('/student-portal'); return; }
    if (role === 'teacher') { router.replace('/teacher-portal'); return; }
    setStats({}); setRecentReceipts([]);
    setFinanceRead({state:'loading', scope:identity}); setMonthlyRead({state:'loading'});
    setAuthScope(identity);
    setUserRole(role || '');
    setRedirecting(false);
  }, [router, identity, hasUser, role, authRetry]);

  useEffect(() => {
    if (!userRole || authScope !== identity) return;
    let active = true;
    setLoading(true); setReadError(false);
    setFinanceRead(previous => previous.scope === authScope ? {...previous, state: previous.data ? 'refreshing' : 'loading'} : {state:'loading', scope:authScope});
    const monthStart = businessMonthStart();
    const monthlyScope = `${authScope}:${monthStart}`;
    setMonthlyRead(previous => previous.scope === monthlyScope ? {...previous, state: previous.data ? 'refreshing' : 'loading'} : {state:'loading', scope:monthlyScope});
    // Head-only exact counts under the same RLS as the former full-table reads.
    // "Apprenants actifs": Inscrit and Essai only (EGC, ACA-2); Ancien apprenant is not active.
    const ACTIVE_STATUSES = ACTIVE_STUDENT_STATUSES;
    const sb = getBrowserClient();
    // RPW-r2 item 26: without finance analytics no finance call is made (the reception dashboard);
    // without the pay view the teacher count comes from the operations read.
    const seesFinance = hasCapability(userRole, 'canViewFinanceAnalytics');
    const seesTeacherTable = hasCapability(userRole, 'canViewTeacherCompensation');
    // EAP: an enrollment is born at the payment; a paid one waits only for its group.
    // CDC (OA5, Q17 = A): only the programmes that use groups (never « Other »).
    const awaitingQuery = () => sb.from('enrollments').select('id', { count: 'exact', head: true })
      .eq('status', 'Confirmed').is('group_id', null).not('session_type', 'in', `(${PROGRAMMES_WITHOUT_GROUPS.map(p => `"${p}"`).join(',')})`);
    Promise.all([
      countRows('Student', sb.from('students').select('id', { count: 'exact', head: true }).in('status', ACTIVE_STATUSES)),
      seesTeacherTable ? countRows('Teacher', sb.from('teachers').select('id', { count: 'exact', head: true }))
        : getTeacherOperations().then(rows => rows.length),
      // « Groupes actifs »: not closed (in person, the closed mark; online, the online close).
      Promise.all([
        countRows('Group', sb.from('groups').select('id', { count: 'exact', head: true }).is('closed_at', null)),
        countRows('OnlineCourse', sb.from('online_courses').select('group_id', { count: 'exact', head: true }).eq('status', 'closed')),
      ]).then(([open, closedOnline]) => Math.max(0, open - closedOnline)),
      seesFinance ? entities.Receipt.list('-created_date', 5) : Promise.resolve([]),
      countRows('Enrollment', awaitingQuery()),
      countRows('PlacementTest', sb.from('placement_tests').select('id', { count: 'exact', head: true }).eq('status', 'Planifié')),
      seesFinance ? getBrowserClient().rpc('get_finance_charge_summary') : Promise.resolve(null),
      seesFinance ? getBrowserClient().rpc('get_monthly_finance_summary', { p_month_start: monthStart }) : Promise.resolve(null),
      // Waiting rows carried over from an earlier school year are flagged on the card.
      countRows('Enrollment', awaitingQuery().lt('school_year', currentSchoolYear())),
      // D7: only the director's dashboard calls the finished-course list (admin never does).
      userRole === 'director' ? listCoursesToClose(sb).then(({ data, error }) => {
        if (error) { reportError('rpc', 'list_courses_to_close', error); return null; }
        return coursesToCloseCount(data);
      }) : Promise.resolve(null),
    ]).then(([students, teachers, groups, receipts, awaitingGroup, testsPlanifies, financeResult, monthlyResult, awaitingCarriedOver, coursesToClose]) => {
      if (!active) return;
      const finance = seesFinance ? financeReadResult(financeResult, ['total_encaisse','total_restant']) : { state: 'ready', data: null };
      const monthly = seesFinance ? financeReadResult(monthlyResult, ['encaisse','restant','total','count']) : { state: 'ready', data: null };
      if (seesFinance) {
        setFinanceRead(previous => finance.state === 'ready' ? {...finance, scope:authScope} : {...failedRead(previous, finance.reason), state: previous.data ? 'stale' : finance.state});
        setMonthlyRead(previous => monthly.state === 'ready' ? {...monthly, scope:monthlyScope} : {...failedRead(previous, monthly.reason), scope:monthlyScope, state: previous.data ? 'stale' : monthly.state});
      }
      setStats({
        students,
        teachers,
        groups,
        totalEncaisse: finance.data?.total_encaisse,
        awaitingGroup,
        awaitingCarriedOver,
        coursesToClose,
        testsPlanifies,
      });
      setRecentReceipts(receipts.slice(0, 5));
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setReadError(true); setLoading(false);
      setFinanceRead(previous => failedRead(previous));
      setMonthlyRead(previous => failedRead(previous));
    });
    return () => { active = false; };
  }, [userRole, reload, authScope, identity]);

  const PAYMENT_STATUS = {
    'Soldé': { bg: 'bg-emerald-50 text-emerald-700 ring-emerald-100', dot: 'bg-emerald-500' },
    'Acompte versé': { bg: 'bg-amber-50 text-amber-700 ring-amber-100', dot: 'bg-amber-500' },
    'En attente': { bg: 'bg-blue-50 text-blue-700 ring-blue-100', dot: 'bg-blue-400' },
    'En retard': { bg: 'bg-red-50 text-red-700 ring-red-100', dot: 'bg-red-500' },
  };

  if (authError) return <div className="p-8"><ReadState state="error" message="Impossible de charger le tableau de bord." onRetry={() => setAuthRetry(x=>x+1)}/></div>;
  if (redirecting || authScope !== identity) {
    return <div className="p-8 text-center text-muted-foreground text-sm">Chargement...</div>;
  }

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-foreground">Tableau de bord</h1>
          <p className="text-muted-foreground text-sm mt-0.5 min-h-5" data-centre-state={centre.status}>{addressLine(centre)}</p>
        </div>
        {isOperations && (
          <Link
            href="/receipts/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white rounded-xl shadow-sm hover:shadow-md hover:opacity-95 transition-all"
            style={{ background: 'linear-gradient(135deg, #1E4D8B 0%, #1a3f75 100%)' }}
          >
            <FileText size={15} />
            Nouveau reçu
          </Link>
        )}
      </div>

      {readError && <ReadState state="error" message="Impossible de charger le tableau de bord." onRetry={() => setReload(x=>x+1)}/>}
      {isAdmin && !['ready','loading'].includes(financeRead.state) && <ReadState state={financeRead.state} message={financeRead.state === 'refreshing' ? 'Actualisation des totaux financiers…' : financeRead.state === 'stale' ? 'Totaux financiers (encaissé, reste à encaisser) : actualisation impossible, dernières valeurs conservées.' : financeRead.state === 'error' ? 'Impossible de charger les totaux financiers.' : 'Totaux financiers indisponibles.'} onRetry={() => setReload(x=>x+1)}/>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
        {[
          { label: 'Apprenants', value: stats.students, icon: Users, href: '/students', color: 'var(--brand)', bg: '#EEF2FF' },
          { label: 'Enseignants', value: stats.teachers, icon: GraduationCap, href: '/teachers', color: '#7c3aed', bg: '#F5F3FF' },
          { label: 'Groupes actifs', value: stats.groups, icon: BookOpen, href: '/groups', color: '#0891b2', bg: '#ECFEFF' },
          ...(isAdmin ? [
            { label: 'Total encaissé', value: financeRead.data ? `${financeRead.data.total_encaisse.toLocaleString('fr-MA')} MAD` : 'Indisponible', icon: TrendingUp, href: '/finance', color: '#059669', bg: '#ECFDF5' },
            { label: 'Inscrits — groupe à affecter', value: stats.awaitingGroup, icon: Clock, href: '/students?group=unassigned', color: '#d97706', bg: '#FFFBEB',
              note: stats.awaitingCarriedOver > 0 ? `dont ${stats.awaitingCarriedOver} d’une année scolaire précédente` : '' },
            ...(userRole === 'director' ? [
              { label: 'Cours terminés à clôturer', value: stats.coursesToClose ?? 'Indisponible', icon: Lock, href: '/groups?vue=a-cloturer', color: '#475569', bg: '#F1F5F9' },
            ] : []),
            { label: 'Tests planifiés', value: stats.testsPlanifies, icon: CheckCircle, href: '/placement-tests', color: '#B91C2E', bg: '#FFF1F2' },
          ] : [
            { label: 'Tests planifiés', value: stats.testsPlanifies, icon: CheckCircle, href: '/placement-tests', color: '#B91C2E', bg: '#FFF1F2' },
          ]),
        ].map(({ label, value, icon: Icon, href, color, bg, note }) => (
          <Link
            key={label}
            href={href}
            className="group bg-card border border-border rounded-2xl p-5 hover:shadow-md transition-all duration-200 hover:-translate-y-0.5"
          >
            <div className="flex items-start justify-between mb-4">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: bg }}>
                <Icon size={18} style={{ color }} />
              </div>
              <ArrowRight size={14} className="text-muted-foreground/0 group-hover:text-muted-foreground/50 transition-all mt-1" />
            </div>
            <p className="text-2xl font-bold text-foreground mb-1">{label === 'Total encaissé' && financeRead.data ? value : loading ? '—' : readError && label !== 'Total encaissé' ? 'Indisponible' : value}</p>
            <p className="text-xs text-muted-foreground font-medium">{label}</p>
            {note && !loading && <p className="mt-1 text-[11px] text-amber-700">{note}</p>}
          </Link>
        ))}
      </div>

      {isAdmin && <div className="bg-card border border-border rounded-2xl p-5 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="font-semibold text-sm text-foreground">
              Paiements — {formatCentre(new Date(), 'fr-MA', { month: 'long', year: 'numeric' })}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">{monthlyData ? monthlyData.count : '—'} reçu(s) ce mois</p>
          </div>
          <Link href="/finance" className="text-xs font-semibold hover:underline flex items-center gap-1 self-start sm:self-auto" style={{ color: 'var(--brand)' }}>
            Voir Finance <ArrowRight size={11} />
          </Link>
        </div>
        <ReadState state={monthlyRead.state} onRetry={['error','stale','unavailable'].includes(monthlyRead.state) ? () => setReload(x=>x+1) : undefined}>
        {monthlyData && <><div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div className="bg-emerald-50 rounded-xl p-4">
            <p className="text-xs text-emerald-600 font-medium mb-1">Encaissé ce mois</p>
            <p className="text-xl font-bold text-emerald-700">{monthlyData.encaisse.toLocaleString('fr-MA')} MAD</p>
            <p className="text-[11px] text-emerald-700/80 mt-1">Paiements datés de ce mois</p>
          </div>
          <div className="bg-muted rounded-xl p-4">
            <p className="text-xs text-muted-foreground font-medium mb-1">Facturé ce mois</p>
            <p className="text-xl font-bold text-foreground">{monthlyData.total.toLocaleString('fr-MA')} MAD</p>
            <p className="text-[11px] text-muted-foreground mt-1">Engagements créés ce mois</p>
          </div>
          <div className="bg-red-50 rounded-xl p-4">
            <p className="text-xs text-red-500 font-medium mb-1">Reste à encaisser (tous engagements)</p>
            <p className="text-xl font-bold text-red-600">{financeRead.data ? `${financeRead.data.total_restant.toLocaleString('fr-MA')} MAD` : 'Indisponible'}</p>
          </div>
        </div>
        {/* Same set of charges on both sides: this month's charges and what is already paid on them (FIN-9). */}
        {!loading && monthlyData.total > 0 && (() => {
          const alreadyPaid = Math.max(0, monthlyData.total - monthlyData.restant);
          const paidShare = Math.min(100, Math.round((alreadyPaid / monthlyData.total) * 100));
          return <div>
            <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
              <span>Facturé ce mois, dont déjà encaissé : {alreadyPaid.toLocaleString('fr-MA')} MAD</span>
              <span className="font-bold" style={{ color: 'var(--brand)' }}>{paidShare}%</span>
            </div>
            <div className="w-full bg-muted rounded-full h-3 overflow-hidden">
              <div
                className="h-3 rounded-full transition-all"
                style={{
                  width: `${paidShare}%`,
                  background: 'linear-gradient(90deg, #059669, #10b981)',
                }}
              />
            </div>
          </div>;
        })()}
        {!loading && monthlyData.total === 0 && (
          <p className="text-xs text-muted-foreground text-center py-2">Aucun reçu enregistré ce mois.</p>
        )}
        </>}</ReadState>
      </div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-sm text-foreground">Accès rapides</h2>
          </div>
          <div className="p-4 space-y-2">
            {[
              ...(isOperations ? [
                { href: '/receipts/new', label: 'Nouveau reçu de paiement', icon: FileText, color: 'var(--brand)' },
                { href: '/students/new', label: 'Ajouter un apprenant', icon: UserPlus, color: '#7c3aed' },
              ] : []),
              { href: '/attendance', label: 'Marquer les présences', icon: ClipboardCheck, color: '#0891b2' },
              ...(isOperations ? [
                // RWR-r5 §6.4: the Annuaire is the list's cards view.
                { href: '/students?view=cards', label: 'Liste des apprenants', icon: Users, color: '#059669' },
                { href: '/dismissal', label: 'Sortie des jeunes', icon: LogOut, color: '#B91C2E' },
              ] : []),
            // Module switches (plan MSW-r2): a quick link of a module that is off is not drawn.
            ].filter(({ href }) => !isPathClosed(href.split('?')[0], modules)).map(({ href, label, icon: Icon, color }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-muted transition-colors group"
              >
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: color + '15' }}>
                  <Icon size={13} style={{ color }} />
                </div>
                <span className="text-sm font-medium text-foreground group-hover:text-primary">{label}</span>
                <ArrowRight size={12} className="ml-auto text-muted-foreground/0 group-hover:text-muted-foreground/50 transition-all" />
              </Link>
            ))}
          </div>
        </div>

        {isAdmin && <div className="lg:col-span-2 bg-card border border-border rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-sm text-foreground">Reçus récents</h2>
            <Link href="/receipts" className="text-xs font-semibold hover:underline flex items-center gap-1" style={{ color: 'var(--brand)' }}>
              Voir tout <ArrowRight size={11} />
            </Link>
          </div>
          {loading ? (
            <div className="divide-y divide-border" aria-busy="true" aria-label="Chargement des reçus">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-5 py-4 flex items-center justify-between animate-pulse">
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-40 bg-muted rounded" />
                    <div className="h-2 w-24 bg-muted/70 rounded" />
                  </div>
                  <div className="h-5 w-16 bg-muted rounded-full" />
                </div>
              ))}
            </div>
          ) : readError ? <ReadState state="error" message="Reçus indisponibles." onRetry={() => setReload(x=>x+1)}/> : recentReceipts.length === 0 ? (
            <div className="p-8 text-center">
              <FileText size={32} className="mx-auto text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">Aucun reçu pour l&apos;instant.</p>
              <Link href="/receipts/new" className="text-sm font-semibold mt-2 inline-block" style={{ color: 'var(--brand)' }}>Créer le premier →</Link>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentReceipts.map(r => {
                const statusKey = receiptStatus(r);
                const sc = PAYMENT_STATUS[statusKey] || PAYMENT_STATUS['En attente'];
                return (
                  <div key={r.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/40 transition-colors">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-sm text-white bg-primary">
                      {r.nom_prenom?.[0]?.toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      {r.student_id ? <ContextLink href={`/students/${r.student_id}`} className="block text-sm font-semibold text-primary truncate hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded">{r.nom_prenom}</ContextLink> : <p className="text-sm font-semibold text-foreground truncate">{r.nom_prenom}</p>}
                      <Link href={recordHref(`/receipts/${r.id}/print`, '/dashboard')} className="inline-flex min-h-8 items-center text-xs text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded">{r.receipt_number || `#${r.id.slice(-8).toUpperCase()}`}</Link>
                      <p className="text-xs text-muted-foreground">{receiptServiceSummary(r, lists)} · {receiptServiceDescription(r, lists) || 'Reçu historique'} · {r.date}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold text-foreground">{money(receiptAmounts(r).payment)} MAD</p>
                      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ring-1 ${sc.bg}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                        {statusKey}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>}
      </div>
    </div>
  );
}
