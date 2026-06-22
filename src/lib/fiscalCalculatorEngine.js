/**
 * Calculatrice fiscale — logique alignée sur js/fiscal/fiscal-calculator.js (sans DOM).
 */

export const TVA_RATES = {
  normal: 20,
  intermediaire: 10,
  reduit: 5.5,
  'super-reduit': 2.1,
};

export const IS_RATES = { standard: 25, reduit: 15 };
export const PME_SEUIL_IS = 42500;

export const IR_TRANCHES = [
  { min: 0, max: 11294, rate: 0 },
  { min: 11294, max: 28797, rate: 11 },
  { min: 28797, max: 82341, rate: 30 },
  { min: 82341, max: 177106, rate: 41 },
  { min: 177106, max: Infinity, rate: 45 },
];

export const SOCIAL_CHARGES = { patronales: 0.25, salariales: 0.23 };

export function formatMoney(num) {
  if (num === null || num === undefined || Number.isNaN(num)) return '0,00';
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function parseAmount(str) {
  if (!str) return 0;
  const cleaned = String(str).replace(/\s/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isNaN(num) ? 0 : num;
}

export function calculateTVA(ht, tauxKeyOrPct = 'normal') {
  const rate =
    typeof tauxKeyOrPct === 'string'
      ? TVA_RATES[tauxKeyOrPct] || 20
      : Number(tauxKeyOrPct) || 20;
  const htAmount = parseAmount(ht);
  const tva = (htAmount * rate) / 100;
  const ttc = htAmount + tva;
  return { ht: htAmount, taux: rate, tva, ttc };
}

export function calculateHTFromTTC(ttc, tauxKeyOrPct = 'normal') {
  const rate =
    typeof tauxKeyOrPct === 'string'
      ? TVA_RATES[tauxKeyOrPct] || 20
      : Number(tauxKeyOrPct) || 20;
  const ttcAmount = parseAmount(ttc);
  const ht = ttcAmount / (1 + rate / 100);
  const tva = ttcAmount - ht;
  return { ht, taux: rate, tva, ttc: ttcAmount };
}

export function calculateIS(benefice, isPME = false) {
  const beneficeAmount = parseAmount(benefice);
  if (beneficeAmount <= 0) {
    return {
      benefice: 0,
      is: 0,
      taux: 0,
      net: 0,
      hasDecomposition: false,
      part1Base: 0,
      part1IS: 0,
      part1Taux: 0,
      part2Base: 0,
      part2IS: 0,
      part2Taux: 0,
    };
  }

  let taux;
  let is;
  let part1Base = 0;
  let part1IS = 0;
  let part2Base = 0;
  let part2IS = 0;
  let hasDecomposition = false;

  if (isPME && beneficeAmount <= PME_SEUIL_IS) {
    taux = IS_RATES.reduit;
    part1Base = beneficeAmount;
    part1IS = (part1Base * taux) / 100;
    is = part1IS;
    hasDecomposition = true;
  } else if (isPME && beneficeAmount > PME_SEUIL_IS) {
    part1Base = PME_SEUIL_IS;
    part1IS = (part1Base * IS_RATES.reduit) / 100;
    part2Base = beneficeAmount - PME_SEUIL_IS;
    part2IS = (part2Base * IS_RATES.standard) / 100;
    is = part1IS + part2IS;
    taux = (is / beneficeAmount) * 100;
    hasDecomposition = true;
  } else {
    taux = IS_RATES.standard;
    part2Base = beneficeAmount;
    part2IS = (part2Base * taux) / 100;
    is = part2IS;
  }

  return {
    benefice: beneficeAmount,
    is,
    taux,
    net: beneficeAmount - is,
    hasDecomposition,
    part1Base,
    part1IS,
    part1Taux: isPME && beneficeAmount > 0 ? IS_RATES.reduit : 0,
    part2Base,
    part2IS,
    part2Taux: (isPME && beneficeAmount > PME_SEUIL_IS) || !isPME ? IS_RATES.standard : 0,
  };
}

export function calculateIR(revenuImposable, parts = 1) {
  const revenu = parseAmount(revenuImposable);
  const p = Math.max(1, parseFloat(parts) || 1);
  const quotientFamilial = revenu / p;

  if (quotientFamilial <= 0) {
    return { revenu: 0, parts: p, quotientFamilial: 0, ir: 0, tauxMoyen: 0, net: 0 };
  }

  let ir = 0;
  let reste = quotientFamilial;
  for (const tranche of IR_TRANCHES) {
    if (reste <= 0) break;
    const base = Math.min(reste, tranche.max - tranche.min);
    ir += (base * tranche.rate) / 100;
    reste -= base;
  }
  ir *= p;
  const tauxMoyen = revenu > 0 ? (ir / revenu) * 100 : 0;
  return {
    revenu,
    parts: p,
    quotientFamilial,
    ir,
    tauxMoyen,
    net: revenu - ir,
  };
}

export function calculateSocialCharges(salaireBrut) {
  const brut = parseAmount(salaireBrut);
  const patronales = brut * SOCIAL_CHARGES.patronales;
  const salariales = brut * SOCIAL_CHARGES.salariales;
  const total = patronales + salariales;
  const net = brut - salariales;
  const coutTotal = brut + patronales;
  return { brut, patronales, salariales, total, net, coutTotal };
}

/**
 * @param {{ ca?: string|number, charges?: string|number, typeImpot?: string, isPME?: boolean, parts?: number|string, salairesBruts?: string|number, tauxTVA?: string }} scenario
 */
export function simulateScenario(scenario = {}) {
  const ca = parseAmount(scenario.ca || 0);
  const charges = parseAmount(scenario.charges || 0);
  const benefice = ca - charges;
  const tva = calculateTVA(ca, scenario.tauxTVA || 'normal');

  let impot;
  if (String(scenario.typeImpot || 'IS').toUpperCase() === 'IS') {
    impot = calculateIS(benefice, !!scenario.isPME);
  } else {
    const parts = parseFloat(scenario.parts) || 1;
    impot = calculateIR(benefice, parts);
  }

  let social = null;
  if (scenario.salairesBruts) {
    social = calculateSocialCharges(scenario.salairesBruts);
  }

  const montantImpot =
    String(scenario.typeImpot || 'IS').toUpperCase() === 'IS' ? impot.is : impot.ir;
  return {
    ca,
    charges,
    benefice,
    tva,
    impot,
    social,
    resultatNet: benefice - montantImpot - (social ? social.total : 0),
  };
}
