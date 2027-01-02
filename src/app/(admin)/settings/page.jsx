'use client';
import { useAuth } from '@/context/AuthContext';
import { ageCategoryLabel } from '@/lib/ui/presentation.mjs';

import { ReceptionistAccount } from '@/components/students/ReceptionistOperations';
import CentreHoursCard from '@/components/crm/CentreHoursCard';
import CatalogueCard from '@/components/settings/CatalogueCard';
import AgeBandsCard from '@/components/settings/AgeBandsCard';
import TermsCard from '@/components/settings/TermsCard';
import ModulesCard from '@/components/settings/ModulesCard';
import CentreIdentityCard from '@/components/settings/CentreIdentityCard';
import ReceiptSettingsCard from '@/components/settings/ReceiptSettingsCard';
import { isRoleClosed } from '@/lib/modules.mjs';

import { useCallback, useEffect, useState } from 'react';
import { entities, users } from '@/lib/entities';
import { Users, UserPlus, Edit2, Check, X, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getTeacherDirectory } from '@/lib/teacher-directory';
import { cancelInvitation, portalErrorMessage, previewFamilyInvitation, removePendingAccount } from '@/lib/portal';
import { useCentreLists } from '@/lib/lists/CentreListsProvider';
import { CANCEL_INVITATION_LABEL, INVITATIONS_UNAVAILABLE, INVITATION_STATUS_LABELS, PENDING_ACCOUNT_LABEL, REMOVE_PENDING_ACCOUNT_LABEL, canCancelInvitation, cancelInvitationConfirm, cancelInvitationDone, invitationDate, invitationState, pendingAccountAction, pendingAccountDetail, removePendingAccountConfirm, removePendingAccountDone, roleLabel, sortInvitations } from '@/lib/invitations.mjs';

const inputClass = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-primary";
const inputReadOnly = "w-full border border-border rounded-md px-3 py-2 text-sm bg-muted text-muted-foreground focus:outline-none";
const labelClass = "block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1";

const ROLE_CONFIG = [
  { value: 'director', label: 'Directeur', color: '#B91C2E' },
  { value: 'admin', label: 'Admin', color: 'var(--brand)' },
  { value: 'receptionist', label: 'Accueil', color: '#0369a1' },
  { value: 'teacher', label: 'Enseignant', color: '#7c3aed' },
  { value: 'parent', label: 'Parent', color: '#0891b2' },
  { value: 'student', label: 'Apprenant', color: '#059669' },
];

// An account still waiting for its first sign-in reads « En attente d’activation » (finding 16).
function getRoleLabel(role) {
  if (role === 'pending') return PENDING_ACCOUNT_LABEL;
  return ROLE_CONFIG.find(r => r.value === role)?.label || roleLabel(role);
}
function getRoleColor(role) {
  if (role === 'pending') return '#b45309';
  return ROLE_CONFIG.find(r => r.value === role)?.color || '#888';
}

// Invitations still waiting (public.pending_roles), read with the caller's own session under the
// existing rule (admin and director only). Display only: a failed read shows a French line.
function usePendingInvitations(enabled) {
  const [state, setState] = useState({ rows: [], error: false, loading: Boolean(enabled) });
  const reload = useCallback(async () => {
    if (!enabled) return;
    setState(current => ({ ...current, loading: true }));
    try {
      const rows = await entities.PendingRole.listAll('-created_at');
      setState({ rows, error: false, loading: false });
    } catch {
      setState({ rows: [], error: true, loading: false });
    }
  }, [enabled]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

const CANCEL_FAILED = 'Annulation impossible. Rechargez la page et réessayez.';

// Cancel a waiting invitation (migration 153, plan GCI-r1): the database decides who may; the
// confirmation names the address, because a removed account cannot be brought back.
async function confirmCancelInvitation(invitation, after) {
  if (!window.confirm(cancelInvitationConfirm(invitation.email))) return;
  try {
    toast.success(cancelInvitationDone(await cancelInvitation(invitation.id)));
  } catch (err) {
    toast.error(portalErrorMessage(err, CANCEL_FAILED));
  }
  after();
}

function UserManagement({ currentUser }) {
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editRole, setEditRole] = useState('');

  const isDirector = currentUser?.role === 'director';
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'director';
  const invitations = usePendingInvitations(isAdmin);

  const load = async () => {
    setLoading(true);
    const list = await entities.User.listAll('full_name');
    setUsersList(list);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const startEdit = (user) => {
    setEditingId(user.id);
    setEditRole(user.role || 'parent');
  };

  const cancelEdit = () => { setEditingId(null); setEditRole(''); };

  const saveRole = async (userId) => {
    if (!isDirector && (['director', 'admin', 'receptionist'].includes(editRole))) {
      toast.error('Seul le directeur peut attribuer ce rôle.');
      return;
    }
    try {
      await users.updateRole(userId, editRole);
      toast.success('Rôle mis à jour');
      setEditingId(null);
      load();
    } catch (err) {
      toast.error(err?.message || 'Échec de la mise à jour du rôle.');
    }
  };

  // A waiting account (decision D7): cancel its invitation, or remove it when none is left.
  const runPendingAction = async (user, action) => {
    const reloadBoth = () => { invitations.reload(); load(); };
    if (action.kind === 'cancel') return confirmCancelInvitation(action.invitation, reloadBoth);
    if (!window.confirm(removePendingAccountConfirm(user.email))) return;
    try {
      const result = await removePendingAccount(user.id);
      (result?.removed ? toast.success : toast.warning)(removePendingAccountDone(result));
    } catch (err) {
      toast.error(portalErrorMessage(err, 'Suppression impossible. Rechargez la page et réessayez.'));
    }
    reloadBoth();
  };

  // Module switches (plan MSW-r2, layer 7): a role whose module is off is not offered.
  const { modules } = useAuth();
  const availableRoles = (isDirector
    ? ROLE_CONFIG
    : ROLE_CONFIG.filter(r => !['director', 'admin', 'receptionist'].includes(r.value)))
    .filter(r => !isRoleClosed(r.value, modules));

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex items-center gap-3 mb-5">
        <Users size={18} style={{ color: 'var(--brand)' }} />
        <h2 className="font-semibold">Gestion des utilisateurs</h2>
      </div>
      {!isAdmin && (
        <p className="text-sm text-muted-foreground">Accès réservé aux administrateurs.</p>
      )}
      {isAdmin && (
        loading ? (
          <p className="text-sm text-muted-foreground py-4">Chargement...</p>
        ) : (
          <div className="space-y-2">
            {usersList.map(u => (
              <div key={u.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{u.full_name || u.email}</p>
                  <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                  {u.role === 'pending' && (
                    <p className="text-xs text-amber-800 truncate" data-testid="pending-account-detail">
                      {invitations.loading ? 'Lecture de l’invitation…' : invitations.error ? INVITATIONS_UNAVAILABLE : pendingAccountDetail(u, invitations.rows)}
                    </p>
                  )}
                </div>
                {editingId === u.id ? (
                  <div className="flex items-center gap-2">
                    <select
                      className="border border-border rounded-md px-2 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-primary"
                      value={editRole}
                      onChange={e => setEditRole(e.target.value)}
                    >
                      {availableRoles.map(r => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                    <button onClick={() => saveRole(u.id)} className="p-1 rounded hover:bg-green-50 text-green-600"><Check size={14} /></button>
                    <button onClick={cancelEdit} className="p-1 rounded hover:bg-red-50 text-muted-foreground"><X size={14} /></button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span
                      className="text-xs font-medium px-2 py-1 rounded-full"
                      style={{ backgroundColor: getRoleColor(u.role) + '18', color: getRoleColor(u.role) }}
                    >
                      {getRoleLabel(u.role || 'parent')}
                    </span>
                    {(isDirector || (isAdmin && !['director', 'admin', 'receptionist'].includes(u.role))) && (
                      <button onClick={() => startEdit(u)} className="p-1 rounded hover:bg-muted text-muted-foreground"><Edit2 size={13} /></button>
                    )}
                    {(() => {
                      const action = !invitations.loading && !invitations.error ? pendingAccountAction(currentUser?.role, u, invitations.rows) : null;
                      return action && (
                        <button type="button" onClick={() => runPendingAction(u, action)} data-testid="pending-account-action"
                          className="text-xs font-medium px-2 py-1 rounded-md border border-border text-rose-700 hover:bg-rose-50">
                          {action.kind === 'cancel' ? CANCEL_INVITATION_LABEL : REMOVE_PENDING_ACCOUNT_LABEL}
                        </button>
                      );
                    })()}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

const chooseRoleFirst = 'Choisissez le rôle à attribuer : l’invitation ne peut pas être envoyée sans rôle.';

function InviteUserForm({ currentUser }) {
  const lists = useCentreLists();
  const [email, setEmail] = useState('');
  // No role is preselected (owner decision 2026-12-28): the person inviting chooses one.
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(false);
  const [invited, setInvited] = useState([]);
  // Family invitations (plan PRF-r2 D3): the address only proposes learners;
  // staff tick each one, and confirm with the family when names or phones differ.
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [selected, setSelected] = useState([]);
  const [confirmed, setConfirmed] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teacherId, setTeacherId] = useState('');

  const isDirector = currentUser?.role === 'director';
  const isAdmin = currentUser?.role === 'admin' || isDirector;
  const familyRole = role === 'parent' || role === 'student';
  const invitations = usePendingInvitations(isAdmin);

  const { modules } = useAuth();
  const ROLES = (isDirector
    ? [
        { value: 'student', label: 'Apprenant' },
        { value: 'parent',  label: 'Parent' },
        { value: 'teacher', label: 'Enseignant' },
        { value: 'admin',   label: 'Admin' },
        { value: 'director', label: 'Directeur' },
        { value: 'receptionist', label: 'Accueil' },
      ]
    : [
        { value: 'student', label: 'Apprenant' },
        { value: 'parent',  label: 'Parent' },
        { value: 'teacher', label: 'Enseignant' },
      ]).filter(r => !isRoleClosed(r.value, modules));
  const roleOffered = ROLES.some(r => r.value === role);
  // A chosen role that is no longer offered (a module switched off) is cleared, never replaced.
  useEffect(() => {
    if (role && !roleOffered) setRole('');
  }, [role, roleOffered]);

  useEffect(() => {
    if (role !== 'teacher' || teachers.length) return;
    getTeacherDirectory().then(setTeachers).catch(() => toast.error('Impossible de charger les fiches enseignants.'));
  }, [role, teachers.length]);

  const resetPreview = () => { setPreview(null); setSelected([]); setConfirmed([]); };
  const needsConfirmation = Boolean(preview?.mixed_surnames || preview?.mixed_phones);

  const loadPreview = async () => {
    if (!email.trim()) return;
    setPreviewing(true);
    try {
      const result = await previewFamilyInvitation(email.trim(), role);
      setPreview(result);
      setSelected([]);
      setConfirmed([]);
    } catch (err) {
      toast.error(portalErrorMessage(err, 'Vérification impossible. Réessayez.'));
    } finally {
      setPreviewing(false);
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!email) return;
    if (!role) {
      toast.error(chooseRoleFirst);
      return;
    }
    if (!ROLES.some(r => r.value === role)) {
      toast.error("Vous n'êtes pas autorisé à attribuer ce rôle.");
      return;
    }
    if (familyRole && (!preview || preview.refusal || selected.length === 0)) {
      toast.error('Vérifiez l’adresse puis cochez les apprenants à relier.');
      return;
    }
    if (familyRole && needsConfirmation && selected.some(id => !confirmed.includes(id))) {
      toast.error('Confirmez chaque apprenant avec la famille avant d’inviter.');
      return;
    }
    if (role === 'teacher' && !teacherId) {
      toast.error('Choisissez la fiche enseignant à relier.');
      return;
    }
    setLoading(true);
    const trimmedEmail = email.trim();

    try {
      // The API delegates role authorization to the authenticated database
      // operation; the service key is used only for Auth invitation delivery.
      const result = await users.inviteUser(trimmedEmail, role, {
        studentIds: familyRole ? selected : undefined,
        teacherId: role === 'teacher' ? teacherId : undefined,
      });
      setInvited(prev => [...prev, { email: trimmedEmail, role }]);
      invitations.reload();
      if (result?.alreadyRegistered) {
        toast.success(`${trimmedEmail} : invitation traitée. Un rôle en attente sera appliqué à la prochaine connexion ; un rôle actif n'est pas modifié par une invitation.`);
      } else {
        toast.success(`Invitation envoyée à ${trimmedEmail} avec le rôle "${ROLES.find(r => r.value === role)?.label}".`);
      }
      if (role === 'teacher' && result?.teacherHasGroup === false) {
        toast.warning('Cette fiche enseignant n’a encore aucun groupe : le compte ne verra aucun apprenant.');
      }
      setEmail('');
      setRole('');
      setTeacherId('');
      resetPreview();
    } catch (err) {
      toast.error(err?.message || "Échec de l'envoi de l'invitation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 max-w-lg">
      <div className="flex items-center gap-3 mb-5">
        <UserPlus size={18} className="text-primary" />
        <h2 className="font-semibold">Inviter un utilisateur</h2>
      </div>

      <form onSubmit={handleInvite} className="space-y-4">
        <div>
          <label htmlFor="invite-email" className={labelClass}>Adresse email</label>
          <input
            id="invite-email"
            type="email"
            required
            className={inputClass}
            placeholder="partenaire@email.com"
            value={email}
            onChange={e => { setEmail(e.target.value); resetPreview(); }}
          />
        </div>
        <div>
          <label className={labelClass}>Rôle à attribuer</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
            {ROLES.map(r => (
              <button
                key={r.value}
                type="button"
                aria-pressed={role === r.value}
                onClick={() => { setRole(r.value); resetPreview(); }}
                className={`px-3 py-2 rounded-lg border text-sm font-medium transition-all text-left ${
                  role === r.value
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-white text-muted-foreground hover:bg-muted'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          {!role && <p id="invite-role-missing" className="mt-2 text-xs text-amber-800">{chooseRoleFirst}</p>}
        </div>

        {familyRole && (
          <div className="space-y-3">
            <button type="button" onClick={loadPreview} disabled={!email.trim() || previewing}
              className="px-4 py-2 text-sm font-semibold rounded-lg border border-border hover:bg-muted disabled:opacity-50">
              {previewing ? 'Vérification…' : 'Vérifier les apprenants de cette adresse'}
            </button>
            {preview?.refusal && (
              <p role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">{preview.refusal.message}</p>
            )}
            {preview && !preview.refusal && (
              <fieldset className="space-y-2">
                <legend className={labelClass}>Apprenants à relier à ce compte</legend>
                {needsConfirmation && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    Noms ou téléphones différents : confirmez chaque apprenant avec la famille.
                  </p>
                )}
                {preview.matches.map(m => (
                  <div key={m.student_id} className="border border-border rounded-lg p-2 text-sm">
                    <label className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1" checked={selected.includes(m.student_id)} disabled={m.linked}
                        onChange={e => setSelected(prev => e.target.checked ? [...prev, m.student_id] : prev.filter(id => id !== m.student_id))} />
                      <span>
                        <span className="font-medium">{m.full_name}</span>
                        <span className="block text-xs text-muted-foreground">{ageCategoryLabel(m.age_category, lists)} · {m.groups.length ? m.groups.join(', ') : 'sans groupe'}{m.linked ? ' · déjà relié' : ''}</span>
                      </span>
                    </label>
                    {needsConfirmation && selected.includes(m.student_id) && (
                      <label className="flex items-center gap-2 mt-2 text-xs">
                        <input type="checkbox" checked={confirmed.includes(m.student_id)}
                          onChange={e => setConfirmed(prev => e.target.checked ? [...prev, m.student_id] : prev.filter(id => id !== m.student_id))} />
                        J&apos;ai vérifié avec la famille
                      </label>
                    )}
                  </div>
                ))}
              </fieldset>
            )}
          </div>
        )}

        {role === 'teacher' && (
          <div>
            <label htmlFor="invite-teacher" className={labelClass}>Fiche enseignant</label>
            <select id="invite-teacher" className={inputClass} value={teacherId} onChange={e => setTeacherId(e.target.value)} required>
              <option value="">— Choisir —</option>
              {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-1">L’adresse invitée doit être celle de la fiche choisie.</p>
          </div>
        )}

        {roleOffered && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-xs text-green-800 flex gap-2">
          <CheckCircle size={14} className="shrink-0 mt-0.5 text-green-700" />
          <div>
            <strong>Automatique&nbsp;:</strong> Le rôle <strong>{ROLES.find(r => r.value === role)?.label}</strong> sera appliqué automatiquement dès que l&apos;invité se connecte pour la première fois.
          </div>
        </div>}

        <button
          type="submit"
          disabled={loading || !role}
          aria-describedby={role ? undefined : 'invite-role-missing'}
          className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white rounded-lg bg-primary hover:opacity-90 disabled:opacity-50 transition"
        >
          <UserPlus size={15} />
          {loading ? 'Envoi...' : "Envoyer l'invitation"}
        </button>
      </form>

      <div className="mt-5 border-t border-border pt-4" data-testid="pending-invitations">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Invitations en attente</p>
        <p className="text-xs text-muted-foreground mb-2">Une invitation reste en attente jusqu’à la première connexion de la personne. Pour la renvoyer, invitez à nouveau la même adresse.</p>
        {invitations.loading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : invitations.error ? (
          <>
            <p role="alert" className="text-sm text-amber-800">{INVITATIONS_UNAVAILABLE}</p>
            {invited.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <p className="text-xs text-muted-foreground">Envoyées depuis l’ouverture de cette page :</p>
                {invited.map((inv, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="text-foreground">{inv.email}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">{roleLabel(inv.role)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : invitations.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune invitation en attente.</p>
        ) : (
          <div className="space-y-1.5">
            {sortInvitations(invitations.rows).map(inv => {
              const state = invitationState(inv);
              return (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-foreground">{inv.email}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">{roleLabel(inv.role)}</span>
                    <span className={`px-2 py-0.5 rounded-full font-medium ${state === 'expired' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{INVITATION_STATUS_LABELS[state]}</span>
                    {invitationDate(inv.created_at) && <span className="text-muted-foreground">envoyée le {invitationDate(inv.created_at)}</span>}
                    {canCancelInvitation(currentUser?.role, inv) && (
                      <button type="button" onClick={() => confirmCancelInvitation(inv, invitations.reload)} data-testid="cancel-invitation"
                        aria-label={`${CANCEL_INVITATION_LABEL} : ${inv.email}`}
                        className="px-2 py-0.5 rounded-md border border-border font-medium text-rose-700 hover:bg-rose-50">
                        Annuler
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { role } = useAuth();
  return role === 'receptionist' ? <ReceptionistAccount /> : <Settings />;
}

function Settings() {
  const [tab, setTab] = useState('center');
  const [currentUser, setCurrentUser] = useState(null);

  // Identity comes from AuthContext, resolved by the admin layout before this page
  // renders; it is used here only for role-dependent tabs and forms.
  const { user: sessionUser } = useAuth();
  useEffect(() => { setCurrentUser(sessionUser); }, [sessionUser]);

  const isDirectorRole    = currentUser?.role === 'director';
  const isAdminOrDirector = isDirectorRole || currentUser?.role === 'admin';

  const tabs = [
    { id: 'center', label: 'Informations' },
    // Plan EDL-r2 PR 3: D9 = A, the « Terme actuel » tab (it saved a setting nothing read) became
    // the « Termes » card; the lists are edited by the director only (D2).
    ...(isDirectorRole ? [
      { id: 'hours', label: 'Horaires du centre' }, { id: 'catalogue', label: 'Catalogue' },
      { id: 'age-bands', label: 'Tranches d’âge' }, { id: 'terms', label: 'Termes' }, { id: 'modules', label: 'Modules' },
    ] : []),
    ...(isAdminOrDirector ? [
      { id: 'users', label: 'Utilisateurs' },
      { id: 'invite', label: 'Inviter' },
    ] : []),
    { id: 'roles', label: 'Rôles & accès' },
  ];

  return (
    <div className="p-4 lg:p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Paramètres du centre</h1>

      <div className="flex gap-1 border border-border rounded-lg p-1 bg-muted w-fit mb-6 flex-wrap">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${tab === t.id ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'center' && (
        <div className="space-y-6">
          <CentreIdentityCard isDirector={isDirectorRole} />
          <ReceiptSettingsCard isDirector={isDirectorRole} />
          {/* D10 = A: the typed « Programmes & services » block is gone; the « Catalogue » tab shows the real programmes. */}
        </div>
      )}

      {tab === 'hours' && isDirectorRole && <CentreHoursCard />}
      {tab === 'catalogue' && isDirectorRole && <CatalogueCard />}
      {tab === 'age-bands' && isDirectorRole && <AgeBandsCard />}
      {tab === 'terms' && isDirectorRole && <TermsCard />}
      {tab === 'modules' && isDirectorRole && <ModulesCard />}

      {tab === 'users' && <UserManagement currentUser={currentUser} />}
      {tab === 'invite' && <InviteUserForm currentUser={currentUser} />}

      {tab === 'roles' && (
        <div className="bg-card border border-border rounded-xl p-6">
          <div className="flex items-center gap-3 mb-5">
            <Users size={18} style={{ color: 'var(--brand)' }} />
            <h2 className="font-semibold">Rôles et permissions</h2>
          </div>
          <div className="space-y-3">
            {[
              { role: 'director', label: 'Directeur', desc: 'Accès complet + attribution de tous les rôles', color: '#B91C2E' },
              { role: 'admin', label: 'Admin', desc: 'Gestion complète de la plateforme, présences, sortie des jeunes, inscriptions', color: 'var(--brand)' },
              { role: 'receptionist', label: 'Accueil', desc: 'Tests de niveau, apprenants, inscriptions et encaissements', color: '#0369a1' },
              { role: 'teacher', label: 'Enseignant', desc: 'Ses groupes, présences, notes, portfolios apprenants', color: '#7c3aed' },
              { role: 'parent', label: 'Parent', desc: "Données de son enfant uniquement (présences, notes, paiements, portfolio)", color: '#0891b2' },
              { role: 'student', label: 'Apprenant', desc: 'Sa progression, portfolio, présences', color: '#059669' },
            ].map(r => (
              <div key={r.role} className="flex items-start gap-3 p-3 rounded-lg border border-border">
                <div className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0" style={{ backgroundColor: r.color }} />
                <div>
                  <p className="text-sm font-semibold">{r.label}</p>
                  <p className="text-xs text-muted-foreground">{r.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-4">Utilisez l&apos;onglet &quot;Utilisateurs&quot; pour modifier le rôle d&apos;un utilisateur existant.</p>
        </div>
      )}
    </div>
  );
}
