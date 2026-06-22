/**
 * Modèle « document » des notes de frais hub — aligné sur la facture (Gestion commerciale) :
 * statuts Brouillon / Validée / Envoyée, totaux HT/TVA/TTC, cycleCommercial (paiement / suivi).
 */

export const NDF_STATUTS_DOC = ['Brouillon', 'Validée', 'Envoyée'];

export function defaultModalitesPaiement() {
  return {
    modeReglement: 'virement',
    iban: '',
    bic: '',
    titulaireCompte: '',
    domiciliation: '',
    delaiRemboursementJours: '',
    referenceInterne: '',
    commentaire: '',
  };
}

/** Même socle que `defaultCycleCommercial` des factures (GestionCommercialeView). */
export function defaultNdfCycleCommercial() {
  return {
    envoyeLe: '',
    canalEnvoi: '',
    montantAcompte: '',
    dateAcompte: '',
    acompteCloture: false,
    montantSolde: '',
    dateSolde: '',
    soldeCloture: false,
    modalitesPaiement: null,
  };
}

export function mergeNdfCycleCommercial(doc) {
  const c = doc?.cycleCommercial && typeof doc.cycleCommercial === 'object' ? doc.cycleCommercial : {};
  return { ...defaultNdfCycleCommercial(), ...c };
}

export function ndfRound2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function recalcNdfDocumentTotals(doc) {
  const lignes = Array.isArray(doc?.lignes) ? doc.lignes : [];
  let ht = 0;
  let tva = 0;
  let ttc = 0;
  lignes.forEach((l) => {
    ht += ndfRound2(l?.montantHT ?? 0);
    tva += ndfRound2(l?.montantTVA ?? 0);
    ttc += ndfRound2(l?.montantTTC ?? 0);
  });
  return {
    ...doc,
    lignes,
    montantHT: ndfRound2(ht),
    montantTVA: ndfRound2(tva),
    montantTTC: ndfRound2(ttc),
  };
}

export function mergeModalitesPaiement(stored) {
  return { ...defaultModalitesPaiement(), ...(stored && typeof stored === 'object' ? stored : {}) };
}

export function buildModalitesPayload(draft) {
  const d = draft && typeof draft === 'object' ? draft : defaultModalitesPaiement();
  const delaiRaw = String(d.delaiRemboursementJours ?? '').trim();
  const delaiNum = delaiRaw === '' ? '' : Math.max(0, Math.round(Number(delaiRaw.replace(',', '.')) || 0));
  return {
    modeReglement: String(d.modeReglement || 'virement').trim() || 'virement',
    iban: String(d.iban || '')
      .replace(/\s/g, '')
      .toUpperCase(),
    bic: String(d.bic || '')
      .replace(/\s/g, '')
      .toUpperCase(),
    titulaireCompte: String(d.titulaireCompte || '').trim(),
    domiciliation: String(d.domiciliation || '').trim(),
    delaiRemboursementJours: delaiNum === '' ? '' : String(delaiNum),
    referenceInterne: String(d.referenceInterne || '').trim(),
    commentaire: String(d.commentaire || '').trim(),
  };
}

export function ndfDocumentOperational(doc) {
  const s = doc?.statut || '';
  return s === 'Validée' || s === 'Envoyée';
}

export function createEmptyNdfDocument(codeExercice, exerciceId) {
  const code = String(codeExercice || exerciceId || 'EX').replace(/[^\w.-]/g, '').slice(0, 32) || 'EX';
  return recalcNdfDocumentTotals({
    numero: `NDF-${code}`,
    statut: 'Brouillon',
    dateCreation: new Date().toISOString().split('T')[0],
    dateValidation: '',
    valideeParUserId: '',
    valideeParNom: '',
    emetteurSource: 'Société',
    lignes: [],
    montantHT: 0,
    montantTVA: 0,
    montantTTC: 0,
    cycleCommercial: defaultNdfCycleCommercial(),
  });
}

/**
 * Normalise le contenu hub `hubNotesDeFrais` vers un document v3 (migration v1 incluse).
 */
export function normalizeHubNotesDeFraisToDocument(raw, codeExercice, exerciceId) {
  if (!raw || typeof raw !== 'object') {
    return { version: 3, document: createEmptyNdfDocument(codeExercice, exerciceId) };
  }
  if (raw.version >= 3 && raw.document && typeof raw.document === 'object') {
    const doc = {
      ...createEmptyNdfDocument(codeExercice, exerciceId),
      ...JSON.parse(JSON.stringify(raw.document)),
      cycleCommercial: mergeNdfCycleCommercial(raw.document),
    };
    return { version: 3, document: recalcNdfDocumentTotals(doc) };
  }
  const lignes = Array.isArray(raw.lignes) ? JSON.parse(JSON.stringify(raw.lignes)) : [];
  const validation = raw.validation && typeof raw.validation === 'object' ? raw.validation : null;
  const modalites =
    raw.modalitesPaiement && typeof raw.modalitesPaiement === 'object' ? raw.modalitesPaiement : null;
  const cycle = { ...defaultNdfCycleCommercial(), modalitesPaiement: modalites };
  let statut = 'Brouillon';
  if (validation?.valideeLe) statut = 'Validée';
  const dateVal = validation?.valideeLe ? String(validation.valideeLe).split('T')[0] : '';
  const doc = recalcNdfDocumentTotals({
    numero: `NDF-${String(codeExercice || exerciceId || 'EX').replace(/[^\w.-]/g, '').slice(0, 32) || 'EX'}`,
    statut,
    dateCreation: new Date().toISOString().split('T')[0],
    dateValidation: dateVal,
    valideeParUserId: String(validation?.valideeParUserId || '').trim(),
    valideeParNom: String(validation?.valideeParNom || '').trim(),
    emetteurSource: 'Société',
    lignes,
    cycleCommercial: cycle,
  });
  return { version: 3, document: doc };
}
