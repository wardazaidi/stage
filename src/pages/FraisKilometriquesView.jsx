import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceFraisKmHub,
  persistExerciceJuridiqueFraisKmHub,
  readExerciceVehiculesHub,
  readExerciceJuridiqueHub,
  readExerciceEtablissementsHub,
  getFraisKmUserRules,
  mergeFraisKmUserRules,
  DEFAULT_FRAIS_KM_USER_RULES,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { buildIkMoisValidatedDocument } from '../lib/ikHubDocument.js';
import { buildEmetteurFromJuridique } from '../lib/gestionCommerciale/gestionCommercialeDoc.js';
import { syncIkDocumentsMoisMap } from '../lib/ged/gedAchatsFraisGedSync.js';

const BAREME_IK_VOITURE = {
  '3': { t1: 0.529, t2: { rate: 0.316, fixed: 1065 }, t3: 0.37 },
  '4': { t1: 0.606, t2: { rate: 0.34, fixed: 1330 }, t3: 0.407 },
  '5': { t1: 0.636, t2: { rate: 0.357, fixed: 1395 }, t3: 0.427 },
  '6': { t1: 0.665, t2: { rate: 0.374, fixed: 1457 }, t3: 0.447 },
  '7plus': { t1: 0.697, t2: { rate: 0.394, fixed: 1515 }, t3: 0.47 },
};
const TRANCHE_1_MAX_KM = 5000;
const TRANCHE_2_MAX_KM = 20000;
const BAREME_STORAGE_PREFIX = 'fraisKmBareme_';
const NB_JOURS_OUVRES_AN = 260;
const BAREME_CV_KEYS = ['3', '4', '5', '6', '7plus'];

const TABS = [
  { id: 'synthese', label: 'Trajets & indemnités' },
  { id: 'nouveau', label: 'Nouveau trajet' },
  { id: 'historique', label: 'Historique' },
  { id: 'decloture', label: 'Déclôture' },
  { id: 'vehicules', label: 'Mes véhicules' },
  { id: 'regles', label: 'Règles' },
];

/** Exercice dossier clôturé : pas d’écriture IK dans cette vue (trajets, validations, verrous, demandes). */
const TOAST_EXERCICE_CLOTURE_FRAIS_KM =
  'Cet exercice est clôturé : aucune saisie de trajet, validation de mois ni modification des verrous / demandes IK n’est possible ici. Rouvrez le dossier dans la vue Exercices (statut « en cours ») puis revenez sur cette page.';

/** Libellés courts (liste) + texte complet enregistré sur chaque demande de déclôture. */
const MOTIFS_DECLATURE_PREDEF = [
  {
    id: 'trajets_oublies',
    label: 'Trajets oubliés ou saisis après versement des IK',
    text: 'Trajets professionnels oubliés ou saisis après le versement des indemnités kilométriques ; déclôture nécessaire pour compléter la saisie.',
  },
  {
    id: 'erreur_mois',
    label: 'Mauvais mois verrouillé comme payé',
    text: 'Erreur : un mauvais mois civil a été marqué comme payé ; demande de déclôture pour corriger le verrouillage.',
  },
  {
    id: 'rectif_interne',
    label: 'Rectification après contrôle interne',
    text: 'Rectification demandée après contrôle interne des frais kilométriques pour ce mois.',
  },
  {
    id: 'donnees_incompletes',
    label: 'Données incomplètes au moment du verrouillage',
    text: 'Données de trajets incomplètes au moment du verrouillage du mois ; complément de saisie requis.',
  },
  {
    id: 'plafond_barème',
    label: 'Révision plafond km, barème ou indemnités',
    text: 'Révision nécessaire (plafond kilométrique, barème ou montant des indemnités) après verrouillage du mois.',
  },
  {
    id: 'distances_adresses',
    label: 'Correction distances ou adresses de trajets',
    text: 'Correction des distances kilométriques ou des adresses de trajets après versement des indemnités pour ce mois.',
  },
];

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function readKmRaisonSociale(s) {
  if (!s || typeof s !== 'object') return '';
  return formatDenominationSociale(s.raisonSociale ?? s.raison_sociale ?? '');
}

/** Prénom / nom / identifiant de connexion / id technique — session hub (`useAuth().user`). */
function fraisKmSessionIdentite(u) {
  if (!u?.id) {
    return { nomComplet: '—', prenom: '', nom: '', identifiant: '', id: '', type: '' };
  }
  const prenom = String(u.prenom || '').trim();
  const nom = String(u.nom || '').trim();
  const fromParts = [prenom, nom].filter(Boolean).join(' ');
  const nomComplet = fromParts || String(u.displayName || '').trim() || '—';
  const identifiant =
    String(u.identifiant || '').trim() ||
    String(u.username || '').trim() ||
    String(u.email || '').trim() ||
    '';
  return {
    nomComplet,
    prenom,
    nom,
    identifiant,
    id: String(u.id),
    type: String(u.type || ''),
  };
}

function getBaremeEffectif(yyyyMm) {
  try {
    const key = yyyyMm ? BAREME_STORAGE_PREFIX + yyyyMm : null;
    const raw = key && typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') return { ...BAREME_IK_VOITURE, ...p };
    }
  } catch (_) {}
  return BAREME_IK_VOITURE;
}

/** Indique si un JSON `fraisKmBareme_YYYY-MM` est présent dans le navigateur pour ce mois civil. */
function hasBaremeSurchargeLocalForYm(yyyyMm) {
  if (!yyyyMm || typeof localStorage === 'undefined') return false;
  try {
    return !!localStorage.getItem(BAREME_STORAGE_PREFIX + yyyyMm);
  } catch (_) {
    return false;
  }
}

function getLigneBareme(puissanceFiscaleCV, yyyyMm) {
  const b = getBaremeEffectif(yyyyMm);
  const cv = parseInt(puissanceFiscaleCV, 10) || 0;
  let key = '7plus';
  if (cv <= 3) key = '3';
  else if (cv === 4) key = '4';
  else if (cv === 5) key = '5';
  else if (cv === 6) key = '6';
  return b[key] || BAREME_IK_VOITURE['5'];
}

function calculerMontantAnnuelBarème(puissanceFiscaleCV, kmAnnuels, yyyyMm) {
  const ligne = getLigneBareme(puissanceFiscaleCV, yyyyMm);
  const d = Math.max(0, kmAnnuels);
  if (d <= TRANCHE_1_MAX_KM) return d * ligne.t1;
  if (d <= TRANCHE_2_MAX_KM) return d * ligne.t2.rate + ligne.t2.fixed;
  return d * ligne.t3;
}

function calculerRemboursementJour(kmDuJour, puissanceFiscaleCV, yyyyMm) {
  const km = Math.max(0, parseFloat(kmDuJour) || 0);
  if (km <= 0) return 0;
  const kmAnnuelsEquiv = km * NB_JOURS_OUVRES_AN;
  const montantAnnuel = calculerMontantAnnuelBarème(puissanceFiscaleCV || 5, kmAnnuelsEquiv, yyyyMm);
  return Math.round((montantAnnuel / NB_JOURS_OUVRES_AN) * 100) / 100;
}

/** Km pris en compte pour l’indemnité (aller simple vs aller-retour ×2). */
function distanceKmEffectifPourIndemnite(t) {
  const base = Math.max(0, parseFloat(t?.distanceKm) || 0);
  const mult = (t?.sensTrajet || 'aller_simple') === 'aller_retour' ? 2 : 1;
  return base * mult;
}

/** YYYY-MM-DD au fuseau local à partir d’une valeur d’exercice (ISO, timestamp, etc.). */
function ymdFromExerciceDateField(v) {
  if (v == null) return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(v).trim();
  if (!s) return '';
  const prefix = s.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return prefix;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Période [min, max] en YYYY-MM-DD pour filtrer les mois à valider (Trajets & indemnités).
 * Tolère dateDebut / dateFin en chaîne ISO complète, nombre (ms) ou objet Date sérialisé.
 */
function periodeExercice(meta) {
  if (!meta?.dateDebut || !meta?.dateFin) return null;
  const min = ymdFromExerciceDateField(meta.dateDebut);
  const max = ymdFromExerciceDateField(meta.dateFin);
  if (!min || !max) return null;
  return { min, max };
}

/** Affiche une date `YYYY-MM-DD` (ou préfixe ISO) en français, ex. « 13 mai 2026 ». */
function formatDateFrDepuisYmd(ymd) {
  const raw = String(ymd ?? '').trim().split('T')[0];
  const parts = raw.split('-');
  if (parts.length !== 3) return raw || '—';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return raw;
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return raw;
  return dt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Affiche un mois civil `YYYY-MM` en français, ex. « Mars 2025 ». */
function formatMoisFrDepuisYm(ym) {
  const raw = String(ym ?? '').trim();
  const parts = raw.split('-');
  if (parts.length < 2) return raw || '—';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(mo) || mo < 0 || mo > 11) return raw;
  const dt = new Date(y, mo, 1);
  const s = dt.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  if (!s) return raw;
  return s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1);
}

/** Double confirmation avant déverrouillage d’un mois (déclôture). */
async function doubleConfirmDecloture(libelleMois) {
  const label = String(libelleMois || '').trim() || 'ce mois';
  if (
    !(await hubConfirm({
      title: 'Déclôturer le mois',
      body: `Déclôturer (déverrouiller) le mois « ${label} » ? La saisie des indemnités kilométriques pourra reprendre.\n\nPremière confirmation.`,
      danger: true,
      confirmLabel: 'Continuer',
    }))
  ) {
    return false;
  }
  if (
    !(await hubConfirm({
      title: 'Confirmer la déclôture',
      body: `Deuxième confirmation : vous confirmez la déclôture du mois « ${label} » ?`,
      danger: true,
      confirmLabel: 'Déclôturer',
    }))
  ) {
    return false;
  }
  return true;
}

function clamperDate(dateStr, p) {
  if (!p || !dateStr) return dateStr;
  if (dateStr < p.min) return p.min;
  if (dateStr > p.max) return p.max;
  return dateStr;
}

/** Aujourd'hui au format YYYY-MM-DD (fuseau local du navigateur). */
function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Normalise une date saisie dans les règles utilisateur (YYYY-MM-DD ou ''). */
function normalizeRulesYmd(v) {
  const s = String(v ?? '').trim().split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return s;
}

function normSiret14Loose(v) {
  return String(v || '').replace(/\D/g, '').slice(0, 14);
}

function ligneSiegeDepuisCoreJuridique(core) {
  if (!core || typeof core !== 'object') return '';
  const adr = String(core.adresse || '').trim();
  const cp = String(core.codePostal || '').trim();
  const v = String(core.ville || '').trim();
  const rs = formatDenominationSociale(core.raisonSociale || '');
  const loc = [adr, [cp, v].filter(Boolean).join(' ')].filter(Boolean).join(', ').trim();
  if (!loc) return rs;
  return rs ? `${loc} · ${rs}` : loc;
}

function ligneAdresseEtablissement(e) {
  if (!e || typeof e !== 'object') return '';
  const den = formatDenominationSociale(e.denomination || '');
  const adr = String(e.adresse ?? '').trim();
  const cp = String(e.codePostal ?? '').trim();
  const v = String(e.ville ?? '').trim();
  const loc = [adr, [cp, v].filter(Boolean).join(' ')].filter(Boolean).join(', ').trim();
  const parts = [den, loc].filter(Boolean);
  return parts.join(', ').trim();
}

/** Adresses récentes (départ + arrivée) puis siège / établissements hub — même liste pour les deux champs. */
function collectFraisKmAdresseSuggestions(jurRes, etRes, trajetsParDate) {
  const seen = new Set();
  const out = [];
  const tryAdd = (s) => {
    if (out.length >= 120) return;
    const t = String(s || '').trim();
    if (t.length < 3) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };

  const dates = Object.keys(trajetsParDate || {}).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  for (let di = 0; di < dates.length; di += 1) {
    const entries = trajetsParDate[dates[di]] || [];
    for (let ei = 0; ei < entries.length; ei += 1) {
      const trajets = entries[ei]?.trajets || [];
      for (let ti = 0; ti < trajets.length; ti += 1) {
        const t = trajets[ti];
        tryAdd(t?.adresseDepart);
        tryAdd(t?.adresseArrivee);
        if (out.length >= 120) break;
      }
      if (out.length >= 120) break;
    }
    if (out.length >= 120) break;
  }

  const core = jurRes?.success ? jurRes.core : null;
  tryAdd(ligneSiegeDepuisCoreJuridique(core));

  const ref14 = normSiret14Loose(
    (etRes?.success && etRes.siretSocietePrincipal) || core?.siret || ''
  );
  const etabs = etRes?.success && Array.isArray(etRes.etablissements) ? etRes.etablissements : [];
  for (let i = 0; i < etabs.length; i += 1) {
    const e = etabs[i];
    const es = normSiret14Loose(e?.siret || e?.numeroSIRET);
    if (ref14.length === 14 && es === ref14) continue;
    tryAdd(ligneAdresseEtablissement(e));
    if (out.length >= 120) break;
  }
  return out;
}

function buildKmUsers(vItems) {
  const users = [];
  const dirs = vItems.filter((x) => x.isDirigeant);
  if (dirs.length) {
    let dateDebutRemboursementFraisKm = '';
    for (const d of dirs) {
      const raw = String(d.vehicle?.dateDebutRemboursementFraisKm || '').trim().split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        if (!dateDebutRemboursementFraisKm || raw < dateDebutRemboursementFraisKm) {
          dateDebutRemboursementFraisKm = raw;
        }
      }
    }
    const v0 = dirs[0].vehicle || {};
    users.push({
      refType: 'dirigeant',
      refIndex: 0,
      label: 'Dirigeant',
      puissanceFiscaleCV: v0.puissanceFiscaleCV || 5,
      dateDebutRemboursementFraisKm,
    });
  }
  const as = vItems.filter((x) => !x.isDirigeant);
  as.forEach((x, i) => {
    const nom = [x.prenom, x.nom].filter(Boolean).join(' ').trim() || `Associé ${i + 1}`;
    const v = x.vehicle || {};
    users.push({
      refType: 'associe',
      refIndex: i,
      label: nom,
      puissanceFiscaleCV: v.puissanceFiscaleCV || 5,
      dateDebutRemboursementFraisKm: String(v.dateDebutRemboursementFraisKm || '').trim().split('T')[0] || '',
    });
  });
  return users;
}

/** Si `debYmd` est une date `YYYY-MM-DD` valide, aucun trajet (pro ou perso) n’est pris en compte avant cette date (aligné carte grise). */
function trajetApresDebutRemboursementIk(dateStrTrajet, debYmdConducteur) {
  const d = String(debYmdConducteur || '').trim().split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
  return dateStrTrajet >= d;
}

function flattenRows(parDate, users, periode, filterMonth, filterYear) {
  const rows = [];
  const dates = Object.keys(parDate || {}).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  dates.forEach((dateStr) => {
    if (periode && (dateStr < periode.min || dateStr > periode.max)) return;
    const ds = dateStr.split('-');
    const y = parseInt(ds[0], 10);
    const m = parseInt(ds[1], 10);
    if (filterYear != null && filterYear !== '' && y !== filterYear) return;
    if (filterMonth != null && filterMonth !== '' && m !== filterMonth) return;

    (parDate[dateStr] || []).forEach((entry) => {
      const u = users.find(
        (z) => z.refType === entry.refType && String(z.refIndex) === String(entry.refIndex)
      );
      const cv = u?.puissanceFiscaleCV || 5;
      const yyyyMm = dateStr.slice(0, 7);
      (entry.trajets || []).forEach((t, ti) => {
        const typ = (t.type || 'pro').toLowerCase();
        const dEff = typ === 'pro' ? distanceKmEffectifPourIndemnite(t) : Math.max(0, parseFloat(t.distanceKm) || 0);
        const dansFenetreIk = trajetApresDebutRemboursementIk(dateStr, u?.dateDebutRemboursementFraisKm);
        const proIk = typ === 'pro' && dansFenetreIk;
        const remb =
          typ === 'pro' ? (proIk ? calculerRemboursementJour(dEff, cv, yyyyMm) : null) : null;
        const finRaw = (t.dateFin && String(t.dateFin).trim().split('T')[0]) || '';
        rows.push({
          rowKey: `${dateStr}|${entry.refType}|${entry.refIndex}|${ti}`,
          dateStr,
          refType: entry.refType,
          refIndex: entry.refIndex,
          ti,
          userLabel: u?.label || '—',
          distanceKm: t.distanceKm,
          distanceKmEffectif: dEff,
          sensTrajet: t.sensTrajet || 'aller_simple',
          dateFin: finRaw && finRaw !== dateStr ? finRaw : '',
          commentaires: String(t.commentaires || '').trim(),
          type: t.type || 'pro',
          adresseDepart: t.adresseDepart || '',
          adresseArrivee: t.adresseArrivee || '',
          heure: t.heure || '',
          remboursement: remb,
          remboursementHorsDelaiIk: typ === 'pro' && !proIk,
          derogationWeekEnd: !!t.derogationWeekEnd,
          isWeekendDay: isWeekendDateStr(dateStr),
        });
      });
    });
  });
  return rows;
}

function removeTrajetAt(parDate, rowKey) {
  const parts = String(rowKey).split('|');
  if (parts.length < 4) return parDate;
  const dateStr = parts[0];
  const refType = parts[1];
  const refIndex = parts[2];
  const ti = parseInt(parts[3], 10);
  const next = JSON.parse(JSON.stringify(parDate || {}));
  const entries = next[dateStr];
  if (!Array.isArray(entries)) return next;
  const ei = entries.findIndex(
    (e) => e.refType === refType && String(e.refIndex) === String(refIndex)
  );
  if (ei < 0) return next;
  const trajets = [...(entries[ei].trajets || [])];
  if (ti < 0 || ti >= trajets.length) return next;
  trajets.splice(ti, 1);
  entries[ei].trajets = trajets;
  if (trajets.length === 0) {
    const filtered = entries.filter((_, j) => j !== ei);
    if (filtered.length === 0) delete next[dateStr];
    else next[dateStr] = filtered;
  }
  return next;
}

function appendTrajet(parDate, dateStr, refType, refIndex, trajet) {
  const next = JSON.parse(JSON.stringify(parDate || {}));
  if (!next[dateStr]) next[dateStr] = [];
  const entries = next[dateStr];
  let idx = entries.findIndex(
    (e) => e.refType === refType && String(e.refIndex) === String(refIndex)
  );
  if (idx < 0) {
    entries.push({ refType, refIndex, trajets: [trajet] });
  } else {
    const list = [...(entries[idx].trajets || []), trajet];
    entries[idx] = { ...entries[idx], trajets: list };
  }
  return next;
}

/** Dernier trajet saisi (toutes dates), pour duplication. */
function pickLastTrajetRow(parDate, users, periode) {
  const rows = flattenRows(parDate, users, periode, '', '');
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => {
    if (a.dateStr !== b.dateStr) return a.dateStr < b.dateStr ? 1 : -1;
    return (b.ti ?? 0) - (a.ti ?? 0);
  });
  return sorted[0];
}

/** Agrège trajets d’un jour (tous conducteurs). */
function aggregateDay(parDate, dateStr, users) {
  const entries = parDate?.[dateStr] || [];
  let kmPro = 0;
  let nPro = 0;
  let kmPerso = 0;
  let nPerso = 0;
  let eurosPro = 0;
  /** Pro week-end avec case « Autorisation exceptionnelle week-end » (dérogation). */
  let kmProWeekendDerog = 0;
  let nProWeekendDerog = 0;
  let eurosProWeekendDerog = 0;
  const yyyyMm = dateStr.slice(0, 7);
  const weDay = isWeekendDateStr(dateStr);
  entries.forEach((entry) => {
    const u = users.find(
      (z) => z.refType === entry.refType && String(z.refIndex) === String(entry.refIndex)
    );
    const cv = u?.puissanceFiscaleCV || 5;
      (entry.trajets || []).forEach((t) => {
        const typ = (t.type || 'pro').toLowerCase();
        const dPerso = parseFloat(t.distanceKm) || 0;
        const dPro = distanceKmEffectifPourIndemnite(t);
        const proCompteIk =
          typ === 'pro' && trajetApresDebutRemboursementIk(dateStr, u?.dateDebutRemboursementFraisKm);
        if (typ === 'pro') {
          if (proCompteIk) {
            nPro++;
            kmPro += dPro;
            const eur = calculerRemboursementJour(dPro, cv, yyyyMm);
            eurosPro += eur;
            if (weDay && t.derogationWeekEnd) {
              nProWeekendDerog++;
              kmProWeekendDerog += dPro;
              eurosProWeekendDerog += eur;
            }
          }
        } else {
          if (!trajetApresDebutRemboursementIk(dateStr, u?.dateDebutRemboursementFraisKm)) return;
          nPerso++;
          kmPerso += dPerso;
        }
      });
  });
  return {
    kmPro,
    nPro,
    kmPerso,
    nPerso,
    eurosPro: Math.round(eurosPro * 100) / 100,
    kmProWeekendDerog,
    nProWeekendDerog,
    eurosProWeekendDerog: Math.round(eurosProWeekendDerog * 100) / 100,
    hasWeekendDerogPro: nProWeekendDerog > 0,
  };
}

/** Totaux trajets **professionnels** pour un conducteur sur un mois calendrier (YYYY-MM). */
function monthTotalsConducteurPro(parDate, users, periode, yyyyMm, refType, refIndex) {
  let kmPro = 0;
  let eurosPro = 0;
  Object.keys(parDate || {}).forEach((dateStr) => {
    if (dateStr.slice(0, 7) !== yyyyMm) return;
    if (periode && (dateStr < periode.min || dateStr > periode.max)) return;
    const entries = parDate[dateStr] || [];
    entries.forEach((entry) => {
      if (entry.refType !== refType || String(entry.refIndex) !== String(refIndex)) return;
      const u = users.find(
        (z) => z.refType === entry.refType && String(z.refIndex) === String(entry.refIndex)
      );
      const cv = u?.puissanceFiscaleCV || 5;
      (entry.trajets || []).forEach((t) => {
        if ((t.type || 'pro').toLowerCase() !== 'pro') return;
        if (!trajetApresDebutRemboursementIk(dateStr, u?.dateDebutRemboursementFraisKm)) return;
        const d = distanceKmEffectifPourIndemnite(t);
        kmPro += d;
        eurosPro += calculerRemboursementJour(d, cv, yyyyMm);
      });
    });
  });
  return { kmPro, eurosPro: Math.round(eurosPro * 100) / 100 };
}

/** Lignes « facture » pour le document IK d’un mois (agrégat par conducteur). */
function buildIkLignesFacturePourMois(trajetsParDate, vehUsers, periode, ym) {
  const lignes = [];
  (vehUsers || []).forEach((u) => {
    const { kmPro, eurosPro } = monthTotalsConducteurPro(trajetsParDate, vehUsers, periode, ym, u.refType, u.refIndex);
    if ((kmPro || 0) <= 0 && (eurosPro || 0) <= 0) return;
    const km = Math.round(kmPro * 100) / 100;
    const eur = Math.round((eurosPro || 0) * 100) / 100;
    const pu = km > 0 ? Math.round((eur / km) * 10000) / 10000 : 0;
    lignes.push({
      id: `ik_${u.refType}_${u.refIndex}_${ym}`,
      designation: `Indemnités kilométriques (pro) — ${u.label || 'Conducteur'} — ${ym}`,
      quantite: km,
      prixUnitaireHT: pu,
      tauxTVA: 0,
      montantHT: eur,
      montantTVA: 0,
      montantTTC: eur,
    });
  });
  if (!lignes.length) {
    lignes.push({
      id: `ik_vide_${ym}`,
      designation: `Indemnités kilométriques — ${ym} — aucun km professionnel indemnisable à la validation`,
      quantite: 0,
      prixUnitaireHT: 0,
      tauxTVA: 0,
      montantHT: 0,
      montantTVA: 0,
      montantTTC: 0,
    });
  }
  return lignes;
}

function escapeHtmlIk(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Aperçu / impression — même principe que la facture (Gestion commerciale). */
function openIkMonthDocumentPreview({ titre, emetteur, doc }) {
  const lignesHtml =
    doc.lignes && doc.lignes.length
      ? doc.lignes
          .map((l) => {
            const qty = Number(l.quantite) || 0;
            const pu = Number(l.prixUnitaireHT ?? l.prixUnitaire ?? 0) || 0;
            const taux = l.tauxTVA ?? 0;
            const ht = Number(l.montantHT ?? 0);
            const tva = Number(l.montantTVA ?? 0);
            const ttc = Number(l.montantTTC ?? 0);
            return `<tr><td>${escapeHtmlIk(l.designation || '')}</td><td>${qty.toLocaleString('fr-FR')}</td><td>${pu.toFixed(4)} € / km</td><td>${taux}%</td><td>${ht.toFixed(2)} €</td><td>${tva.toFixed(2)} €</td><td>${ttc.toFixed(2)} €</td></tr>`;
          })
          .join('')
      : '<tr><td colspan="7">—</td></tr>';
  const mt = (doc.montantTTC || 0).toFixed(2);
  const mHT = (doc.montantHT || 0).toFixed(2);
  const mTVA = (doc.montantTVA || 0).toFixed(2);
  const mois = escapeHtmlIk(doc.objetMois || '');
  const blocEmetteur = `<p><strong>Émetteur</strong> : ${escapeHtmlIk(formatDenominationSociale(emetteur.denomination || ''))}${emetteur.siret ? ` — SIRET ${escapeHtmlIk(emetteur.siret)}` : ''}</p>`;
  const w = window.open('', 'ikDocApercuReact', 'width=900,height=700,scrollbars=yes');
  if (!w) {
    toast.error('Autorisez les fenêtres pop-up pour l’aperçu.');
    return;
  }
  w.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtmlIk(titre)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}table{width:100%;border-collapse:collapse}th,td{border:1px solid #e2e8f0;padding:8px;text-align:left}.mt{font-weight:700;font-size:1.1em}</style></head><body><h1>${escapeHtmlIk(titre)}</h1>${blocEmetteur}<p><strong>Mois civil</strong> : ${mois}</p><p><strong>N° document</strong> : ${escapeHtmlIk(doc.numero || '')} · <strong>Statut</strong> : ${escapeHtmlIk(doc.statut || '')}</p><table><thead><tr><th>Désignation</th><th>Km pro</th><th>P.U. HT</th><th>TVA</th><th>HT</th><th>TVA €</th><th>TTC</th></tr></thead><tbody>${lignesHtml}</tbody></table><p>Montant HT : ${mHT} € | Montant TVA : ${mTVA} € | <span class="mt">Total TTC : ${mt} €</span></p><p><button onclick="window.print()">Imprimer</button></p></body></html>`
  );
  w.document.close();
}

function finitePositiveCap(value) {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function monthKey(y, m) {
  return `${y}-${String(m).padStart(2, '0')}`;
}

/** Dossier exercice clôturé côté hub (`statut` aligné dataManager / vue Exercices). */
function hubExerciceEstCloture(ex) {
  const s = String(ex?.statut ?? '').trim().toLowerCase();
  return s === 'cloture';
}

/** Mois civil courant YYYY-MM (fuseau local). */
function currentYmLocal() {
  const d = new Date();
  return monthKey(d.getFullYear(), d.getMonth() + 1);
}

/** Dernier jour du mois civil `ym` (YYYY-MM) en YYYY-MM-DD. */
function lastDayOfMonthYmString(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return '';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || mo < 1 || mo > 12) return '';
  const last = new Date(y, mo, 0);
  return `${y}-${String(mo).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
}

/** Le mois civil `ym` intersecte-t-il la période d’exercice [min, max] ? */
function monthCivilOverlapsPeriode(ym, periode) {
  if (!periode?.min || !periode?.max) return true;
  const start = `${ym}-01`;
  const end = lastDayOfMonthYmString(ym);
  if (!end) return true;
  return start <= periode.max && end >= periode.min;
}

/** Début / fin d’exercice en YYYY-MM (depuis dates YYYY-MM-DD). */
function periodeYmBounds(periode) {
  if (!periode?.min || !periode?.max) return { minYm: '', maxYm: '' };
  const minYm = String(periode.min).trim().split('T')[0].slice(0, 7);
  const maxYm = String(periode.max).trim().split('T')[0].slice(0, 7);
  return { minYm, maxYm };
}

function ymCompare(a, b) {
  if (!a || !b) return 0;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clampYmToPeriode(ym, periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm) return ym || '';
  const y = ym || currentYmLocal().slice(0, 7);
  if (ymCompare(y, minYm) < 0) return minYm;
  if (ymCompare(y, maxYm) > 0) return maxYm;
  return y;
}

/** Tous les mois civils YYYY-MM couverts par la période d’exercice (inclus). */
function enumerateMonthsYm(periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm || ymCompare(minYm, maxYm) > 0) return [];
  const out = [];
  let y = parseInt(minYm.slice(0, 4), 10);
  let m = parseInt(minYm.slice(5, 7), 10);
  const ey = parseInt(maxYm.slice(0, 4), 10);
  const em = parseInt(maxYm.slice(5, 7), 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(ey) || !Number.isFinite(em)) return [];
  for (;;) {
    out.push(monthKey(y, m));
    if (y === ey && m === em) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * Mois civils de `year` éligibles à une validation groupée : pas après le mois civil en cours,
 * pas encore dans `moisValides`, pas verrouillés, chevauchement avec `periode` si définie,
 * et pas entièrement avant la date de début remboursement IK (plus tardive parmi les conducteurs) si renseignée.
 */
function listeMoisAnterieursAValiderPourAnnee(year, moisValides, moisVerrouilles, periode, maxDebRemboursementIkYmd) {
  const curYm = currentYmLocal();
  const out = [];
  for (let m = 1; m <= 12; m += 1) {
    const ym = monthKey(year, m);
    if (ym > curYm) continue;
    if (moisValides.includes(ym)) continue;
    if (moisVerrouilles.includes(ym)) continue;
    if (!monthCivilOverlapsPeriode(ym, periode)) continue;
    if (!moisCivilEligibleLotApresDebRemboursementIk(ym, maxDebRemboursementIkYmd)) continue;
    out.push(ym);
  }
  return out;
}

/** Plus tardive des dates « début remboursement IK » conducteurs (YYYY-MM-DD) — chaîne vide si aucune renseignée. */
function maxDateDebutRemboursementIkConducteurs(vehUsers) {
  let maxD = '';
  (vehUsers || []).forEach((u) => {
    const d = String(u?.dateDebutRemboursementFraisKm || '').trim().split('T')[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (!maxD || d > maxD) maxD = d;
  });
  return maxD;
}

/** Mois civil `ym` : au moins un jour du mois est ≥ `maxDebYmd` (dernier jour du mois ≥ maxDeb). Si `maxDebYmd` vide, pas de filtre. */
function moisCivilEligibleLotApresDebRemboursementIk(ym, maxDebYmd) {
  if (!maxDebYmd) return true;
  const last = lastDayOfMonthYmString(ym);
  if (!last) return true;
  return last >= maxDebYmd;
}

function padYmd(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Samedi ou dimanche (date locale YYYY-MM-DD). */
function isWeekendDateStr(dateStr) {
  const raw = String(dateStr || '').trim().split('T')[0];
  const parts = raw.split('-');
  if (parts.length !== 3) return false;
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return false;
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return false;
  const day = dt.getDay();
  return day === 0 || day === 6;
}

/** Lundi à vendredi (date JS locale). */
function isJourOuvreJsDate(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
  const day = d.getDay();
  return day >= 1 && day <= 5;
}

/** Jours du mois + décalage lundi = 0 */
function monthGrid(y, m) {
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const numDays = last.getDate();
  const monday0 = (first.getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < monday0; i++) cells.push(null);
  for (let d = 1; d <= numDays; d++) cells.push(padYmd(y, m, d));
  return { cells, numDays };
}

function newDeclotureId() {
  return `decl_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0d9488', '#0f766e'),
  btnPrimary: btnPrimaryGradient('#0d9488', '#0f766e'),
  tabs: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 18,
  },
  tab: (active) => ({
    padding: '10px 16px',
    borderRadius: 12,
    border: active ? '2px solid #0d9488' : '1px solid var(--nv-border-strong)',
    background: active ? 'rgba(13, 148, 136, 0.1)' : 'var(--nv-card-bg, #fff)',
    color: active ? 'var(--nv-ink, #0f172a)' : 'var(--nv-muted)',
    fontWeight: 700,
    fontSize: 12,
    cursor: 'pointer',
  }),
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 12,
    border: '1px solid var(--nv-border)',
    marginTop: 16,
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(13, 148, 136, 0.08)',
    borderBottom: '1px solid var(--nv-border)',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'middle',
  },
  inp: {
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid var(--nv-border-strong)',
    fontSize: 13,
  },
  calCell: (hasData, isOut) => ({
    minHeight: 72,
    padding: 8,
    borderRadius: 10,
    border: '1px solid var(--nv-border)',
    background: isOut ? 'rgba(148,163,184,.12)' : hasData ? 'rgba(13,148,136,.08)' : 'var(--nv-card-bg,#fff)',
    fontSize: 11,
    boxSizing: 'border-box',
  }),
};

export default function FraisKilometriquesView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  /** Invalide le snapshot exercices (activeId) quand le hub change — aligné bandeau 📊 / stockage. */
  const [hubExSnapRev, setHubExSnapRev] = useState(0);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, hubExSnapRev]);

  const activeId = hubSnap.activeId;
  const activeEx = useMemo(
    () => hubSnap.exercices?.find((e) => String(e.id) === String(activeId)),
    [hubSnap.exercices, activeId]
  );

  const exerciceActifCloture = useMemo(() => hubExerciceEstCloture(activeEx), [activeEx]);

  const exerciceMeta = useMemo(
    () =>
      activeEx
        ? {
            dateDebut: activeEx.dateDebut,
            dateFin: activeEx.dateFin,
            codeExercice: activeEx.codeExercice,
            id: activeEx.id,
          }
        : null,
    [activeEx?.id, activeEx?.dateDebut, activeEx?.dateFin, activeEx?.codeExercice]
  );

  const periode = useMemo(() => periodeExercice(exerciceMeta), [exerciceMeta]);

  const [tab, setTab] = useState('synthese');
  const [trajetsParDate, setTrajetsParDate] = useState({});
  const [moisVerrouilles, setMoisVerrouilles] = useState([]);
  const [moisValides, setMoisValides] = useState([]);
  const [declotureRequests, setDeclotureRequests] = useState([]);
  const [documentsMois, setDocumentsMois] = useState({});
  const [vehUsers, setVehUsers] = useState([]);
  const [vehItems, setVehItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /** Suggestions communes départ / arrivée (trajets + hub). */
  const [adresseSuggestions, setAdresseSuggestions] = useState([]);

  /** Mois civil affiché (YYYY-MM), borné à l’exercice actif — synchronisé avec le bouton 📊 du bandeau. */
  const [gridYm, setGridYm] = useState(() => currentYmLocal().slice(0, 7));
  /** Historique : null = tous les mois de l’année */
  const [histAllMonths, setHistAllMonths] = useState(false);

  const moisGrilleOptions = useMemo(() => {
    const list = enumerateMonthsYm(periode);
    if (list.length > 0) return list;
    return [currentYmLocal().slice(0, 7)];
  }, [periode]);

  useEffect(() => {
    const list = enumerateMonthsYm(periode);
    const now = currentYmLocal().slice(0, 7);
    if (list.length === 0) {
      setGridYm(now);
      return;
    }
    setGridYm((prev) => {
      const clamped = clampYmToPeriode(prev, periode);
      if (list.includes(clamped)) return clamped;
      if (list.includes(now)) return now;
      return list[0];
    });
  }, [activeId, periode?.min, periode?.max]);

  const filterYear = parseInt(gridYm.slice(0, 4), 10) || new Date().getFullYear();
  const filterMonth = parseInt(gridYm.slice(5, 7), 10) || 1;

  const [form, setForm] = useState({
    dateTrajet: todayYmdLocal(),
    refKey: '',
    distanceKm: '',
    type: 'pro',
    adresseDepart: '',
    adresseArrivee: '',
    heure: '',
    sensTrajet: 'aller_simple',
    commentaires: '',
    weekendDerogation: false,
  });

  const [userKmRules, setUserKmRules] = useState(() => ({ ...DEFAULT_FRAIS_KM_USER_RULES }));
  const [rulesDraft, setRulesDraft] = useState(() => ({ ...DEFAULT_FRAIS_KM_USER_RULES }));
  const [nouveauMoisVerrou, setNouveauMoisVerrou] = useState('');
  const [declForm, setDeclForm] = useState({ motif: '' });
  /** `''` | id prédéfini | `autre` pour saisie libre dans `declForm.motif`. */
  const [declMotifPreset, setDeclMotifPreset] = useState('');
  /** Mois `YYYY-MM` clôturés cochés pour une ou plusieurs demandes de déclôture. */
  const [declMoisSelectionnes, setDeclMoisSelectionnes] = useState([]);
  /** Confirmation textuelle avant validation du mois (onglet synthèse) — saisie double de OUI. */
  const [validerMoisOui1, setValiderMoisOui1] = useState('');
  const [validerMoisOui2, setValiderMoisOui2] = useState('');
  const [bulkValiderOui1, setBulkValiderOui1] = useState('');
  const [bulkValiderOui2, setBulkValiderOui2] = useState('');
  /** Mois YYYY-MM cochés parmi `moisAnterieursEligiblesAnnee` pour validation groupée. */
  const [bulkValiderCoche, setBulkValiderCoche] = useState({});

  const isAdminSession = user?.type === 'administrateur';

  const kmUserIdentity = useMemo(() => fraisKmSessionIdentite(user), [user]);

  /** Document « facture » IK pour un mois civil (snapshot au moment de la validation ou régénération). */
  const buildIkDocPourMoisYm = useCallback(
    (ym) => {
      const lignes = buildIkLignesFacturePourMois(trajetsParDate, vehUsers, periode, ym);
      return buildIkMoisValidatedDocument({
        ym,
        codeExercice: exerciceMeta?.codeExercice,
        raisonSociale: readKmRaisonSociale(currentSociete),
        valideeParUserId: String(user?.id ?? ''),
        valideeParNom: kmUserIdentity.nomComplet === '—' ? '' : kmUserIdentity.nomComplet,
        lignes,
      });
    },
    [
      trajetsParDate,
      vehUsers,
      periode,
      exerciceMeta?.codeExercice,
      currentSociete,
      user?.id,
      kmUserIdentity.nomComplet,
    ]
  );

  const moisCloturesSorted = useMemo(() => [...(moisVerrouilles || [])].sort(), [moisVerrouilles]);

  useEffect(() => {
    const r = getFraisKmUserRules(user?.id);
    setUserKmRules(r);
    setRulesDraft(r);
  }, [user?.id]);

  useEffect(() => {
    const ver = moisVerrouilles || [];
    setDeclMoisSelectionnes((prev) => prev.filter((m) => ver.includes(m)));
  }, [moisVerrouilles]);

  useEffect(() => {
    if (!user?.id || !activeId || !userKmRules.rappelTrajetsQuotidien) return;
    const d = new Date();
    if (d.getDay() === 0 || d.getDay() === 6) return;
    const k = `fraisKm_rappelQuot_${user.id}_${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, '1');
    } catch (_) {
      return;
    }
    toast.info('Rappel : avez-vous saisi vos trajets professionnels du jour ?', 6500);
  }, [user?.id, activeId, userKmRules.rappelTrajetsQuotidien]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setTrajetsParDate({});
      setAdresseSuggestions([]);
      setMoisVerrouilles([]);
      setMoisValides([]);
      setDeclotureRequests([]);
      setDocumentsMois({});
      setVehUsers([]);
      setVehItems([]);
      setLoading(false);
      return;
    }
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const exId = snap.activeId;
    if (!exId) {
      setTrajetsParDate({});
      setAdresseSuggestions([]);
      setMoisVerrouilles([]);
      setMoisValides([]);
      setDeclotureRequests([]);
      setDocumentsMois({});
      setVehUsers([]);
      setVehItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const fr = readExerciceFraisKmHub(user.id, socCode, exId);
    const vh = readExerciceVehiculesHub(user.id, socCode, exId);
    if (!fr.success) {
      toast.error(fr.error || 'Lecture trajets impossible');
      setAdresseSuggestions([]);
      setLoading(false);
      return;
    }
    if (!vh.success) {
      toast.error(vh.error || 'Lecture véhicules impossible');
      setAdresseSuggestions([]);
      setLoading(false);
      return;
    }
    const nextTrajets = fr.trajetsParDate || {};
    const jur = readExerciceJuridiqueHub(user.id, socCode, exId);
    const et = readExerciceEtablissementsHub(user.id, socCode, exId);
    setAdresseSuggestions(collectFraisKmAdresseSuggestions(jur, et, nextTrajets));
    setTrajetsParDate(nextTrajets);
    setMoisVerrouilles(fr.fraisKmMoisVerrouilles || []);
    setMoisValides(fr.fraisKmMoisValides || []);
    setDeclotureRequests(Array.isArray(fr.fraisKmDeclotureRequests) ? fr.fraisKmDeclotureRequests : []);
    setDocumentsMois(
      fr.fraisKmDocumentsMois && typeof fr.fraisKmDocumentsMois === 'object' ? fr.fraisKmDocumentsMois : {}
    );
    setVehUsers(buildKmUsers(vh.items || []));
    setVehItems(Array.isArray(vh.items) ? vh.items : []);
    setLoading(false);
  }, [user?.id, socCode]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const sync = () => {
      setHubExSnapRev((n) => n + 1);
      if (!user?.id) return;
      setUserKmRules(getFraisKmUserRules(user.id));
      if (socCode) reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, sync);
      window.removeEventListener('storage', sync);
    };
  }, [user?.id, socCode, reload]);

  useEffect(() => {
    if (vehUsers.length && !form.refKey) {
      const u = vehUsers[0];
      setForm((f) => ({ ...f, refKey: `${u.refType}:${u.refIndex}` }));
    }
  }, [vehUsers, form.refKey]);

  const mk = monthKey(filterYear, filterMonth);
  const baremeEffectifPourMoisSynthese = useMemo(() => getBaremeEffectif(mk), [mk]);
  const baremeMoisSurchargeNavigateur = useMemo(() => hasBaremeSurchargeLocalForYm(mk), [mk]);

  useEffect(() => {
    setValiderMoisOui1('');
    setValiderMoisOui2('');
  }, [mk]);

  const maxDebRemboursementLotIk = useMemo(
    () => maxDateDebutRemboursementIkConducteurs(vehUsers),
    [vehUsers]
  );

  const moisAnterieursEligiblesAnnee = useMemo(
    () =>
      listeMoisAnterieursAValiderPourAnnee(
        filterYear,
        moisValides,
        moisVerrouilles,
        periode,
        maxDebRemboursementLotIk
      ),
    [filterYear, moisValides, moisVerrouilles, periode, maxDebRemboursementLotIk]
  );
  const eligiblesBulkKey = moisAnterieursEligiblesAnnee.join(',');
  useEffect(() => {
    setBulkValiderCoche((prev) => {
      const next = {};
      moisAnterieursEligiblesAnnee.forEach((ym) => {
        if (Object.prototype.hasOwnProperty.call(prev, ym)) {
          next[ym] = prev[ym];
        } else {
          next[ym] = true;
        }
      });
      return next;
    });
    setBulkValiderOui1('');
    setBulkValiderOui2('');
  }, [eligiblesBulkKey]);

  const ymCourantCalendrier = currentYmLocal();
  const syntheseRappelTrajetsJourAgg = useMemo(() => {
    const ds = todayYmdLocal();
    return { dateStr: ds, agg: aggregateDay(trajetsParDate, ds, vehUsers) };
  }, [trajetsParDate, vehUsers]);
  const formYm = useMemo(() => (form.dateTrajet || '').trim().slice(0, 7), [form.dateTrajet]);
  const formDateRaw = useMemo(() => (form.dateTrajet || '').trim().split('T')[0], [form.dateTrajet]);
  const formDateIsWeekend = formDateRaw.length === 10 && isWeekendDateStr(formDateRaw);
  const weekendNeedsCheckbox = !userKmRules.remboursementWeekendPossible;

  const moisConducteurProTotals = useMemo(() => {
    if (!form.refKey?.includes(':') || formYm.length !== 7) return null;
    const [rt, riStr] = form.refKey.split(':');
    const ri = parseInt(riStr, 10);
    if (!rt || Number.isNaN(ri)) return null;
    return monthTotalsConducteurPro(trajetsParDate, vehUsers, periode, formYm, rt, ri);
  }, [form.refKey, formYm, trajetsParDate, vehUsers, periode]);

  const conducteurNouveauTrajet = useMemo(() => {
    if (!form.refKey?.includes(':')) return null;
    const [rt, riStr] = form.refKey.split(':');
    const ri = parseInt(riStr, 10);
    if (!rt || Number.isNaN(ri)) return null;
    return vehUsers.find((z) => z.refType === rt && String(z.refIndex) === String(ri)) || null;
  }, [form.refKey, vehUsers]);

  /** Borne inférieure HTML `min` pour la date du trajet (début remboursement IK du conducteur). */
  const dateTrajetMinRembIkConducteur = useMemo(() => {
    const raw = String(conducteurNouveauTrajet?.dateDebutRemboursementFraisKm || '').trim().split('T')[0];
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  }, [conducteurNouveauTrajet]);

  /** Conducteurs avec date de début IK renseignée — encart synthèse « Trajets & indemnités ». */
  const syntheseDebutRemboursementIkParConducteur = useMemo(() => {
    return vehUsers
      .map((u) => {
        const raw = String(u.dateDebutRemboursementFraisKm || '').trim().split('T')[0];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
        return { label: u.label, dateFr: formatDateFrDepuisYmd(raw), raw };
      })
      .filter(Boolean);
  }, [vehUsers]);

  const lastTrajetRow = useMemo(
    () => pickLastTrajetRow(trajetsParDate, vehUsers, periode),
    [trajetsParDate, vehUsers, periode]
  );

  const duplicateLastTrajetIntoForm = useCallback(() => {
    const dup = pickLastTrajetRow(trajetsParDate, vehUsers, periode);
    if (!dup) {
      toast.error('Aucun trajet à dupliquer.');
      return;
    }
    setForm((f) => ({
      ...f,
      dateTrajet: dup.dateStr,
      refKey: `${dup.refType}:${dup.refIndex}`,
      distanceKm: String(dup.distanceKm ?? ''),
      type: dup.type || 'pro',
      adresseDepart: dup.adresseDepart || '',
      adresseArrivee: dup.adresseArrivee || '',
      heure: dup.heure || '',
      sensTrajet: dup.sensTrajet || 'aller_simple',
      commentaires: dup.commentaires || '',
      weekendDerogation: false,
    }));
    setTab('nouveau');
    toast.success('Dernier trajet copié dans le formulaire — ajustez la date si besoin puis enregistrez.');
  }, [trajetsParDate, vehUsers, periode]);

  const saveUserKmRules = useCallback(() => {
    if (!isAdminSession || !user?.id) return;
    const pDeclDebut = normalizeRulesYmd(rulesDraft.fraisKmDeclarationPeriodeDebut);
    const pDeclFin = normalizeRulesYmd(rulesDraft.fraisKmDeclarationPeriodeFin);
    if (pDeclDebut && pDeclFin && pDeclFin < pDeclDebut) {
      toast.error(
        'Période autorisée pour les trajets : la date de fin doit être postérieure ou égale à la date de début.'
      );
      return;
    }
    const cleaned = {
      ...rulesDraft,
      plafondKmMois: finitePositiveCap(rulesDraft.plafondKmMois),
      plafondIndemnitesMois: finitePositiveCap(rulesDraft.plafondIndemnitesMois),
      calendrierWeekendMode:
        rulesDraft.calendrierWeekendMode === 'weekend_ouvert' ? 'weekend_ouvert' : 'weekend_ferme',
      fraisKmDeclarationPeriodeDebut: pDeclDebut,
      fraisKmDeclarationPeriodeFin: pDeclFin,
    };
    setSaving(true);
    const r = mergeFraisKmUserRules(user.id, cleaned);
    setSaving(false);
    if (!r.success) {
      toast.error(r.error || 'Enregistrement des règles impossible');
      return;
    }
    const merged = getFraisKmUserRules(user.id);
    setUserKmRules(merged);
    setRulesDraft(merged);
    toast.success(`Règles personnelles enregistrées pour ${kmUserIdentity.nomComplet} (ID ${kmUserIdentity.id}).`);
  }, [isAdminSession, user?.id, rulesDraft, kmUserIdentity.nomComplet, kmUserIdentity.id]);

  const persist = useCallback(
    async (nextTrajets, nextMoisVerrou, nextMoisValides, nextDecl, nextDocumentsMois) => {
      if (!user?.id || !socCode) return false;
      const snap = getExercicesHubSnapshot(user.id, socCode);
      const idPersist = snap.activeId;
      if (!idPersist) {
        toast.error('Aucun exercice actif pour cette société.');
        return false;
      }
      const exPersist = snap.exercices?.find((e) => String(e.id) === String(idPersist));
      if (hubExerciceEstCloture(exPersist)) {
        toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
        return false;
      }
      setSaving(true);
      let docsToSave = nextDocumentsMois !== undefined ? nextDocumentsMois : documentsMois;
      if (docsToSave && typeof docsToSave === 'object') {
        const jur = readExerciceJuridiqueHub(user.id, socCode, idPersist);
        const emetteur = jur.success
          ? buildEmetteurFromJuridique(jur.core)
          : buildEmetteurFromJuridique({ raisonSociale: readKmRaisonSociale(currentSociete) });
        const codeEx = exPersist?.codeExercice || exerciceMeta?.codeExercice || '';
        try {
          docsToSave = await syncIkDocumentsMoisMap(docsToSave, {
            exerciceId: idPersist,
            codeExercice: codeEx,
            emetteur,
          });
        } catch (e) {
          setSaving(false);
          toast.error(e?.message || 'Archivage GED impossible — enregistrement annulé.');
          return false;
        }
      }
      const r = persistExerciceJuridiqueFraisKmHub(
        user.id,
        socCode,
        idPersist,
        nextTrajets,
        nextMoisVerrou,
        {
          fraisKmMoisValides: nextMoisValides,
          fraisKmDeclotureRequests: nextDecl,
          fraisKmDocumentsMois: docsToSave,
        }
      );
      setSaving(false);
      if (!r.success) {
        toast.error(r.error || 'Enregistrement impossible');
        return false;
      }
      toast.success('Enregistré');
      reload();
      return true;
    },
    [user?.id, socCode, reload, documentsMois, currentSociete, exerciceMeta?.codeExercice]
  );

  const flatRowsHistorique = useMemo(
    () =>
      flattenRows(
        trajetsParDate,
        vehUsers,
        periode,
        histAllMonths ? '' : filterMonth,
        filterYear
      ),
    [trajetsParDate, vehUsers, periode, histAllMonths, filterMonth, filterYear]
  );

  const monthTotals = useMemo(() => {
    let kmPro = 0;
    let euros = 0;
    let n = 0;
    let kmProWeekendDerog = 0;
    let eurosWeekendDerog = 0;
    let nWeekendDerog = 0;
    const { numDays } = monthGrid(filterYear, filterMonth);
    for (let d = 1; d <= numDays; d++) {
      const ds = padYmd(filterYear, filterMonth, d);
      if (periode && (ds < periode.min || ds > periode.max)) continue;
      const a = aggregateDay(trajetsParDate, ds, vehUsers);
      kmPro += a.kmPro;
      euros += a.eurosPro;
      n += a.nPro + a.nPerso;
      kmProWeekendDerog += a.kmProWeekendDerog ?? 0;
      eurosWeekendDerog += a.eurosProWeekendDerog ?? 0;
      nWeekendDerog += a.nProWeekendDerog ?? 0;
    }
    return {
      kmPro,
      euros: Math.round(euros * 100) / 100,
      n,
      kmProWeekendDerog,
      eurosWeekendDerog: Math.round(eurosWeekendDerog * 100) / 100,
      nWeekendDerog,
    };
  }, [trajetsParDate, vehUsers, periode, filterYear, filterMonth]);

  const monthsWithDataUnvalidated = useMemo(() => {
    const set = new Set();
    Object.keys(trajetsParDate || {}).forEach((d) => {
      const ym = d.slice(0, 7);
      if (!moisValides.includes(ym)) set.add(ym);
    });
    return Array.from(set).sort().reverse();
  }, [trajetsParDate, moisValides]);

  const onDelete = (rowKey) => {
    const next = removeTrajetAt(trajetsParDate, rowKey);
    persist(next, moisVerrouilles, moisValides, declotureRequests);
  };

  const onAddTrajet = (e) => {
    e.preventDefault();
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
      return;
    }
    if (!vehUsers.length) {
      toast.error('Aucun conducteur avec véhicule : impossible d’enregistrer un trajet.');
      return;
    }
    if (!form.refKey.includes(':')) {
      toast.error('Choisissez un conducteur');
      return;
    }
    const [refType, refIndexStr] = form.refKey.split(':');
    const refIndex = parseInt(refIndexStr, 10);
    const rawTrajet = (form.dateTrajet || '').trim().split('T')[0];
    if (!rawTrajet) {
      toast.error('Indiquez la date du trajet');
      return;
    }
    const userPDebut = normalizeRulesYmd(userKmRules.fraisKmDeclarationPeriodeDebut);
    const userPFin = normalizeRulesYmd(userKmRules.fraisKmDeclarationPeriodeFin);
    if (userPDebut && rawTrajet < userPDebut) {
      toast.error(
        'La date du trajet est avant la période autorisée (date de début) définie dans « Règles » — fiche utilisateur.'
      );
      return;
    }
    if (userPFin && rawTrajet > userPFin) {
      toast.error(
        'La date du trajet est après la période autorisée (date de fin) définie dans « Règles » — fiche utilisateur.'
      );
      return;
    }
    let dateTrajet = rawTrajet;
    const beforeTrajet = dateTrajet;
    dateTrajet = clamperDate(dateTrajet, periode);
    if (periode && dateTrajet !== beforeTrajet) {
      toast.info(
        `La date du trajet a été ajustée aux limites de l’exercice (${formatDateFrDepuisYmd(periode.min)} – ${formatDateFrDepuisYmd(periode.max)}).`
      );
    }
    if (isWeekendDateStr(dateTrajet) && weekendNeedsCheckbox && !form.weekendDerogation) {
      toast.error(
        'Samedi ou dimanche : cochez « Autorisation exceptionnelle week-end » pour enregistrer ce trajet.'
      );
      return;
    }
    const ym = dateTrajet.slice(0, 7);
    if (!moisValides.includes(ym)) {
      toast.error(
        'Validez d’abord le mois du trajet dans l’onglet « Trajets & indemnités » avant d’enregistrer.'
      );
      setTab('synthese');
      return;
    }
    if (moisVerrouilles.includes(ym)) {
      toast.error(
        'Ce mois est verrouillé (IK déjà marqués comme payés). Déverrouillez le mois dans « Déclôture » ou modifiez la date.'
      );
      return;
    }
    const conducteurRemb = vehUsers.find(
      (z) => z.refType === refType && String(z.refIndex) === String(refIndex)
    );
    const debRem = String(conducteurRemb?.dateDebutRemboursementFraisKm || '').trim().split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(debRem) && dateTrajet < debRem) {
      toast.error(
        `Impossible d’enregistrer un trajet avant le ${formatDateFrDepuisYmd(debRem)} : date « Début remboursement frais kilométriques » du véhicule du conducteur (vue Véhicules). Actualisez cette page après modification du parc.`
      );
      return;
    }
    const distBase = parseFloat(String(form.distanceKm).replace(',', '.'));
    if (!Number.isFinite(distBase) || distBase <= 0) {
      toast.error('Distance invalide');
      return;
    }
    if (distBase > 20000) {
      toast.error('Distance trop élevée (> 20 000 km). Vérifiez la saisie ou fractionnez le trajet.');
      return;
    }
    const adresseDepart = String(form.adresseDepart || '').trim();
    const adresseArrivee = String(form.adresseArrivee || '').trim();
    if (!adresseDepart) {
      toast.error('Indiquez l’adresse de départ.');
      return;
    }
    if (!adresseArrivee) {
      toast.error('Indiquez l’adresse d’arrivée.');
      return;
    }
    const sens = form.sensTrajet === 'aller_retour' ? 'aller_retour' : 'aller_simple';
    const mult = form.type === 'pro' && sens === 'aller_retour' ? 2 : 1;
    const distEffPro = form.type === 'pro' ? distBase * mult : distBase;

    const trajet = {
      distanceKm: distBase,
      sensTrajet: sens,
      type: form.type || 'pro',
      adresseDepart,
      adresseArrivee,
      heure: form.heure || '',
      commentaires: String(form.commentaires || '').trim(),
      ...(isWeekendDateStr(dateTrajet) && weekendNeedsCheckbox && form.weekendDerogation
        ? { derogationWeekEnd: true }
        : {}),
    };
    const typTrajet = (trajet.type || 'pro').toLowerCase();
    if (typTrajet === 'pro') {
      const conducteur = vehUsers.find(
        (z) => z.refType === refType && String(z.refIndex) === String(refIndex)
      );
      const cv = conducteur?.puissanceFiscaleCV || 5;
      const curMois = monthTotalsConducteurPro(trajetsParDate, vehUsers, periode, ym, refType, refIndex);
      const addEuros = calculerRemboursementJour(distEffPro, cv, ym);
      const capKm = finitePositiveCap(userKmRules.plafondKmMois);
      const capEur = finitePositiveCap(userKmRules.plafondIndemnitesMois);
      if (capKm != null && curMois.kmPro + distEffPro > capKm + 1e-6) {
        toast.error(
          `Plafond km professionnels du mois (${ym}) pour ce conducteur : ${curMois.kmPro.toFixed(1)} km déjà saisis, plafond ${capKm} km — trajet refusé.`
        );
        return;
      }
      if (capEur != null && curMois.eurosPro + addEuros > capEur + 0.005) {
        toast.error(
          `Plafond indemnités du mois (${ym}) pour ce conducteur : ${curMois.eurosPro.toFixed(2)} € déjà cumulés, plafond ${capEur.toFixed(2)} € — trajet refusé (indemnité du trajet : ${addEuros.toFixed(2)} €).`
        );
        return;
      }
    }
    const next = appendTrajet(trajetsParDate, dateTrajet, refType, refIndex, trajet);
    if (!persist(next, moisVerrouilles, moisValides, declotureRequests)) return;
    setForm((f) => ({
      ...f,
      dateTrajet: todayYmdLocal(),
      distanceKm: '',
      adresseDepart: '',
      adresseArrivee: '',
      heure: '',
      commentaires: '',
      weekendDerogation: false,
    }));
  };

  const { cells: calCells } = monthGrid(filterYear, filterMonth);
  const weekdayLabels = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];

  const setStatutDecl = async (id, statut) => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
      return;
    }
    if (statut === 'acceptee' && !isAdminSession) {
      toast.error(
        'Seul un utilisateur connecté en tant qu’administrateur peut accepter une demande et déverrouiller le mois.'
      );
      return;
    }
    const req = declotureRequests.find((r) => r.id === id);
    if (statut === 'acceptee' && req?.yyyyMm) {
      const libelle = formatMoisFrDepuisYm(req.yyyyMm);
      if (!(await doubleConfirmDecloture(libelle))) return;
    }
    let nextVerrou = [...moisVerrouilles];
    if (statut === 'acceptee' && req?.yyyyMm) {
      nextVerrou = nextVerrou.filter((m) => m !== req.yyyyMm);
      setMoisVerrouilles(nextVerrou);
    }
    const idInfo = fraisKmSessionIdentite(user);
    const next = declotureRequests.map((r) =>
      r.id === id
        ? {
            ...r,
            statut,
            traiteLe: new Date().toISOString(),
            traiteParUserId: idInfo.id,
            traiteParNomComplet: idInfo.nomComplet,
            traiteParIdentifiant: idInfo.identifiant || undefined,
            traiteParPrenom: idInfo.prenom || undefined,
            traiteParNom: idInfo.nom || undefined,
          }
        : r
    );
    setDeclotureRequests(next);
    persist(trajetsParDate, nextVerrou, moisValides, next);
  };

  const submitDecloture = () => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
      return;
    }
    const ver = moisVerrouilles || [];
    const yms = [...declMoisSelectionnes].filter((m) => ver.includes(m)).sort();
    if (yms.length === 0) {
      toast.error('Cochez au moins un mois parmi les mois actuellement clôturés (liste ci-dessous).');
      return;
    }
    if (!declMotifPreset) {
      toast.error('Sélectionnez un motif dans la liste ou « Autre (saisie libre) ».');
      return;
    }
    let motif = '';
    if (declMotifPreset !== 'autre') {
      motif = (MOTIFS_DECLATURE_PREDEF.find((x) => x.id === declMotifPreset)?.text || '').trim();
    } else {
      motif = String(declForm.motif || '').trim();
    }
    if (motif.length < 8) {
      toast.error(
        declMotifPreset === 'autre'
          ? 'Pour « Autre », détaillez le motif en au moins 8 caractères.'
          : 'Motif prédéfini introuvable — sélectionnez à nouveau.'
      );
      return;
    }
    const enAttenteYm = new Set(
      declotureRequests.filter((r) => (r.statut || 'en_attente') === 'en_attente').map((r) => r.yyyyMm)
    );
    const deja = yms.filter((m) => enAttenteYm.has(m));
    const toAdd = yms.filter((m) => !enAttenteYm.has(m));
    if (toAdd.length === 0) {
      toast.error(
        deja.length > 0
          ? 'Une demande est déjà en attente pour chaque mois sélectionné. Traitez ou annulez les demandes existantes.'
          : 'Aucun mois à soumettre.'
      );
      return;
    }
    if (deja.length > 0) {
      toast.info(
        `${deja.length} mois ignoré(s) (demande déjà en attente) : ${deja.map((m) => formatMoisFrDepuisYm(m)).join(', ')}.`
      );
    }
    const idInfo = fraisKmSessionIdentite(user);
    const nowIso = new Date().toISOString();
    const rows = toAdd.map((ym) => ({
      id: newDeclotureId(),
      yyyyMm: ym,
      motif,
      statut: 'en_attente',
      createdAt: nowIso,
      createurUserId: idInfo.id,
      createurNomComplet: idInfo.nomComplet,
      createurPrenom: idInfo.prenom || undefined,
      createurNom: idInfo.nom || undefined,
      createurIdentifiant: idInfo.identifiant || undefined,
      createurUserType: idInfo.type || undefined,
    }));
    const next = [...declotureRequests, ...rows];
    setDeclotureRequests(next);
    setDeclForm({ motif: '' });
    setDeclMotifPreset('');
    setDeclMoisSelectionnes((prev) => prev.filter((m) => !toAdd.includes(m)));
    persist(trajetsParDate, moisVerrouilles, moisValides, next);
    toast.success(
      `${rows.length} demande(s) enregistrée(s) — ${kmUserIdentity.nomComplet} (ID ${kmUserIdentity.id}).`
    );
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            🛣️
          </div>
          <div>
            <h1 style={NV.headerTitle}>Frais kilométriques</h1>
            <p style={NV.headerSub}>
              Indemnités kilométriques : validation mensuelle, trajets, historique, déclôture des mois payés, véhicules
              et barème.
            </p>
            {user?.id && (
              <p style={{ ...NV.headerSub, marginTop: 8, marginBottom: 0, fontSize: 13 }}>
                <strong>Compte connecté</strong> : {kmUserIdentity.nomComplet}
                {kmUserIdentity.identifiant ? (
                  <>
                    {' '}
                    · identifiant <strong>{kmUserIdentity.identifiant}</strong>
                  </>
                ) : null}
                {' '}
                · ID <code style={{ fontSize: 12 }}>{kmUserIdentity.id}</code>
                {kmUserIdentity.type ? (
                  <span style={{ color: 'var(--nv-muted)' }}>
                    {' '}
                    ({kmUserIdentity.type === 'compteEtablissement' ? 'compte établissement' : 'administrateur'})
                  </span>
                ) : null}
              </p>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" style={NV.btnOutline} onClick={() => navigate(getDashboardModuleHref('vehicules'))}>
            Éditer le parc véhicules
          </button>
          <button type="button" style={NV.btnOutline} onClick={reload} disabled={loading}>
            Actualiser
          </button>
        </div>
      </header>

      {user?.id && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderRadius: 12,
            border: '1px solid var(--nv-border)',
            background: 'rgba(13, 148, 136, 0.06)',
            fontSize: 13,
            lineHeight: 1.55,
            maxWidth: 900,
          }}
        >
          <strong>Utilisateur</strong> : {kmUserIdentity.nomComplet}
          {kmUserIdentity.identifiant ? (
            <>
              {' '}
              · <span style={{ color: 'var(--nv-muted)' }}>Identifiant</span>{' '}
              <strong>{kmUserIdentity.identifiant}</strong>
            </>
          ) : null}
          {' '}
          · <span style={{ color: 'var(--nv-muted)' }}>ID technique</span>{' '}
          <code style={{ fontSize: 12 }}>{kmUserIdentity.id}</code>
          <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: 'var(--nv-muted)' }}>
            Toutes les actions (trajets, validation des mois, règles personnelles, déclôture) sont associées à ce compte
            dans le hub.
          </span>
        </div>
      )}

      {!activeId && <div style={NV.banner}>Sélectionnez un exercice actif pour gérer les trajets.</div>}

      {activeId && loading && <p style={{ color: 'var(--nv-muted)' }}>Chargement…</p>}

      {activeId && !loading && vehUsers.length === 0 && (
        <div
          style={
            userKmRules.vehiculeObligatoire
              ? NV.banner
              : { ...NV.banner, background: 'rgba(245, 158, 11, 0.12)', borderColor: 'rgba(245, 158, 11, 0.35)' }
          }
        >
          {userKmRules.vehiculeObligatoire ? (
            <>
              <strong>Véhicule obligatoire</strong> (votre règle) : aucun véhicule utilisable — renseignez le parc dans «
              Véhicules » (carte grise / puissance fiscale) pour activer les indemnités.
            </>
          ) : (
            <>
              Aucun véhicule déclaré : la saisie IK reste limitée. Renseignez le parc dans « Véhicules » (recommandé même
              si votre règle « véhicule obligatoire » est désactivée).
            </>
          )}
        </div>
      )}

      {activeId && !loading && (
        <>
          {periode && (
            <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 10 }}>
              Exercice {exerciceMeta?.codeExercice || ''} : du {formatDateFrDepuisYmd(periode.min)} au{' '}
              {formatDateFrDepuisYmd(periode.max)}
            </p>
          )}

          <div style={S.tabs} role="tablist" aria-label="Sections frais kilométriques">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                style={S.tab(tab === t.id)}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'synthese' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 6 }}>
                Validation groupée — mois antérieurs ({filterYear})
              </h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.5 }}>
                Grille et totaux pour <strong>{mk}</strong> : le mois affiché est choisi dans la liste ci-dessous (tous les
                mois civils de l’<strong>exercice actif</strong>, le même que dans le bandeau via le bouton 📊). La
                validation groupée porte sur l’<strong>année civile du mois affiché</strong> ({filterYear}) : mois jusqu’au{' '}
                <strong>mois civil en cours inclus</strong>, hors mois strictement futurs. Les <strong>totaux</strong> (km
                et € professionnels, km personnels) n’intègrent pas les trajets avant la date « Début remboursement IK » du
                véhicule du conducteur (voir encart ci-dessous si renseignée dans la vue Véhicules).
              </p>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12 }}>
                Compte hub : <strong>{kmUserIdentity.nomComplet}</strong>
                {kmUserIdentity.identifiant ? <> · {kmUserIdentity.identifiant}</> : null} · ID{' '}
                <code style={{ fontSize: 11 }}>{kmUserIdentity.id}</code>. Les cases <strong>WE</strong> : samedi / dimanche. Saisie bloquée sauf case d’exception dans{' '}
                <strong>Nouveau trajet</strong>, sauf si votre règle <strong>« Remboursement week-end possible »</strong>{' '}
                est activée (onglet <strong>Règles</strong>). Les trajets pro enregistrés avec la case{' '}
                <strong>« Autorisation exceptionnelle week-end »</strong> sont <strong>inclus dans les totaux</strong> ci‑dessous
                et repérés sur le calendrier (mention <strong>dérog.</strong>).
              </p>
              {syntheseDebutRemboursementIkParConducteur.length > 0 ? (
                <p
                  style={{
                    fontSize: 12,
                    color: 'var(--nv-muted)',
                    marginBottom: 12,
                    lineHeight: 1.55,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--nv-border)',
                    background: 'rgba(13, 148, 136, 0.06)',
                  }}
                >
                  <strong>Début remboursement IK</strong> (vue Véhicules) : les trajets{' '}
                  <strong>professionnels et personnels</strong> avant cette date pour le conducteur indiqué ne sont pas
                  inclus dans les totaux de la grille (même règle que « Nouveau trajet »).{' '}
                  {syntheseDebutRemboursementIkParConducteur.map((x, i) => (
                    <span key={`${x.label}-${x.raw}`}>
                      {i > 0 ? ' · ' : ''}
                      <strong>{x.label}</strong> : {x.dateFr}
                    </span>
                  ))}
                </p>
              ) : null}
              {exerciceActifCloture ? (
                <div
                  style={{
                    marginBottom: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid rgba(148, 163, 184, 0.55)',
                    background: 'rgba(148, 163, 184, 0.12)',
                    color: '#475569',
                  }}
                >
                  <p style={{ fontSize: 12, lineHeight: 1.55, margin: '0 0 10px 0' }}>
                    <strong>Exercice clôturé</strong> — consultation seule : saisie de trajets, validation de mois,
                    verrouillage et demandes IK sont désactivés. Pour modifier à nouveau ces éléments, rouvrez le dossier
                    exercice (statut <strong>en cours</strong>) dans la vue Exercices.
                  </p>
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, fontSize: 12 }}
                    onClick={() => navigate(getDashboardModuleHref('exercices'))}
                  >
                    Ouvrir la vue Exercices
                  </button>
                </div>
              ) : null}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 16 }}>
                <label
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    ...(exerciceActifCloture ? { color: 'var(--nv-muted)' } : {}),
                  }}
                >
                  Mois affiché{' '}
                  <select
                    style={{
                      ...S.inp,
                      marginLeft: 8,
                      minWidth: 220,
                      ...(exerciceActifCloture
                        ? {
                            color: '#64748b',
                            backgroundColor: 'rgba(148, 163, 184, 0.14)',
                            borderColor: 'rgba(148, 163, 184, 0.45)',
                          }
                        : {}),
                    }}
                    value={gridYm}
                    onChange={(e) => setGridYm(e.target.value)}
                  >
                    {moisGrilleOptions.map((ym) => (
                      <option
                        key={ym}
                        value={ym}
                        style={
                          exerciceActifCloture
                            ? { color: '#64748b', backgroundColor: '#f1f5f9' }
                            : undefined
                        }
                      >
                        {formatMoisFrDepuisYm(ym)}
                      </option>
                    ))}
                  </select>
                </label>
                <span style={{ fontSize: 12, color: 'var(--nv-muted)', lineHeight: 1.45, maxWidth: 460 }}>
                  <strong>Année civile</strong> ({filterYear}) et mois ({formatMoisFrDepuisYm(mk)}) suivent ce choix.
                  L’<strong>exercice</strong> (période) est celui du bouton <strong>📊</strong> dans l’en-tête — changez-le
                  là pour recharger la liste des mois disponibles.
                </span>
              </div>

              <div
                style={{
                  marginBottom: 20,
                  padding: '14px 16px',
                  borderRadius: 12,
                  border: '1px dashed rgba(13, 148, 136, 0.35)',
                  background: 'rgba(13, 148, 136, 0.04)',
                  ...(exerciceActifCloture
                    ? {
                        opacity: 0.78,
                        borderColor: 'rgba(148, 163, 184, 0.45)',
                        background: 'rgba(148, 163, 184, 0.06)',
                      }
                    : {}),
                }}
              >
                <h3 style={{ ...NV.sectionTitle, marginBottom: 8 }}>
                  Valider plusieurs mois antérieurs (lot)
                </h3>
                {maxDebRemboursementLotIk ? (
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.5, maxWidth: 780 }}>
                    Début remboursement IK le plus tardif parmi les conducteurs :{' '}
                    <strong style={{ color: '#0f172a' }}>{formatDateFrDepuisYmd(maxDebRemboursementLotIk)}</strong>{' '}
                    <code style={{ fontSize: 11 }}>({maxDebRemboursementLotIk})</code> — les mois civils dont le{' '}
                    <strong>dernier jour</strong> est avant cette date sont exclus du lot.
                  </p>
                ) : null}
                <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.55, maxWidth: 780 }}>
                  Mois civils de <strong>{filterYear}</strong> jusqu’au mois en cours :{' '}
                  <strong style={{ color: '#0f172a', fontSize: 13 }}>{formatMoisFrDepuisYm(ymCourantCalendrier)}</strong>{' '}
                  <span style={{ color: 'var(--nv-muted)' }}>(</span>
                  <code style={{ fontSize: 11 }}>{ymCourantCalendrier}</code>
                  <span style={{ color: 'var(--nv-muted)' }}>)</span>, non encore autorisés à la saisie, non verrouillés au
                  paiement, et avec <strong>au moins un jour</strong> dans la période d’exercice (
                  {periode ? (
                    <>
                      <strong style={{ color: '#0f172a' }}>
                        {formatDateFrDepuisYmd(periode.min)} → {formatDateFrDepuisYmd(periode.max)}
                      </strong>
                      <span style={{ color: 'var(--nv-muted)' }}>
                        {' '}
                        ({periode.min} → {periode.max})
                      </span>
                    </>
                  ) : (
                    'non restreinte'
                  )}
                  ). Un mois entièrement avant ou après cette plage (ex. janvier si l’exercice commence en février) n’apparaît
                  pas. Si les conducteurs ont une <strong>date de début remboursement IK</strong> (vue Véhicules), un mois
                  dont le <strong>dernier jour civil</strong> est <strong>strictement avant</strong> la date la plus tardive
                  parmi ces débuts n’apparaît pas non plus (aucun jour du mois n’est éligible pour tout le monde). Choisissez
                  les mois à valider en une fois (année civile <strong>{filterYear}</strong> = année du mois
                  affiché ci-dessus, exercice bandeau 📊). Le barème peut différer par
                  mois (clés locales <code style={{ fontSize: 11 }}>fraisKmBareme_YYYY-MM</code>).
                </p>
                {moisAnterieursEligiblesAnnee.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.5 }}>
                    Aucun mois à valider en lot pour <strong>{filterYear}</strong> : mois futurs, déjà validés,
                    verrouillés, sans intersection avec la période d’exercice, ou entièrement avant la date de début
                    remboursement IK (lorsque renseignée pour les conducteurs — voir vue Véhicules).
                  </p>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12, alignItems: 'center' }}>
                      <button
                        type="button"
                        style={{ ...NV.btnOutline, fontSize: 12 }}
                        disabled={exerciceActifCloture}
                        onClick={() =>
                          setBulkValiderCoche(
                            Object.fromEntries(moisAnterieursEligiblesAnnee.map((ym) => [ym, true]))
                          )
                        }
                      >
                        Tout cocher
                      </button>
                      <button
                        type="button"
                        style={{ ...NV.btnOutline, fontSize: 12 }}
                        disabled={exerciceActifCloture}
                        onClick={() =>
                          setBulkValiderCoche(
                            Object.fromEntries(moisAnterieursEligiblesAnnee.map((ym) => [ym, false]))
                          )
                        }
                      >
                        Tout décocher
                      </button>
                      <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
                        {(() => {
                          const n = moisAnterieursEligiblesAnnee.filter((ym) => bulkValiderCoche[ym]).length;
                          const tot = moisAnterieursEligiblesAnnee.length;
                          return `${n} / ${tot} mois coché${n > 1 ? 's' : ''}`;
                        })()}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))',
                        gap: 8,
                        marginBottom: 14,
                      }}
                    >
                      {moisAnterieursEligiblesAnnee.map((ym) => (
                          <label
                            key={ym}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 13,
                              fontWeight: 600,
                              padding: '8px 10px',
                              borderRadius: 8,
                              border: exerciceActifCloture
                                ? '1px solid rgba(148, 163, 184, 0.45)'
                                : '1px solid var(--nv-border)',
                              background: exerciceActifCloture ? 'rgba(148, 163, 184, 0.1)' : '#fff',
                              cursor: exerciceActifCloture ? 'not-allowed' : 'pointer',
                              ...(exerciceActifCloture ? { color: 'var(--nv-muted)' } : {}),
                            }}
                          >
                            <input
                              type="checkbox"
                              disabled={exerciceActifCloture}
                              checked={!!bulkValiderCoche[ym]}
                              onChange={() =>
                                setBulkValiderCoche((c) => ({
                                  ...c,
                                  [ym]: !c[ym],
                                }))
                              }
                            />
                            <span>
                              <strong style={{ color: exerciceActifCloture ? '#64748b' : '#0f172a' }}>
                                {formatMoisFrDepuisYm(ym)}
                              </strong>{' '}
                              <span style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>({ym})</span>
                            </span>
                          </label>
                        ))}
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.5, maxWidth: 720 }}>
                      <strong>Confirmation</strong> : saisissez <strong>OUI</strong> deux fois, strictement identique
                      dans chaque champ (comme pour un seul mois).
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                        1re saisie
                        <input
                          style={{ ...S.inp, width: 120 }}
                          value={bulkValiderOui1}
                          onChange={(e) => setBulkValiderOui1(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          disabled={exerciceActifCloture}
                          aria-label="Première saisie OUI validation groupée"
                        />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                        2e saisie
                        <input
                          style={{ ...S.inp, width: 120 }}
                          value={bulkValiderOui2}
                          onChange={(e) => setBulkValiderOui2(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          disabled={exerciceActifCloture}
                          aria-label="Deuxième saisie OUI validation groupée"
                        />
                      </label>
                      <button
                        type="button"
                        style={{ ...S.btnPrimary, alignSelf: 'flex-end' }}
                        disabled={(() => {
                          if (saving || exerciceActifCloture) return true;
                          const n = moisAnterieursEligiblesAnnee.filter((ym) => bulkValiderCoche[ym]).length;
                          if (n === 0) return true;
                          const t1 = bulkValiderOui1.trim();
                          const t2 = bulkValiderOui2.trim();
                          if (t1.toUpperCase() !== 'OUI' || t2.toUpperCase() !== 'OUI') return true;
                          return t1 !== t2;
                        })()}
                        onClick={async () => {
                          const toAdd = moisAnterieursEligiblesAnnee.filter((ym) => bulkValiderCoche[ym]);
                          if (toAdd.length === 0) {
                            toast.error('Cochez au moins un mois à valider.');
                            return;
                          }
                          const t1 = bulkValiderOui1.trim();
                          const t2 = bulkValiderOui2.trim();
                          if (t1.toUpperCase() !== 'OUI' || t2.toUpperCase() !== 'OUI') {
                            toast.error('Saisissez le mot OUI dans les deux champs.');
                            return;
                          }
                          if (t1 !== t2) {
                            toast.error('Les deux saisies doivent être strictement identiques.');
                            return;
                          }
                          for (let i = 0; i < toAdd.length; i += 1) {
                            if (moisVerrouilles.includes(toAdd[i])) {
                              toast.error(`Le mois ${toAdd[i]} est verrouillé — validation groupée annulée.`);
                              return;
                            }
                          }
                          const maxDebLot = maxDateDebutRemboursementIkConducteurs(vehUsers);
                          for (let i = 0; i < toAdd.length; i += 1) {
                            if (!moisCivilEligibleLotApresDebRemboursementIk(toAdd[i], maxDebLot)) {
                              toast.error(
                                `Le mois ${toAdd[i]} est entièrement avant la date de début remboursement IK requise pour le lot (${formatDateFrDepuisYmd(maxDebLot)}).`
                              );
                              return;
                            }
                          }
                          const next = [...new Set([...moisValides, ...toAdd])].sort();
                          const nextDocs = { ...documentsMois };
                          toAdd.forEach((ym) => {
                            nextDocs[ym] = buildIkDocPourMoisYm(ym);
                          });
                          if (!(await persist(trajetsParDate, moisVerrouilles, next, declotureRequests, nextDocs))) return;
                          setBulkValiderOui1('');
                          setBulkValiderOui2('');
                          toast.success(
                            `Saisie autorisée pour ${toAdd.length} mois : ${toAdd.join(', ')}.`
                          );
                        }}
                      >
                        Autoriser la saisie (mois cochés)
                      </button>
                    </div>
                  </>
                )}
              </div>

              {userKmRules.rappelTrajetsQuotidien && activeId && (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid rgba(14, 165, 233, 0.35)',
                    background: 'linear-gradient(180deg, rgba(224, 242, 254, 0.55) 0%, rgba(255,255,255,0.92) 100%)',
                    fontSize: 13,
                    lineHeight: 1.55,
                    color: '#0c4a6e',
                  }}
                >
                  <strong>Rappel de saisie des trajets</strong> — l’option « Rappel trajets quotidien » est activée dans{' '}
                  <strong>Règles</strong> : pensez à enregistrer vos trajets professionnels du jour aux jours ouvrés. Une
                  notification toast peut aussi s’afficher hors de cet écran ; ici le rappel reste visible tant que vous êtes
                  sur cet onglet.
                  {(() => {
                    const jourOuv = isJourOuvreJsDate(new Date());
                    const ds = syntheseRappelTrajetsJourAgg.dateStr;
                    const inPer = !periode || (ds >= periode.min && ds <= periode.max);
                    const nPro = syntheseRappelTrajetsJourAgg.agg?.nPro ?? 0;
                    if (!jourOuv) {
                      return (
                        <span style={{ display: 'block', marginTop: 8, fontSize: 12, color: '#0369a1' }}>
                          Aujourd’hui ({formatDateFrDepuisYmd(ds)}) : week-end — le rappel cible surtout les <strong>jours ouvrés</strong> (lun–ven).
                        </span>
                      );
                    }
                    if (!inPer) {
                      return (
                        <span style={{ display: 'block', marginTop: 8, fontSize: 12, color: '#0369a1' }}>
                          Date du jour ({formatDateFrDepuisYmd(ds)}) hors période d’exercice affichée — saisie IK limitée par le dossier.
                        </span>
                      );
                    }
                    if (nPro === 0) {
                      return (
                        <span style={{ display: 'block', marginTop: 8, fontSize: 12, fontWeight: 600, color: '#b45309' }}>
                          Aujourd’hui ({formatDateFrDepuisYmd(ds)}) : aucun trajet <strong>professionnel</strong> enregistré pour l’instant.
                        </span>
                      );
                    }
                    return (
                      <span style={{ display: 'block', marginTop: 8, fontSize: 12, color: '#047857' }}>
                        Aujourd’hui ({formatDateFrDepuisYmd(ds)}) : {nPro} trajet{nPro > 1 ? 's' : ''} pro déjà saisi{nPro > 1 ? 's' : ''} dans le
                        hub.
                      </span>
                    );
                  })()}
                  <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <button type="button" style={{ ...NV.btnOutline, fontSize: 12 }} onClick={() => setTab('nouveau')}>
                      Ouvrir « Nouveau trajet »
                    </button>
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginBottom: 16,
                  alignItems: 'center',
                }}
              >
                <span
                  style={{
                    padding: '8px 14px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    background: moisValides.includes(mk) ? 'rgba(16,185,129,.15)' : 'rgba(245,158,11,.18)',
                    color: '#0f172a',
                  }}
                >
                  Saisie : {moisValides.includes(mk) ? 'autorisée pour ce mois' : 'non validée — trajets bloqués'}
                </span>
                <span
                  style={{
                    padding: '8px 14px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    background: moisVerrouilles.includes(mk) ? 'rgba(239,68,68,.12)' : 'rgba(148,163,184,.15)',
                  }}
                >
                  Paiement : {moisVerrouilles.includes(mk) ? 'mois verrouillé (IK versés)' : 'non verrouillé'}
                </span>
              </div>

              {moisValides.includes(mk) && (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid rgba(13, 148, 136, 0.28)',
                    background: 'linear-gradient(180deg, rgba(240, 253, 250, 0.65) 0%, rgba(255,255,255,0.95) 100%)',
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: '#0f172a',
                  }}
                >
                  <strong>Document indemnités (modèle facture)</strong>
                  {documentsMois[mk] ? (
                    <>
                      <span style={{ display: 'block', marginTop: 6, color: 'var(--nv-muted)', fontSize: 12 }}>
                        N° {documentsMois[mk].numero || '—'} · Total TTC{' '}
                        <strong>{Number(documentsMois[mk].montantTTC ?? 0).toFixed(2)} €</strong>
                        {documentsMois[mk].gedDocumentId ? (
                          <span style={{ marginLeft: 8, fontSize: 11, color: '#059669', fontWeight: 700 }} title="Archivé en GED">
                            GED
                          </span>
                        ) : null}
                      </span>
                      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <button
                          type="button"
                          style={{ ...NV.btnOutline, fontSize: 12 }}
                          onClick={() => {
                            if (!user?.id || !socCode || !activeId) {
                              toast.error('Connexion ou exercice requis.');
                              return;
                            }
                            const doc = documentsMois[mk];
                            if (!doc) return;
                            const jur = readExerciceJuridiqueHub(user.id, socCode, activeId);
                            const denomination =
                              jur.success && jur.core?.raisonSociale
                                ? jur.core.raisonSociale
                                : readKmRaisonSociale(currentSociete);
                            const siret = jur.success && jur.core?.siret ? jur.core.siret : '';
                            openIkMonthDocumentPreview({
                              titre: `Frais kilométriques — ${mk}`,
                              emetteur: { denomination, siret },
                              doc,
                            });
                          }}
                        >
                          Aperçu document
                        </button>
                        {!exerciceActifCloture && (
                          <button
                            type="button"
                            style={{ ...NV.btnGhost, fontSize: 12 }}
                            disabled={saving}
                            onClick={async () => {
                              const nextDocs = { ...documentsMois, [mk]: buildIkDocPourMoisYm(mk) };
                              if (!(await persist(trajetsParDate, moisVerrouilles, moisValides, declotureRequests, nextDocs)))
                                return;
                              toast.success('Document du mois régénéré et synchronisé en GED si éligible.');
                            }}
                          >
                            Régénérer
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--nv-muted)', maxWidth: 720 }}>
                        Aucun document enregistré pour ce mois (données antérieures à la mise à jour). Générez-le pour
                        disposer du même support que pour une facture (lignes, totaux, cycle commercial).
                      </p>
                      {!exerciceActifCloture && (
                        <button
                          type="button"
                          style={{ ...S.btnPrimary, marginTop: 10, fontSize: 12 }}
                          disabled={saving}
                          onClick={async () => {
                            const nextDocs = { ...documentsMois, [mk]: buildIkDocPourMoisYm(mk) };
                            if (!(await persist(trajetsParDate, moisVerrouilles, moisValides, declotureRequests, nextDocs)))
                              return;
                            toast.success('Document du mois enregistré et synchronisé en GED si éligible.');
                          }}
                        >
                          Générer le document
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {!moisValides.includes(mk) && (
                <div
                  style={{
                    marginBottom: 20,
                    padding: '14px 16px',
                    borderRadius: 12,
                    border: '1px solid var(--nv-border)',
                    background: 'rgba(15, 23, 42, 0.02)',
                  }}
                >
                  <h3 style={{ ...NV.sectionTitle, marginBottom: 8 }}>Autoriser la saisie — {mk}</h3>
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.55, maxWidth: 720 }}>
                    Après contrôle de la <strong>grille du mois</strong> ci-dessous (km / € par jour) et du{' '}
                    <strong>barème kilométrique</strong> appliqué pour <strong>{mk}</strong> (identique aux calculs des
                    trajets de ce mois civil), saisissez <strong>OUI</strong> exactement deux fois dans les champs prévus
                    puis validez pour débloquer l’onglet <strong>« Nouveau trajet »</strong> sur ce mois.
                  </p>
                  {baremeMoisSurchargeNavigateur && (
                    <p
                      style={{
                        fontSize: 12,
                        marginBottom: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(139, 92, 246, 0.08)',
                        border: '1px solid rgba(139, 92, 246, 0.25)',
                        lineHeight: 1.45,
                      }}
                    >
                      Une <strong>surcharge</strong> du barème est enregistrée dans ce navigateur (
                      <code style={{ fontSize: 11 }}>{BAREME_STORAGE_PREFIX + mk}</code>) : les taux du tableau
                      remplacent le barème légal par défaut pour les indemnités de ce mois.
                    </p>
                  )}
                  <div style={{ ...S.tableWrap, marginBottom: 14, maxWidth: 720 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <caption style={{ captionSide: 'top', textAlign: 'left', fontWeight: 700, paddingBottom: 8 }}>
                        Barème voiture effectif — {mk}
                      </caption>
                      <thead>
                        <tr>
                          <th style={S.th}>CV</th>
                          <th style={S.th}>≤ {TRANCHE_1_MAX_KM} km</th>
                          <th style={S.th}>≤ {TRANCHE_2_MAX_KM} km</th>
                          <th style={S.th}>Au-delà</th>
                        </tr>
                      </thead>
                      <tbody>
                        {BAREME_CV_KEYS.map((k) => {
                          const row = baremeEffectifPourMoisSynthese[k];
                          if (!row?.t2) return null;
                          return (
                            <tr key={k}>
                              <td style={S.td}>{k === '7plus' ? '7 CV et +' : `${k} CV`}</td>
                              <td style={S.td}>{row.t1} €/km</td>
                              <td style={S.td}>
                                {row.t2.rate} €/km + {row.t2.fixed} €
                              </td>
                              <td style={S.td}>{row.t3} €/km</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.5, maxWidth: 720 }}>
                    <strong>Confirmation</strong> : champs vides par défaut — aucun texte prérempli ; saisissez le mot{' '}
                    <strong>OUI</strong> deux fois, de façon <strong>strictement identique</strong> dans chaque champ
                    (même orthographe et même casse).
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                      1re saisie
                      <input
                        style={{ ...S.inp, width: 120 }}
                        value={validerMoisOui1}
                        onChange={(e) => setValiderMoisOui1(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={exerciceActifCloture}
                        aria-label="Première saisie du mot OUI pour valider le mois"
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                      2e saisie
                      <input
                        style={{ ...S.inp, width: 120 }}
                        value={validerMoisOui2}
                        onChange={(e) => setValiderMoisOui2(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={exerciceActifCloture}
                        aria-label="Deuxième saisie du mot OUI pour valider le mois"
                      />
                    </label>
                    <button
                      type="button"
                      style={{ ...S.btnPrimary, alignSelf: 'flex-end' }}
                      disabled={(() => {
                        if (saving || moisVerrouilles.includes(mk) || exerciceActifCloture) return true;
                        const t1 = validerMoisOui1.trim();
                        const t2 = validerMoisOui2.trim();
                        if (t1.toUpperCase() !== 'OUI' || t2.toUpperCase() !== 'OUI') return true;
                        return t1 !== t2;
                      })()}
                      onClick={async () => {
                        if (moisVerrouilles.includes(mk)) {
                          toast.error('Ce mois est verrouillé côté paiement : utilisez une demande de déclôture.');
                          return;
                        }
                        const t1 = validerMoisOui1.trim();
                        const t2 = validerMoisOui2.trim();
                        if (t1.toUpperCase() !== 'OUI' || t2.toUpperCase() !== 'OUI') {
                          toast.error('Saisissez le mot OUI dans les deux champs.');
                          return;
                        }
                        if (t1 !== t2) {
                          toast.error('Les deux saisies doivent être strictement identiques (même casse, même orthographe).');
                          return;
                        }
                        const next = [...new Set([...moisValides, mk])].sort();
                        const nextDocs = { ...documentsMois, [mk]: buildIkDocPourMoisYm(mk) };
                        if (!(await persist(trajetsParDate, moisVerrouilles, next, declotureRequests, nextDocs))) return;
                        setValiderMoisOui1('');
                        setValiderMoisOui2('');
                        toast.success(`Saisie autorisée pour ${mk} — document archivé en GED si éligible.`);
                      }}
                    >
                      Autoriser la saisie (valider ce mois)
                    </button>
                  </div>
                </div>
              )}

              {moisValides.includes(mk) && !moisVerrouilles.includes(mk) && (
                <div style={{ marginBottom: 16 }}>
                  <button
                    type="button"
                    style={NV.btnGhost}
                    disabled={saving || exerciceActifCloture}
                    onClick={() => {
                      const next = moisValides.filter((x) => x !== mk);
                      const nextDocs = { ...documentsMois };
                      delete nextDocs[mk];
                      if (!persist(trajetsParDate, moisVerrouilles, next, declotureRequests, nextDocs)) return;
                    }}
                  >
                    Retirer la validation de saisie
                  </button>
                </div>
              )}

              {monthsWithDataUnvalidated.length > 0 && (
                <div style={{ ...NV.banner, marginBottom: 16, fontSize: 13 }}>
                  Mois contenant des trajets mais pas encore « validés » pour la saisie :{' '}
                  <strong>{monthsWithDataUnvalidated.join(', ')}</strong> — ouvrez chaque mois, vérifiez la grille et le
                  barème du mois, saisissez <strong>OUI</strong> deux fois puis utilisez « Autoriser la saisie ».
                </div>
              )}

              <p style={{ fontSize: 13, marginBottom: 8 }}>
                <strong>Totaux mois (pro)</strong> : {monthTotals.kmPro.toFixed(1)} km —{' '}
                {monthTotals.euros.toFixed(2)} € ({monthTotals.n} trajet{monthTotals.n > 1 ? 's' : ''} toutes natures)
              </p>
              {monthTotals.nWeekendDerog > 0 && (
                <p
                  style={{
                    fontSize: 13,
                    marginBottom: 12,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(245, 158, 11, 0.45)',
                    background: 'rgba(245, 158, 11, 0.1)',
                    lineHeight: 1.5,
                  }}
                >
                  <strong>Dont week-end (autorisation cochée)</strong> — trajets professionnels saisis un samedi ou un
                  dimanche avec la case <strong>« Autorisation exceptionnelle week-end »</strong> :{' '}
                  {monthTotals.kmProWeekendDerog.toFixed(1)} km — {monthTotals.eurosWeekendDerog.toFixed(2)} € (
                  {monthTotals.nWeekendDerog} trajet{monthTotals.nWeekendDerog > 1 ? 's' : ''})
                </p>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 6,
                  marginBottom: 20,
                }}
              >
                {weekdayLabels.map((w) => (
                  <div
                    key={w}
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      textAlign: 'center',
                      color: exerciceActifCloture ? 'rgba(100,116,139,.85)' : 'var(--nv-muted)',
                    }}
                  >
                    {w}
                  </div>
                ))}
                {calCells.map((ds, i) => {
                  if (!ds) return <div key={`e${i}`} style={S.calCell(false, true)} />;
                  const out = periode && (ds < periode.min || ds > periode.max);
                  const we = isWeekendDateStr(ds);
                  const a = aggregateDay(trajetsParDate, ds, vehUsers);
                  const has = a.nPro + a.nPerso > 0;
                  const weDerog = !!(we && a.hasWeekendDerogPro);
                  const cellExerciceCloture = exerciceActifCloture && !out;
                  return (
                    <div
                      key={ds}
                      style={{
                        ...S.calCell(has, !!out),
                        opacity: out ? 0.45 : 1,
                        ...(we && !out && !weDerog
                          ? { borderStyle: 'dashed', borderColor: 'rgba(148,163,184,.55)', background: 'rgba(148,163,184,.08)' }
                          : {}),
                        ...(weDerog && !out
                          ? {
                              borderStyle: 'solid',
                              borderWidth: 2,
                              borderColor: 'rgba(245, 158, 11, 0.65)',
                              background: 'rgba(245, 158, 11, 0.1)',
                            }
                          : {}),
                        ...(cellExerciceCloture
                          ? {
                              boxShadow: 'inset 0 0 0 120px rgba(148, 163, 184, 0.16)',
                              borderColor: 'rgba(148, 163, 184, 0.42)',
                              color: '#475569',
                            }
                          : {}),
                      }}
                    >
                      <div style={{ fontWeight: 800, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {parseInt(ds.slice(8, 10), 10)}
                        {we && !out && (
                          <span style={{ fontSize: 9, fontWeight: 800, color: '#64748b' }}>WE</span>
                        )}
                        {weDerog && !out && (
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 800,
                              color: '#b45309',
                              textTransform: 'uppercase',
                            }}
                            title="Au moins un trajet pro avec autorisation week-end"
                          >
                            dérog.
                          </span>
                        )}
                      </div>
                      {has && !out && (
                        <>
                          <div>pro {a.kmPro.toFixed(0)} km</div>
                          <div style={{ color: '#0f766e', fontWeight: 700 }}>{a.eurosPro.toFixed(2)} €</div>
                          {weDerog && (
                            <div style={{ fontSize: 10, color: '#b45309', fontWeight: 600 }}>
                              dont aut. WE {a.kmProWeekendDerog.toFixed(0)} km / {a.eurosProWeekendDerog.toFixed(2)} €
                            </div>
                          )}
                          {a.nPerso > 0 && <div style={{ fontSize: 10, color: 'var(--nv-muted)' }}>perso {a.nPerso}</div>}
                        </>
                      )}
                      {!has && !out && (
                        <div style={{ color: 'var(--nv-muted)', fontSize: 10 }}>{we ? 'pas de saisie' : '—'}</div>
                      )}
                      {out && <div style={{ fontSize: 10 }}>hors ex.</div>}
                    </div>
                  );
                })}
              </div>

              <h3 style={{ ...NV.sectionTitle, marginBottom: 10 }}>Verrouillage paiement (mois IK versés)</h3>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10 }}>
                Codes <strong>YYYY-MM</strong> — aligné calendrier / rappels. Le <strong>retrait du verrou (×)</strong> est
                réservé aux comptes <strong>administrateur</strong> (deux confirmations) ; les autres comptes peuvent
                marquer un mois comme payé mais pas le déverrouiller ici.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                {(moisVerrouilles || []).map((m) => (
                  <span
                    key={m}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 10px',
                      borderRadius: 999,
                      background: 'rgba(13,148,136,.12)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {m}
                    <span style={{ fontSize: 10, fontWeight: 500, color: 'var(--nv-muted)', marginLeft: 4 }}>
                      ({formatMoisFrDepuisYm(m)})
                    </span>
                    <button
                      type="button"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: isAdminSession ? 'pointer' : 'not-allowed',
                        fontWeight: 800,
                        padding: 0,
                        lineHeight: 1,
                        opacity: isAdminSession ? 1 : 0.4,
                      }}
                      aria-label={`Retirer ${m}`}
                      disabled={saving || !isAdminSession || exerciceActifCloture}
                      title={
                        exerciceActifCloture
                          ? 'Exercice clôturé — ouvrez la vue Exercices pour rouvrir le dossier'
                          : !isAdminSession
                            ? 'Déverrouillage réservé aux comptes administrateur'
                            : 'Retirer le verrou (deux confirmations)'
                      }
                      onClick={async () => {
                        if (exerciceActifCloture) {
                          toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
                          return;
                        }
                        if (!isAdminSession) {
                          toast.error(
                            'Seul un utilisateur connecté en tant qu’administrateur peut déverrouiller un mois payé.'
                          );
                          return;
                        }
                        if (!(await doubleConfirmDecloture(formatMoisFrDepuisYm(m)))) return;
                        const next = moisVerrouilles.filter((x) => x !== m);
                        persist(trajetsParDate, next, moisValides, declotureRequests);
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {moisVerrouilles.length === 0 && (
                  <span style={{ fontSize: 13, color: 'var(--nv-muted)' }}>Aucun mois verrouillé.</span>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <input
                  style={{ ...S.inp, width: 140 }}
                  placeholder="YYYY-MM"
                  value={nouveauMoisVerrou}
                  disabled={exerciceActifCloture}
                  onChange={(e) => setNouveauMoisVerrou(e.target.value)}
                />
                <button
                  type="button"
                  style={S.btnPrimary}
                  disabled={saving || exerciceActifCloture}
                  onClick={() => {
                    if (exerciceActifCloture) {
                      toast.error(TOAST_EXERCICE_CLOTURE_FRAIS_KM);
                      return;
                    }
                    const v = nouveauMoisVerrou.trim();
                    if (!/^\d{4}-\d{2}$/.test(v)) {
                      toast.error('Format YYYY-MM attendu');
                      return;
                    }
                    if (moisVerrouilles.includes(v)) return;
                    const next = [...moisVerrouilles, v].sort();
                    if (!persist(trajetsParDate, next, moisValides, declotureRequests)) return;
                    setNouveauMoisVerrou('');
                  }}
                >
                  Marquer comme payé
                </button>
              </div>
            </section>
          )}

          {tab === 'nouveau' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 12 }}>Nouveau trajet</h2>
              {!loading && vehUsers.length === 0 && (
                <div style={{ ...NV.banner, marginBottom: 14 }}>
                  Aucun conducteur (dirigeant / associé) n’est déclaré avec un véhicule pour cet exercice. Complétez l’onglet{' '}
                  <strong>« Mes véhicules »</strong> ou le dossier juridique avant de saisir des trajets.
                </div>
              )}
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.5 }}>
                Saisie pour le compte <strong>{kmUserIdentity.nomComplet}</strong>
                {kmUserIdentity.identifiant ? <> · {kmUserIdentity.identifiant}</> : null} · ID{' '}
                <code style={{ fontSize: 11 }}>{kmUserIdentity.id}</code>.
              </p>
              {(formYm.length === 7 && !moisValides.includes(formYm)) ? (
                <div style={{ ...NV.banner, marginBottom: 14 }}>
                  Le mois de la date du trajet (<strong>{formYm}</strong>) n’est pas encore autorisé pour la saisie :
                  validez-le dans « Trajets & indemnités ».
                </div>
              ) : null}
              <form onSubmit={onAddTrajet} style={{ display: 'grid', gap: 14 }}>
                <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.55 }}>
                  <strong>Où cocher ?</strong> Onglet <strong>« Règles »</strong> → section <strong>« Mes règles personnelles »</strong>{' '}
                  : vous pouvez autoriser le <strong>remboursement week-end sans case</strong>. Sinon, choisissez une{' '}
                  <strong>date du trajet</strong> un samedi ou un dimanche : la case orange apparaît <strong>sous la date</strong>.
                  La <strong>période autorisée</strong> (date de début / date de fin) se règle dans la même fiche utilisateur,
                  pas sur ce formulaire. Les km et l’indemnité sont comptés sur la <strong>date du trajet</strong>.
                </p>
                {userKmRules.autoriserDuplicationSaisie && lastTrajetRow && vehUsers.length > 0 && (
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, justifySelf: 'start' }}
                    onClick={duplicateLastTrajetIntoForm}
                  >
                    Dupliquer le dernier trajet saisi
                  </button>
                )}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 14,
                    alignItems: 'flex-end',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      fontSize: 12,
                      fontWeight: 600,
                      minWidth: 160,
                    }}
                  >
                    Date du trajet
                    <input
                      type="date"
                      style={S.inp}
                      min={dateTrajetMinRembIkConducteur || undefined}
                      value={form.dateTrajet}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          dateTrajet: e.target.value,
                          weekendDerogation: false,
                        }))
                      }
                    />
                  </label>
                </div>

                {/* Case week-end : uniquement sous la date, avant les autres champs */}
                {formDateRaw.length >= 10 && formDateIsWeekend && weekendNeedsCheckbox && (
                  <label
                    id="frais-km-case-weekend"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: '2px solid rgba(245, 158, 11, 0.65)',
                      background: 'rgba(245, 158, 11, 0.12)',
                      cursor: 'pointer',
                      fontSize: 13,
                      lineHeight: 1.45,
                      maxWidth: 560,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.weekendDerogation}
                      onChange={(e) => setForm((f) => ({ ...f, weekendDerogation: e.target.checked }))}
                      style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                      aria-describedby="frais-km-weekend-help"
                    />
                    <span id="frais-km-weekend-help">
                      <strong>Autorisation exceptionnelle week-end</strong> — cochez ici pour autoriser ce trajet un
                      samedi ou un dimanche (trace « dérog. » dans l’historique).
                    </span>
                  </label>
                )}
                {formDateRaw.length >= 10 && formDateIsWeekend && !weekendNeedsCheckbox && (
                  <p
                    style={{
                      fontSize: 12,
                      margin: 0,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                      maxWidth: 560,
                    }}
                  >
                    <strong>Remboursement week-end possible</strong> (votre règle personnelle) : pas de case à cocher —
                    vous pouvez enregistrer ce trajet un samedi ou un dimanche comme en semaine.
                  </p>
                )}
                {formDateRaw.length >= 10 && !formDateIsWeekend && (
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, paddingLeft: 2 }}>
                    Jour en semaine : pas de case à cocher. Pour un week-end, changez la date ci-dessus.
                  </p>
                )}
                {formDateRaw.length > 0 && formDateRaw.length < 10 && (
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, paddingLeft: 2 }}>
                    Terminez la date : la case week-end apparaîtra ici si vous choisissez un samedi ou un dimanche.
                  </p>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))',
                    gap: 12,
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Conducteur
                    <select
                      style={S.inp}
                      value={form.refKey}
                      onChange={(e) => setForm((f) => ({ ...f, refKey: e.target.value }))}
                    >
                      {vehUsers.map((u) => (
                        <option key={`${u.refType}:${u.refIndex}`} value={`${u.refType}:${u.refIndex}`}>
                          {u.label} ({u.puissanceFiscaleCV} CV)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Distance (km)
                    <input
                      style={S.inp}
                      inputMode="decimal"
                      value={form.distanceKm}
                      onChange={(e) => setForm((f) => ({ ...f, distanceKm: e.target.value }))}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Type
                    <select
                      style={S.inp}
                      value={form.type}
                      onChange={(e) => {
                        const t = e.target.value;
                        setForm((f) => ({
                          ...f,
                          type: t,
                          sensTrajet: t === 'pro' ? f.sensTrajet : 'aller_simple',
                        }));
                      }}
                    >
                      <option value="pro">Professionnel</option>
                      <option value="perso">Personnel</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Heure (optionnel)
                    <input
                      style={S.inp}
                      placeholder="08:30"
                      value={form.heure}
                      onChange={(e) => setForm((f) => ({ ...f, heure: e.target.value }))}
                    />
                  </label>
                </div>
                {conducteurNouveauTrajet &&
                /^\d{4}-\d{2}-\d{2}$/.test(
                  String(conducteurNouveauTrajet.dateDebutRemboursementFraisKm || '').trim()
                ) ? (
                  <p
                    style={{
                      fontSize: 12,
                      margin: '0 0 12px',
                      lineHeight: 1.5,
                      color: 'var(--nv-muted)',
                      maxWidth: 640,
                    }}
                  >
                    <strong>Date début remboursement frais kilométriques</strong> (vue Véhicules) : aucun trajet{' '}
                    <strong>professionnel ni personnel</strong> avant le{' '}
                    <strong>
                      {formatDateFrDepuisYmd(
                        String(conducteurNouveauTrajet.dateDebutRemboursementFraisKm || '').trim().split('T')[0]
                      )}
                    </strong>{' '}
                    pour ce conducteur. Le calendrier ci-dessus ne propose pas de date antérieure lorsque c’est possible
                    dans le navigateur.
                  </p>
                ) : null}
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, maxWidth: 440 }}>
                  Sens du trajet (indemnités professionnelles)
                  <select
                    style={S.inp}
                    value={form.sensTrajet}
                    disabled={form.type !== 'pro'}
                    onChange={(e) => setForm((f) => ({ ...f, sensTrajet: e.target.value }))}
                  >
                    <option value="aller_simple">Aller simple</option>
                    <option value="aller_retour">Aller-retour (km × 2 pour l’IK)</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, maxWidth: 720 }}>
                  Commentaires (optionnel)
                  <textarea
                    style={{ ...S.inp, minHeight: 72, resize: 'vertical' }}
                    rows={3}
                    value={form.commentaires}
                    onChange={(e) => setForm((f) => ({ ...f, commentaires: e.target.value }))}
                  />
                </label>
                {(finitePositiveCap(userKmRules.plafondKmMois) != null ||
                  finitePositiveCap(userKmRules.plafondIndemnitesMois) != null) &&
                  moisConducteurProTotals &&
                  formYm.length === 7 && (
                    <div
                      style={{
                        fontSize: 12,
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--nv-border)',
                        background: 'rgba(13, 148, 136, 0.06)',
                        maxWidth: 720,
                        lineHeight: 1.5,
                      }}
                    >
                      <strong>Plafonds mois {formYm}</strong> — trajets <strong>professionnels</strong>, conducteur
                      sélectionné : cumul actuel{' '}
                      <strong>{moisConducteurProTotals.kmPro.toFixed(1)} km</strong>
                      {finitePositiveCap(userKmRules.plafondKmMois) != null && (
                        <>
                          {' '}
                          / plafond <strong>{finitePositiveCap(userKmRules.plafondKmMois)} km</strong>
                        </>
                      )}
                      {', '}
                      <strong>{moisConducteurProTotals.eurosPro.toFixed(2)} €</strong>
                      {finitePositiveCap(userKmRules.plafondIndemnitesMois) != null && (
                        <>
                          {' '}
                          / plafond <strong>{finitePositiveCap(userKmRules.plafondIndemnitesMois).toFixed(2)} €</strong>
                        </>
                      )}
                      . Les trajets <strong>personnels</strong> ne comptent pas dans ces plafonds.
                    </div>
                  )}
                <p style={{ fontSize: 11, color: 'var(--nv-muted)', margin: 0, maxWidth: 720, lineHeight: 1.45 }}>
                  Adresses : <strong>départ</strong> et <strong>arrivée</strong> sont obligatoires. Les mêmes
                  propositions (trajets déjà enregistrés, siège et établissements du dossier) s’affichent pour les deux
                  champs.
                </p>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    alignItems: 'center',
                  }}
                >
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, fontSize: 12 }}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        adresseDepart: f.adresseArrivee,
                        adresseArrivee: f.adresseDepart,
                      }))
                    }
                  >
                    Échanger départ ↔ arrivée
                  </button>
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, fontSize: 12 }}
                    onClick={() => setForm((f) => ({ ...f, adresseDepart: '', adresseArrivee: '' }))}
                  >
                    Vider les adresses
                  </button>
                </div>
                <datalist id="frais-km-adresses-suggestions">
                  {adresseSuggestions.map((s, i) => (
                    <option key={`frais-km-addr-${i}`} value={s} />
                  ))}
                </datalist>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Départ
                    <input
                      list="frais-km-adresses-suggestions"
                      style={{ ...S.inp, width: '100%', boxSizing: 'border-box' }}
                      value={form.adresseDepart}
                      onChange={(e) => setForm((f) => ({ ...f, adresseDepart: e.target.value }))}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    Arrivée
                    <input
                      list="frais-km-adresses-suggestions"
                      style={{ ...S.inp, width: '100%', boxSizing: 'border-box' }}
                      value={form.adresseArrivee}
                      onChange={(e) => setForm((f) => ({ ...f, adresseArrivee: e.target.value }))}
                    />
                  </label>
                </div>
                <div>
                  <button type="submit" style={S.btnPrimary} disabled={saving || vehUsers.length === 0 || exerciceActifCloture}>
                    Enregistrer le trajet
                  </button>
                </div>
              </form>
            </section>
          )}

          {tab === 'historique' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 12 }}>Historique des trajets</h2>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.5 }}>
                Données du <strong>compte hub</strong> : {kmUserIdentity.nomComplet}
                {kmUserIdentity.identifiant ? <> · {kmUserIdentity.identifiant}</> : null} · ID{' '}
                <code style={{ fontSize: 11 }}>{kmUserIdentity.id}</code>
              </p>
              {exerciceActifCloture ? (
                <div
                  style={{
                    marginBottom: 12,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(148, 163, 184, 0.5)',
                    background: 'rgba(148, 163, 184, 0.1)',
                    color: '#475569',
                  }}
                >
                  <p style={{ fontSize: 12, lineHeight: 1.5, margin: '0 0 8px 0' }}>
                    <strong>Exercice clôturé</strong> — suppression de trajet et saisie sont désactivées ; ouvrez la vue
                    Exercices pour rouvrir le dossier si besoin.
                  </p>
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, fontSize: 12 }}
                    onClick={() => navigate(getDashboardModuleHref('exercices'))}
                  >
                    Ouvrir la vue Exercices
                  </button>
                </div>
              ) : null}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 12 }}>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={histAllMonths}
                    onChange={(e) => setHistAllMonths(e.target.checked)}
                  />
                  Tous les mois de l’année
                </label>
                {!histAllMonths && (
                  <label
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      ...(exerciceActifCloture ? { color: 'var(--nv-muted)' } : {}),
                    }}
                  >
                    Mois affiché{' '}
                    <select
                      style={{
                        ...S.inp,
                        marginLeft: 8,
                        minWidth: 220,
                        ...(exerciceActifCloture
                          ? {
                              color: '#64748b',
                              backgroundColor: 'rgba(148, 163, 184, 0.14)',
                              borderColor: 'rgba(148, 163, 184, 0.45)',
                            }
                          : {}),
                      }}
                      value={gridYm}
                      onChange={(e) => setGridYm(e.target.value)}
                    >
                      {moisGrilleOptions.map((ym) => (
                        <option
                          key={ym}
                          value={ym}
                          style={
                            exerciceActifCloture
                              ? { color: '#64748b', backgroundColor: '#f1f5f9' }
                              : undefined
                          }
                        >
                          {formatMoisFrDepuisYm(ym)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <span style={{ fontSize: 12, color: 'var(--nv-muted)', lineHeight: 1.45 }}>
                  Année civile pour « tous les mois » : <strong>{filterYear}</strong> (d’après le mois affiché — exercice
                  bandeau 📊).
                </span>
              </div>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Début</th>
                      <th style={S.th}>Fin</th>
                      <th style={S.th}>WE</th>
                      <th style={S.th}>Conducteur</th>
                      <th style={S.th}>Km saisis</th>
                      <th style={S.th}>Sens</th>
                      <th style={S.th}>Type</th>
                      <th style={S.th}>Remb. (pro)</th>
                      <th style={S.th}>Départ → arrivée</th>
                      <th style={S.th}>Commentaire</th>
                      <th style={S.th} />
                    </tr>
                  </thead>
                  <tbody>
                    {flatRowsHistorique.map((r) => (
                      <tr key={r.rowKey}>
                        <td style={S.td}>{formatDateFrDepuisYmd(r.dateStr)}</td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {r.dateFin ? formatDateFrDepuisYmd(r.dateFin) : '—'}
                        </td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {r.isWeekendDay ? (
                            r.derogationWeekEnd ? (
                              <span title="Saisie week-end autorisée par case à cocher">dérog.</span>
                            ) : (
                              <span style={{ color: '#b45309' }}>—</span>
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td style={S.td}>{r.userLabel}</td>
                        <td style={S.td}>
                          {r.distanceKm}
                          {r.type === 'pro' && r.sensTrajet === 'aller_retour' ? (
                            <span style={{ fontSize: 11, color: 'var(--nv-muted)' }}> (eff. {r.distanceKmEffectif})</span>
                          ) : null}
                        </td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {r.type === 'pro' ? (r.sensTrajet === 'aller_retour' ? 'A/R' : 'AS') : '—'}
                        </td>
                        <td style={S.td}>{r.type}</td>
                        <td style={S.td}>
                          {r.horsFenetreDebutRemboursementIk ? (
                            <span
                              style={{ color: 'var(--nv-muted)', fontSize: 12 }}
                              title="Date du trajet avant le début de remboursement IK du véhicule : exclu des totaux de l’onglet Trajets & indemnités."
                            >
                              —
                            </span>
                          ) : r.remboursement != null ? (
                            `${r.remboursement.toFixed(2)} €`
                          ) : (
                            '—'
                          )}
                        </td>
                        <td style={{ ...S.td, fontSize: 12, color: 'var(--nv-muted)' }}>
                          {[r.adresseDepart, r.adresseArrivee].filter(Boolean).join(' → ') || '—'}
                        </td>
                        <td style={{ ...S.td, fontSize: 12, maxWidth: 200 }}>{r.commentaires || '—'}</td>
                        <td style={S.td}>
                          <button
                            type="button"
                            style={NV.btnGhost}
                            disabled={saving || moisVerrouilles.includes(r.dateStr.slice(0, 7)) || exerciceActifCloture}
                            onClick={() => onDelete(r.rowKey)}
                            title={
                              moisVerrouilles.includes(r.dateStr.slice(0, 7))
                                ? 'Mois verrouillé (paiement)'
                                : undefined
                            }
                          >
                            Supprimer
                          </button>
                        </td>
                      </tr>
                    ))}
                    {flatRowsHistorique.length === 0 && (
                      <tr>
                        <td style={S.td} colSpan={11}>
                          Aucun trajet pour ce filtre.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'decloture' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 10 }}>Demandes de déclôture</h2>
              {exerciceActifCloture ? (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid rgba(148, 163, 184, 0.55)',
                    background: 'rgba(148, 163, 184, 0.12)',
                    color: '#475569',
                  }}
                >
                  <p style={{ fontSize: 13, lineHeight: 1.55, margin: '0 0 10px 0' }}>
                    <strong>Exercice clôturé</strong> — aucune demande ni traitement n’est possible ici tant que le
                    dossier reste clôturé. Rouvrez l’exercice dans la vue Exercices si vous devez à nouveau modifier les IK.
                  </p>
                  <button
                    type="button"
                    style={{ ...NV.btnOutline, fontSize: 12 }}
                    onClick={() => navigate(getDashboardModuleHref('exercices'))}
                  >
                    Ouvrir la vue Exercices
                  </button>
                </div>
              ) : null}
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 16, maxWidth: 720, lineHeight: 1.55 }}>
                Lorsqu’un mois est marqué comme <strong>payé</strong> (verrouillage), utilisez une demande pour rouvrir
                la saisie après accord interne. Traitement : acceptée ou refusée (décision locale enregistrée dans le
                dossier). <strong>Accepter</strong> une demande (déverrouillage) est réservé aux comptes{' '}
                <strong>administrateur</strong> ; tout compte peut déposer une demande ou <strong>refuser</strong>. Chaque
                demande enregistre le <strong>nom</strong>, l’<strong>identifiant</strong> et l’<strong>ID</strong> du
                demandeur ; chaque décision enregistre l’agent qui traite.
              </p>
              {!isAdminSession && user?.id && (
                <div
                  style={{
                    ...NV.banner,
                    marginBottom: 16,
                    background: 'rgba(245, 158, 11, 0.12)',
                    borderColor: 'rgba(245, 158, 11, 0.4)',
                  }}
                >
                  <strong>Déverrouillage</strong> : seul un utilisateur connecté en tant qu’
                  <strong>administrateur</strong> peut accepter une demande (déclôture effective) ou retirer le verrou (×)
                  dans « Trajets & indemnités ». Avec votre session actuelle, vous pouvez soumettre des demandes et{' '}
                  <strong>refuser</strong> une demande en attente.
                </div>
              )}

              <h3 style={{ ...NV.sectionTitle, marginBottom: 8 }}>Mois concernés (plusieurs sélections possibles)</h3>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.5 }}>
                Cochez un ou plusieurs mois <strong>déjà clôturés</strong> (IK marqués comme versés). Une demande distincte
                est créée pour chaque mois coché, avec le même motif. Le <strong>déverrouillage effectif</strong> (retrait
                du verrou ou acceptation d’une demande) est réservé aux <strong>administrateurs</strong> et exige{' '}
                <strong>deux confirmations</strong> successives.
              </p>
              <div
                style={{
                  marginBottom: 16,
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--nv-border)',
                  background: 'rgba(239, 68, 68, 0.06)',
                }}
              >
                {moisCloturesSorted.length === 0 ? (
                  <span style={{ fontSize: 13, color: 'var(--nv-muted)' }}>
                    Aucun mois clôturé : verrouillez d’abord un mois dans « Trajets & indemnités » (verrouillage paiement)
                    pour pouvoir soumettre une demande ici.
                  </span>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>
                        {declMoisSelectionnes.length} mois sélectionné{declMoisSelectionnes.length > 1 ? 's' : ''} sur{' '}
                        {moisCloturesSorted.length}
                      </span>
                      <button
                        type="button"
                        style={NV.btnOutline}
                        disabled={exerciceActifCloture}
                        onClick={() => setDeclMoisSelectionnes([...moisCloturesSorted])}
                      >
                        Tout sélectionner
                      </button>
                      <button
                        type="button"
                        style={NV.btnGhost}
                        disabled={exerciceActifCloture}
                        onClick={() => setDeclMoisSelectionnes([])}
                      >
                        Effacer la sélection
                      </button>
                    </div>
                    <div
                      role="group"
                      aria-label="Mois clôturés à inclure dans la demande"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                        gap: 8,
                        maxHeight: 220,
                        overflowY: 'auto',
                      }}
                    >
                      {moisCloturesSorted.map((ym) => {
                        const checked = declMoisSelectionnes.includes(ym);
                        return (
                          <label
                            key={ym}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                              padding: '10px 12px',
                              borderRadius: 10,
                              border: checked ? '2px solid rgba(13, 148, 136, 0.55)' : '1px solid rgba(185, 28, 28, 0.25)',
                              background: '#fff',
                              cursor: exerciceActifCloture ? 'not-allowed' : 'pointer',
                              fontSize: 13,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={exerciceActifCloture}
                              onChange={() =>
                                setDeclMoisSelectionnes((prev) =>
                                  prev.includes(ym) ? prev.filter((x) => x !== ym) : [...prev, ym].sort()
                                )
                              }
                              style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                            />
                            <span>
                              <span style={{ fontWeight: 700, display: 'block' }}>{formatMoisFrDepuisYm(ym)}</span>
                              <span
                                style={{
                                  fontSize: 11,
                                  color: 'var(--nv-muted)',
                                  fontFamily: 'ui-monospace, monospace',
                                }}
                              >
                                {ym}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 16, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--nv-border)', background: 'rgba(15,23,42,.02)' }}>
                <strong>Demandeur actuel</strong> : {kmUserIdentity.nomComplet}
                {kmUserIdentity.identifiant ? <> · {kmUserIdentity.identifiant}</> : null} · ID{' '}
                <code style={{ fontSize: 11 }}>{kmUserIdentity.id}</code>
              </p>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr',
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Motif (identique pour chaque mois coché)
                  <select
                    style={S.inp}
                    value={declMotifPreset}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDeclMotifPreset(v);
                      if (v !== 'autre') setDeclForm({ motif: '' });
                    }}
                  >
                    <option value="">— Choisir un motif —</option>
                    {MOTIFS_DECLATURE_PREDEF.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                    <option value="autre">Autre (saisie libre, min. 8 caractères)</option>
                  </select>
                </label>
                {declMotifPreset === 'autre' ? (
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    Précisez le motif
                    <textarea
                      style={{ ...S.inp, minHeight: 88, resize: 'vertical' }}
                      placeholder="Décrivez la raison de la demande de déclôture (au moins 8 caractères)…"
                      value={declForm.motif}
                      onChange={(e) => setDeclForm((d) => ({ ...d, motif: e.target.value }))}
                      rows={4}
                    />
                  </label>
                ) : null}
                {declMotifPreset && declMotifPreset !== 'autre' ? (
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.5 }}>
                    <strong>Texte enregistré</strong> sur chaque demande :{' '}
                    {MOTIFS_DECLATURE_PREDEF.find((x) => x.id === declMotifPreset)?.text}
                  </p>
                ) : null}
              </div>
              <button type="button" style={S.btnPrimary} disabled={saving || exerciceActifCloture} onClick={submitDecloture}>
                Soumettre la ou les demandes
              </button>

              <h3 style={{ ...NV.sectionTitle, marginTop: 24, marginBottom: 10 }}>Suivi</h3>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Mois</th>
                      <th style={S.th}>Motif</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th}>Acteurs</th>
                      <th style={S.th}>Créée le</th>
                      <th style={S.th} />
                    </tr>
                  </thead>
                  <tbody>
                    {[...declotureRequests].reverse().map((r) => (
                      <tr key={r.id}>
                        <td style={S.td}>
                          <div style={{ fontWeight: 600 }}>{formatMoisFrDepuisYm(r.yyyyMm)}</div>
                          <div style={{ fontSize: 11, color: 'var(--nv-muted)', fontFamily: 'ui-monospace, monospace' }}>
                            {r.yyyyMm}
                          </div>
                        </td>
                        <td style={{ ...S.td, maxWidth: 220 }}>{r.motif}</td>
                        <td style={S.td}>{r.statut || 'en_attente'}</td>
                        <td style={{ ...S.td, fontSize: 12, maxWidth: 280, verticalAlign: 'top' }}>
                          <div style={{ marginBottom: 6 }}>
                            <strong>Dépôt</strong> : {r.createurNomComplet || '—'}
                            {r.createurIdentifiant ? (
                              <div style={{ color: 'var(--nv-muted)' }}>{r.createurIdentifiant}</div>
                            ) : null}
                            {r.createurUserId ? (
                              <div style={{ color: 'var(--nv-muted)', fontSize: 11 }}>ID {r.createurUserId}</div>
                            ) : null}
                            {r.createurUserType ? (
                              <div style={{ color: 'var(--nv-muted)', fontSize: 11 }}>
                                {r.createurUserType === 'compteEtablissement'
                                  ? 'Compte établissement'
                                  : r.createurUserType === 'administrateur'
                                    ? 'Administrateur'
                                    : r.createurUserType}
                              </div>
                            ) : null}
                          </div>
                          {r.statut !== 'en_attente' && (r.traiteParNomComplet || r.traiteLe) && (
                            <div style={{ borderTop: '1px solid var(--nv-border)', paddingTop: 6 }}>
                              <strong>Traitement</strong> : {r.traiteParNomComplet || '—'}
                              {r.traiteParIdentifiant ? (
                                <div style={{ color: 'var(--nv-muted)' }}>{r.traiteParIdentifiant}</div>
                              ) : null}
                              {r.traiteParUserId ? (
                                <div style={{ color: 'var(--nv-muted)', fontSize: 11 }}>ID {r.traiteParUserId}</div>
                              ) : null}
                              {r.traiteLe ? (
                                <div style={{ fontSize: 11, color: 'var(--nv-muted)' }}>
                                  {new Date(r.traiteLe).toLocaleString('fr-FR')}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {r.createdAt ? new Date(r.createdAt).toLocaleString('fr-FR') : '—'}
                        </td>
                        <td style={S.td}>
                          {r.statut === 'en_attente' && (
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                style={NV.btnOutline}
                                disabled={!isAdminSession || exerciceActifCloture}
                                title={
                                  exerciceActifCloture
                                    ? 'Exercice clôturé — ouvrez la vue Exercices'
                                    : !isAdminSession
                                      ? 'Réservé aux comptes administrateur'
                                      : 'Déverrouiller après double confirmation'
                                }
                                onClick={() => setStatutDecl(r.id, 'acceptee')}
                              >
                                Accepter
                              </button>
                              <button
                                type="button"
                                style={NV.btnGhost}
                                disabled={exerciceActifCloture}
                                onClick={() => setStatutDecl(r.id, 'refusee')}
                              >
                                Refuser
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {declotureRequests.length === 0 && (
                      <tr>
                        <td colSpan={6} style={S.td}>
                          Aucune demande.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginTop: 12 }}>
                Après <strong>acceptation</strong> par un <strong>administrateur</strong>, le mois est{' '}
                <strong>retiré automatiquement</strong> du verrouillage (double confirmation au moment de l’acceptation).
                Le retrait direct du verrou (×) dans « Trajets & indemnités » est également réservé aux administrateurs.
              </p>
            </section>
          )}

          {tab === 'vehicules' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 12 }}>Mes véhicules (carte grise)</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 8, lineHeight: 1.5 }}>
                Parc vu pour le compte <strong>{kmUserIdentity.nomComplet}</strong> (ID{' '}
                <code style={{ fontSize: 12 }}>{kmUserIdentity.id}</code>).
              </p>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 16 }}>
                Aperçu du parc rattaché à l’exercice pour le barème IK. Édition complète dans la vue Véhicules.
              </p>
              <div style={{ display: 'grid', gap: 14 }}>
                {vehItems.map((it, idx) => {
                  const v = it.vehicle || {};
                  const who = it.isDirigeant
                    ? 'Dirigeant'
                    : [it.prenom, it.nom].filter(Boolean).join(' ') || `Associé ${idx}`;
                  return (
                    <div
                      key={`${v.codeInterne || idx}-${who}`}
                      style={{
                        border: '1px solid var(--nv-border)',
                        borderRadius: 14,
                        padding: 16,
                        background: 'rgba(15,23,42,.02)',
                      }}
                    >
                      <div style={{ fontWeight: 800, marginBottom: 8 }}>{who}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8, fontSize: 13 }}>
                        <div>
                          <span style={{ color: 'var(--nv-muted)' }}>Immat.</span> {v.immatriculation || '—'}
                        </div>
                        <div>
                          <span style={{ color: 'var(--nv-muted)' }}>Marque / modèle</span>{' '}
                          {[v.marque, v.modele].filter(Boolean).join(' ') || '—'}
                        </div>
                        <div>
                          <span style={{ color: 'var(--nv-muted)' }}>Puissance fiscale</span> {v.puissanceFiscaleCV || 0}{' '}
                          CV
                        </div>
                        <div>
                          <span style={{ color: 'var(--nv-muted)' }}>Énergie</span> {v.energieVehicule || '—'}
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <span style={{ color: 'var(--nv-muted)' }}>
                            Date de début remboursement frais kilométriques
                          </span>
                          {v.dateDebutRemboursementFraisKm ? (
                            <>
                              <div style={{ fontWeight: 700, marginTop: 4 }}>
                                {formatDateFrDepuisYmd(v.dateDebutRemboursementFraisKm)}
                              </div>
                              <div
                                style={{
                                  fontSize: 11,
                                  color: 'var(--nv-muted)',
                                  fontFamily: 'ui-monospace, monospace',
                                  marginTop: 2,
                                }}
                              >
                                {String(v.dateDebutRemboursementFraisKm).trim().split('T')[0]}
                              </div>
                            </>
                          ) : (
                            <div style={{ marginTop: 4, color: 'var(--nv-muted)' }}>
                              Non renseignée — saisie dans la vue Véhicules ; sans date, aucune limite de début pour les
                              IK professionnelles.
                            </div>
                          )}
                        </div>
                        <div>
                          <span style={{ color: 'var(--nv-muted)' }}>Kilométrage</span> {v.kilometrageVehicule ?? 0} km
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" style={{ ...S.btnPrimary, marginTop: 16 }} onClick={() => navigate(getDashboardModuleHref('vehicules'))}>
                Ouvrir la vue Véhicules
              </button>
            </section>
          )}

          {tab === 'regles' && (
            <section style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 12 }}>Mes règles personnelles</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 14, lineHeight: 1.55 }}>
                Options <strong>par utilisateur</strong> (champ <code>fraisKmUserRules</code> sur votre compte
                administrateur). Elles s’appliquent à ce navigateur après enregistrement. Compte concerné :{' '}
                <strong>{kmUserIdentity.nomComplet}</strong>
                {kmUserIdentity.identifiant ? <> ({kmUserIdentity.identifiant})</> : null} — ID{' '}
                <code style={{ fontSize: 12 }}>{kmUserIdentity.id}</code>.
              </p>
              {!isAdminSession && (
                <div style={{ ...NV.banner, marginBottom: 14 }}>
                  Modification réservée aux comptes <strong>administrateur</strong>. Les valeurs affichées sont les
                  paramètres par défaut.
                </div>
              )}
              <div style={{ display: 'grid', gap: 12, marginBottom: 16, maxWidth: 560 }}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={!!rulesDraft.vehiculeObligatoire}
                    disabled={!isAdminSession}
                    onChange={(e) =>
                      setRulesDraft((d) => ({ ...d, vehiculeObligatoire: e.target.checked }))
                    }
                    style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                  />
                  <span>
                    <strong>Véhicule obligatoire</strong> — rappel renforcé (bannière rouge) tant qu’aucun véhicule n’est
                    déclaré dans « Véhicules ».
                  </span>
                </label>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={!!rulesDraft.rappelTrajetsQuotidien}
                    disabled={!isAdminSession}
                    onChange={(e) =>
                      setRulesDraft((d) => ({ ...d, rappelTrajetsQuotidien: e.target.checked }))
                    }
                    style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                  />
                  <span>
                    <strong>Rappel trajets quotidien</strong> — notification toast les jours ouvrés, et encart visible
                    dans l’onglet <strong>« Trajets & indemnités »</strong> (état du jour, lien vers Nouveau trajet).
                  </span>
                </label>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={!!rulesDraft.remboursementWeekendPossible}
                    disabled={!isAdminSession}
                    onChange={(e) =>
                      setRulesDraft((d) => ({ ...d, remboursementWeekendPossible: e.target.checked }))
                    }
                    style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                  />
                  <span>
                    <strong>Remboursement week-end possible</strong> — saisie samedi / dimanche <strong>sans</strong> case
                    d’exception (sinon la case sous la date reste obligatoire).
                  </span>
                </label>
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={!!rulesDraft.autoriserDuplicationSaisie}
                    disabled={!isAdminSession}
                    onChange={(e) =>
                      setRulesDraft((d) => ({ ...d, autoriserDuplicationSaisie: e.target.checked }))
                    }
                    style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
                  />
                  <span>
                    <strong>Autoriser la duplication</strong> — affiche le bouton « Dupliquer le dernier trajet saisi » dans
                    « Nouveau trajet ».
                  </span>
                </label>
              </div>
              <div
                style={{
                  display: 'grid',
                  gap: 14,
                  marginBottom: 16,
                  maxWidth: 560,
                  paddingTop: 12,
                  borderTop: '1px solid var(--nv-border)',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>Période autorisée pour les trajets (fiche utilisateur)</div>
                <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.5 }}>
                  Optionnel. Si vous renseignez une <strong>date de début</strong> et/ou une <strong>date de fin</strong>, seules
                  les dates du trajet comprises dans cet intervalle (inclus) pourront être enregistrées dans « Nouveau trajet ».
                  Laisser les deux champs vides = pas de filtre sur la date du trajet (hors limites de l’exercice et mois
                  validés).
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Date de début
                    <input
                      type="date"
                      disabled={!isAdminSession}
                      style={S.inp}
                      value={rulesDraft.fraisKmDeclarationPeriodeDebut || ''}
                      onChange={(e) =>
                        setRulesDraft((d) => ({ ...d, fraisKmDeclarationPeriodeDebut: e.target.value }))
                      }
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Date de fin
                    <input
                      type="date"
                      disabled={!isAdminSession}
                      style={S.inp}
                      value={rulesDraft.fraisKmDeclarationPeriodeFin || ''}
                      onChange={(e) =>
                        setRulesDraft((d) => ({ ...d, fraisKmDeclarationPeriodeFin: e.target.value }))
                      }
                    />
                  </label>
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gap: 12,
                  marginBottom: 16,
                  maxWidth: 560,
                  paddingTop: 12,
                  borderTop: '1px solid var(--nv-border)',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>Agenda — calendrier fiscal</div>
                <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.5 }}>
                  Réglage des <strong>samedis et dimanches</strong> dans la vue <strong>Calendrier fiscal</strong>{' '}
                  (grille mensuelle). Les trajets IK restent gérés dans « Frais kilométriques ».
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="calWeekendMode"
                      checked={(rulesDraft.calendrierWeekendMode || 'weekend_ferme') === 'weekend_ferme'}
                      disabled={!isAdminSession}
                      onChange={() => setRulesDraft((d) => ({ ...d, calendrierWeekendMode: 'weekend_ferme' }))}
                    />
                    <span>
                      <strong>Week-end mis en évidence</strong> (style « pas de saisie » sur le visuel)
                    </span>
                  </label>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="calWeekendMode"
                      checked={(rulesDraft.calendrierWeekendMode || 'weekend_ferme') === 'weekend_ouvert'}
                      disabled={!isAdminSession}
                      onChange={() => setRulesDraft((d) => ({ ...d, calendrierWeekendMode: 'weekend_ouvert' }))}
                    />
                    <span>
                      <strong>Week-end comme les autres jours</strong> (même apparence que lundi–vendredi)
                    </span>
                  </label>
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gap: 14,
                  marginBottom: 16,
                  maxWidth: 520,
                  paddingTop: 12,
                  borderTop: '1px solid var(--nv-border)',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>Plafonds par conducteur (mois calendrier)</div>
                <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.5 }}>
                  Chaque conducteur du parc (dirigeant ou associé) est limité sur les trajets{' '}
                  <strong>professionnels</strong> du mois civil correspondant à la date du trajet. Laisser vide = pas de
                  plafond.
                </p>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  Plafond km professionnels / mois
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={!isAdminSession}
                    style={S.inp}
                    value={rulesDraft.plafondKmMois ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      setRulesDraft((d) => ({
                        ...d,
                        plafondKmMois: v === '' ? null : parseFloat(v.replace(',', '.')),
                      }));
                    }}
                    placeholder="Illimité"
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  Plafond indemnités (€) / mois
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={!isAdminSession}
                    style={S.inp}
                    value={rulesDraft.plafondIndemnitesMois ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      setRulesDraft((d) => ({
                        ...d,
                        plafondIndemnitesMois: v === '' ? null : parseFloat(v.replace(',', '.')),
                      }));
                    }}
                    placeholder="Illimité"
                  />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                <button
                  type="button"
                  style={S.btnPrimary}
                  disabled={!isAdminSession || saving}
                  onClick={saveUserKmRules}
                >
                  Enregistrer mes règles
                </button>
                <button
                  type="button"
                  style={NV.btnOutline}
                  disabled={!isAdminSession}
                  onClick={() => setRulesDraft({ ...userKmRules })}
                >
                  Annuler les changements
                </button>
              </div>

              <h2 style={{ ...NV.sectionTitle, marginTop: 28, marginBottom: 12 }}>Règles de remboursement</h2>
              <ul style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--nv-ink-soft)', paddingLeft: 20, maxWidth: 800 }}>
                <li>
                  <strong>Règles par utilisateur</strong> (section ci-dessus « Mes règles personnelles ») : véhicule
                  obligatoire, rappel trajets quotidien, remboursement week-end possible (sans case d’exception), autoriser
                  la duplication du dernier trajet, <strong>période autorisée</strong> (date de début / date de fin) pour la
                  saisie des trajets, plafonds mensuels optionnels (km pro et indemnités €) par conducteur.
                </li>
                <li>
                  <strong>Barème kilométrique</strong> (voiture) : tranches cumulées sur un équivalent annuel de{' '}
                  {NB_JOURS_OUVRES_AN} jours ouvrés pour ramener un trajet journalier à une indemnité « au jour ».
                </li>
                <li>
                  Tranches de distance cumulée : jusqu’à {TRANCHE_1_MAX_KM} km (taux 1), puis jusqu’à{' '}
                  {TRANCHE_2_MAX_KM} km (taux 2 + forfait), au‑delà (taux 3).
                </li>
                <li>
                  <strong>Professionnel</strong> : indemnité calculée selon la puissance fiscale (CV) du véhicule du
                  conducteur. <strong>Personnel</strong> : suivi des km sans indemnité.
                </li>
                <li>
                  <strong>Utilisateurs : week-end</strong> — par défaut, pas de trajet un <strong>samedi</strong> ou un{' '}
                  <strong>dimanche</strong>. Si l’option <strong>« Remboursement week-end possible »</strong> est activée
                  dans « Mes règles personnelles », aucune case n’est requise. Sinon : onglet <strong>« Nouveau trajet »</strong>,
                  date week-end, puis la case orange <strong>« Autorisation exceptionnelle week-end »</strong> sous le
                  champ date ; sans cette case, l’enregistrement est refusé. Trace <strong>dérog.</strong> dans l’historique.
                </li>
                <li>
                  Surcharge mensuelle possible via localStorage <code>fraisKmBareme_YYYY-MM</code> (JSON partiel du
                  barème), comme la vue historique.
                </li>
                <li>
                  Workflow : valider le mois dans « Trajets & indemnités » (grille + barème du mois, confirmation{' '}
                  <strong>OUI</strong> saisie <strong>deux fois</strong>) → saisir les trajets (semaine ; exception WE si
                  besoin) → verrouiller le mois après versement des IK si besoin.
                </li>
              </ul>
              <h3 style={{ ...NV.sectionTitle, marginTop: 20, marginBottom: 10 }}>Barème par défaut (€ / km ou forfait)</h3>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr>
                      <th style={S.th}>CV</th>
                      <th style={S.th}>≤ {TRANCHE_1_MAX_KM} km</th>
                      <th style={S.th}>≤ {TRANCHE_2_MAX_KM} km</th>
                      <th style={S.th}>Au‑delà</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(BAREME_IK_VOITURE).map(([k, row]) => (
                      <tr key={k}>
                        <td style={S.td}>{k === '7plus' ? '7 CV et +' : `${k} CV`}</td>
                        <td style={S.td}>{row.t1} €/km</td>
                        <td style={S.td}>
                          {row.t2.rate} €/km + {row.t2.fixed} €
                        </td>
                        <td style={S.td}>{row.t3} €/km</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
