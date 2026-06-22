/**
 * Suppression des sociétés / espaces démo en doublon (préfixes 999111000* / 999222000*).
 * Conserve par défaut le SIRET enrichi DEMO_ALPHA_SIRET (99911100000078).
 */
import { DEMO_ALPHA_SIRET } from './demoSeedConstants';
import { ensureDemoSeederLoaded, postSeedHubSync } from './demoSeedRunner';
import { getAdminAccounts, persistAdminAccountsPayload } from './storage/storageAdminAccounts';
import { getStored } from './storage/storageLayer';
import { STORAGE_KEYS } from './storage/storageConstants';
import {
  listAllWorkspacesMeta,
  deleteWorkspace,
} from './storage/storagePlatformWorkspaces';
import { dispatchFinaxisDataSaved } from './societeHubSync';

/** SIRET listés explicitement (tableau utilisateur). */
export const PURGE_DEMO_SIRETS_EXPLICIT = [
  '99911100000042',
  '99922200000038',
  '99922200000077',
  '99911100000062',
  '99911100000055',
  '99922200000056',
  '99922200000042',
];

/** Espace registre à retirer si encore présent. */
export const PURGE_DEMO_WORKSPACE_IDS = [
  'gkeepSLGl35aCC9PK0ogkt4PBk78I2FkvWbqMfHcrgCR4qTNTm',
];

export const DEMO_SIRET_TO_KEEP = DEMO_ALPHA_SIRET;

function normSiret14(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 14) return d;
  return d.padStart(14, '0').slice(-14);
}

function readLinkedIds(rec) {
  const raw = rec?.linkedWorkspaceIds ?? rec?.linkedSocieteIds;
  return Array.isArray(raw) ? raw.filter(Boolean) : [];
}

function writeLinkedIds(rec, ids) {
  rec.linkedWorkspaceIds = ids;
  try {
    delete rec.linkedSocieteIds;
  } catch (_) {}
}

/**
 * @param {string} siret
 * @param {string} [keepSiret]
 */
export function shouldPurgeDemoSiret(siret, keepSiret = DEMO_SIRET_TO_KEEP) {
  const n = normSiret14(siret);
  const keep = normSiret14(keepSiret);
  if (n.length !== 14 || n === '00000000000000' || n === keep) return false;
  if (PURGE_DEMO_SIRETS_EXPLICIT.includes(n)) return true;
  if (n.startsWith('999111000') || n.startsWith('999222000')) return true;
  return false;
}

function cleanPeripheralStorage(removedSirets, removedSocCodes) {
  const siretSet = new Set(removedSirets.map(normSiret14));
  const codeSet = new Set(removedSocCodes.map((c) => String(c || '').trim()).filter(Boolean));

  try {
    const rawTax = localStorage.getItem('taxesImpotsEcheances');
    if (rawTax) {
      const parsed = JSON.parse(rawTax);
      const bySiret = parsed?.bySiret && typeof parsed.bySiret === 'object' ? parsed.bySiret : {};
      siretSet.forEach((s) => {
        delete bySiret[s];
      });
      localStorage.setItem('taxesImpotsEcheances', JSON.stringify({ bySiret }));
    }
  } catch (_) {}

  const filterNotif = (items) =>
    (Array.isArray(items) ? items : []).filter((n) => {
      if (!n || typeof n !== 'object') return true;
      const sid = String(n.societe_id || n.societe_code || '').trim();
      if (sid && codeSet.has(sid)) return false;
      const metaSiret = normSiret14(n.metadata?.siret || n.societe_siret || '');
      if (metaSiret && siretSet.has(metaSiret)) return false;
      return true;
    });

  try {
    const k = 'finaxis_notifications_v4';
    const raw = localStorage.getItem(k);
    if (raw) localStorage.setItem(k, JSON.stringify(filterNotif(JSON.parse(raw))));
  } catch (_) {}

  try {
    const k = 'notifications';
    const raw = localStorage.getItem(k);
    if (raw) localStorage.setItem(k, JSON.stringify(filterNotif(JSON.parse(raw))));
  } catch (_) {}

  try {
    const k = 'finaxis_acces_externes_v1';
    const raw = localStorage.getItem(k);
    if (raw) {
      const arr = JSON.parse(raw);
      const kept = (Array.isArray(arr) ? arr : []).filter((x) => {
        const sc = String(x?.societe_code || '').trim();
        const ss = normSiret14(x?.societe_siret || '');
        return !(sc && codeSet.has(sc)) && !(ss && siretSet.has(ss));
      });
      localStorage.setItem(k, JSON.stringify(kept));
    }
  } catch (_) {}
}

/**
 * @param {{ keepSiret?: string }} [options]
 */
export async function purgeDemoSocietesClutter(options = {}) {
  const keepSiret = normSiret14(options.keepSiret ?? DEMO_SIRET_TO_KEEP);

  const siretsToPurge = new Set(
    PURGE_DEMO_SIRETS_EXPLICIT.map(normSiret14).filter((s) => s !== keepSiret)
  );
  const removedSocCodes = [];
  const workspaceIdsToRemove = new Set(
    PURGE_DEMO_WORKSPACE_IDS.map((id) => String(id || '').trim()).filter(Boolean)
  );

  const { administrateurs } = getAdminAccounts();
  for (const admin of administrateurs || []) {
    const list = admin?.getSocietes?.() ?? admin?.societes ?? [];
    for (const soc of list) {
      if (!soc) continue;
      const s = normSiret14(soc.siret);
      if (!shouldPurgeDemoSiret(s, keepSiret)) continue;
      siretsToPurge.add(s);
      const code = String(soc.codeInterne ?? soc.code_interne ?? '').trim();
      if (code) removedSocCodes.push(code);
    }
  }

  let workspaces = [];
  try {
    workspaces = await listAllWorkspacesMeta();
  } catch (_) {
    workspaces = [];
  }
  for (const w of workspaces) {
    if (!w) continue;
    const s = normSiret14(w.siretNorm || w.siret);
    if (shouldPurgeDemoSiret(s, keepSiret) && w.id) {
      workspaceIdsToRemove.add(String(w.id));
    }
  }

  await ensureDemoSeederLoaded();
  const siretList = [...siretsToPurge];
  const legacyResult =
    siretList.length > 0
      ? await window.TestDataSeeder.deleteSocietesBySirets(siretList)
      : { success: true, removedSocietes: 0, removedCompteEtablissement: 0, sirets: [] };

  let removedWorkspaces = 0;
  for (const wid of workspaceIdsToRemove) {
    try {
      const r = await deleteWorkspace(wid);
      if (r?.success) removedWorkspaces += 1;
    } catch (_) {}
  }

  try {
    const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
    const admins = Array.isArray(rawData.administrateurs) ? rawData.administrateurs : [];
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    const dropIds = workspaceIdsToRemove;

    admins.forEach((admin) => {
      if (!admin) return;
      writeLinkedIds(admin, readLinkedIds(admin).filter((id) => !dropIds.has(String(id))));
    });
    comptes.forEach((c) => {
      if (!c) return;
      writeLinkedIds(c, readLinkedIds(c).filter((id) => !dropIds.has(String(id))));
    });

    rawData.comptesEtablissement = comptes;
    persistAdminAccountsPayload(rawData, admins);
  } catch (e) {
    console.warn('[Finaxis] Nettoyage linkedWorkspaceIds:', e);
  }

  cleanPeripheralStorage(siretList, removedSocCodes);
  await postSeedHubSync();
  dispatchFinaxisDataSaved();

  return {
    success: legacyResult?.success !== false,
    keepSiret,
    purgedSirets: siretList,
    removedSocietes: legacyResult?.removedSocietes ?? 0,
    removedCompteEtablissement: legacyResult?.removedCompteEtablissement ?? 0,
    removedWorkspaces,
    removedSocCodes,
  };
}
