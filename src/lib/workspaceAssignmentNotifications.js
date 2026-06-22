/**
 * Notifications aux collaborateurs concernés par les actions « Espaces société »
 * (attribution / retrait SIRET, copie de portefeuille).
 */
import { getAdministrateurRecord } from './adminAccountsHub.js';
import { createNotification } from './notificationService.js';
import { getAdminAccounts } from './storage/storageAdminAccounts.js';

const META_KIND = 'workspace_assignment';

function recipientPayload(targetId) {
  const tid = String(targetId || '').trim();
  if (!tid) return null;
  try {
    const { administrateurs, comptesEtablissement } = getAdminAccounts();
    if ((comptesEtablissement || []).some((c) => c && String(c.id) === tid)) {
      return { destinataire_compte_id: tid };
    }
    if ((administrateurs || []).some((a) => a && String(a.id) === tid)) {
      return { destinataire_admin_id: tid };
    }
  } catch {
    /* lecture locale optionnelle */
  }
  return { destinataire_admin_id: tid };
}

function actorDisplayName(actorUser) {
  if (!actorUser?.id) return 'Un responsable';
  const rec = getAdministrateurRecord(actorUser.id);
  if (rec) {
    const d = rec.dirigeant && typeof rec.dirigeant === 'object' ? rec.dirigeant : rec;
    const full = `${d.prenom || ''} ${d.nom || ''}`.trim();
    if (full) return full;
    if (rec.username) return String(rec.username).trim();
  }
  return String(actorUser.username || actorUser.displayName || 'Un responsable').trim();
}

function shouldNotify(actorUser, targetId) {
  const aid = String(actorUser?.id || '').trim();
  const tid = String(targetId || '').trim();
  return Boolean(tid) && tid !== aid;
}

function societeSuffix(societeLabel) {
  const label = String(societeLabel || '').trim();
  return label ? ` · ${label}` : '';
}

async function sendToRecipient({ actorUser, targetId, title, message, societeId, metadata }) {
  if (!shouldNotify(actorUser, targetId)) return;
  const dest = recipientPayload(targetId);
  if (!dest) return;
  await createNotification({
    type: 'systeme',
    category: 'general',
    priority: 'normal',
    title,
    message,
    ...dest,
    societe_id: societeId || null,
    action_view: 'workspaceAssignment',
    action_label: 'Voir espaces société',
    metadata: {
      kind: META_KIND,
      actorId: actorUser?.id || null,
      targetUserId: String(targetId),
      ...metadata,
    },
  });
}

/** Attribution ou retrait d’un SIRET (case à cocher). */
export async function notifyWorkspaceSiretToggled({
  actorUser,
  targetId,
  linked,
  siretLabel,
  societeId,
  societeLabel,
  targetHadNoSiret = false,
}) {
  const actor = actorDisplayName(actorUser);
  const label = String(siretLabel || 'SIRET').trim() || 'SIRET';
  const soc = societeSuffix(societeLabel);
  if (linked) {
    await sendToRecipient({
      actorUser,
      targetId,
      title: targetHadNoSiret ? 'Premier SIRET sur votre portefeuille' : 'SIRET attribué à votre portefeuille',
      message: targetHadNoSiret
        ? `${actor} vous a attribué votre premier espace (${label})${soc}. Votre portefeuille était vide jusqu’à présent.`
        : `${actor} vous a attribué l’espace ${label}${soc}.`,
      societeId,
      metadata: { action: 'siret_linked', siretLabel: label, targetHadNoSiret: !!targetHadNoSiret },
    });
    return;
  }
  await sendToRecipient({
    actorUser,
    targetId,
    title: 'SIRET retiré de votre portefeuille',
    message: `${actor} vous a retiré l’espace ${label}${soc}.`,
    societeId,
    metadata: { action: 'siret_unlinked', siretLabel: label },
  });
}

/** Tout cocher / tout décocher pour un collaborateur. */
export async function notifyWorkspaceBulkSiretChange({
  actorUser,
  targetId,
  linked,
  count,
  societeId,
  societeLabel,
  targetHadNoSiret = false,
}) {
  const n = Number(count) || 0;
  if (n <= 0) return;
  const actor = actorDisplayName(actorUser);
  const soc = societeSuffix(societeLabel);
  if (linked) {
    await sendToRecipient({
      actorUser,
      targetId,
      title: targetHadNoSiret
        ? `Portefeuille initial : ${n} SIRET attribué(s)`
        : `${n} SIRET attribué(s) à votre portefeuille`,
      message: targetHadNoSiret
        ? `${actor} vous a constitué un portefeuille de ${n} SIRET${soc} (vous n’en aviez aucun lié).`
        : `${actor} vous a attribué ${n} SIRET${soc}.`,
      societeId,
      metadata: { action: 'bulk_linked', count: n, targetHadNoSiret: !!targetHadNoSiret },
    });
    return;
  }
  await sendToRecipient({
    actorUser,
    targetId,
    title: `${n} SIRET retiré(s) de votre portefeuille`,
    message: `${actor} vous a retiré ${n} SIRET${soc}.`,
    societeId,
    metadata: { action: 'bulk_unlinked', count: n },
  });
}

/** Copie portefeuille source → cible : notifie la cible et la source (modèle). */
export async function notifyWorkspacePortfolioCopy({
  actorUser,
  sourceId,
  targetId,
  sourceName,
  targetName,
  added,
  societeId,
  societeLabel,
  targetHadNoSiret = false,
}) {
  const n = Number(added) || 0;
  if (n <= 0) return;
  const actor = actorDisplayName(actorUser);
  const soc = societeSuffix(societeLabel);
  const src = String(sourceName || 'un collaborateur').trim();
  const tgt = String(targetName || 'un collaborateur').trim();

  await sendToRecipient({
    actorUser,
    targetId,
    title: targetHadNoSiret ? 'Portefeuille SIRET créé par copie' : 'Portefeuille SIRET enrichi',
    message: targetHadNoSiret
      ? `${actor} a copié ${n} SIRET vers votre portefeuille (modèle : ${src})${soc}. Vous n’aviez aucun SIRET lié auparavant.`
      : `${actor} a copié ${n} SIRET vers votre portefeuille (modèle : ${src})${soc}.`,
    societeId,
    metadata: {
      action: 'portfolio_copied_to',
      sourceId,
      added: n,
      sourceName: src,
      targetHadNoSiret: !!targetHadNoSiret,
    },
  });

  await sendToRecipient({
    actorUser,
    targetId: sourceId,
    title: 'Votre portefeuille a servi de modèle',
    message: `${actor} a dupliqué ${n} SIRET de votre portefeuille vers ${tgt}${soc}. Votre portefeuille n’a pas été modifié.`,
    societeId,
    metadata: { action: 'portfolio_copied_from', targetId, added: n, targetName: tgt },
  });
}
