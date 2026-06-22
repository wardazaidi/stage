/**
 * Intégration des données de test (enrichissement par SIRET + synchro hub).
 * Utilisé depuis la page /seed-test-data et le bouton « Charger le compte démo ».
 */
import { DEMO_ALPHA_SIRET, DEMO_BULK_COUNT } from './demoSeedConstants';
import { ensureDemoSeederLoaded, postSeedHubSync } from './demoSeedRunner';
import { getAdminAccounts } from './storageKeys';

export const INTEGRATE_TEST_DATA_SIRET = DEMO_ALPHA_SIRET;

function normSiret14(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 14) return d;
  return d.padStart(14, '0').slice(-14);
}

function readExerciceActif(soc) {
  if (!soc) return null;
  if (typeof soc.getExerciceActif === 'function') return soc.getExerciceActif();
  return Array.isArray(soc.exercices) ? soc.exercices[0] : null;
}

function societeHasRichTestData(soc) {
  const ex = readExerciceActif(soc);
  const j = ex?.juridique;
  if (!j) return false;
  const associes = Array.isArray(j.associes) ? j.associes.length : 0;
  const etabs = Array.isArray(j.etablissementsSecondaires) ? j.etablissementsSecondaires.length : 0;
  return associes >= DEMO_BULK_COUNT && etabs >= DEMO_BULK_COUNT;
}

function societeHasFraisKmTestData(soc) {
  const j = readExerciceActif(soc)?.juridique;
  if (!j) return false;
  const joursTrajets = Object.keys(j.trajetsParDate || {}).length;
  const moisValides = Array.isArray(j.fraisKmMoisValides) ? j.fraisKmMoisValides.length : 0;
  const vehicules = Array.isArray(j.vehicules) ? j.vehicules.length : 0;
  return joursTrajets >= 12 && moisValides >= 4 && vehicules >= 3;
}

export function findSocieteBySiretInHub(siret) {
  const target = normSiret14(siret);
  const { administrateurs } = getAdminAccounts();
  for (const admin of administrateurs || []) {
    const list = admin?.getSocietes?.() ?? admin?.societes ?? [];
    for (const soc of list) {
      if (!soc) continue;
      const s = normSiret14(soc.siret);
      if (s === target) return { admin, soc };
    }
  }
  return null;
}

export function needsTestDataIntegration(siret = INTEGRATE_TEST_DATA_SIRET) {
  const ctx = findSocieteBySiretInHub(siret);
  if (!ctx) return true;
  return !societeHasRichTestData(ctx.soc) || !societeHasFraisKmTestData(ctx.soc);
}

/**
 * Intégration complète : enrichissement toutes vues + frais kilométriques (+ option jeu démo complet).
 * @param {{ siret?: string, raisonSociale?: string, fullDemo?: boolean, force?: boolean }} [options]
 */
export async function integrateAllTestData(options = {}) {
  const siret = options.siret ?? INTEGRATE_TEST_DATA_SIRET;

  if (options.fullDemo) {
    const { runRobustDemoSeed } = await import('./demoSeedRunner');
    const demo = await runRobustDemoSeed();
    const fraisKm = await enrichFraisKilometriquesForSiret({ siret, merge: true });
    return { scenario: 'integrate-all', mode: 'full-demo', siret, demo, fraisKm };
  }

  const enrich = await integrateTestDataBySiret({
    siret,
    raisonSociale: options.raisonSociale,
  });
  const fraisKm = await enrichFraisKilometriquesForSiret({ siret, merge: true });
  return {
    scenario: 'integrate-all',
    mode: 'enrich',
    siret,
    raisonSociale: enrich?.raisonSociale,
    enrich,
    fraisKm,
  };
}

/**
 * Enrichit (ou crée) la société cible avec le jeu démo complet pour toutes les vues.
 * @param {{ siret?: string, raisonSociale?: string }} [options]
 */
export async function integrateTestDataBySiret(options = {}) {
  await ensureDemoSeederLoaded();
  const siret = options.siret ?? INTEGRATE_TEST_DATA_SIRET;
  const result = await window.TestDataSeeder.seedEnrichBySiret({
    siret,
    raisonSociale: options.raisonSociale,
  });
  await postSeedHubSync();
  return result;
}

/**
 * Enrichit la vue Frais kilométriques (trajets, mois validés/verrouillés, documents IK).
 * @param {{ siret?: string, merge?: boolean }} [options]
 */
export async function enrichFraisKilometriquesForSiret(options = {}) {
  await ensureDemoSeederLoaded();
  const siret = options.siret ?? INTEGRATE_TEST_DATA_SIRET;
  const result = await window.TestDataSeeder.seedFraisKilometriquesBySiret({
    siret,
    merge: options.merge !== false,
  });
  await postSeedHubSync();
  return result;
}
