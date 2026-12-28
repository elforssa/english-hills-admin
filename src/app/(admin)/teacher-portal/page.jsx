'use client';

import { centreDate } from '@/lib/centreClock.mjs';
import { useEffect, useRef, useState } from 'react';
import { getMyTeacher } from '@/lib/teacher-directory';
import { entities } from '@/lib/entities';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { Users, CheckCircle, XCircle, Clock, AlertCircle, Plus, Edit, Trash2, Bell, Video } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import MessagesTab from '@/components/portals/MessagesTab';
import { isModuleOn } from '@/lib/modules.mjs';
import { useCentre } from '@/lib/centre/CentreProvider';
import { mailtoHref } from '@/lib/centre/identity.mjs';
import { markMyNotificationsRead } from '@/lib/notifications';
import { getMyMessages, loadTeacherAcademicRows } from '@/lib/portal';
import { hasCapability } from '@/lib/roleAccess.mjs';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';
import ListsNotice from '@/lib/lists/ListsNotice';
import { currentTerm, defaultProgramme, levelsFor, listsRefusal, programmeName, termNames } from '@/lib/lists/centreLists.mjs';
import { createAttendanceSessionManager } from '@/lib/attendanceSession.mjs';
import { getBrowserClient } from '@/lib/supabase';
import { groupMemberIds } from '@/lib/enrollmentWorkflow.mjs';
import ReadState from '@/components/operational/ReadState';
import { invalidateAfterLearnerSave } from '@/lib/cacheInvalidation.mjs';
import { queryClientInstance } from '@/lib/query-client';
import { isClosedCourse } from '@/lib/academic/courseClose.mjs';
import { useClosedOnlineGroupIds } from '@/lib/queries';

// Plan SCG-r1 (REL-3): the portal reads its own groups' rows, never whole tables.
const chunks = (values, size = 100) => Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size));
async function readByIds(entity, column, ids, orderBy) {
  const rows = (await Promise.all(chunks([...new Set(ids)]).map(chunk => entity.filterAll({ [column]: chunk }, orderBy)))).flat();
  return [...new Map(rows.map(row => [row.id, row])).values()];
}
const assessmentsOfGroups = groups => readByIds(entities.Assessment, 'group_id', groups.map(g => g.id), '-created_date');

const todayInCasablanca = () => centreDate();

const NOTIF_TYPE_LABELS = {
  absence: 'Absence', payment_reminder: 'Rappel paiement', report_card: 'Bulletin',
  enrollment_confirmed: 'Inscription confirmée', schedule_change: 'Changement horaire',
  class_reminder: 'Rappel de cours', general: 'Général',
};

const inputClass = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-primary";
const labelClass = "block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1";

function AssessmentModal({ assessment, students, groups, onSave, onClose }) {
  const lists = useCentreLists();
  const [form, setForm] = useState(assessment || {
    student_id: '', group_id: '', terme: currentTerm(lists), note_oral: '', note_ecrit: '', note_devoirs: '',
    poids_oral: 40, poids_ecrit: 30, poids_devoirs: 30, niveau_actuel: 'A1', commentaire: '',
  });
  const [saving, setSaving] = useState(false);
  // A new assessment opened before the lists arrived: the current term once they are read (plan
  // EDL-r2). An existing assessment keeps its stored term, empty included, as at the base.
  useEffect(() => { if (!assessment && currentTerm(lists)) setForm(f => (f.terme ? f : { ...f, terme: currentTerm(lists) })); }, [assessment, lists]);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const selectedAssessmentGroup = groups.find(group => group.id === form.group_id);
  const assessmentLevels = levelsFor(lists,
    selectedAssessmentGroup?.session_type || defaultProgramme(lists),
    form.niveau_actuel,
  );

  const weightSum = (parseInt(form.poids_oral, 10) || 0) + (parseInt(form.poids_ecrit, 10) || 0) + (parseInt(form.poids_devoirs, 10) || 0);

  const noteFinale = () => {
    const o = parseFloat(form.note_oral) || 0;
    const e = parseFloat(form.note_ecrit) || 0;
    const d = parseFloat(form.note_devoirs) || 0;
    return ((o * form.poids_oral + e * form.poids_ecrit + d * form.poids_devoirs) / 100).toFixed(1);
  };

  const handleSubmit = async (ev) => {
    if (listsRefusal(lists)) { ev.preventDefault(); toast.error(listsRefusal(lists)); return; }
    ev.preventDefault();
    if (weightSum !== 100) {
      toast.error(`La somme des pondérations doit être 100% (actuellement ${weightSum}%).`);
      return;
    }
    setSaving(true);
    const data = { ...form, student_id: form.student_id || null, group_id: form.group_id || null, note_oral: parseFloat(form.note_oral)||null, note_ecrit: parseFloat(form.note_ecrit)||null, note_devoirs: parseFloat(form.note_devoirs)||null, note_finale: parseFloat(noteFinale()) };
    try {
      if (form.id) {
        await entities.Assessment.update(form.id, data);
        toast.success('Note mise à jour');
      } else {
        await entities.Assessment.create(data);
        toast.success('Note créée');
      }
      onSave();
    } catch {
      // entities.js already toasted — keep modal open for retry.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{form.id ? 'Modifier' : 'Nouvelle évaluation'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ListsNotice lists={lists} />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Apprenant *</label>
              <select className={inputClass} value={form.student_id} onChange={e => set('student_id', e.target.value)} required>
                <option value="">— Choisir —</option>
                {students.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Groupe</label>
              <select className={inputClass} value={form.group_id || ''} onChange={e => {
                const group = groups.find(item => item.id === e.target.value);
                setForm(f => ({ ...f, group_id: e.target.value, niveau_actuel: group?.niveau || f.niveau_actuel }));
              }}>
                <option value="">— Choisir —</option>
                {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Terme</label>
              <select className={inputClass} value={form.terme} onChange={e => set('terme', e.target.value)}>
                {termNames(lists, form.terme).map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Niveau actuel</label>
              <select className={inputClass} value={form.niveau_actuel || ''} onChange={e => set('niveau_actuel', e.target.value)}>
                {assessmentLevels.map(n => <option key={n}>{n}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className={labelClass}>Pondérations (Oral / Écrit / Devoirs) — total {weightSum}%</label>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min="0" max="100" className={inputClass} value={form.poids_oral} onChange={e => set('poids_oral', parseInt(e.target.value, 10) || 0)} aria-label="Pondération oral" />
                <input type="number" min="0" max="100" className={inputClass} value={form.poids_ecrit} onChange={e => set('poids_ecrit', parseInt(e.target.value, 10) || 0)} aria-label="Pondération écrit" />
                <input type="number" min="0" max="100" className={inputClass} value={form.poids_devoirs} onChange={e => set('poids_devoirs', parseInt(e.target.value, 10) || 0)} aria-label="Pondération devoirs" />
              </div>
              {weightSum !== 100 && <p className="text-xs text-red-600 mt-1">La somme doit être 100%.</p>}
            </div>
            <div>
              <label className={labelClass}>Oral ({form.poids_oral}%)</label>
              <input type="number" min="0" max="20" className={inputClass} value={form.note_oral || ''} onChange={e => set('note_oral', e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Écrit ({form.poids_ecrit}%)</label>
              <input type="number" min="0" max="20" className={inputClass} value={form.note_ecrit || ''} onChange={e => set('note_ecrit', e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Devoirs ({form.poids_devoirs}%)</label>
              <input type="number" min="0" max="20" className={inputClass} value={form.note_devoirs || ''} onChange={e => set('note_devoirs', e.target.value)} />
            </div>
            <div className="flex items-end pb-1">
              <div className="w-full px-4 py-2 rounded-md text-center font-bold text-lg bg-primary/10 text-primary">
                Finale: {noteFinale()} / 20
              </div>
            </div>
            <div className="col-span-2">
              <label className={labelClass}>Commentaire</label>
              <textarea className={`${inputClass} h-16 resize-none`} value={form.commentaire || ''} onChange={e => set('commentaire', e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={saving}>{saving ? '...' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NotesTab({ groups, students, assessments: initialAssessments, setAssessments, canDelete }) {
  const [modal, setModal] = useState(null);
  const [localAssessments, setLocalAssessments] = useState(initialAssessments);

  useEffect(() => { setLocalAssessments(initialAssessments); }, [initialAssessments]);

  const reload = async () => {
    if (!groups.length) return;
    const filtered = await assessmentsOfGroups(groups);
    setLocalAssessments(filtered);
    setAssessments(filtered);
  };

  const handleDelete = async (id) => {
    if (!confirm('Supprimer ?')) return;
    await entities.Assessment.delete(id);
    toast.success('Supprimé');
    reload();
  };

  return (
    <div>
      <div className="flex justify-end mb-3">
        <button onClick={() => setModal({})} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white rounded-md bg-primary hover:opacity-90">
          <Plus size={14} /> Saisir une note
        </button>
      </div>
      <div className="bg-card border border-border rounded-lg overflow-hidden divide-y divide-border">
        {localAssessments.map(a => (
          <div key={a.id} className="flex items-center justify-between px-4 py-3">
            <div>
              <p className="text-sm font-medium">{students.find(s => s.id === a.student_id)?.full_name || '—'}</p>
              <p className="text-xs text-muted-foreground">{a.terme} · {groups.find(g => g.id === a.group_id)?.name || '—'}</p>
            </div>
            <div className="flex items-center gap-3">
              <p className="font-bold text-primary">{a.note_finale ?? '—'}/20</p>
              <button onClick={() => setModal(a)} className="p-1 rounded hover:bg-muted text-muted-foreground"><Edit size={13} /></button>
              {canDelete && <button onClick={() => handleDelete(a.id)} aria-label="Supprimer la note" className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600"><Trash2 size={13} /></button>}
            </div>
          </div>
        ))}
        {localAssessments.length === 0 && (
          <div className="p-12 text-center text-muted-foreground text-sm">
            <div className="text-4xl mb-3">📝</div>
            <p>Aucune note enregistrée pour vos groupes.</p>
          </div>
        )}
      </div>
      {modal !== null && (
        <AssessmentModal
          assessment={modal.id ? modal : null}
          students={students}
          groups={groups.filter(g => !g.closed_at || g.id === modal.group_id)}
          onSave={() => { setModal(null); reload(); }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

const STATUS_CONFIG = {
  'Présent': 'bg-green-100 text-green-700',
  'Absent': 'bg-red-100 text-red-700',
  'Retard': 'bg-yellow-100 text-yellow-700',
  'Justifié': 'bg-blue-100 text-blue-700',
};
const ICONS = { 'Présent': CheckCircle, 'Absent': XCircle, 'Retard': Clock, 'Justifié': AlertCircle };

export default function TeacherPortal() {
  const lists = useCentreLists();
  const { user: sessionUser, modules } = useAuth();
  // Module switches (plan MSW-r2, layer 5): tabs of a module that is off are not drawn
  // and their data is not requested.
  const on = key => isModuleOn(modules, key);
  const TAB_MODULE = { grades: 'assessments', notes: 'assessments', portfolio: 'portfolios', pickup: 'dismissal', notifications: 'messages', messages: 'messages' };
  const tabOn = id => !TAB_MODULE[id] || on(TAB_MODULE[id]);
  const [user, setUser] = useState(null);
  const [teacher, setTeacher] = useState(null);
  const [groups, setGroups] = useState([]);
  // CDC (D4): a closed course leaves the group cards and the roll call; past
  // assessments keep reading every group.
  const closedOnline = useClosedOnlineGroupIds();
  const openGroups = groups.filter(g => !isClosedCourse(g, closedOnline));
  const [students, setStudents] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [sessionDate, setSessionDate] = useState(todayInCasablanca);
  const sessionManager = useRef(null);
  if (!sessionManager.current) {
    sessionManager.current = createAttendanceSessionManager({
      loadSession: (group, date) => entities.Attendance.filter({ group_id: group, session_date: date }),
      loadHistory: async () => [],
      saveRow: async (studentId, group, date, status) => {
        const { error } = await getBrowserClient().rpc('save_attendance', {
          p_student: studentId, p_group: group, p_date: date, p_status: status,
        });
        if (error) throw error;
      },
    });
  }
  const [sessionState, setSessionState] = useState(sessionManager.current.getState);
  const [notifications, setNotifications] = useState([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const centre = useCentre();
  const officeMailto = mailtoHref(centre.email);
  const [tab, setTab] = useState('groups');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    Promise.resolve(sessionUser).then(async (u) => {
      setUser(u);
      const me = await getMyTeacher();
      setTeacher(me);
      // A matched teacher sees their groups. A director viewing this portal
      // (no teachers row) sees all groups. An unmatched teacher sees none —
      // the empty-state banner below tells them to contact the office.
      const myGroups = me
        ? await entities.Group.filterAll({ teacher_id: me.id }, 'name')
        : (u?.role === 'director' ? await entities.Group.listAll('name') : []);
      setGroups(myGroups);
      // Personal notifications (keyed by account) + unread messages + office contact.
      if (on('messages')) entities.Notification.filterAll({ recipient_profile_id: u?.id }, '-created_date')
        .then(setNotifications).catch(() => {});
      if (u?.role === 'teacher' && on('messages')) {
        getMyMessages('inbox').then(rows => setUnreadMessages(rows.filter(m => !m.read).length)).catch(() => {});
      }
      // Teachers read the class list of their groups (no contact field); a
      // director viewing this portal keeps the staff reads.
      if (u?.role === 'teacher') {
        const roster = await loadTeacherAcademicRows();
        setStudents(roster.students);
        setEnrollments(roster.enrollments);
      } else {
        const allStudents = await entities.Student.listAll('full_name');
        setStudents(allStudents);
        // Validated enrollments let us include students enrolled in a group even
        // if their student.groupe_id wasn't set — matches the /attendance roster.
        setEnrollments(await entities.Enrollment.filterAll({ status: ['Validated', 'Trial'] }, '-created_date'));
      }
      // RLS scopes announcements to what this teacher may see (audience 'all',
      // 'teachers', and their groups). No client-side audience filter needed.
      const ann = on('messages') ? await entities.Announcement.list('-created_date', 10) : [];
      setAnnouncements(ann);
      if (myGroups.length > 0 && on('assessments')) setAssessments(await assessmentsOfGroups(myGroups));
      setLoading(false);
    }).catch(() => { setLoadError(true); setLoading(false); });
  // Identity comes from AuthContext, resolved by the admin layout before this page
  // renders; this load runs on mount and on retry.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const memberIds = groupMemberIds(students, enrollments, selectedGroup);
  const groupStudents = students.filter(s => memberIds.has(s.id));

  useEffect(() => sessionManager.current.subscribe(setSessionState), []);
  useEffect(() => { sessionManager.current.select(selectedGroup, sessionDate); }, [selectedGroup, sessionDate]);
  const selectedKey = selectedGroup ? `${selectedGroup}|${sessionDate}` : '';
  const sessionReady = sessionState.key === selectedKey && sessionState.phase === 'ready';
  const sessionError = sessionState.key === selectedKey && sessionState.phase === 'error';
  const statuses = sessionReady ? sessionState.statuses : {};
  const saving = sessionState.key === selectedKey && sessionState.saving;

  // Mark notifications read when the tab is opened, then clear the badge.
  useEffect(() => {
    if (tab !== 'notifications') return;
    if (!notifications.some(n => !n.read_at)) return;
    markMyNotificationsRead().then((updated) => {
      if (!updated) return;
      setNotifications(prev => prev.map(n => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })));
    }).catch(() => toast.error('Lecture des notifications non enregistrée. Réessayez.'));
  }, [tab, notifications]);

  const handleSave = async () => {
    const result = await sessionManager.current.save(selectedGroup, sessionDate, groupStudents);
    if (result.skipped) return;
    invalidateAfterLearnerSave(queryClientInstance);
    const label = `${result.date}`;
    if (result.failed === 0 && !result.refreshFailed) toast.success(`Présences enregistrées : ${label}`);
    else toast.error(`Présences non confirmées (${label}). Rechargez la séance avant une nouvelle saisie.`);
  };

  if (loading) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto animate-pulse">
        <div className="h-6 w-48 bg-muted rounded mb-2" />
        <div className="h-3 w-64 bg-muted/70 rounded mb-6" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-xl p-5 h-32" />
          ))}
        </div>
      </div>
    );
  }

  // A failed load is a connection problem, never an empty portal (REL-9).
  if (loadError) {
    return (
      <div className="p-4 lg:p-8 max-w-5xl mx-auto">
        <ReadState state="error" message="Impossible de charger votre espace enseignant. Vérifiez la connexion puis réessayez."
          onRetry={() => setAttempt(value => value + 1)} />
      </div>
    );
  }

  const wasDirector = user?.role === 'director' && teacher === null;
  const unmatchedTeacher = user?.role === 'teacher' && teacher === null;

  const TABS = [
    { id: 'groups', label: 'Mes groupes' },
    { id: 'attendance', label: 'Présences' },
    { id: 'notes', label: 'Notes' },
    { id: 'notifications', label: 'Notifications', badge: notifications.filter(n => !n.read_at).length },
    { id: 'messages', label: 'Messages', badge: unreadMessages },
  ].filter(t => tabOn(t.id));

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">Espace Enseignant</h1>
          <p className="text-muted-foreground text-sm mt-1">Bienvenue, {user?.full_name}</p>
          {on('online') && <Link href="/teacher-portal/online" className="mt-2 inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"><Video size={14} /> Mes cours en ligne</Link>}
        </div>
        {wasDirector && (
          <a
            href="/settings"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-card hover:bg-muted transition text-muted-foreground"
          >
            ⚙️ Paramètres (changer de rôle)
          </a>
        )}
      </div>

      {unmatchedTeacher && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-5 text-sm text-amber-800">
          <p className="font-semibold mb-1">Aucune fiche enseignant liée à votre compte</p>
          <p>
            Votre compte n’est relié à aucune fiche enseignant active,
            donc aucun groupe ni apprenant n’apparaît ici. Merci de contacter l’administration
            {officeMailto ? <> à <a className="font-semibold underline" href={officeMailto}>{centre.email}</a></> : null}
            {' '}pour relier votre compte.
          </p>
        </div>
      )}

      {announcements.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-5">
          <p className="text-xs font-semibold text-blue-700 mb-2">ANNONCES</p>
          {announcements.slice(0, 2).map(a => (
            <div key={a.id} className="mb-1">
              <p className="text-sm font-semibold">{a.title}</p>
              <p className="text-xs text-blue-800">{a.body}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-1 border border-border rounded-lg p-1 bg-muted w-full overflow-x-auto mb-6">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`px-4 py-2 text-sm font-medium rounded-md transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${tab === t.id ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            {t.label}
            {t.badge > 0 && (
              <span className="inline-flex items-center justify-center text-[10px] font-bold text-white bg-primary rounded-full min-w-4 h-4 px-1">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'groups' && tabOn('groups') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {openGroups.map(g => {
            const count = groupMemberIds(students, enrollments, g.id).size;
            return (
              <div key={g.id} className="bg-card border border-border rounded-xl p-5">
                <div className="flex items-start justify-between mb-3">
                  <span className="text-xs font-bold text-white px-2 py-0.5 rounded bg-primary">{g.niveau}</span>
                  <span className="text-xs text-muted-foreground">{g.terme}</span>
                </div>
                <p className="font-semibold">{g.name}</p>
                <p className="text-xs text-muted-foreground mt-1">{programmeName(lists, g.session_type || defaultProgramme(lists))} · {g.niveau}</p>
                <p className="text-xs text-muted-foreground">{g.jours} {g.horaire}</p>
                <p className="text-xs text-muted-foreground">{g.salle || '—'}</p>
                <div className="flex items-center gap-1 mt-3 text-xs text-muted-foreground">
                  <Users size={12} /> {count} apprenants
                </div>
              </div>
            );
          })}
          {openGroups.length === 0 && <div className="col-span-3 p-8 text-center text-muted-foreground text-sm">Aucun groupe assigné.</div>}
        </div>
      )}

      {tab === 'attendance' && tabOn('attendance') && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="teacher-attendance-group" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Groupe</label>
              <select id="teacher-attendance-group" className="w-full border border-border rounded-md px-3 py-2 text-sm bg-white" value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}>
                <option value="">— Choisir un groupe —</option>
                {openGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="teacher-attendance-date" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Date</label>
              <input id="teacher-attendance-date" type="date" className="w-full border border-border rounded-md px-3 py-2 text-sm bg-white" value={sessionDate} onChange={e => setSessionDate(e.target.value)} max={todayInCasablanca()} />
            </div>
          </div>
          {selectedGroup && (
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              {!sessionReady && !sessionError && <p className="p-4 text-sm text-muted-foreground" role="status">Chargement de la séance…</p>}
              {sessionError && <div className="p-4 text-sm" role="alert">Impossible de charger la séance. <button className="text-primary underline" onClick={() => sessionManager.current.select(selectedGroup, sessionDate)}>Réessayer</button></div>}
              {sessionReady && <>
              <div className="divide-y divide-border">
                {groupStudents.map(student => {
                  const status = statuses[student.id] || 'Présent';
                  return (
                    <div key={student.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3">
                      <p className="text-sm font-medium">{student.full_name}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.keys(STATUS_CONFIG).map(s => {
                          const Icon = ICONS[s];
                          return (
                            <button key={s} onClick={() => sessionManager.current.setStatus(selectedGroup, sessionDate, student.id, s)} disabled={saving} aria-pressed={status === s}
                              className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border transition-colors ${status === s ? STATUS_CONFIG[s] + ' border-transparent' : 'bg-white text-muted-foreground border-border hover:bg-muted'}`}>
                              <Icon size={11} />{s}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              {groupStudents.length > 0 && (
                <div className="px-4 py-3 border-t border-border">
                  <button onClick={handleSave} disabled={!sessionReady || saving} className="px-4 py-2 text-sm font-semibold text-white rounded-md bg-primary hover:opacity-90 disabled:opacity-50">
                    {saving ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              )}
              </>}
            </div>
          )}
        </div>
      )}

      {tab === 'notes' && tabOn('notes') && (
        <NotesTab groups={groups} students={students} assessments={assessments} setAssessments={setAssessments}
          canDelete={hasCapability(user?.role, 'canDeleteAcademicRecords')} />
      )}

      {tab === 'notifications' && tabOn('notifications') && (
        <div className="bg-card border border-border rounded-lg overflow-hidden divide-y divide-border">
          {notifications.map(n => (
            <div key={n.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3 mb-1">
                <p className="text-sm font-semibold">{n.subject}</p>
                <span className="text-xs text-muted-foreground flex-shrink-0">{(n.created_date || '').slice(0, 10)}</span>
              </div>
              <p className="text-xs text-muted-foreground mb-1">{NOTIF_TYPE_LABELS[n.type] || NOTIF_TYPE_LABELS.general}</p>
              <p className="text-sm text-foreground/90 whitespace-pre-wrap">{n.message}</p>
            </div>
          ))}
          {notifications.length === 0 && (
            <div className="p-10 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
              <Bell size={20} className="opacity-40" />
              Aucune notification pour le moment.
            </div>
          )}
        </div>
      )}

      {tab === 'messages' && tabOn('messages') && (
        user?.role === 'teacher'
          ? <MessagesTab onUnreadChange={setUnreadMessages} />
          : <div className="p-8 text-center text-muted-foreground text-sm bg-card border border-border rounded-lg">La messagerie du personnel se trouve dans Communications.</div>
      )}

    </div>
  );
}
