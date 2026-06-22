/**
 * Modèle et enrichissement des pièces commerciales (devis, facture, avoir).
 */

export const GC_VALIDITE_DEVIS_JOURS_DEFAUT = 30;
export const GC_DELAI_PAIEMENT_JOURS_DEFAUT = 30;
export const GC_CONDITIONS_PAIEMENT_DEFAUT = 'Paiement à 30 jours date de facture.';
export const GC_MODE_REGLEMENT_DEFAUT = 'virement';

/** Modes de règlement affichés sur devis / factures clients. */
export const GC_MODES_REGLEMENT = [
  { id: 'virement', label: 'Virement bancaire' },
  { id: 'cheque', label: 'Chèque' },
  { id: 'cb', label: 'Carte bancaire' },
  { id: 'prelevement', label: 'Prélèvement SEPA' },
  { id: 'especes', label: 'Espèces' },
  { id: 'autre', label: 'Autre' },
];

export function labelModeReglementCommercial(id) {
  return GC_MODES_REGLEMENT.find((m) => m.id === id)?.label || id || '—';
}

export function normalizeIban(raw) {
  return String(raw || '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

/** Contrôle IBAN allégé (longueur 15–34, caractères alphanumériques). */
export function validateIbanFormat(iban) {
  const n = normalizeIban(iban);
  if (!n) return { ok: true, message: '' };
  if (n.length < 15 || n.length > 34) {
    return { ok: false, message: 'IBAN invalide (15 à 34 caractères).' };
  }
  if (!/^[A-Z]{2}[0-9A-Z]+$/.test(n)) {
    return { ok: false, message: 'IBAN invalide (format attendu : FR…).' };
  }
  return { ok: true, message: '' };
}

/** Contrôles métier avant création / validation d’une pièce. */
export function validerMetaCommercial(meta) {
  const m = meta || {};
  const ref = validerReferenceCommande(m.referenceCommande, m.bonCommandeObligatoire);
  if (!ref.ok) return ref;
  const needsIban = m.modeReglement === 'virement' || m.modeReglement === 'prelevement';
  if (needsIban && m.iban) {
    const vIban = validateIbanFormat(m.iban);
    if (!vIban.ok) return vIban;
  }
  if (needsIban && !normalizeIban(m.iban)) {
    return {
      ok: false,
      message: 'Indiquez l’IBAN société (paramètres ou devis) pour le virement / prélèvement.',
    };
  }
  return { ok: true, message: '' };
}

export function validerReferenceCommande(referenceCommande, obligatoire) {
  const ref = String(referenceCommande || '').trim();
  if (!obligatoire) return { ok: true, message: '' };
  if (!ref) {
    return {
      ok: false,
      message: 'Le numéro de bon de commande client est obligatoire (paramètres ou réf. commande du devis).',
    };
  }
  return { ok: true, message: '' };
}

export function mergeEmetteurPaiement(emetteur, paiement = {}) {
  const e = emetteur || {};
  const p = paiement || {};
  return {
    ...e,
    modeReglement: String(p.modeReglement || e.modeReglement || GC_MODE_REGLEMENT_DEFAUT).trim(),
    iban: normalizeIban(p.iban || e.iban || ''),
    bic: String(p.bic || e.bic || '')
      .trim()
      .toUpperCase(),
  };
}

export function addDaysToIsoDate(isoDate, days) {
  const n = parseInt(days, 10);
  if (!isoDate || Number.isNaN(n)) return '';
  try {
    const d = new Date(String(isoDate).split('T')[0]);
    if (Number.isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + n);
    return d.toISOString().split('T')[0];
  } catch {
    return '';
  }
}

export function formatDateFr(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(String(iso).split('T')[0]);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('fr-FR');
  } catch {
    return String(iso);
  }
}

export function buildEmetteurFromJuridique(core, numeroTVA = '') {
  if (!core) {
    return {
      denomination: '',
      siret: '',
      formeJuridique: '',
      capitalSocial: '',
      numeroRCS: '',
      numeroTVA: String(numeroTVA || '').trim(),
      adresse: '',
      codePostal: '',
      ville: '',
    };
  }
  const siret = String(core.siret || '').replace(/\D/g, '').slice(0, 14);
  return {
    denomination: String(core.raisonSociale || '').trim() || '—',
    siret,
    formeJuridique: String(core.formeJuridique || '').trim(),
    capitalSocial: core.capitalSocial ?? '',
    numeroRCS: String(core.numeroRCS || (siret.length >= 9 ? siret.slice(0, 9) : '')).trim(),
    numeroTVA: String(numeroTVA || '').trim(),
    adresse: String(core.adresse || '').trim(),
    codePostal: String(core.codePostal || '').trim(),
    ville: String(core.ville || '').trim(),
  };
}

export function buildClientFromEtablissement(etab, denominationFallback = '') {
  const siret = String(etab?.siret || etab?.numeroSIRET || '')
    .replace(/\D/g, '')
    .slice(0, 14);
  return {
    siret,
    denomination: String(etab?.denomination || denominationFallback || '').trim() || '—',
    adresse: String(etab?.adresse || '').trim(),
    codePostal: String(etab?.codePostal || '').trim(),
    ville: String(etab?.ville || '').trim(),
    email: String(etab?.email || '').trim(),
    telephone: String(etab?.telephone || '').trim(),
    activite: String(etab?.activite || '').trim(),
  };
}

/** Recalcule montantHT, montantTVA, montantTTC à partir des lignes. */
export function recalcDocMontants(doc) {
  let totalHT = 0;
  let totalTVA = 0;
  for (const l of doc.lignes || []) {
    const qty = parseFloat(l.quantite) || 0;
    const puHT = parseFloat(l.prixUnitaireHT ?? l.prixUnitaire) || 0;
    const taux = parseFloat(l.tauxTVA) || 20;
    const mtHT = qty * puHT;
    const mtTVA = Math.round(mtHT * (taux / 100) * 100) / 100;
    totalHT += mtHT;
    totalTVA += mtTVA;
  }
  return {
    ...doc,
    montantHT: Math.round(totalHT * 100) / 100,
    montantTVA: totalTVA,
    montantTTC: Math.round((totalHT + totalTVA) * 100) / 100,
  };
}

/** Ventilation TVA par taux à partir des lignes. */
export function recalcTvaParTaux(lignes) {
  const map = new Map();
  for (const l of lignes || []) {
    const qty = parseFloat(l.quantite) || 0;
    const puHT = parseFloat(l.prixUnitaireHT ?? l.prixUnitaire) || 0;
    const taux = parseFloat(l.tauxTVA) || 0;
    const mtHT = Math.round(qty * puHT * 100) / 100;
    const mtTVA = Math.round(mtHT * (taux / 100) * 100) / 100;
    const key = String(taux);
    const cur = map.get(key) || { taux, baseHT: 0, montantTVA: 0 };
    cur.baseHT = Math.round((cur.baseHT + mtHT) * 100) / 100;
    cur.montantTVA = Math.round((cur.montantTVA + mtTVA) * 100) / 100;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.taux - a.taux);
}

export function defaultMetaCommercial(parametres = null) {
  const p = parametres || {};
  return {
    objet: '',
    referenceCommande: '',
    validiteJours: GC_VALIDITE_DEVIS_JOURS_DEFAUT,
    delaiPaiementJours: GC_DELAI_PAIEMENT_JOURS_DEFAUT,
    conditionsPaiement: GC_CONDITIONS_PAIEMENT_DEFAUT,
    mentionsLegales: 'TVA non applicable, art. 293 B du CGI — le cas échéant.',
    modeReglement: String(p.modeReglement || GC_MODE_REGLEMENT_DEFAUT).trim(),
    iban: normalizeIban(p.iban || ''),
    bic: String(p.bic || '').trim().toUpperCase(),
    bonCommandeObligatoire: Boolean(p.bonCommandeObligatoire),
  };
}

/**
 * Champs communs stockés sur devis / facture (snapshots figés à la création).
 */
export function enrichirDocumentCommercial({
  doc,
  type,
  codeExercice,
  emetteur,
  client,
  meta = {},
}) {
  const today = new Date().toISOString().split('T')[0];
  const m = { ...defaultMetaCommercial(), ...meta };
  const validiteJours = parseInt(m.validiteJours, 10) || GC_VALIDITE_DEVIS_JOURS_DEFAUT;
  const delaiPaiementJours = parseInt(m.delaiPaiementJours, 10) || GC_DELAI_PAIEMENT_JOURS_DEFAUT;
  const dateDocument =
    doc.dateCreation || doc.dateFacture || doc.dateAvoir || today;
  const tvaParTaux = recalcTvaParTaux(doc.lignes || []);
  const modeReglement = String(m.modeReglement || doc.modeReglement || GC_MODE_REGLEMENT_DEFAUT).trim();
  const iban = normalizeIban(m.iban || doc.iban || '');
  const bic = String(m.bic || doc.bic || '')
    .trim()
    .toUpperCase();
  const bonCommandeObligatoire = Boolean(
    m.bonCommandeObligatoire ?? doc.bonCommandeObligatoire ?? false,
  );
  const emetteurEnrichi = mergeEmetteurPaiement(emetteur || doc.emetteur, {
    modeReglement,
    iban,
    bic,
  });

  const base = {
    ...doc,
    codeExercice: codeExercice || doc.codeExercice || '',
    emetteur: emetteurEnrichi,
    client: client || doc.client,
    clientSiret: client?.siret || doc.clientSiret,
    clientDenomination: client?.denomination || doc.clientDenomination,
    objet: String(m.objet || '').trim(),
    referenceCommande: String(m.referenceCommande || '').trim(),
    conditionsPaiement: String(m.conditionsPaiement || GC_CONDITIONS_PAIEMENT_DEFAUT).trim(),
    mentionsLegales: String(m.mentionsLegales || '').trim(),
    delaiPaiementJours,
    modeReglement,
    iban,
    bic,
    bonCommandeObligatoire,
    tvaParTaux,
  };

  if (type === 'devis') {
    const dateCreation = doc.dateCreation || today;
    return {
      ...base,
      dateCreation,
      validiteJours,
      dateValidite: addDaysToIsoDate(dateCreation, validiteJours),
    };
  }

  if (type === 'facture') {
    const dateFacture = doc.dateFacture || today;
    return {
      ...base,
      dateFacture,
      dateEcheance: doc.dateEcheance || addDaysToIsoDate(dateFacture, delaiPaiementJours),
      devisNumero: doc.devisNumero || '',
    };
  }

  if (type === 'avoir') {
    return {
      ...base,
      dateAvoir: doc.dateAvoir || today,
      factureNumero: doc.factureNumero || '',
      typeAvoir: doc.type || doc.typeAvoir || 'total',
    };
  }

  return base;
}
