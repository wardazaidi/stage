/**
 * Logique hub « Imports en attente » (alignée sur imports-en-attente-manager.js / dataManager).
 */
import { getAdministrateurRecord } from './adminAccountsHub.js';
import { readExerciceJuridiqueHub, mutateExerciceJuridiqueHub } from './storageKeys.js';
import { getStored } from './storage/storageLayer.js';
import { STORAGE_KEYS } from './storage/storageConstants.js';
import { persistAdminAccountsPayload } from './storage/storageAdminAccounts.js';
import { migrateUtilisateursVersEnAttente } from './utilisateursMaSocieteHub.js';

function normS(v) {
  return String(v ?? '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function normSiret14(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length < 14) d = d.padStart(14, '0');
  if (d.length > 14) d = d.slice(-14);
  return d;
}

export function buildAssocieEnAttenteKey(a) {
  if (!a) return '';
  const adr = [normS(a.adresse), normS(a.codePostal), normS(a.ville)].filter(Boolean).join(' ');
  return [normS(a.nom), normS(a.prenom), normS(a.dateNaissance), normS(a.lieuNaissance), adr].join('|');
}

export function buildEtablissementEnAttenteKey(e) {
  if (!e) return '';
  return [normS(e.siret), normS(e.denomination), normS(e.adresse), normS(e.ville)].join('|');
}

export function buildParticipationEnAttenteKey(p) {
  if (!p) return '';
  return [normS(p.siret), normS(p.societe || p.denomination), normS(p.forme)].join('|');
}

export function buildSocieteEnAttenteKey(s) {
  if (!s) return '';
  return normSiret14(s.siret);
}

function associeToPlain(a) {
  if (!a || typeof a !== 'object') return {};
  return typeof a.toJSON === 'function' ? a.toJSON() : { ...a };
}

function getAssocieDoublonKeyPlain(plain) {
  if (!plain) return 'i:';
  const email = String(plain.email || '').trim().toLowerCase();
  if (email) return `e:${email}`;
  const nom = String(plain.nom || '').trim().toLowerCase();
  const prenom = String(plain.prenom || '').trim().toLowerCase();
  const dateN = String(plain.dateNaissance || '')
    .toString()
    .trim();
  const lieuN = String(plain.lieuNaissance || '').trim().toLowerCase();
  const adresseComplete = [
    String(plain.adresse || '').trim().toLowerCase(),
    String(plain.codePostal || '').trim().toLowerCase(),
    String(plain.ville || '').trim().toLowerCase(),
  ].join('|');
  if (nom || prenom) return `n:${prenom}|${nom}|${dateN}|${lieuN}|${adresseComplete}`;
  return `i:${plain.codeInterne || ''}`;
}

function isAssocieDoublonAvecExistants(pendingPlain, associesExistants) {
  if (!Array.isArray(associesExistants)) return false;
  const kNew = getAssocieDoublonKeyPlain(pendingPlain);
  return associesExistants.some((ex) => getAssocieDoublonKeyPlain(associeToPlain(ex)) === kNew);
}

function isEtablissementDoublonAvecExistants(pending, existants) {
  if (!Array.isArray(existants)) return false;
  const s1 = normSiret14(pending && pending.siret);
  if (s1) {
    for (let i = 0; i < existants.length; i += 1) {
      if (normSiret14(existants[i] && existants[i].siret) === s1) return true;
    }
  }
  const k1 = buildEtablissementEnAttenteKey(pending).toLowerCase();
  if (!k1) return false;
  return existants.some((e) => buildEtablissementEnAttenteKey(e).toLowerCase() === k1);
}

function isParticipationDoublonAvecExistants(pending, existants) {
  if (!Array.isArray(existants)) return false;
  const k1 = buildParticipationEnAttenteKey(pending).toLowerCase();
  if (!k1) return false;
  return existants.some((p) => buildParticipationEnAttenteKey(p).toLowerCase() === k1);
}

function isDoublonIntraFile(pending, liste, keyFn) {
  const k = String(keyFn(pending) || '')
    .toLowerCase()
    .trim();
  if (!k) return false;
  let n = 0;
  (liste || []).forEach((x) => {
    if (String(keyFn(x) || '')
      .toLowerCase()
      .trim() === k)
      n += 1;
  });
  return n > 1;
}

export function getImportsEnAttenteSnapshot(userId, societeCode, exerciceId) {
  const actor = userId ? getAdministrateurRecord(userId) : null;
  const societesEnAttente = Array.isArray(actor?.societesEnAttente) ? [...actor.societesEnAttente] : [];
  const jurRead = readExerciceJuridiqueHub(userId, societeCode, exerciceId);
  if (!jurRead.success) {
    return {
      success: false,
      error: jurRead.error,
      societesEnAttente,
      jur: null,
      exerciceSnapshot: null,
      societeActionsLocked: !!actor?.createdBy,
    };
  }
  const jur = jurRead.jurRaw && typeof jurRead.jurRaw === 'object' ? jurRead.jurRaw : {};
  migrateUtilisateursVersEnAttente(jur);
  return {
    success: true,
    societesEnAttente,
    jur,
    exerciceSnapshot: jurRead.exerciceSnapshot,
    societeActionsLocked: !!actor?.createdBy,
  };
}

export function mutateAdministrateurHub(adminId, mutator) {
  const rawData = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS) || {};
  const administrateurs = Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
  const idx = administrateurs.findIndex((a) => a && a.id === adminId);
  if (idx < 0) return { success: false, error: 'Administrateur introuvable' };
  try {
    mutator(administrateurs[idx]);
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'Erreur' };
  }
}

export function removeSocietesEnAttenteByKeysHub(adminId, keysLower) {
  const set = new Set((keysLower || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return { success: false, error: 'Aucune clé' };
  return mutateAdministrateurHub(adminId, (adm) => {
    const liste = Array.isArray(adm.societesEnAttente) ? adm.societesEnAttente : [];
    adm.societesEnAttente = liste.filter((s) => !set.has(buildSocieteEnAttenteKey(s).toLowerCase()));
  });
}

export function confirmAssocieEnAttenteHub(adminId, societeCode, exerciceId, keyLower) {
  const key = String(keyLower || '').trim().toLowerCase();
  if (!key) return { success: false, error: 'Clé invalide' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.associesEnAttente) ? jur.associesEnAttente : [];
    const idx = liste.findIndex((elt) => buildAssocieEnAttenteKey(elt).toLowerCase() === key);
    if (idx === -1) throw new Error('Associé introuvable dans la file.');
    const toAdd = liste[idx];
    if (isDoublonIntraFile(toAdd, liste, buildAssocieEnAttenteKey)) {
      throw new Error('Doublon dans la file : supprimez les lignes en trop avant de confirmer.');
    }
    const existing = Array.isArray(jur.associes) ? [...jur.associes] : [];
    if (isAssocieDoublonAvecExistants(toAdd, existing)) {
      throw new Error('Cet associé est déjà présent dans la liste principale (même e-mail ou identité).');
    }
    const plain = {
      ...associeToPlain(toAdd),
      id:
        toAdd.id ||
        `associe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      typeAssocie: toAdd.typeAssocie || 'physique',
    };
    existing.push(plain);
    jur.associes = existing;
    jur.nombreAssocies = existing.length;
    jur.associesEnAttente = liste.filter((_, i) => i !== idx);
    jur.nombreAssociesEnAttente = jur.associesEnAttente.length;
  });
}

export function removeAssociesEnAttenteByKeysHub(adminId, societeCode, exerciceId, keysLower) {
  const set = new Set((keysLower || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return { success: false, error: 'Aucune clé' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.associesEnAttente) ? jur.associesEnAttente : [];
    jur.associesEnAttente = liste.filter((u) => !set.has(buildAssocieEnAttenteKey(u).toLowerCase()));
    jur.nombreAssociesEnAttente = jur.associesEnAttente.length;
  });
}

export function confirmEtablissementEnAttenteHub(adminId, societeCode, exerciceId, keyLower) {
  const key = String(keyLower || '').trim().toLowerCase();
  if (!key) return { success: false, error: 'Clé invalide' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.etablissementsEnAttente) ? jur.etablissementsEnAttente : [];
    const idx = liste.findIndex((elt) => buildEtablissementEnAttenteKey(elt).toLowerCase() === key);
    if (idx === -1) throw new Error('Établissement introuvable dans la file.');
    const toAdd = liste[idx];
    if (isDoublonIntraFile(toAdd, liste, buildEtablissementEnAttenteKey)) {
      throw new Error('Doublon dans la file : supprimez les lignes en trop avant de confirmer.');
    }
    const existing = Array.isArray(jur.etablissementsSecondaires) ? [...jur.etablissementsSecondaires] : [];
    if (isEtablissementDoublonAvecExistants(toAdd, existing)) {
      throw new Error('Cet établissement est déjà présent (même SIRET ou fiche).');
    }
    existing.push({ ...toAdd });
    jur.etablissementsSecondaires = existing;
    jur.nombreEtablissements = Math.max(jur.nombreEtablissements || 0, existing.length);
    jur.etablissementsEnAttente = liste.filter((_, i) => i !== idx);
    jur.nombreEtablissementsEnAttente = jur.etablissementsEnAttente.length;
  });
}

export function removeEtablissementsEnAttenteByKeysHub(adminId, societeCode, exerciceId, keysLower) {
  const set = new Set((keysLower || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return { success: false, error: 'Aucune clé' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.etablissementsEnAttente) ? jur.etablissementsEnAttente : [];
    jur.etablissementsEnAttente = liste.filter((u) => !set.has(buildEtablissementEnAttenteKey(u).toLowerCase()));
    jur.nombreEtablissementsEnAttente = jur.etablissementsEnAttente.length;
  });
}

export function confirmParticipationEnAttenteHub(adminId, societeCode, exerciceId, keyLower) {
  const key = String(keyLower || '').trim().toLowerCase();
  if (!key) return { success: false, error: 'Clé invalide' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.participationsEnAttente) ? jur.participationsEnAttente : [];
    const idx = liste.findIndex((elt) => buildParticipationEnAttenteKey(elt).toLowerCase() === key);
    if (idx === -1) throw new Error('Participation introuvable dans la file.');
    const toAdd = liste[idx];
    if (isDoublonIntraFile(toAdd, liste, buildParticipationEnAttenteKey)) {
      throw new Error('Doublon dans la file : supprimez les lignes en trop avant de confirmer.');
    }
    const existing = Array.isArray(jur.participations) ? [...jur.participations] : [];
    if (isParticipationDoublonAvecExistants(toAdd, existing)) {
      throw new Error('Cette participation est déjà présente dans la liste.');
    }
    existing.push({ ...toAdd });
    jur.participations = existing;
    jur.nombreParticipations = Math.max(jur.nombreParticipations || 0, existing.length);
    jur.participationsEnAttente = liste.filter((_, i) => i !== idx);
    jur.nombreParticipationsEnAttente = jur.participationsEnAttente.length;
  });
}

export function removeParticipationsEnAttenteByKeysHub(adminId, societeCode, exerciceId, keysLower) {
  const set = new Set((keysLower || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return { success: false, error: 'Aucune clé' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    const liste = Array.isArray(jur.participationsEnAttente) ? jur.participationsEnAttente : [];
    jur.participationsEnAttente = liste.filter((u) => !set.has(buildParticipationEnAttenteKey(u).toLowerCase()));
    jur.nombreParticipationsEnAttente = jur.participationsEnAttente.length;
  });
}

/** Clé stable pour une ligne utilisateur en attente (import Excel). */
export function buildUtilisateurEnAttenteKey(u) {
  if (!u) return '';
  const email = String(u.email || '').trim().toLowerCase();
  if (email) return `e:${email}`;
  return `n:${normS(u.prenom)}|${normS(u.nom)}`;
}

export function removeUtilisateursEnAttenteByKeysHub(adminId, societeCode, exerciceId, keysLower) {
  const set = new Set((keysLower || []).map((k) => String(k || '').trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return { success: false, error: 'Aucune clé' };
  return mutateExerciceJuridiqueHub(adminId, societeCode, exerciceId, (jur) => {
    migrateUtilisateursVersEnAttente(jur);
    const liste = Array.isArray(jur.utilisateursEnAttente) ? jur.utilisateursEnAttente : [];
    jur.utilisateursEnAttente = liste.filter((u) => !set.has(buildUtilisateurEnAttenteKey(u).toLowerCase()));
    jur.nombreUtilisateursEnAttente = jur.utilisateursEnAttente.length;
    jur.nombreUtilisateurs = jur.nombreUtilisateursEnAttente;
  });
}

/** Texte court pour cellule société en attente. */
export function societeEnAttenteLabel(s) {
  if (!s) return '—';
  const rs = String(s.raisonSociale || s.denomination || '').trim();
  const siret = normSiret14(s.siret);
  return [rs || '—', siret ? `SIRET ${siret}` : ''].filter(Boolean).join(' — ');
}
