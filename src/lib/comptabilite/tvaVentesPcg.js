/**
 * Sous-comptes de vente (701 / 704 / 706 / 707) par taux de TVA.
 * Convention : racine 6 chiffres + suffixe taux (ex. 70700020 = marchandises 20 %).
 * Suffixes spéciaux : 01 = exonéré, 98 = export (0 %).
 */

function normalizeNumero(numero) {
  return String(numero ?? '').trim().replace(/\s/g, '');
}

/** Formate un n° numérique sur 8 caractères (évite import circulaire pcgDefaults). */
function formatNumero8(numero) {
  const n = normalizeNumero(numero);
  if (!n || !/^\d+$/.test(n)) return n;
  if (n.length >= 8) return n;
  return n.padEnd(8, '0');
}

/** Racines ventes à développer par taux. */
export const RACINES_VENTES_TVA_PCG = [
  { racine: '701000', libelleBase: 'Ventes de produits finis' },
  { racine: '704000', libelleBase: 'Travaux' },
  { racine: '706000', libelleBase: 'Prestations de services' },
  { racine: '707000', libelleBase: 'Ventes de marchandises' },
];

/**
 * Suffixes alignés sur les sous-comptes 445710 (20 → 20, 5,5 → 55, exo → 01, export → 98).
 * @type {{ suffixe: string, libelle: string, taux: number, codeTva: string }[]}
 */
export const SUFFIXES_VENTES_TVA_PCG = [
  { suffixe: '20', libelle: '20 %', taux: 20, codeTva: 'TVA20' },
  { suffixe: '10', libelle: '10 %', taux: 10, codeTva: 'TVA10' },
  { suffixe: '55', libelle: '5,5 %', taux: 5.5, codeTva: 'TVA55' },
  { suffixe: '21', libelle: '2,1 %', taux: 2.1, codeTva: 'TVA21' },
  { suffixe: '01', libelle: 'exonéré (0 %)', taux: 0, codeTva: 'EXO' },
  { suffixe: '98', libelle: 'export (0 %)', taux: 0, codeTva: 'EXPORT' },
];

/** Normalise une racine vente sur 6 chiffres (701 → 701000). */
export function normalizeRacineVente(racine) {
  const n = normalizeNumero(racine).replace(/\D/g, '');
  if (!n.startsWith('70')) return '';
  if (n.length >= 6) return n.slice(0, 6);
  return n.padEnd(6, '0');
}

/** Génère les sous-comptes vente pour le catalogue PCG. */
export function sousComptesVentesPcgPourCatalogue() {
  const rows = [];
  for (const { racine, libelleBase } of RACINES_VENTES_TVA_PCG) {
    for (const s of SUFFIXES_VENTES_TVA_PCG) {
      const numero = formatNumero8(`${racine}${s.suffixe}`);
      rows.push({
        numero,
        libelle: `${libelleBase} — ${s.libelle}`,
        classe: '7',
        type: 'produit',
        codeTva: s.codeTva,
      });
    }
  }
  return rows;
}

/** N° compte vente pour une racine (701, 704, 706, 707) et un code TVA. */
export function compteVenteParRacineEtCodeTva(racine, codeTva) {
  const rac = normalizeRacineVente(racine);
  if (!rac) return null;
  const code = String(codeTva || '').trim();
  const suf = SUFFIXES_VENTES_TVA_PCG.find((s) => s.codeTva === code);
  if (!suf) return null;
  return formatNumero8(`${rac}${suf.suffixe}`);
}

/** N° compte vente pour une racine et un taux (20, 10, 5.5, 2.1, 0). */
export function compteVenteParRacineEtTaux(racine, taux) {
  const rac = normalizeRacineVente(racine);
  if (!rac) return null;
  const t = Number(taux);
  const suf = SUFFIXES_VENTES_TVA_PCG.find((s) => s.taux === t && s.codeTva !== 'EXPORT');
  if (!suf) return null;
  return formatNumero8(`${rac}${suf.suffixe}`);
}

/** Infère le code TVA depuis le n° de compte vente (70100020 → TVA20). */
export function inferCodeTvaFromCompteVente(numero) {
  const n = formatNumero8(numero);
  if (!n.startsWith('7') || n.length < 8) return null;
  for (const { racine } of RACINES_VENTES_TVA_PCG) {
    if (!n.startsWith(racine)) continue;
    const suffixe = n.slice(racine.length);
    const row = SUFFIXES_VENTES_TVA_PCG.find((s) => s.suffixe === suffixe);
    return row?.codeTva || null;
  }
  return null;
}

/** Compte vente par défaut (70700020) pour une catégorie de revenu. */
export function compteProduitDefaultParCategorie(categorieRevenu) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const map = {
    BIC: '707000',
    BNC: '706000',
    BA: '701000',
    RFONC: '707000',
    Association: '707000',
  };
  return compteVenteParRacineEtCodeTva(map[cat] || '707000', 'TVA20') || '70700020';
}
