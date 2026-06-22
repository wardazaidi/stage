/**
 * Liaison espaces société ↔ comptes (`linkedWorkspaceIds`).
 * Cible : administrateurs (tous rôles) et comptes établissement — portefeuille d’espaces (SIRET) par utilisateur connectable.
 * Imports limités à la couche storage (évite le baril `storageKeys` + cycle Vite / lazy).
 */
import { STORAGE_KEYS } from './storage/storageConstants.js';
import { getStored } from './storage/storageLayer.js';
import { getAdminAccounts, persistAdminAccountsPayload } from './storage/storageAdminAccounts.js';
import { formatDenominationSociale } from './formatDenominationSociale.js';
import { PlatformWorkspacesDB } from './storage/storagePlatformWorkspaces.js';
import { dispatchFinaxisDataSavedEvent } from './finaxisEvents.js';
import { formatSiretEtabDisplay } from './hubWorkspaceEtablissements.js';

function getAdministrateurRecordWs(adminId) {
  if (!adminId) return null;
  try {
    const { administrateurs } = getAdminAccounts();
    const list = Array.isArray(administrateurs) ? administrateurs : [];
    return list.find((a) => a && String(a.id) === String(adminId)) || null;
  } catch {
    return null;
  }
}

function getCompteEtablissementRecordWs(compteId) {
  if (!compteId) return null;
  try {
    const { comptesEtablissement } = getAdminAccounts();
    const list = Array.isArray(comptesEtablissement) ? comptesEtablissement : [];
    return list.find((c) => c && String(c.id) === String(compteId)) || null;
  } catch {
    return null;
  }
}

function readLinkedIdsArray(rec) {
  if (!rec || typeof rec !== 'object') return [];
  const raw = rec.linkedWorkspaceIds ?? rec.linkedSocieteIds;
  return Array.isArray(raw) ? raw.map((x) => String(x).trim()).filter(Boolean) : [];
}

function writeLinkedIdsArray(rec, ids) {
  rec.linkedWorkspaceIds = ids;
}

/**
 * Super-admin / admin, ou permission explicite `workspaceAssignment` (comme le doc Shyna).
 */
export function canAccessWorkspaceAssignmentHub(user) {
  if (!user || user.type !== 'administrateur') return false;
  if (user.role === 'super-admin' || user.role === 'admin') return true;
  const rec = getAdministrateurRecordWs(user.id);
  const perms = Array.isArray(rec?.permissions) ? rec.permissions : [];
  return perms.includes('workspaceAssignment');
}

/**
 * Ids d’espaces registre liés au compte cible (administrateur ou compte établissement).
 * @param {string} targetId — `administrateurs[].id` ou `comptesEtablissement[].id`
 */
export function getLinkedWorkspaceIds(targetId) {
  const tid = String(targetId || '').trim();
  if (!tid) return [];
  const a = getAdministrateurRecordWs(tid);
  if (a) return readLinkedIdsArray(a);
  const c = getCompteEtablissementRecordWs(tid);
  if (c) return readLinkedIdsArray(c);
  return [];
}

/**
 * Crée ou récupère un espace registre pour un SIRET à 14 chiffres.
 */
export async function ensureRegistryWorkspaceForSiret({
  siretNorm,
  raisonSociale,
  source,
  societeCode,
}) {
  const sn = normSiret14Ws(siretNorm);
  if (sn.length !== 14) {
    return { success: false, error: 'SIRET à 14 chiffres requis.' };
  }
  const existing = await PlatformWorkspacesDB.findWorkspaceBySiretNorm(sn);
  if (existing?.id) return { success: true, id: String(existing.id), existed: true };
  const pr = await PlatformWorkspacesDB.putWorkspace(
    { raisonSociale, siret: sn },
    { source, siret: sn, societeCode: societeCode || '' }
  );
  if (!pr.success) return pr;
  return { success: true, id: String(pr.id), existed: false };
}

/**
 * Lie un espace registre à plusieurs comptes collaborateurs (sans doublon).
 * @returns {number} nombre de nouvelles liaisons
 */
export function linkWorkspaceIdToTargets(actorUser, workspaceId, targetIds) {
  const ws = String(workspaceId || '').trim();
  if (!ws) return 0;
  let n = 0;
  for (const tid of Array.isArray(targetIds) ? targetIds : []) {
    if (new Set(getLinkedWorkspaceIds(tid)).has(ws)) continue;
    const lr = linkWorkspaceToAdmin(actorUser, tid, ws);
    if (lr.success) n += 1;
  }
  if (n > 0) dispatchFinaxisDataSavedEvent();
  return n;
}

/**
 * Rattache un SIRET du registre à un ou plusieurs collaborateurs (création registre si besoin).
 */
export async function linkSiretToCollaborators(actorUser, opts) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', linked: 0 };
  }
  const {
    siretNorm,
    raisonSociale,
    source = 'workspaceAssignmentLink',
    societeCode = '',
    targetIds = [],
  } = opts || {};
  const targets = (Array.isArray(targetIds) ? targetIds : [])
    .map((x) => String(x).trim())
    .filter(Boolean);
  if (!targets.length) {
    return { success: false, error: 'Aucun collaborateur cible.', linked: 0 };
  }
  const ensured = await ensureRegistryWorkspaceForSiret({
    siretNorm,
    raisonSociale,
    source,
    societeCode,
  });
  if (!ensured.success) {
    return { success: false, error: ensured.error || 'Registre inaccessible.', linked: 0 };
  }
  const linked = linkWorkspaceIdToTargets(actorUser, ensured.id, targets);
  return {
    success: true,
    workspaceId: ensured.id,
    existed: !!ensured.existed,
    linked,
    linkedTotal: targets.length,
  };
}

/**
 * Lie tous les SIRET à 14 ch. d’un dossier (lignes hub) au portefeuille d’un collaborateur.
 */
export async function linkDossierSiretsToCollaborator(actorUser, opts) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', linked: 0, skipped: 0 };
  }
  const {
    targetId,
    registreRows = [],
    societeCode = '',
    raisonSocialeFallback = 'Fiche réseau',
  } = opts || {};
  const tid = String(targetId || '').trim();
  if (!tid) return { success: false, error: 'Collaborateur invalide.', linked: 0, skipped: 0 };
  let linked = 0;
  let skipped = 0;
  for (const etab of registreRows) {
    const siretNorm = normSiret14Ws(etab?.siret || etab?.numeroSIRET);
    if (siretNorm.length !== 14) {
      skipped += 1;
      continue;
    }
    const raisonSociale =
      String(etab?.denomination || '').trim() ||
      raisonSocialeFallback ||
      (etab?.__kind === 'filiale' ? 'Filiale' : etab?.__kind === 'participation' ? 'Participation' : 'Établissement');
    const res = await linkSiretToCollaborators(actorUser, {
      siretNorm,
      raisonSociale,
      source: 'workspaceAssignmentDossierComplet',
      societeCode,
      targetIds: [tid],
    });
    if (!res.success) {
      skipped += 1;
      continue;
    }
    if (res.linked > 0) linked += res.linked;
    else skipped += 1;
  }
  return { success: true, linked, skipped };
}

/**
 * Portefeuille résolu pour un utilisateur : SIRET / espaces personnels liés (`linkedWorkspaceIds`).
 * @param {string} userId
 * @param {object[]} registryWorkspaces — métadonnées IndexedDB
 */
export function resolveLinkedWorkspacesForUser(userId, registryWorkspaces) {
  const linkedIds = getLinkedWorkspaceIds(userId);
  const byId = new Map();
  for (const w of Array.isArray(registryWorkspaces) ? registryWorkspaces : []) {
    if (w?.id) byId.set(String(w.id), w);
  }
  const out = [];
  for (const wid of linkedIds) {
    const w = byId.get(String(wid));
    if (!w) {
      out.push({
        id: String(wid),
        raisonSociale: 'Espace (registre indisponible)',
        siretNorm: '',
        siretDisplay: '',
        personal: true,
        codeInterne: String(wid),
        missingFromRegistry: true,
      });
      continue;
    }
    const sn = normSiret14Ws(w.siretNorm ?? w.siret);
    const personal = sn.length !== 14;
    out.push({
      id: String(w.id),
      raisonSociale:
        formatDenominationSociale(w.raisonSociale ?? w.raison_sociale ?? '') ||
        (personal ? 'Espace personnel' : 'Société (registre)'),
      siretNorm: sn,
      siretDisplay: sn.length === 14 ? formatSiretEtabDisplay(sn) : '',
      personal,
      codeInterne: workspaceDossierCode(w),
      missingFromRegistry: false,
    });
  }
  return out;
}

/** Empreinte légère du portefeuille lié (rafraîchissement UI). */
export function computeLinkedPortfolioFingerprint(userId) {
  const ids = getLinkedWorkspaceIds(userId);
  return ids.slice().sort().join('|');
}

function hubSliceAdministrateurs(rawData) {
  return Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
}

/**
 * @param {object} actorUser — session `user` (Auth)
 * @param {string} targetId — administrateur ou compte établissement
 * @param {string} workspaceId
 */
export function linkWorkspaceToAdmin(actorUser, targetId, workspaceId) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.' };
  }
  const wid = String(workspaceId || '').trim();
  const tid = String(targetId || '').trim();
  if (!wid || !tid) return { success: false, error: 'Paramètres invalides.' };
  try {
    const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const aidx = administrateurs.findIndex((a) => a && String(a.id) === tid);
    if (aidx >= 0) {
      const admin = administrateurs[aidx];
      const set = new Set(readLinkedIdsArray(admin));
      set.add(wid);
      writeLinkedIdsArray(admin, Array.from(set));
      administrateurs[aidx] = admin;
      persistAdminAccountsPayload(rawData, administrateurs);
      return { success: true };
    }
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    const cidx = comptes.findIndex((c) => c && String(c.id) === tid);
    if (cidx < 0) return { success: false, error: 'Compte cible introuvable.' };
    const compte = comptes[cidx];
    const set = new Set(readLinkedIdsArray(compte));
    set.add(wid);
    writeLinkedIdsArray(compte, Array.from(set));
    comptes[cidx] = compte;
    rawData.comptesEtablissement = comptes;
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur liaison' };
  }
}

function normSiret14Ws(v) {
  return String(v ?? '').replace(/\D/g, '').slice(0, 14);
}

/** Espace registre sans SIRET à 14 chiffres (espace personnel). */
export function isPersonalWorkspaceRow(workspaceRow) {
  if (!workspaceRow || typeof workspaceRow !== 'object') return false;
  return normSiret14Ws(workspaceRow.siretNorm ?? workspaceRow.siret).length !== 14;
}

/**
 * Code interne dossier pour un espace registre : SIRET à 14 ch. ou id workspace (`ws_…`).
 */
export function workspaceDossierCode(workspaceRow) {
  const wid = String(workspaceRow?.id || '').trim();
  const sn = normSiret14Ws(workspaceRow?.siretNorm ?? workspaceRow?.siret);
  if (sn.length === 14) return sn;
  return wid;
}

function findSocieteBySiretOnList(societes, sn) {
  for (const s of Array.isArray(societes) ? societes : []) {
    if (!s) continue;
    const c = normSiret14Ws(
      s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne
    );
    const si = normSiret14Ws(s.siret ?? s.SIRET);
    if (c === sn || si === sn) return s;
  }
  return null;
}

function findSocieteForWorkspace(societes, workspaceRow) {
  const wid = String(workspaceRow?.id || '').trim();
  const code = workspaceDossierCode(workspaceRow);
  for (const s of Array.isArray(societes) ? societes : []) {
    if (!s) continue;
    if (wid && String(s.__workspaceId || '').trim() === wid) return s;
    const c = String(
      s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
    ).trim();
    if (code && c === code) return s;
    if (code.length === 14) {
      const hit = findSocieteBySiretOnList([s], code);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * Assure une entrée `societes[]` sur l’acteur (admin ou compte établissement) pour un espace registre
 * **déjà lié** au portefeuille (`linkedWorkspaceIds`), puis retourne l’objet société.
 * Utilisé depuis « Choisir une société » quand l’utilisateur n’est pas propriétaire (pas de création registre globale).
 */
export function ensureSocieteStubFromLinkedWorkspace(actorUser, workspaceRow) {
  const uid = String(actorUser?.id || '').trim();
  if (!uid || !workspaceRow || typeof workspaceRow !== 'object') {
    return { success: false, error: 'Paramètres invalides.' };
  }
  const wid = String(workspaceRow.id || '').trim();
  if (!wid) return { success: false, error: 'Espace registre invalide.' };
  const linked = new Set(getLinkedWorkspaceIds(uid));
  if (!linked.has(wid)) {
    return { success: false, error: 'Cet espace n’est pas lié à votre portefeuille.' };
  }
  const sn = normSiret14Ws(workspaceRow.siretNorm ?? workspaceRow.siret);
  const personal = sn.length !== 14;
  const codeInterne = workspaceDossierCode(workspaceRow);
  if (!codeInterne) return { success: false, error: 'Espace registre invalide.' };

  try {
    const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const comptes = Array.isArray(rawData.comptesEtablissement) ? [...rawData.comptesEtablissement] : [];

    const isCompte = actorUser.type === 'compteEtablissement';

    if (isCompte) {
      const cidx = comptes.findIndex((c) => c && String(c.id) === uid);
      if (cidx < 0) return { success: false, error: 'Compte introuvable.' };
      const compte = { ...comptes[cidx] };
      const societes = Array.isArray(compte.societes) ? [...compte.societes] : [];
      const hit = findSocieteForWorkspace(societes, workspaceRow);
      if (hit) return { success: true, societe: hit };
      const rs =
        formatDenominationSociale(workspaceRow.raisonSociale ?? workspaceRow.raison_sociale ?? '') ||
        (personal ? 'Espace personnel' : 'Société (portefeuille)');
      const societe = {
        id: `soc_pf_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        raisonSociale: rs.toUpperCase(),
        formeJuridique: personal ? '—' : 'SAS',
        siret: personal ? '' : sn,
        codeInterne,
        __workspaceId: wid,
        __isPersonalSpace: personal,
        exercices: [],
        exerciceActifId: null,
        clients: [],
        parametres: {
          gestionSalaries: 'Non',
          etablissementsSecondaires: 'Non',
          filialesParticipations: 'Non',
        },
      };
      compte.societes = [...societes, societe];
      comptes[cidx] = compte;
      rawData.comptesEtablissement = comptes;
      persistAdminAccountsPayload(rawData, administrateurs);
      return { success: true, societe };
    }

    const aidx = administrateurs.findIndex((a) => a && String(a.id) === uid);
    if (aidx < 0) return { success: false, error: 'Administrateur introuvable.' };
    const admin = { ...administrateurs[aidx] };
    const societes = Array.isArray(admin.societes) ? [...admin.societes] : [];
    const hit = findSocieteForWorkspace(societes, workspaceRow);
    if (hit) return { success: true, societe: hit };
    const rs =
      formatDenominationSociale(workspaceRow.raisonSociale ?? workspaceRow.raison_sociale ?? '') ||
      (personal ? 'Espace personnel' : 'Société (portefeuille)');
    const societe = {
      id: `soc_pf_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      raisonSociale: rs.toUpperCase(),
      formeJuridique: personal ? '—' : 'SAS',
      siret: personal ? '' : sn,
      codeInterne,
      __workspaceId: wid,
      __isPersonalSpace: personal,
      exercices: [],
      exerciceActifId: null,
      clients: [],
      parametres: {
        gestionSalaries: 'Non',
        etablissementsSecondaires: 'Non',
        filialesParticipations: 'Non',
      },
    };
    const nextSocietes = [...societes, societe];
    if (!Array.isArray(admin.droitsAccesSociete)) admin.droitsAccesSociete = [];
    if (
      !personal &&
      !admin.droitsAccesSociete.some((d) => d && String(d.societeCodeInterne || '').trim() === sn)
    ) {
      admin.droitsAccesSociete.push({
        societeCodeInterne: sn,
        typeAcces: 'consultation',
        dateAttribution: new Date().toISOString(),
        attribuePar: null,
      });
    }
    admin.societes = nextSocietes;
    const administrateursNext = administrateurs.slice();
    administrateursNext[aidx] = admin;
    persistAdminAccountsPayload(rawData, administrateursNext);
    return { success: true, societe };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lors de l’ajout du dossier.' };
  }
}

/** Indique si un espace registre est déjà dans le portefeuille du compte cible. */
export function isWorkspaceLinkedToUser(targetId, workspaceId) {
  const wid = String(workspaceId || '').trim();
  if (!wid) return false;
  return new Set(getLinkedWorkspaceIds(targetId)).has(wid);
}

/**
 * Bascule la liaison d’un SIRET (14 ch.) pour un collaborateur : coche = lier, décoche = retirer.
 * @returns {{ success: boolean, linked?: boolean, error?: string }}
 */
export async function toggleSiretLinkForUser(actorUser, targetId, opts) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', linked: false };
  }
  const tid = String(targetId || '').trim();
  if (!tid) return { success: false, error: 'Collaborateur invalide.', linked: false };
  const {
    siretNorm,
    raisonSociale,
    source = 'workspaceAssignmentToggle',
    societeCode = '',
  } = opts || {};
  const sn = normSiret14Ws(siretNorm);
  if (sn.length !== 14) {
    return { success: false, error: 'SIRET à 14 chiffres requis.', linked: false };
  }
  const ensured = await ensureRegistryWorkspaceForSiret({
    siretNorm: sn,
    raisonSociale,
    source,
    societeCode,
  });
  if (!ensured.success) {
    return { success: false, error: ensured.error || 'Registre inaccessible.', linked: false };
  }
  const wid = String(ensured.id);
  if (isWorkspaceLinkedToUser(tid, wid)) {
    const ur = unlinkWorkspaceFromAdmin(actorUser, tid, wid);
    if (ur.success) dispatchFinaxisDataSavedEvent();
    return { success: ur.success, linked: false, error: ur.error };
  }
  const lr = linkWorkspaceToAdmin(actorUser, tid, wid);
  if (lr.success) dispatchFinaxisDataSavedEvent();
  return { success: lr.success, linked: true, error: lr.error };
}

/**
 * Coche ou décoche tous les SIRET éligibles du dossier pour un collaborateur.
 * @returns {{ success: boolean, changed: number, error?: string }}
 */
export async function setAllDossierSiretLinksForUser(actorUser, targetId, opts) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', changed: 0 };
  }
  const tid = String(targetId || '').trim();
  if (!tid) return { success: false, error: 'Collaborateur invalide.', changed: 0 };
  const {
    registreRows = [],
    linked = true,
    societeCode = '',
    raisonSocialeFallback = 'Fiche réseau',
    sourcePrefix = 'workspaceAssignmentBulk',
  } = opts || {};
  let changed = 0;
  for (const etab of registreRows) {
    const widDirect = String(etab?.__workspaceId || '').trim();
    if (widDirect) {
      const has = isWorkspaceLinkedToUser(tid, widDirect);
      if (linked && !has) {
        const lr = linkWorkspaceToAdmin(actorUser, tid, widDirect);
        if (lr.success) changed += 1;
      } else if (!linked && has) {
        const ur = unlinkWorkspaceFromAdmin(actorUser, tid, widDirect);
        if (ur.success) changed += 1;
      }
      continue;
    }
    const siretNorm = normSiret14Ws(etab?.siret || etab?.numeroSIRET);
    if (siretNorm.length !== 14) continue;
    const raisonSociale =
      String(etab?.denomination || '').trim() ||
      raisonSocialeFallback ||
      (etab?.__kind === 'filiale' ? 'Filiale' : etab?.__kind === 'participation' ? 'Participation' : 'Établissement');
    const ensured = await ensureRegistryWorkspaceForSiret({
      siretNorm,
      raisonSociale,
      source: `${sourcePrefix}_${linked ? 'all' : 'none'}`,
      societeCode,
    });
    if (!ensured.success) continue;
    const wid = String(ensured.id);
    const has = isWorkspaceLinkedToUser(tid, wid);
    if (linked && !has) {
      const lr = linkWorkspaceToAdmin(actorUser, tid, wid);
      if (lr.success) changed += 1;
    } else if (!linked && has) {
      const ur = unlinkWorkspaceFromAdmin(actorUser, tid, wid);
      if (ur.success) changed += 1;
    }
  }
  if (changed > 0) dispatchFinaxisDataSavedEvent();
  return { success: true, changed };
}

/**
 * Règle métier : chaque compte super-admin reçoit automatiquement tous les espaces du registre.
 * Une seule lecture / écriture `adminAccounts` (performant).
 * @returns {{ success: boolean, added: number, targets: number, registryTotal: number, error?: string }}
 */
export function ensureSuperAdminFullRegistryPortfolio(actorUser, registryWorkspaces) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', added: 0, targets: 0, registryTotal: 0 };
  }
  const registryIds = [];
  const seen = new Set();
  for (const w of Array.isArray(registryWorkspaces) ? registryWorkspaces : []) {
    const wid = String(w?.id || '').trim();
    if (!wid || seen.has(wid)) continue;
    seen.add(wid);
    registryIds.push(wid);
  }
  if (!registryIds.length) {
    return { success: true, added: 0, targets: 0, registryTotal: 0 };
  }
  try {
    const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    let totalAdded = 0;
    let targets = 0;
    let changed = false;
    for (let i = 0; i < administrateurs.length; i += 1) {
      const admin = administrateurs[i];
      if (!admin || admin.role !== 'super-admin') continue;
      targets += 1;
      const linked = new Set(readLinkedIdsArray(admin));
      const before = linked.size;
      for (const wid of registryIds) linked.add(wid);
      const added = linked.size - before;
      if (added > 0) {
        writeLinkedIdsArray(admin, Array.from(linked));
        administrateurs[i] = admin;
        totalAdded += added;
        changed = true;
      }
    }
    if (changed) {
      persistAdminAccountsPayload(rawData, administrateurs);
      dispatchFinaxisDataSavedEvent();
    }
    return { success: true, added: totalAdded, targets, registryTotal: registryIds.length };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur portefeuille super-admin.', added: 0, targets: 0, registryTotal: registryIds.length };
  }
}

/**
 * Copie les espaces liés (`linkedWorkspaceIds`) d’un collaborateur vers un autre.
 * Les liaisons déjà présentes sur la cible sont conservées.
 * @returns {{ success: boolean, added: number, skipped: number, total: number, error?: string }}
 */
export function copyLinkedWorkspacesBetweenUsers(actorUser, sourceId, targetId) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.', added: 0, skipped: 0, total: 0 };
  }
  const sid = String(sourceId || '').trim();
  const tid = String(targetId || '').trim();
  if (!sid || !tid) {
    return { success: false, error: 'Collaborateurs invalides.', added: 0, skipped: 0, total: 0 };
  }
  if (sid === tid) {
    return { success: false, error: 'Choisissez deux collaborateurs différents.', added: 0, skipped: 0, total: 0 };
  }
  const sourceIds = getLinkedWorkspaceIds(sid);
  if (!sourceIds.length) {
    return {
      success: false,
      error: 'Le collaborateur source n’a aucun SIRET lié.',
      added: 0,
      skipped: 0,
      total: 0,
    };
  }
  let added = 0;
  let skipped = 0;
  for (const wid of sourceIds) {
    if (isWorkspaceLinkedToUser(tid, wid)) {
      skipped += 1;
      continue;
    }
    const lr = linkWorkspaceToAdmin(actorUser, tid, wid);
    if (lr.success) added += 1;
    else skipped += 1;
  }
  if (added > 0) dispatchFinaxisDataSavedEvent();
  return { success: true, added, skipped, total: sourceIds.length };
}

export function unlinkWorkspaceFromAdmin(actorUser, targetId, workspaceId) {
  if (!canAccessWorkspaceAssignmentHub(actorUser)) {
    return { success: false, error: 'Accès refusé.' };
  }
  const wid = String(workspaceId || '').trim();
  const tid = String(targetId || '').trim();
  if (!wid || !tid) return { success: false, error: 'Paramètres invalides.' };
  try {
    const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const aidx = administrateurs.findIndex((a) => a && String(a.id) === tid);
    if (aidx >= 0) {
      const admin = administrateurs[aidx];
      const prev = readLinkedIdsArray(admin);
      writeLinkedIdsArray(admin, prev.filter((x) => x && x !== wid));
      administrateurs[aidx] = admin;
      persistAdminAccountsPayload(rawData, administrateurs);
      return { success: true };
    }
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    const cidx = comptes.findIndex((c) => c && String(c.id) === tid);
    if (cidx < 0) return { success: false, error: 'Compte cible introuvable.' };
    const compte = comptes[cidx];
    const prev = readLinkedIdsArray(compte);
    writeLinkedIdsArray(compte, prev.filter((x) => x && x !== wid));
    comptes[cidx] = compte;
    rawData.comptesEtablissement = comptes;
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur déliaison' };
  }
}
