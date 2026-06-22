import { newId } from './comptabiliteTypes.js';
import { formatNumeroComptePcg, normalizeNumeroCompte } from './pcgDefaults.js';
import {
  COMPTE_TVA_COLLECTEE_RACINE,
  COMPTE_TVA_DEDUCTIBLE_RACINE,
  compteTvaCollecteeParTaux,
  SOUS_COMPTES_TVA_COLLECTEE_PCG,
} from './tvaComptesPcg.js';
import {
  compteTvaDeductibleParTaux,
  SOUS_COMPTES_TVA_DEDUCTIBLE_PCG,
} from './pcgSousComptes.js';

export { COMPTE_TVA_COLLECTEE_RACINE, COMPTE_TVA_DEDUCTIBLE_RACINE, compteTvaCollecteeParTaux, SOUS_COMPTES_TVA_COLLECTEE_PCG } from './tvaComptesPcg.js';
export { compteTvaDeductibleParTaux, SOUS_COMPTES_TVA_DEDUCTIBLE_PCG } from './pcgSousComptes.js';

/** Codes TVA français courants (liés aux comptes 4456 / 4457). */
export const TVA_CODES_DEFAULT = [
  {
    code: 'TVA20',
    libelle: 'TVA collectée / déductible 20 %',
    taux: 20,
    compteTvaCollectee: '44571020',
    compteTvaDeductible: '44566020',
  },
  {
    code: 'TVA10',
    libelle: 'TVA 10 %',
    taux: 10,
    compteTvaCollectee: '44571010',
    compteTvaDeductible: '44566010',
  },
  {
    code: 'TVA55',
    libelle: 'TVA 5,5 %',
    taux: 5.5,
    compteTvaCollectee: '44571055',
    compteTvaDeductible: '44566055',
  },
  {
    code: 'TVA21',
    libelle: 'TVA 2,1 %',
    taux: 2.1,
    compteTvaCollectee: '44571021',
    compteTvaDeductible: '44566021',
  },
  {
    code: 'EXO',
    libelle: 'Exonéré (0 %)',
    taux: 0,
    compteTvaCollectee: '44571000',
    compteTvaDeductible: '445660',
  },
  {
    code: 'EXPORT',
    libelle: 'Ventes à l\'exportation (0 %)',
    taux: 0,
    compteTvaCollectee: '44571000',
    compteTvaDeductible: '445660',
  },
  {
    code: 'INTRACOM',
    libelle: 'TVA intracommunautaire (autoliquidation 20 %)',
    taux: 20,
    compteTvaCollectee: '445200',
    compteTvaDeductible: '44566020',
  },
  {
    code: 'AUTO',
    libelle: 'Autoliquidation (import / hors UE)',
    taux: 0,
    compteTvaCollectee: '44571000',
    compteTvaDeductible: '445660',
  },
];

/** Code TVA avec autoliquidation intracom (compte 445200). */
export function isCodeTvaIntracom(codeTva) {
  if (!codeTva) return false;
  return codeTva.code === 'INTRACOM' || String(codeTva.compteTvaCollectee || '').trim() === '445200';
}

function rowToCodeTva(row) {
  return {
    id: newId('tva'),
    code: row.code,
    libelle: row.libelle,
    taux: row.taux,
    compteTvaCollectee: formatNumeroComptePcg(row.compteTvaCollectee),
    compteTvaDeductible: formatNumeroComptePcg(row.compteTvaDeductible),
    actif: true,
  };
}

export function buildCodesTvaDefault() {
  return TVA_CODES_DEFAULT.map(rowToCodeTva);
}

/** Ajoute les codes du catalogue absents du dossier + aligne les comptes collectée 445710 par taux. */
export function mergeMissingCodesTvaDefault(codesTva) {
  const existing = Array.isArray(codesTva) ? [...codesTva] : [];
  const present = new Set(existing.map((c) => String(c.code || '').trim()));
  for (const row of TVA_CODES_DEFAULT) {
    if (!present.has(row.code)) existing.push(rowToCodeTva(row));
  }
  return alignCodesTvaComptesDeductible(alignCodesTvaComptesCollectee(existing));
}

/** Met à jour compteTvaDeductible vers le sous-compte 445660 selon le taux (sauf EXO/AUTO génériques). */
export function alignCodesTvaComptesDeductible(codesTva) {
  return (codesTva || []).map((c) => {
    if (c.actif === false) return c;
    if (c.code === 'EXO' || c.code === 'AUTO' || c.code === 'EXPORT') return c;
    const attendu = compteTvaDeductibleParTaux(c.taux);
    const actuel = normalizeNumeroCompte(c.compteTvaDeductible);
    if (actuel === attendu) return c;
    const racineFmt = formatNumeroComptePcg(COMPTE_TVA_DEDUCTIBLE_RACINE);
    if (
      actuel === COMPTE_TVA_DEDUCTIBLE_RACINE ||
      actuel === '445660' ||
      actuel === racineFmt
    ) {
      return { ...c, compteTvaDeductible: attendu };
    }
    return c;
  });
}

/** Met à jour compteTvaCollectee vers le sous-compte 445710 selon le taux (sauf INTRACOM). */
export function alignCodesTvaComptesCollectee(codesTva) {
  return (codesTva || []).map((c) => {
    if (c.actif === false) return c;
    if (isCodeTvaIntracom(c)) return c;
    const attendu = compteTvaCollecteeParTaux(c.taux);
    const actuel = normalizeNumeroCompte(c.compteTvaCollectee);
    if (actuel === attendu) return c;
    const racineFmt = formatNumeroComptePcg(COMPTE_TVA_COLLECTEE_RACINE);
    if (
      actuel === COMPTE_TVA_COLLECTEE_RACINE ||
      actuel === '445710' ||
      actuel === racineFmt
    ) {
      return { ...c, compteTvaCollectee: attendu };
    }
    return c;
  });
}

export function findCodeTva(codes, idOrCode) {
  const key = String(idOrCode || '').trim();
  if (!key) return null;
  return (
    (codes || []).find((c) => c.actif !== false && (c.id === key || c.code === key)) || null
  );
}

/** Comptes TVA issus des codes + socle 4456 / 4457 (sous-comptes 445710 par taux). */
export function collectComptesTvaFromCodes(codesTva) {
  const collectee = new Set([
    formatNumeroComptePcg(COMPTE_TVA_COLLECTEE_RACINE),
    formatNumeroComptePcg('445200'),
    ...SOUS_COMPTES_TVA_COLLECTEE_PCG.map((r) => formatNumeroComptePcg(r.numero)),
  ]);
  const deductible = new Set([
    formatNumeroComptePcg(COMPTE_TVA_DEDUCTIBLE_RACINE),
    ...SOUS_COMPTES_TVA_DEDUCTIBLE_PCG.map((r) => formatNumeroComptePcg(r.numero)),
  ]);
  for (const c of codesTva || []) {
    if (c.actif === false) continue;
    const col = normalizeNumeroCompte(c.compteTvaCollectee);
    const ded = normalizeNumeroCompte(c.compteTvaDeductible);
    if (col) collectee.add(col);
    if (ded) deductible.add(ded);
  }
  return { collectee: [...collectee], deductible: [...deductible] };
}
