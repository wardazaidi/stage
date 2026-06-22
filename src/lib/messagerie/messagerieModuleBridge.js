/**
 * Pont modules → Messagerie (identifiants, mots de passe, accès, etc.).
 */
import { getAdministrateurRecord } from '../adminAccountsHub.js';
import { VIEW_CONFIG } from '../../config/viewRegistry.js';
import { enqueueMessagerieMessage } from './messagerieHub.js';

const AUTO_KINDS = new Set([
  'ma_societe_credentials',
  'ma_societe_user_created',
  'workspace_assignment',
  'acces_externe',
  'imports_identifiants',
]);

function moduleLabel(moduleId) {
  return VIEW_CONFIG[moduleId]?.title || moduleId || 'Module';
}

function resolveUserEmail(userId) {
  const id = String(userId || '').trim();
  if (!id) return '';
  const rec = getAdministrateurRecord(id);
  if (!rec) return '';
  return String(rec.dirigeant?.email || rec.email || rec.username || '').trim();
}

function resolveUserLabel(userId) {
  const id = String(userId || '').trim();
  if (!id) return '';
  const rec = getAdministrateurRecord(id);
  if (!rec) return id;
  const d = rec.dirigeant || rec;
  const full = `${d.prenom || ''} ${d.nom || ''}`.trim();
  return full || String(rec.username || id).trim();
}

/**
 * Après createNotification : file messagerie si métadonnées éligibles.
 * @param {object} payload — payload notification
 * @param {{ id?: string }|null} created
 */
export function tryEnqueueMessagerieFromNotification(payload, created = null) {
  const meta = payload?.metadata || {};
  const kind = String(meta.kind || '').trim();
  if (!kind || !AUTO_KINDS.has(kind)) return null;

  const targetId =
    payload.destinataire_admin_id ||
    payload.destinataire_compte_id ||
    meta.targetUserId ||
    '';
  const to = resolveUserEmail(targetId);
  const toLabel = resolveUserLabel(targetId);

  let msgKind = 'general';
  let sensitive = false;
  let moduleId = 'notifications';

  if (kind === 'ma_societe_credentials') {
    msgKind = 'credentials';
    sensitive = true;
    moduleId = 'utilisateursMaSociete';
  } else if (kind === 'ma_societe_user_created') {
    msgKind = 'compte_cree';
    moduleId = 'utilisateursMaSociete';
  } else if (kind === 'workspace_assignment') {
    msgKind = 'workspace';
    moduleId = 'workspaceAssignment';
  } else if (kind === 'imports_identifiants') {
    msgKind = 'identifiants';
    moduleId = 'importsEnAttente';
  } else if (kind === 'acces_externe') {
    msgKind = 'acces';
    moduleId = 'accesExterne';
  }

  return enqueueMessagerieMessage({
    kind: msgKind,
    moduleId,
    moduleLabel: moduleLabel(moduleId),
    to,
    toUserId: targetId,
    toLabel,
    subject: payload.title || 'Message FINAXIS',
    body: payload.message || '',
    sensitive,
    societeId: payload.societe_id || null,
    societeLabel: payload.societe_nom || null,
    notificationId: created?.id || null,
    dedupKey: payload.dedup_key ? `notif:${payload.dedup_key}` : undefined,
    metadata: { ...meta, source: 'notification' },
  });
}

/**
 * Identifiants / mot de passe — Utilisateurs Ma Société.
 */
export function enqueueMessagerieCredentials({
  targetUserId,
  newUsername,
  newPassword = null,
  societeId = null,
  societeLabel = '',
  actorLabel = '',
}) {
  const to = resolveUserEmail(targetUserId);
  const toLabel = resolveUserLabel(targetUserId);
  const socFr = societeLabel ? ` — société « ${societeLabel} »` : '';
  const un = String(newUsername || '').trim();
  const hasPwd = newPassword != null && String(newPassword).length >= 8;
  const pw = hasPwd ? String(newPassword) : '';

  const title = hasPwd
    ? `Accès de connexion régénérés${socFr}`
    : `Identifiant de connexion modifié${socFr}`;
  const body = hasPwd
    ? `Bonjour,\n\nVos identifiants de connexion ont été régénérés${socFr}.\n\nIdentifiant : ${un}\nMot de passe : ${pw}\n\n${actorLabel ? `Action par : ${actorLabel}\n\n` : ''}Conservez ces informations en lieu sûr.\n\n— FINAXIS`
    : `Bonjour,\n\nVotre identifiant de connexion a été mis à jour${socFr}.\n\nNouvel identifiant : ${un}\n\nLe mot de passe n’a pas été modifié.\n\n${actorLabel ? `Action par : ${actorLabel}\n\n` : ''}— FINAXIS`;

  return enqueueMessagerieMessage({
    kind: 'credentials',
    moduleId: 'utilisateursMaSociete',
    moduleLabel: moduleLabel('utilisateursMaSociete'),
    to,
    toUserId: targetUserId,
    toLabel,
    subject: title,
    body,
    sensitive: hasPwd,
    societeId,
    societeLabel,
    dedupKey: `creds:${targetUserId}:${un}:${hasPwd ? 'pwd' : 'user'}`,
    metadata: { kind: 'ma_societe_credentials', targetUserId },
  });
}

/**
 * Message générique depuis un module métier.
 */
export function enqueueMessagerieFromModule({
  moduleId,
  kind = 'module',
  to = '',
  toUserId = '',
  toLabel = '',
  subject,
  body,
  societeId = null,
  societeLabel = '',
  sensitive = false,
  dedupKey,
  metadata = {},
}) {
  return enqueueMessagerieMessage({
    kind,
    moduleId,
    moduleLabel: moduleLabel(moduleId),
    to: to || resolveUserEmail(toUserId),
    toUserId,
    toLabel: toLabel || resolveUserLabel(toUserId),
    subject,
    body,
    sensitive,
    societeId,
    societeLabel,
    dedupKey,
    metadata,
  });
}
