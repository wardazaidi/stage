/**
 * Périodes de déclaration TVA et type de formulaire (CA3 / CA12).
 */
import { REGIME_TVA } from './fiscalTvaAssiette.js';

export const FORMULAIRE_TVA = {
  CA3: 'CA3',
  CA12: 'CA12',
};

export const REGIME_FISCAL_SIMPLIFIE = 'Réel Simplifié';

/** @param {string} [ymd] */
function parseYmd(ymd) {
  const s = String(ymd ?? '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { y, mo, d, date: s };
}

function fmtYmd(y, mo, d) {
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function lastDayOfMonth(y, mo) {
  return new Date(y, mo, 0).getDate();
}

function clampPeriod(start, end, exDebut, exFin) {
  const s = start.date >= exDebut.date ? start.date : exDebut.date;
  const e = end.date <= exFin.date ? end.date : exFin.date;
  if (s > e) return null;
  return { dateDebut: s, dateFin: e };
}

const MOIS_LABELS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

/**
 * CA3 : mensuel / trimestriel — CA12 : annuel (réel par exercice ou RSI).
 * @param {string} [regimeTVA]
 * @param {string} [regimeFiscal]
 */
export function typeFormulaireTva(regimeTVA, regimeFiscal) {
  const r = String(regimeTVA ?? '').trim();
  const rf = String(regimeFiscal ?? '').trim();
  if (r === REGIME_TVA.REEL_EXERCICE || rf === REGIME_FISCAL_SIMPLIFIE) {
    return FORMULAIRE_TVA.CA12;
  }
  if (r === REGIME_TVA.REEL_MENSUEL || r === REGIME_TVA.REEL_TRIMESTRIEL) {
    return FORMULAIRE_TVA.CA3;
  }
  return FORMULAIRE_TVA.CA3;
}

export function libelleFormulaireTva(type) {
  if (type === FORMULAIRE_TVA.CA12) {
    return 'CA12 — déclaration annuelle (régime simplifié / réel par exercice)';
  }
  return 'CA3 — déclaration périodique (mensuelle ou trimestrielle)';
}

/**
 * Liste des périodes de déclaration sur l’exercice.
 * @param {string} regimeTVA
 * @param {string} dateDebutExercice
 * @param {string} dateFinExercice
 * @returns {object[]}
 */
export function listPeriodesDeclaration(regimeTVA, dateDebutExercice, dateFinExercice) {
  const exDebut = parseYmd(dateDebutExercice);
  const exFin = parseYmd(dateFinExercice);
  if (!exDebut || !exFin || exDebut.date > exFin.date) return [];

  const regime = String(regimeTVA ?? '').trim();
  const periodes = [];

  if (regime === REGIME_TVA.REEL_EXERCICE || !regime) {
    periodes.push({
      id: `${exDebut.y}-EX`,
      label: `Exercice ${exDebut.y}${exFin.y !== exDebut.y ? `–${exFin.y}` : ''}`,
      dateDebut: exDebut.date,
      dateFin: exFin.date,
      typePeriode: 'exercice',
    });
    return periodes;
  }

  if (regime === REGIME_TVA.REEL_TRIMESTRIEL) {
    for (let q = 1; q <= 4; q += 1) {
      const moStart = (q - 1) * 3 + 1;
      const moEnd = q * 3;
      const start = { date: fmtYmd(exDebut.y, moStart, 1) };
      const end = { date: fmtYmd(exDebut.y, moEnd, lastDayOfMonth(exDebut.y, moEnd)) };
      const clipped = clampPeriod(start, end, exDebut, exFin);
      if (clipped) {
        periodes.push({
          id: `${exDebut.y}-T${q}`,
          label: `T${q} ${exDebut.y}`,
          ...clipped,
          typePeriode: 'trimestre',
        });
      }
    }
    return periodes.filter((p) => p.dateDebut <= p.dateFin);
  }

  // Réel mensuel (défaut)
  let y = exDebut.y;
  let mo = exDebut.mo;
  while (y < exFin.y || (y === exFin.y && mo <= exFin.mo)) {
    const start = { date: fmtYmd(y, mo, 1) };
    const end = { date: fmtYmd(y, mo, lastDayOfMonth(y, mo)) };
    const clipped = clampPeriod(start, end, exDebut, exFin);
    if (clipped) {
      periodes.push({
        id: `${y}-${String(mo).padStart(2, '0')}`,
        label: `${MOIS_LABELS[mo - 1]} ${y}`,
        ...clipped,
        typePeriode: 'mois',
      });
    }
    mo += 1;
    if (mo > 12) {
      mo = 1;
      y += 1;
    }
  }
  return periodes;
}

/** Période contenant une date, ou la dernière période de la liste. */
export function periodeParDefaut(periodes, dateRef) {
  if (!periodes?.length) return null;
  const ref = String(dateRef ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const hit = periodes.find((p) => ref >= p.dateDebut && ref <= p.dateFin);
  return hit || periodes[periodes.length - 1];
}

/** @param {object} periode */
export function findPeriodeById(periodes, id) {
  return (periodes || []).find((p) => p.id === id) || null;
}

/**
 * Filtre les mouvements GL par bornes inclusives.
 * @param {object[]} mouvements
 * @param {string} dateDebut
 * @param {string} dateFin
 */
export function filterMouvementsParPeriode(mouvements, dateDebut, dateFin) {
  const d0 = String(dateDebut ?? '').slice(0, 10);
  const d1 = String(dateFin ?? '').slice(0, 10);
  if (!d0 || !d1) return mouvements || [];
  return (mouvements || []).filter((m) => {
    const d = String(m.date ?? '').slice(0, 10);
    return d >= d0 && d <= d1;
  });
}
