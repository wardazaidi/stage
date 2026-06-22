/**
 * Comptage du contenu affiché par vue (barre de navigation modules).
 * Synchronisé sur l'exercice actif et la société HUB courante lorsque applicable.
 */
import { getAdministrateurRecord } from './adminAccountsHub';
import { loadAuditEventsRaw } from './finaxisAuditStorage';
import { getImportsEnAttenteSnapshot } from './importsEnAttenteHub';
import { isParticipationFilialeRole } from './reseauTierUtils';
import { loadTemplatesMap } from './documentTemplatesLocal';
import { taxesImpotsLoadItems, normSiretTaxesImpots } from './taxesImpotsLocal';
import { loadWorkflows } from './workflowLocal';
import { listUtilisateursMaSociete } from './utilisateursMaSocieteHub';
import { getLinkedWorkspaceIds } from './workspaceAssignmentHub';
import { getAdminAccounts, getSession } from './storageKeys';
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceFraisKmHub,
  readExerciceJuridiqueAssocies,
  readExerciceJuridiqueHub,
  readExerciceNotesDeFraisHub,
  readExerciceParticipationsHub,
  readExerciceVehiculesHub,
} from './storageKeys';

const GC_STORAGE_KEY = 'gestionCommerciale';
const HISTORY_KEY = 'modificationHistory';
const NOTIF_KEY = 'finaxis_notifications_v4';
const MESSAGERIE_KEY = 'finaxis_messagerie_v1';
const ACCES_EXT_KEY = 'finaxis_acces_externes_v1';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function len(arr) {
  return Array.isArray(arr) ? arr.length : 0;
}

function countTrajetsParDate(trajetsParDate) {
  if (!trajetsParDate || typeof trajetsParDate !== 'object') return 0;
  let n = 0;
  for (const day of Object.values(trajetsParDate)) {
    if (!Array.isArray(day)) continue;
    for (const entry of day) {
      n += len(entry?.trajets);
    }
  }
  return n;
}

function gcStorageKeyForExercice(ex) {
  return String(ex?.codeExercice ?? ex?.code_exercice ?? ex?.id ?? 'default').trim();
}

function loadGcBundle(codeExo) {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(GC_STORAGE_KEY) : null;
    const all = raw ? JSON.parse(raw) : {};
    const block = all[codeExo] || {};
    return {
      articles: len(block.articles),
      devis: len(block.devis),
      factures: len(block.factures),
      avoirs: len(block.avoirs),
    };
  } catch {
    return { articles: 0, devis: 0, factures: 0, avoirs: 0 };
  }
}

function countLocalNotifications() {
  try {
    const session = getSession();
    if (!session?.id) return 0;
    const raw = JSON.parse(localStorage.getItem(NOTIF_KEY) || '[]');
    if (!Array.isArray(raw)) return 0;
    return raw.filter(
      (n) =>
        n &&
        !n.read &&
        !n.dismissed &&
        (n.destinataire_admin_id === session.id || n.destinataire_compte_id === session.id) &&
        (!n.expires_at || new Date(n.expires_at) > new Date())
    ).length;
  } catch {
    return 0;
  }
}

function countMessageriePending() {
  try {
    const raw = JSON.parse(localStorage.getItem(MESSAGERIE_KEY) || '[]');
    if (!Array.isArray(raw)) return 0;
    return raw.filter((m) => m && m.status === 'pending_confirmation').length;
  } catch {
    return 0;
  }
}

function countAccesExterne(societeCode) {
  try {
    const session = getSession();
    if (!session?.id || !societeCode) return 0;
    const raw = JSON.parse(localStorage.getItem(ACCES_EXT_KEY) || '[]');
    if (!Array.isArray(raw)) return 0;
    return raw.filter(
      (a) => a && a.societe_code === societeCode && a.grantor_admin_id === session.id
    ).length;
  } catch {
    return 0;
  }
}

function countModificationHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw.length : 0;
  } catch {
    return 0;
  }
}

function countImportsEnAttente(userId, societeCode, activeId) {
  if (!userId || !societeCode || !activeId) return 0;
  const snap = getImportsEnAttenteSnapshot(userId, societeCode, activeId);
  let n = len(snap.societesEnAttente);
  if (snap.success && snap.jur) {
    n += len(snap.jur.associesEnAttente);
    n += len(snap.jur.etablissementsEnAttente);
    n += len(snap.jur.participationsEnAttente);
    n += len(snap.jur.utilisateursEnAttente);
  }
  return n;
}

function countLiensRows(etabs, parts) {
  return len(etabs) + len(parts);
}

function countEtatAvancementEntities(parts) {
  return 1 + len(parts);
}

/** Vues sans badge (outil, aide, configuration sans liste). */
export const HUB_VIEW_COUNT_HIDDEN = new Set([
  'about',
  'profile',
  'diagnostic',
  'calculatrice',
  'comparaison',
  'sauvegarde',
  'parametres',
  'delaisParametres',
  'customTitles',
  'fieldsConfiguration',
  'gestionChamps',
  'export',
  'importExcel',
  'administration',
  'maSocieteModules',
  'juridique',
  'social',
  'fiscal',
  'donneesIncompletes',
  'dashboardAnalytics',
  'statistiques',
]);

/**
 * Comptages synchrones par id de vue.
 * @param {{ user?: object, societeCode?: string, currentSociete?: object }} ctx
 * @returns {Record<string, number>}
 */
export function computeHubViewContentCounts(ctx = {}) {
  const { user, currentSociete } = ctx;
  const userId = user?.id;
  const societeCode = ctx.societeCode || readSocCode(currentSociete);
  const counts = {};

  if (!userId) return counts;

  const snap = societeCode ? getExercicesHubSnapshot(userId, societeCode) : { exercices: [], activeId: null };
  const activeId = snap.activeId || null;
  const activeEx = activeId
    ? (snap.exercices || []).find((e) => e && String(e.id) === String(activeId))
    : null;

  counts.exercices = len(snap.exercices);
  counts.gestionDonneesExercices = counts.exercices;

  if (activeId && societeCode) {
    const assocR = readExerciceJuridiqueAssocies(userId, societeCode, activeId);
    counts.associes = assocR.success ? len(assocR.associes) : 0;

    const etabR = readExerciceEtablissementsHub(userId, societeCode, activeId);
    const etabs = etabR.success ? etabR.etablissements || [] : [];
    counts.etablissements =
      etabR.success && typeof etabR.nombreEtablissements === 'number' && etabR.nombreEtablissements > 0
        ? etabR.nombreEtablissements
        : len(etabs);

    const partR = readExerciceParticipationsHub(userId, societeCode, activeId);
    const parts = partR.success ? partR.participations || [] : [];
    counts.participations = parts.filter((p) => !isParticipationFilialeRole(p)).length;
    counts.filiales = parts.filter((p) => isParticipationFilialeRole(p)).length;

    const vehR = readExerciceVehiculesHub(userId, societeCode, activeId);
    counts.vehicules = vehR.success ? len(vehR.vehicules) : 0;

    const ikR = readExerciceFraisKmHub(userId, societeCode, activeId);
    counts.fraisKilometriques = ikR.success ? countTrajetsParDate(ikR.trajetsParDate) : 0;

    const ndfR = readExerciceNotesDeFraisHub(userId, societeCode, activeId);
    counts.notesDeFrais = ndfR.success ? len(ndfR.lignes) : 0;

    readExerciceJuridiqueHub(userId, societeCode, activeId);

    counts.liensEtablissements = countLiensRows(etabs, parts);
    counts.etatAvancementFiches = countEtatAvancementEntities(parts);
    counts.importsEnAttente = countImportsEnAttente(userId, societeCode, activeId);

    if (activeEx) {
      const gc = loadGcBundle(gcStorageKeyForExercice(activeEx));
      counts.gestionCommerciale = gc.articles + gc.devis + gc.factures + gc.avoirs;
    }

    const siretSoc = String(currentSociete?.siret || jurR.core?.siret || '').replace(/\D/g, '');
    counts.taxesImpots = len(taxesImpotsLoadItems(normSiretTaxesImpots(siretSoc)));
  }

  const notifUnread = countLocalNotifications();
  counts.notifications = notifUnread;
  counts.messagerie = notifUnread + countMessageriePending();
  counts.workflow = len(loadWorkflows());
  counts.historique = countModificationHistory();
  counts.historiqueModifications = len(loadAuditEventsRaw());
  counts.accesExterne = countAccesExterne(societeCode);

  try {
    const tpl = loadTemplatesMap();
    counts.documentsGen = tpl && typeof tpl === 'object' ? Object.keys(tpl).length : 0;
  } catch {
    counts.documentsGen = 0;
  }

  try {
    const { administrateurs, comptesEtablissement } = getAdminAccounts();
    const actor = getAdministrateurRecord(userId);
    if (actor && societeCode) {
      counts.utilisateursMaSociete = len(
        listUtilisateursMaSociete(actor, administrateurs, societeCode)
      );
    }
    if (user?.role === 'super-admin' || user?.role === 'admin') {
      counts.gestionComptes = len(administrateurs) + len(comptesEtablissement);
    }
    const hist = actor?.historiqueConnexions;
    counts.connexionsHistorique = len(hist);
  } catch {
    /* ignore */
  }

  counts.workspaceAssignment = len(getLinkedWorkspaceIds(userId));

  return counts;
}

/**
 * Enrichit les comptages avec les vues asynchrones (documents IndexedDB, échéances calendrier).
 */
export async function enrichHubViewContentCountsAsync(counts, ctx = {}) {
  const { user, currentSociete } = ctx;
  const userId = user?.id;
  const societeCode = ctx.societeCode || readSocCode(currentSociete);
  const next = { ...counts };

  if (userId && societeCode) {
    const snap = getExercicesHubSnapshot(userId, societeCode);
    const activeId = snap.activeId;
    const ex = activeId
      ? (snap.exercices || []).find((e) => e && String(e.id) === String(activeId))
      : null;

    if (ex) {
      const start = String(ex.dateDebut || ex.date_debut || '').trim();
      const end = String(ex.dateFin || ex.date_fin || '').trim();
      if (start && end) {
        try {
          const { fiscalCollectDeadlinesInRange } = await import('./fiscalCalendarData.js');
          const jur = readExerciceJuridiqueHub(userId, societeCode, activeId);
          const siret = jur.success ? String(jur.core?.siret || '').replace(/\D/g, '').slice(0, 14) : '';
          const rs = jur.success ? String(jur.core?.raisonSociale || '').trim() : '';
          const n = fiscalCollectDeadlinesInRange(start, end, {
            siretPrincipal: siret,
            raisonSociale: rs,
            exercices: snap.exercices || [],
          }).length;
          next.calendrier = n;
          next.calendrierTaches = n;
        } catch {
          next.calendrier = 0;
          next.calendrierTaches = 0;
        }
      }
    }
  }

  try {
    const { listAllDocuments } = await import('./documentIndexedDb.js');
    const docs = await listAllDocuments();
    const snap = societeCode && userId ? getExercicesHubSnapshot(userId, societeCode) : null;
    const activeId = snap?.activeId;
    next.documents = activeId
      ? docs.filter((d) => d && String(d.exerciceId) === String(activeId)).length
      : docs.length;
  } catch {
    next.documents = next.documents ?? 0;
  }

  return next;
}

/** Valeur affichée dans le badge de navigation (nombre entier). */
export function formatViewCountBadge(n) {
  if (n == null || Number.isNaN(n)) return '';
  const v = Math.max(0, Math.floor(Number(n)));
  return String(v);
}

/** Indique si un badge doit être rendu pour cette vue. */
export function shouldShowViewCountBadge(viewId, count) {
  if (HUB_VIEW_COUNT_HIDDEN.has(viewId)) return false;
  if (count == null || Number.isNaN(count)) return false;
  return Number(count) > 0;
}
