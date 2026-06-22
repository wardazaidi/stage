/** Types et état vide — comptabilité générale par exercice. */

export const COMPTABILITE_VERSION = 4;

export const JOURNAL_CODES_DEFAULT = [
  { code: 'AN', libelle: 'À-nouveaux' },
  { code: 'ACH', libelle: 'Achats' },
  { code: 'VTE', libelle: 'Ventes' },
  { code: 'BQ', libelle: 'Banque' },
  { code: 'CAI', libelle: 'Caisse' },
  { code: 'OD', libelle: 'Opérations diverses' },
];

export function newId(prefix = 'cpt') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function emptyComptabilite() {
  return {
    version: COMPTABILITE_VERSION,
    planComptable: [],
    codesTva: [],
    journaux: [],
    journalAchatsId: null,
    journalVentesId: null,
    auxiliairesTiers: null,
    parametres: {
      compteChargeDefault: '606100',
      compteFournisseur: '401000',
      compteClient: '411000',
      compteBanque: '512000',
      categorieRevenuSource: '',
      regimeTvaSource: '',
      assietteTvaSource: '',
      typeImpotSource: '',
    },
    saisieAchats: [],
    /** Contrats loyer, assurances, abonnements… (génération vers saisieAchats). */
    saisiePeriodiques: [],
    saisieVentes: [],
    /** OD / régularisations : brouillard → brouillon → comptabilisé (comme les achats). */
    saisieEcritures: [],
    ecritures: [],
    /** Rapprochements bancaires mensuels (comptes classe 5) — archivage GED obligatoire. */
    rapprochementsBancaires: [],
    /** Fiches d'immobilisation — acquisition, amortissement, écarts compta. */
    immobilisations: [],
    /** Fiches emprunt — tableau d'amortissement, déblocage, échéances. */
    emprunts: [],
  };
}

export function round2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}

export function formatMontant(n) {
  return round2(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
