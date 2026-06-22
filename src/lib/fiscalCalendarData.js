/**
 * Données calendrier fiscal — aligné sur js/services/calendar-manager.js + taxes-impots-manager.js.
 */
import { taxesImpotsLoadItems, taxesImpotsListBucketKeys, normSiretTaxesImpots } from './taxesImpotsLocal';

export const CALENDAR_ECHEANCE_STATUTS_KEY = 'calendarEcheanceStatuts';

export const MONTH_NAMES_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

export function fiscalStripDay(isoOrDate) {
  const s = isoOrDate instanceof Date ? isoOrDate.toISOString() : String(isoOrDate || '');
  return s.slice(0, 10);
}

/** Liste des paires { siret, label } pour charger les échéances Taxes & impôts (comme getTaxesImpotsDeadlines). */
export function fiscalBuildSiretInfos(principalSiretRaw, raisonSociale) {
  const keys = taxesImpotsListBucketKeys();
  const infos = [];
  const seen = new Set();
  const digits = String(principalSiretRaw || '').replace(/\D/g, '');
  const principal14 = digits.length >= 14 ? digits.slice(0, 14) : null;
  if (principal14) {
    infos.push({ siret: principal14, label: raisonSociale || principal14 });
    seen.add(principal14);
  }
  if (keys.length === 0) {
    if (!seen.has('default')) infos.push({ siret: 'default', label: 'Société' });
    return infos;
  }
  keys.forEach((k) => {
    if (!seen.has(k)) {
      infos.push({ siret: k, label: k === 'default' ? 'Société' : k });
      seen.add(k);
    }
  });
  return infos;
}

/**
 * Expansion d’une ligne Taxes & impôts vers des dates dans [startDate, endDate].
 * Copie métier de taxes-impots-manager.js#getDeadlinesForItem.
 */
export function fiscalExpandTaxItemDeadlines(item, startDate, endDate, siretLabel, siret) {
  const deadlines = [];
  const startYear = startDate.getFullYear();
  const endYear = endDate.getFullYear();
  const day = Math.min(31, Math.max(1, parseInt(item.day, 10) || 15));
  const month = Math.min(12, Math.max(1, parseInt(item.month, 10) || 1)) - 1;
  const labelSuffix = siretLabel ? ` (${siretLabel})` : '';
  const siretNorm = normSiretTaxesImpots(siret || item.siret);

  function push(d, lbl, typ) {
    if (d >= startDate && d <= endDate) {
      deadlines.push({
        type: typ || String(item.id || '').toUpperCase(),
        label: (lbl || item.label) + labelSuffix,
        date: d,
        category: item.category,
        source: 'taxesImpots',
        itemId: item.id,
        siret: siretNorm,
      });
    }
  }

  if (item.periodicite === 'mensuel') {
    for (let y = startYear; y <= endYear; y += 1) {
      for (let m = 0; m < 12; m += 1) {
        const safeDay = Math.min(day, new Date(y, m + 1, 0).getDate());
        const d = new Date(y, m, safeDay);
        push(d, item.label, String(item.id || '').toUpperCase());
      }
    }
  } else if (item.periodicite === 'trimestriel') {
    const trimestrielMois = [2, 5, 8, 11];
    for (let year = startYear; year <= endYear; year += 1) {
      for (let i = 0; i < 4; i += 1) {
        const m = trimestrielMois[i];
        const lastDay = new Date(year, m + 1, 0).getDate();
        const safeDay = Math.min(day, lastDay);
        const d = new Date(year, m, safeDay);
        push(d, item.label, String(item.id || '').toUpperCase());
      }
      const soldeMonth = Math.min(12, Math.max(1, parseInt(item.soldeMonth, 10) || 4)) - 1;
      const soldeDay = Math.min(31, Math.max(1, parseInt(item.soldeDay, 10) || 19));
      const lastDaySolde = new Date(year, soldeMonth + 1, 0).getDate();
      const safeDaySolde = Math.min(soldeDay, lastDaySolde);
      const dSolde = new Date(year, soldeMonth, safeDaySolde);
      push(dSolde, `${item.label} - Solde à payer`, `${String(item.id || '').toUpperCase()}_SOLDE`);
    }
  } else if (item.periodicite === 'semestriel') {
    for (let year = startYear; year <= endYear; year += 1) {
      for (let i = 0; i < 2; i += 1) {
        const m = (month + i * 6) % 12;
        const lastDay = new Date(year, m + 1, 0).getDate();
        const safeDay = Math.min(day, lastDay);
        const d = new Date(year, m, safeDay);
        push(d, item.label, String(item.id || '').toUpperCase());
      }
    }
  } else {
    for (let year = startYear; year <= endYear; year += 1) {
      const lastDay = new Date(year, month + 1, 0).getDate();
      const safeDay = Math.min(day, lastDay);
      const d = new Date(year, month, safeDay);
      push(d, item.label, String(item.id || '').toUpperCase());
    }
  }

  return deadlines;
}

export function fiscalTaxImpotsDeadlinesForRange(startDate, endDate, siretInfos) {
  const deadlines = [];
  const infos = siretInfos && siretInfos.length > 0 ? siretInfos : [{ siret: 'default', label: 'Société' }];
  infos.forEach(({ siret, label }) => {
    const items = taxesImpotsLoadItems(siret);
    items.forEach((item) => {
      deadlines.push(...fiscalExpandTaxItemDeadlines(item, startDate, endDate, label, siret));
    });
  });
  return deadlines.sort((a, b) => new Date(a.date) - new Date(b.date));
}

/** Jalons URSSAF jour 5 (comme calculateURSSAFDates du legacy). */
export function fiscalUrssafDeadlinesForRange(startDate, endDate) {
  const deadlines = [];
  const startYear = startDate.getFullYear();
  const endYear = endDate.getFullYear();
  for (let y = startYear; y <= endYear; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const dateDeclaration = new Date(y, m - 1, 5);
      if (dateDeclaration >= startDate && dateDeclaration <= endDate) {
        deadlines.push({
          type: 'URSSAF',
          label: `Déclaration URSSAF ${MONTH_NAMES_FR[m - 1]}`,
          date: dateDeclaration,
          category: 'social',
          regime: 'mensuel',
        });
      }
    }
  }
  return deadlines;
}

/** Dates de fin d’exercice dans la fenêtre. */
export function fiscalExerciceClosureDeadlines(exercices, startDate, endDate) {
  const deadlines = [];
  if (!Array.isArray(exercices)) return deadlines;
  exercices.forEach((exercice) => {
    if (!exercice?.dateFin) return;
    const dateFin = new Date(exercice.dateFin);
    if (dateFin >= startDate && dateFin <= endDate) {
      deadlines.push({
        type: 'EXERCICE',
        label: `Clôture exercice ${exercice.codeExercice || 'N/A'}`,
        date: dateFin,
        category: 'exercice',
        exerciceId: exercice.id,
      });
    }
  });
  return deadlines;
}

/**
 * Toutes les échéances dans [startDate, endDate], comme CalendarManager.getDeadlines.
 */
export function fiscalCollectDeadlinesInRange(startDate, endDate, ctx) {
  const { siretPrincipal, raisonSociale, exercices } = ctx || {};

  const urssaf = fiscalUrssafDeadlinesForRange(startDate, endDate);
  const siretInfos = fiscalBuildSiretInfos(siretPrincipal, raisonSociale);
  const taxes = fiscalTaxImpotsDeadlinesForRange(startDate, endDate, siretInfos);
  const closures = fiscalExerciceClosureDeadlines(exercices || [], startDate, endDate);

  const merged = [...urssaf, ...taxes, ...closures];
  const seen = new Set();
  const deduped = [];
  merged.forEach((d) => {
    const key = `${fiscalStripDay(d.date)}|${d.label}|${d.type}|${d.category}`;
    if (seen.has(key)) return;
    seen.add(key);
    deduped.push(d);
  });

  return deduped
    .filter((d) => {
      const deadlineDate = new Date(d.date);
      return deadlineDate >= startDate && deadlineDate <= endDate;
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

/** Repère les jours du mois ayant des trajets IK (y compris période dateDebut–dateFin). */
export function fiscalTrajetsDaysForMonth(year, monthIndex, trajetsParDate) {
  const days = new Set();
  if (!trajetsParDate || typeof trajetsParDate !== 'object') return days;

  const addRangeToMonth = (startStr, endStr) => {
    const s0 = String(startStr || '').trim().split('T')[0];
    let e0 = String(endStr || '').trim().split('T')[0] || s0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s0)) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e0)) e0 = s0;
    const end = e0 < s0 ? s0 : e0;
    const cur = new Date(
      parseInt(s0.slice(0, 4), 10),
      parseInt(s0.slice(5, 7), 10) - 1,
      parseInt(s0.slice(8, 10), 10)
    );
    const last = new Date(
      parseInt(end.slice(0, 4), 10),
      parseInt(end.slice(5, 7), 10) - 1,
      parseInt(end.slice(8, 10), 10)
    );
    if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) return;
    for (let d = new Date(cur); d <= last; d.setDate(d.getDate() + 1)) {
      if (d.getFullYear() === year && d.getMonth() === monthIndex) {
        days.add(d.getDate());
      }
    }
  };

  Object.keys(trajetsParDate).forEach((anchor) => {
    const parts = (anchor || '').split('-');
    if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return;
    const entries = trajetsParDate[anchor];
    if (!Array.isArray(entries)) return;
    entries.forEach((e) => {
      (e.trajets || []).forEach((t) => {
        const fin = (t && t.dateFin && String(t.dateFin).trim().split('T')[0]) || anchor;
        addRangeToMonth(anchor, fin);
      });
    });
  });
  return days;
}

export function calendarLoadStatuts() {
  try {
    const raw = localStorage.getItem(CALENDAR_ECHEANCE_STATUTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

export function calendarSaveStatuts(data) {
  try {
    localStorage.setItem(CALENDAR_ECHEANCE_STATUTS_KEY, JSON.stringify(data));
  } catch (_) {}
}

export function calendarEcheanceStorageKey(codeExercice, label, dateStr, type, category) {
  const codeEx = codeExercice || 'default';
  const d = fiscalStripDay(dateStr);
  return `${codeEx}|${d}|${label || ''}|${type || ''}|${category || ''}`;
}

export function calendarGetEcheanceStatut(codeExercice, label, dateStr, type, category) {
  const data = calendarLoadStatuts();
  const key = calendarEcheanceStorageKey(codeExercice, label, dateStr, type, category);
  return data[key] || null;
}

export function calendarSetEcheanceStatut(codeExercice, label, dateStr, type, category, statut, montantPaye) {
  const data = calendarLoadStatuts();
  const key = calendarEcheanceStorageKey(codeExercice, label, dateStr, type, category);
  const current = data[key] || {};
  const num = montantPaye != null && montantPaye !== '' && !Number.isNaN(parseFloat(montantPaye))
    ? parseFloat(montantPaye)
    : (current.montantPaye != null ? current.montantPaye : null);
  data[key] = {
    statut: statut != null ? statut : (current.statut || null),
    montantPaye: num,
    dateTraitement: new Date().toISOString(),
  };
  calendarSaveStatuts(data);
  return data[key];
}

export function fiscalCategoryColor(category) {
  const colors = {
    fiscal: '#3b82f6',
    social: '#10b981',
    exercice: '#8b5cf6',
    juridique: '#0ea5e9',
  };
  return colors[category] || '#6b7280';
}

export function fiscalCategoryIcon(category) {
  const icons = {
    fiscal: '💰',
    social: '👷',
    exercice: '📊',
    juridique: '⚖️',
  };
  return icons[category] || '📅';
}
