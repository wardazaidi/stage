/**
 * Saisie ventes — même cycle brouillard → brouillon → comptabilisé que les achats.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import { todayYmdLocal } from './saisieDateFr.js';
import { validateLibelleTiersSaisie } from './fournisseurSaisie.js';
import {
  syncLigneAchatMontants,
  computeTvaFromHt,
  SAISIE_ACHAT_STATUT,
  addComptePlanComptable,
} from './comptabiliteEngine.js';
import {
  ensureAuxiliairesTiers,
  nomTiersFromEntry,
  resolveAuxiliaireForVente,
  syncAuxiliairesToPlanComptable,
} from './comptabiliteAuxiliaires.js';
import {
  findComptePlanAny,
  formatNumeroComptePcg,
  libelleCataloguePcg,
  libelleComptePcg,
  numeroCompteCanonique,
  normalizeNumeroCompte,
  resolveComptePlanParSaisie,
} from './pcgDefaults.js';
import { findCodeTva, isCodeTvaIntracom } from './tvaDefaults.js';
import { defaultCodeTvaId } from './compteProduitTva.js';
import { ymdNormalize } from './saisieDateFr.js';

export const SAISIE_VENTE_STATUT = SAISIE_ACHAT_STATUT;

/** Ordre des champs saisissables (ligne vente). */
export const SAISIE_VENTE_FIELDS = [
  'date',
  'client',
  'numeroFacture',
  'ttc',
  'codeTva',
  'compteProduit',
  'libelle',
];

export function saisieVenteLigneFieldFilled(ligne, fieldId) {
  if (!ligne || !fieldId) return false;
  switch (fieldId) {
    case 'date':
      return Boolean(ymdNormalize(ligne.dateFacture));
    case 'client':
      return Boolean(String(ligne.client ?? '').trim());
    case 'numeroFacture':
      return Boolean(String(ligne.numeroFacture ?? '').trim());
    case 'ttc': {
      const ttc = ligne.ttc;
      return ttc !== '' && ttc != null && Number.isFinite(Number(ttc)) && Number(ttc) !== 0;
    }
    case 'codeTva':
      return Boolean(String(ligne.codeTvaId ?? '').trim());
    case 'compteProduit':
      return Boolean(String(ligne.compteProduit ?? '').trim());
    case 'libelle':
      return Boolean(String(ligne.libelle ?? '').trim());
    default:
      return false;
  }
}

export function newLigneVenteVide(parametres, codesTva) {
  const defaultTva =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  const compteProduitDefault = String(parametres?.compteProduitDefault || '70700020').trim();
  return {
    id: newId('vte'),
    dateFacture: todayYmdLocal(),
    client: '',
    numeroFacture: '',
    ttc: '',
    ht: '',
    codeTvaId: defaultTva?.id || defaultCodeTvaId(codesTva),
    compteProduit: compteProduitDefault,
    libelle: '',
    statut: SAISIE_VENTE_STATUT.BROUILLARD,
    ecritureId: null,
    auxiliaireClientId: null,
    compteClientAux: '',
  };
}

export function libelleEcritureEffectifVente(ligne) {
  const saisi = String(ligne?.libelle ?? '').trim();
  if (saisi) return saisi;
  return String(ligne?.client || '').trim();
}

export function ensureCompteProduitInPlan(compta, numero, libelle) {
  const num = normalizeNumeroCompte(numero);
  if (!num) return { ok: false, message: 'Numéro de compte requis' };
  if (!num.startsWith('7')) {
    return { ok: false, message: 'Le compte produit doit être en classe 7.' };
  }
  const plan = compta.planComptable || [];
  const resolved = resolveComptePlanParSaisie(plan, num, { classePrefix: '7' });
  if (resolved) {
    return { ok: true, compte: resolved, created: false, normalized: true };
  }
  const inPlan = findComptePlanAny(plan, num);
  if (inPlan) {
    return { ok: true, compte: inPlan, created: false, normalized: false };
  }
  const lib =
    String(libelle || '').trim() ||
    libelleComptePcg(plan, num) ||
    libelleCataloguePcg(num) ||
    `Produit ${num}`;
  const r = addComptePlanComptable(compta, { numero: num, libelle: lib, classe: '7' });
  if (!r.ok) return r;
  return { ok: true, compte: r.compte, created: true, normalized: false };
}

export function buildEcritureFromVente(ligne, compta) {
  const ligneMontants = syncLigneAchatMontants(ligne, compta.codesTva);
  const aux = resolveAuxiliaireForVente(compta, ligneMontants);
  const codeTvaId = ligneMontants.codeTvaId || aux?.codeTvaId;
  const codeTva = findCodeTva(compta.codesTva, codeTvaId);
  if (!codeTva) throw new Error('Code TVA invalide');
  const ht = round2(ligneMontants.ht);
  if (ht <= 0) throw new Error('Montant TTC invalide');
  const tva = computeTvaFromHt(ht, codeTva.taux);
  const ttc = round2(ligneMontants.ttc) || round2(ht + tva);
  const p = compta.parametres || {};
  const compteProduit = String(ligne.compteProduit || aux?.compteContrepartie || '').trim();
  if (!compteProduit) throw new Error('Compte produit requis — saisissez-le sur la ligne vente.');
  if (!compteProduit.startsWith('7')) {
    throw new Error('Le compte produit doit être en classe 7.');
  }
  const compteClient = String(
    aux?.numero || ligne.compteClientAux || p.compteClient || '411000',
  ).trim();
  const journalId = compta.journalVentesId || compta.journaux?.find((j) => j.code === 'VTE')?.id;
  const journalRef = (compta.journaux || []).find((j) => j.id === journalId);
  const pieceSuffix = String(ligne.id || '')
    .replace(/^.*-/, '')
    .slice(-8);
  const piece = pieceSuffix ? `VTE-${pieceSuffix}` : `VTE-${Date.now()}`;
  const libelle = libelleEcritureEffectifVente(ligne) || 'Vente';
  const intracom = isCodeTvaIntracom(codeTva);
  const planRef = compta.planComptable || [];
  const ligneCompte = (num) =>
    numeroCompteCanonique(planRef, num) || formatNumeroComptePcg(num);
  const lignes = [
    {
      compteNumero: ligneCompte(compteClient),
      libelle: nomTiersFromEntry(aux) || ligne.client || libelle,
      debit: intracom && tva > 0 ? ht : ttc,
      credit: 0,
    },
    { compteNumero: ligneCompte(compteProduit), libelle, debit: 0, credit: ht },
  ];
  if (tva > 0) {
    lignes.push({
      compteNumero: ligneCompte(codeTva.compteTvaCollectee || '445710'),
      libelle: `TVA ${codeTva.taux} % — ${codeTva.code}`,
      debit: 0,
      credit: tva,
    });
    if (intracom) {
      lignes.push({
        compteNumero: ligneCompte(codeTva.compteTvaDeductible || '445660'),
        libelle: `TVA déductible intracom — ${codeTva.code}`,
        debit: tva,
        credit: 0,
      });
    }
  }
  const totalDebit = round2(lignes.reduce((s, l) => s + (l.debit || 0), 0));
  const totalCredit = round2(lignes.reduce((s, l) => s + (l.credit || 0), 0));
  if (totalDebit !== totalCredit) throw new Error('Écriture déséquilibrée');
  return {
    id: newId('ecr'),
    journalId,
    journalCode: journalRef?.code || 'VTE',
    journalLibelle: journalRef?.libelle || 'Ventes',
    date: String(ligne.dateFacture || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    numeroFacture: String(ligne.numeroFacture || '').trim(),
    piece,
    libelle,
    source: 'vente',
    sourceId: ligne.id,
    tiersLibelle: nomTiersFromEntry(aux) || ligne.client || '',
    lignes,
    totalDebit,
    totalCredit,
    createdAt: new Date().toISOString(),
  };
}

export function previewEcritureFromVente(compta, ligne) {
  try {
    const draft = JSON.parse(JSON.stringify(compta));
    ensureAuxiliairesTiers(draft);
    let row = { ...ligne };
    const aux = resolveAuxiliaireForVente(draft, row);
    if (aux) {
      row = {
        ...row,
        client: nomTiersFromEntry(aux) || row.client,
        auxiliaireClientId: aux.id,
        compteClientAux: aux.numero,
        compteProduit: row.compteProduit || aux.compteContrepartie || '',
        codeTvaId: row.codeTvaId || aux.codeTvaId,
      };
    }
    const rowSync = syncLigneAchatMontants(row, draft.codesTva);
    const ecriture = buildEcritureFromVente(rowSync, draft);
    const equilibree =
      ecriture.totalDebit === ecriture.totalCredit && ecriture.totalDebit > 0;
    if (!equilibree) return { ok: false, message: 'Écriture déséquilibrée' };
    return { ok: true, ecriture, equilibree: true };
  } catch (e) {
    return { ok: false, message: e.message || String(e) };
  }
}

export function normalizeSaisieVentesStatuts(compta) {
  if (!compta) return compta;
  compta.saisieVentes = (compta.saisieVentes || []).map((l) => {
    if (!l || typeof l !== 'object') return l;
    if (l.statut === SAISIE_VENTE_STATUT.COMPTABILISE || l.ecritureId) {
      return { ...l, statut: SAISIE_VENTE_STATUT.COMPTABILISE };
    }
    if (l.statut === SAISIE_VENTE_STATUT.BROUILLARD) return l;
    if (l.statut === SAISIE_VENTE_STATUT.BROUILLON) {
      return { ...l, ecritureId: l.ecritureId || null };
    }
    return { ...l, statut: SAISIE_VENTE_STATUT.BROUILLARD, ecritureId: null };
  });
  return compta;
}

export function validerLigneVentePourBrouillon(compta, ligne) {
  const errors = [];
  const draft = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(draft);
  let row = syncLigneAchatMontants({ ...ligne }, draft.codesTva);
  if (!String(row.dateFacture || '').slice(0, 10)) errors.push('Date requise');
  const tiersCheck = validateLibelleTiersSaisie(row.client, draft);
  if (!tiersCheck.valid) errors.push(tiersCheck.error || 'Libellé client invalide');
  if (!row.auxiliaireClientId && tiersCheck.valid) {
    errors.push('Validez le libellé client (Entrée) pour créer le compte 411');
  }
  if (round2(row.ttc) <= 0 && round2(row.ht) <= 0) errors.push('Montant TTC requis');
  if (!row.codeTvaId) errors.push('Code TVA requis');
  const cp = String(row.compteProduit || '').trim();
  if (!cp) errors.push('Compte produit requis');
  else if (!cp.startsWith('7')) errors.push('Compte produit : classe 7 requise');
  if (errors.length) return { ok: false, errors, ligne: row };
  const cpRes = ensureCompteProduitInPlan(draft, cp, row.client ? `Vente ${row.client}` : '');
  if (!cpRes.ok) return { ok: false, errors: [cpRes.message || 'Compte produit invalide'], ligne: row };
  row = { ...row, compteProduit: cpRes.compte.numero };
  const preview = previewEcritureFromVente(draft, row);
  if (!preview.ok) {
    return { ok: false, errors: [preview.message || 'Écriture non équilibrée'], ligne: row };
  }
  return { ok: true, errors: [], ligne: row };
}

export function basculerLigneVenteBrouillardEnBrouillon(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieVentes || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) return { ok: false, error: 'Ligne introuvable' };
  const ligne = next.saisieVentes[idx];
  if (ligne.statut !== SAISIE_VENTE_STATUT.BROUILLARD) {
    return { ok: false, error: 'La ligne n’est pas en brouillard' };
  }
  const v = validerLigneVentePourBrouillon(next, ligne);
  if (!v.ok) return { ok: false, errors: v.errors };
  next.saisieVentes[idx] = {
    ...v.ligne,
    statut: SAISIE_VENTE_STATUT.BROUILLON,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

export function basculerBrouillardValideVersBrouillonVentes(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  const errors = [];
  let count = 0;
  for (const ligne of [...(next.saisieVentes || [])]) {
    if (ligne.statut !== SAISIE_VENTE_STATUT.BROUILLARD) continue;
    const r = basculerLigneVenteBrouillardEnBrouillon(next, ligne.id);
    if (r.ok) {
      next = r.compta;
      count += 1;
    } else if (r.errors?.length) {
      errors.push({ ligneId: ligne.id, message: r.errors.join(' · ') });
    } else if (r.error) {
      errors.push({ ligneId: ligne.id, message: r.error });
    }
  }
  return { compta: next, count, errors };
}

export function repasserLigneVenteEnBrouillard(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieVentes || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) return { ok: false, error: 'Ligne introuvable' };
  if (next.saisieVentes[idx].statut !== SAISIE_VENTE_STATUT.BROUILLON) {
    return { ok: false, error: 'Seules les lignes en brouillon peuvent repasser en brouillard' };
  }
  next.saisieVentes[idx] = {
    ...next.saisieVentes[idx],
    statut: SAISIE_VENTE_STATUT.BROUILLARD,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

export function comptabiliserLigneVente(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(next);
  const idx = (next.saisieVentes || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) throw new Error('Ligne vente introuvable');
  const ligne = next.saisieVentes[idx];
  if (ligne.statut === SAISIE_VENTE_STATUT.COMPTABILISE) throw new Error('Ligne déjà comptabilisée');
  if (ligne.statut !== SAISIE_VENTE_STATUT.BROUILLON) {
    throw new Error('Basculer la ligne en brouillon avant de comptabiliser.');
  }
  const aux = resolveAuxiliaireForVente(next, ligne);
  if (aux) {
    next.saisieVentes[idx] = {
      ...ligne,
      client: nomTiersFromEntry(aux) || ligne.client,
      auxiliaireClientId: aux.id,
      compteClientAux: aux.numero,
      compteProduit: ligne.compteProduit || aux.compteContrepartie || '',
      codeTvaId: ligne.codeTvaId || aux.codeTvaId,
    };
  }
  syncAuxiliairesToPlanComptable(next);
  const rowSync = syncLigneAchatMontants(next.saisieVentes[idx], next.codesTva);
  const ecriture = buildEcritureFromVente(rowSync, next);
  next.ecritures = [...(next.ecritures || []), ecriture];
  next.saisieVentes[idx] = {
    ...rowSync,
    statut: SAISIE_VENTE_STATUT.COMPTABILISE,
    ecritureId: ecriture.id,
  };
  return { compta: next, ecriture };
}

export function comptabiliserToutesLignesVentes(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  const pending = (next.saisieVentes || []).filter((l) => l.statut === SAISIE_VENTE_STATUT.BROUILLON);
  const errors = [];
  let count = 0;
  for (const ligne of pending) {
    try {
      const r = comptabiliserLigneVente(next, ligne.id);
      next = r.compta;
      count += 1;
    } catch (e) {
      errors.push({ ligneId: ligne.id, message: e.message || String(e) });
    }
  }
  return { compta: next, count, errors };
}

export function supprimerLigneVente(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  const rows = next.saisieVentes || [];
  const hit = rows.find((l) => l.id === ligneId);
  if (!hit) return { ok: false, error: 'Ligne introuvable' };
  if (hit.statut === SAISIE_VENTE_STATUT.COMPTABILISE) {
    return { ok: false, error: 'Ligne comptabilisée — décomptabilisez d’abord' };
  }
  next.saisieVentes = rows.filter((l) => l.id !== ligneId);
  return { ok: true, compta: next };
}
