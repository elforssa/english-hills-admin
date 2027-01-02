// Activity log in plain French (rehearsal finding 8). Display only: the values sent to
// list_activity_log (p_table, p_action) and the logged rows stay exactly as stored. A table,
// field or action with no French name is still shown, made readable (never hidden), and the
// stored name stays available to the page (title attribute) so no logged information disappears.

export const ACTIONS = Object.freeze(['INSERT', 'UPDATE', 'DELETE']);

const ACTION_LABELS = Object.freeze({ INSERT: 'Création', UPDATE: 'Modification', DELETE: 'Suppression' });

// Every target_table written by the migrations (triggers of 012/123 and the logging RPCs), except
// the tables of retired features (migrations 144/145): their old rows show through readableName,
// as the retirement ratchet keeps those names out of src.
const TABLE_LABELS = Object.freeze({
  age_bands: 'Tranches d’âge',
  assessments: 'Notes',
  attendance: 'Présences',
  center_modules: 'Modules',
  centre_identity: 'Identité du centre',
  centre_logo: 'Logo du centre',
  certificates: 'Certificats',
  enrollments: 'Inscriptions',
  family_links: 'Comptes familles',
  groups: 'Groupes',
  payments: 'Paiements',
  pending_roles: 'Invitations',
  placement_tests: 'Tests de niveau',
  portfolios: 'Portfolios',
  profiles: 'Comptes utilisateurs',
  programme_levels: 'Niveaux des programmes',
  programmes: 'Programmes',
  receipt_settings: 'Réglages des reçus',
  receipts: 'Reçus',
  storage_assets: 'Fichiers',
  students: 'Apprenants',
  teachers: 'Enseignants',
  terms: 'Périodes',
});

// Column names met in changed_columns and in the before/after snapshots.
const FIELD_LABELS = Object.freeze({
  activated_at: 'Date d’activation', active: 'Actif', address: 'Adresse', age_category: 'Catégorie d’âge',
  annee: 'Année', audience: 'Public', author_role: 'Rôle de l’auteur', authorized_by: 'Autorisé par',
  activated_role: 'Rôle activé', available: 'Disponible', bytes: 'Taille', capacite_max: 'Capacité maximale',
  account: 'Compte de connexion', cancelled: 'Annulée', categorie: 'Catégorie', certifications: 'Certifications', city: 'Ville', code: 'Code', contract_type: 'Type de contrat',
  created_at: 'Créé le', created_by: 'Créé par', crm_lead_id: 'Prospect', crm_selectable: 'Proposé dans le CRM',
  date: 'Date', date_emission: 'Date d’émission', date_inscription: 'Date d’inscription', date_naissance: 'Date de naissance',
  date_paiement: 'Date de paiement', date_test: 'Date du test', dates_required: 'Dates obligatoires',
  deleted_at: 'Supprimé le', directeur: 'Directeur', documents_urls: 'Documents', duree_cours: 'Durée du cours',
  email: 'E-mail', enabled: 'Activé', enrollable: 'Inscription possible', examinateur: 'Examinateur',
  expires_at: 'Expire le', facebook: 'Facebook', full_name: 'Nom complet', group_id: 'Groupe', groupe_affecte_id: 'Groupe attribué',
  groupe_id: 'Groupe', heure: 'Heure', height: 'Hauteur', horaire: 'Horaire', hours_text: 'Horaires', id: 'Identifiant',
  individual: 'Cours individuel', instagram: 'Instagram', invite_email: 'E-mail invité', invited_by: 'Invité par',
  is_child: 'Enfant', is_current: 'Période en cours', is_default: 'Par défaut', issued: 'Délivré', jours: 'Jours',
  kind: 'Type d’opération', links_removed: 'Liens retirés', label_fr: 'Libellé', langue: 'Langue', level: 'Niveau', linked_student_id: 'Apprenant lié',
  linked_teacher_id: 'Enseignant lié', max_age: 'Âge maximum', merged_at: 'Fusionné le',
  merged_into_student_id: 'Fusionné dans', mime: 'Type de fichier', min_age: 'Âge minimum', mode_paiement: 'Mode de paiement',
  module_key: 'Module', montant_paye: 'Montant payé', montant_restant: 'Montant restant', montant_total: 'Montant total',
  name: 'Nom', niveau: 'Niveau', niveau_actuel: 'Niveau actuel', niveau_cefr: 'Niveau', niveau_cible: 'Niveau visé',
  niveau_complete: 'Niveau terminé', niveau_recommande: 'Niveau recommandé', niveaux_autorises: 'Niveaux autorisés',
  nom_prenom: 'Nom et prénom', note_devoirs: 'Note des devoirs', note_ecrit: 'Note écrite', note_finale: 'Note finale',
  note_oral: 'Note orale', notes: 'Remarques', number_prefix: 'Préfixe des numéros', observation: 'Observation',
  origin_code: 'Origine', parent_email: 'E-mail du parent', pdf_url: 'Fichier PDF', pending_role_id: 'Invitation',
  photo_url: 'Photo', plage_horaire: 'Plage horaire', poids_devoirs: 'Poids des devoirs', poids_ecrit: 'Poids de l’écrit',
  poids_oral: 'Poids de l’oral', profile_id: 'Compte', programme_code: 'Programme', project_type: 'Type de projet',
  receipt_id: 'Reçu', receipt_number: 'Numéro de reçu', relation: 'Lien', revoke_reason: 'Motif du retrait',
  revoked_at: 'Retiré le', revoked_by: 'Retiré par', role: 'Rôle', salle: 'Salle',
  score: 'Score', sent_at: 'Envoyée le', session_date: 'Date de la séance', short_name: 'Nom court', sort_order: 'Ordre', staff_email_domain: 'Domaine e-mail du personnel',
  state: 'État', status: 'Statut', statut: 'Statut', statut_paiement: 'Statut du paiement', student_id: 'Apprenant',
  student_ids: 'Apprenants', student_name: 'Nom de l’apprenant', system_line: 'Ligne système', tagline: 'Slogan', target_user_id: 'Compte visé',
  teacher_id: 'Enseignant', telephone: 'Téléphone', terme: 'Période', type_cours: 'Type de cours',
  updated_at: 'Modifié le', updated_by: 'Modifié par', version: 'Version', visible_to_parent: 'Visible par le parent',
  visible_to_student: 'Visible par l’apprenant', website: 'Site web', whatsapp: 'WhatsApp', width: 'Largeur',
});

/** A stored name with no French label, made readable: « some_new_table » → « Some new table ». */
export function readableName(raw) {
  const text = String(raw ?? '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '—';
}

const own = (map, key) => (typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null);

export function actionLabel(action) { return own(ACTION_LABELS, action) ?? readableName(action); }

// A cancelled invitation (migration 153, plan GCI-r1) is a DELETE on pending_roles whose written
// keys include « cancelled »: the journal names it rather than « Suppression ».
export const CANCELLED_INVITATION_LABEL = 'Invitation annulée';
export function isCancelledInvitation(row) {
  return row?.action === 'DELETE' && row?.target_table === 'pending_roles'
    && Array.isArray(row?.changed_columns) && row.changed_columns.includes('cancelled');
}
/** The action of one journal line in French. */
export function rowActionLabel(row) {
  return isCancelledInvitation(row) ? CANCELLED_INVITATION_LABEL : actionLabel(row?.action);
}
export function tableLabel(table) { return own(TABLE_LABELS, table) ?? readableName(table); }
export function fieldLabel(field) { return own(FIELD_LABELS, field) ?? readableName(field); }

/** True when the name has its own French label (the page then offers the stored name on hover). */
export function hasFrenchLabel(kind, name) {
  return own(kind === 'table' ? TABLE_LABELS : kind === 'action' ? ACTION_LABELS : FIELD_LABELS, name) !== null;
}

/** The table filter's options: every stored value kept as the value, sorted by its French label. */
export function tableOptions(tables) {
  return (Array.isArray(tables) ? tables : [])
    .filter((t) => typeof t === 'string')
    .map((value) => ({ value, label: tableLabel(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

/** Changed columns in French, in their stored order ('—' when none). */
export function changedColumnsText(columns) {
  return Array.isArray(columns) && columns.length > 0 ? columns.map(fieldLabel).join(', ') : '—';
}

/** A snapshot (before/after) as rows of { key, label, value }: every key kept, nothing dropped. */
export function snapshotRows(snapshot) {
  if (snapshot == null) return null;
  if (typeof snapshot !== 'object' || Array.isArray(snapshot)) return [{ key: '', label: 'Valeur', value: JSON.stringify(snapshot) }];
  return Object.keys(snapshot).map((key) => ({ key, label: fieldLabel(key), value: snapshotValue(snapshot[key]) }));
}

function snapshotValue(value) {
  if (value === '<redacted>') return 'masqué';
  if (value === null || value === undefined) return '—';
  if (value === true) return 'oui';
  if (value === false) return 'non';
  return typeof value === 'string' ? value : JSON.stringify(value);
}
