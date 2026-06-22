/**
 * Contrôles d'intégrité après seed démo (stockage hub React / legacy).
 */
import {
  DEMO_BULK_COUNT,
  DEMO_MA_SOCIETE_COLLABORATORS,
  DEMO_SOCIETES_MIN,
  DEMO_VEHICULES_COUNT,
} from './demoSeedConstants';
import {
  DEMO_MA_SOCIETE_COLLABORATEUR_EMAILS,
  adminLoginEmail,
  isDemoOwnerAccount,
  listDemoMaSocieteCollaborators,
} from './demoMaSocieteRepair';
import { getAdminAccounts } from './storageKeys';
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceJuridiqueAssocies,
  readExerciceVehiculesHub,
} from './storageKeys';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function findDemoOwner(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  return list.find((a) => a && isDemoOwnerAccount(a)) || null;
}

/**
 * @returns {{ ok: boolean, issues: string[], metrics: Record<string, number> }}
 */
export function validateDemoSeedIntegrity(options = {}) {
  const issues = [];
  const metrics = {};

  const minVehicules = options.minVehicules ?? DEMO_VEHICULES_COUNT;
  const minBulk = options.minBulk ?? DEMO_BULK_COUNT;
  const minCollab = options.minCollaborateurs ?? DEMO_MA_SOCIETE_COLLABORATORS;
  const minSocietes = options.minSocietes ?? DEMO_SOCIETES_MIN;

  let administrateurs = [];
  let comptesEtablissement = [];
  try {
    const hub = getAdminAccounts();
    administrateurs = hub.administrateurs || [];
    comptesEtablissement = hub.comptesEtablissement || [];
  } catch (e) {
    return { ok: false, issues: [`Lecture adminAccounts: ${e.message || e}`], metrics };
  }

  metrics.administrateurs = administrateurs.length;
  if (administrateurs.length < 1 + minCollab) {
    issues.push(`Comptes admin insuffisants (${administrateurs.length})`);
  }

  const owner = findDemoOwner(administrateurs);
  if (!owner?.id) {
    issues.push('Dirigeant demo@demo.com introuvable');
    return { ok: false, issues, metrics };
  }

  const collabs = listDemoMaSocieteCollaborators(administrateurs);
  metrics.collaborateurs = collabs.length;
  const rosterHits = DEMO_MA_SOCIETE_COLLABORATEUR_EMAILS.filter((email) =>
    administrateurs.some((a) => adminLoginEmail(a) === email)
  ).length;
  metrics.collaborateursRoster = rosterHits;
  if (collabs.length < minCollab || rosterHits < minCollab) {
    issues.push(`Collaborateurs Ma Société (${collabs.length}/${minCollab})`);
  }

  const societes = Array.isArray(owner.societes) ? owner.societes.filter(Boolean) : [];
  metrics.societes = societes.length;
  if (societes.length < minSocietes) {
    issues.push(`Sociétés démo (${societes.length}/${minSocietes})`);
  }

  metrics.comptesEtablissement = comptesEtablissement.length;
  if (comptesEtablissement.length < 1) {
    issues.push('Compte établissement démo absent');
  }

  const soc = societes[0];
  const socCode = readSocCode(soc);
  if (!socCode) {
    issues.push('Code interne société ALPHA manquant');
    return { ok: false, issues, metrics };
  }

  const snap = getExercicesHubSnapshot(owner.id, socCode);
  metrics.exercices = Array.isArray(snap.exercices) ? snap.exercices.length : 0;
  const activeId = snap.activeId;
  if (!activeId) {
    issues.push('Exercice actif manquant sur SOCIÉTÉ DÉMO ALPHA');
    return { ok: false, issues, metrics };
  }

  const vehR = readExerciceVehiculesHub(owner.id, socCode, activeId);
  metrics.vehicules = vehR.success && Array.isArray(vehR.vehicules) ? vehR.vehicules.length : 0;
  if (metrics.vehicules < minVehicules) {
    issues.push(`Véhicules (${metrics.vehicules}/${minVehicules})`);
  }

  const assocR = readExerciceJuridiqueAssocies(owner.id, socCode, activeId);
  metrics.associes = assocR.success && Array.isArray(assocR.associes) ? assocR.associes.length : 0;
  if (metrics.associes < minBulk) {
    issues.push(`Associés (${metrics.associes}/${minBulk})`);
  }

  const etabR = readExerciceEtablissementsHub(owner.id, socCode, activeId);
  const etabs = etabR.success && Array.isArray(etabR.etablissements) ? etabR.etablissements : [];
  metrics.etablissements =
    etabR.success && typeof etabR.nombreEtablissements === 'number' && etabR.nombreEtablissements > 0
      ? etabR.nombreEtablissements
      : etabs.length;
  if (metrics.etablissements < minBulk) {
    issues.push(`Établissements (${metrics.etablissements}/${minBulk})`);
  }

  return { ok: issues.length === 0, issues, metrics };
}
