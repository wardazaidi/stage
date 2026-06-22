/**
 * Échéances et calendrier hebdomadaire — état d'avancement cabinet EC.
 */

/** @typedef {'hebdomadaire'|'mensuel'|'trimestriel'|'annuel'|'ponctuel'} Periodicite */

/**
 * @typedef {Object} EcheanceDef
 * @property {Periodicite} periodicite
 * @property {number} [jour] Jour du mois (1–28)
 * @property {number[]} [mois] Mois concernés (1–12), pour trimestriel/annuel
 */

/**
 * @typedef {Object} CatalogItemWithEcheance
 * @property {string} id
 * @property {string} label
 * @property {EcheanceDef} echeance
 * @property {boolean} [removable]
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** @param {Date} d */
export function getIsoWeekKey(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${pad2(week)}`;
}

/** @param {string} weekKey @param {number} delta */
export function shiftWeekKey(weekKey, delta) {
  const range = getWeekRangeFromKey(weekKey);
  const d = new Date(range.start);
  d.setDate(d.getDate() + delta * 7);
  return getIsoWeekKey(d);
}

/** @param {string} weekKey */
export function getWeekRangeFromKey(weekKey) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(weekKey || ''));
  if (!m) {
    const now = new Date();
    return getWeekRangeFromKey(getIsoWeekKey(now));
  }
  const year = parseInt(m[1], 10);
  const week = parseInt(m[2], 10);
  const jan4 = new Date(year, 0, 4);
  const day = jan4.getDay() || 7;
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - day + 1 + (week - 1) * 7);
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { start: monday, end: sunday, year, week };
}

/** @param {Date} start @param {Date} end */
function monthsIntersectingRange(start, end) {
  const out = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cur <= last) {
    out.push({ year: cur.getFullYear(), month: cur.getMonth() });
    cur.setMonth(cur.getMonth() + 1);
  }
  return out;
}

/** @param {string} label */
export function inferEcheanceFromLabel(label) {
  const l = String(label || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\bannuel/.test(l)) {
    if (/taxe sur les salaires/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [12] };
    return { periodicite: 'annuel', jour: 15, mois: [12] };
  }
  if (/\btrimestriel/.test(l)) {
    return { periodicite: 'trimestriel', jour: 15, mois: [3, 6, 9, 12] };
  }
  if (/\bmensuel/.test(l)) {
    if (/classement/.test(l)) return { periodicite: 'mensuel', jour: 10 };
    return { periodicite: 'mensuel', jour: 15 };
  }
  if (/\bhebdomad/.test(l)) return { periodicite: 'hebdomadaire' };

  if (/tva|ca3|ca12|deb\b|emebi|des\b/.test(l)) return { periodicite: 'mensuel', jour: 19 };
  if (/dsn|bulletin|paie|ducs|urssaf|retraite|prevoyance|charges sociales/.test(l)) {
    return { periodicite: 'mensuel', jour: 12 };
  }
  if (/reception|relance|reponse du client/.test(l)) return { periodicite: 'hebdomadaire' };
  if (/saisie achats|saisie ventes|saisie banque|rapprochement|lettrage/.test(l)) {
    return { periodicite: 'hebdomadaire' };
  }
  if (/liasse|2065|acomptes is|edi.tdfc/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [5] };
  if (/cfe\b/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [12] };
  if (/cvae/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [5] };
  if (/ifu/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [2] };
  if (/tvs|vehicules de societe/.test(l)) return { periodicite: 'annuel', jour: 15, mois: [12] };
  if (/ago|age|greffe|depot des comptes|bilan social/.test(l)) {
    return { periodicite: 'annuel', jour: 15, mois: [5, 6] };
  }
  if (/inventaire|cloture|a.nouveaux|plaquette|fec/.test(l)) {
    return { periodicite: 'annuel', jour: 15, mois: [12] };
  }
  if (/revision|archivage/.test(l)) return { periodicite: 'mensuel', jour: 20 };

  return { periodicite: 'ponctuel' };
}

/** @param {CatalogItemWithEcheance} item @param {string} weekKey */
export function isItemDueInWeek(item, weekKey) {
  const e = item.echeance || inferEcheanceFromLabel(item.label);
  const { start, end } = getWeekRangeFromKey(weekKey);

  if (e.periodicite === 'hebdomadaire' || e.periodicite === 'ponctuel') return true;

  const jour = Math.min(28, Math.max(1, e.jour || 15));

  if (e.periodicite === 'mensuel') {
    for (const { year, month } of monthsIntersectingRange(start, end)) {
      const deadline = new Date(year, month, jour, 12, 0, 0, 0);
      if (deadline >= start && deadline <= end) return true;
    }
    return false;
  }

  const mois = Array.isArray(e.mois) && e.mois.length ? e.mois : [12];

  if (e.periodicite === 'trimestriel' || e.periodicite === 'annuel') {
    for (const { year, month } of monthsIntersectingRange(start, end)) {
      if (!mois.includes(month + 1)) continue;
      const deadline = new Date(year, month, jour, 12, 0, 0, 0);
      if (deadline >= start && deadline <= end) return true;
    }
    return false;
  }

  return true;
}

/** @param {EcheanceDef} e */
export function formatEcheanceLabel(e) {
  if (!e) return 'Ponctuel';
  const j = e.jour || 15;
  switch (e.periodicite) {
    case 'hebdomadaire':
      return 'Hebdo.';
    case 'mensuel':
      return `Mensuel · ${j}`;
    case 'trimestriel':
      return `Trim. · ${j}`;
    case 'annuel':
      return `Annuel · ${(e.mois || [12]).join('/')}`;
    default:
      return 'Ponctuel';
  }
}

/** @param {string} weekKey */
export function formatWeekLabelFr(weekKey) {
  const { start, end } = getWeekRangeFromKey(weekKey);
  const opts = { day: 'numeric', month: 'short' };
  const a = start.toLocaleDateString('fr-FR', opts);
  const b = end.toLocaleDateString('fr-FR', { ...opts, year: 'numeric' });
  return `Semaine du ${a} au ${b}`;
}

/** @param {Array<{ id: string, label: string, removable?: boolean }>} items */
export function enrichCatalogWithEcheance(items) {
  return items.map((it) => ({
    ...it,
    echeance: it.echeance || inferEcheanceFromLabel(it.label),
  }));
}

/** @param {Record<string, unknown>} sectionState @param {string} itemId @param {string} weekKey */
export function getItemDoneForWeek(sectionState, itemId, weekKey) {
  const row = sectionState?.[itemId];
  if (row == null) return false;
  if (typeof row === 'boolean') return row;
  if (typeof row === 'object' && row.weeks && typeof row.weeks === 'object') {
    return !!row.weeks[weekKey];
  }
  return false;
}

/** @param {Record<string, unknown>} sectionState @param {string} itemId @param {string} weekKey @param {boolean} done */
export function setItemDoneForWeek(sectionState, itemId, weekKey, done) {
  const prev = sectionState?.[itemId];
  let weeks = {};
  if (prev && typeof prev === 'object' && prev.weeks && typeof prev.weeks === 'object') {
    weeks = { ...prev.weeks };
  }
  if (done) weeks[weekKey] = true;
  else delete weeks[weekKey];
  return { ...sectionState, [itemId]: { weeks } };
}

/** @param {CatalogItemWithEcheance[]} items @param {Record<string, unknown>} sectionState @param {string} weekKey */
export function countWeekProgress(items, sectionState, weekKey, { onlyDue = true } = {}) {
  const pool = onlyDue ? items.filter((it) => isItemDueInWeek(it, weekKey)) : items;
  const total = pool.length;
  if (!total) return { checked: 0, total: 0, pct: 0, dueCount: 0 };
  const checked = pool.filter((it) => getItemDoneForWeek(sectionState, it.id, weekKey)).length;
  return {
    checked,
    total,
    pct: Math.round((checked / total) * 100),
    dueCount: items.filter((it) => isItemDueInWeek(it, weekKey)).length,
  };
}

/** @param {Record<string, unknown>} sectionState */
export function migrateSectionStateToWeekly(sectionState, weekKey) {
  if (!sectionState || typeof sectionState !== 'object') return {};
  const next = {};
  for (const [id, val] of Object.entries(sectionState)) {
    if (typeof val === 'boolean') {
      next[id] = val ? { weeks: { [weekKey]: true } } : { weeks: {} };
    } else if (val && typeof val === 'object') {
      const weeks =
        val.weeks && typeof val.weeks === 'object' ? { ...val.weeks } : {};
      next[id] = { weeks };
    }
  }
  return next;
}

export const MONTH_SHORT_FR = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

/** @param {number} year */
export function getMonthKeysForYear(year) {
  const y = Number(year) || new Date().getFullYear();
  return Array.from({ length: 12 }, (_, i) => `${y}-${pad2(i + 1)}`);
}

/** @param {string} monthKey */
export function parseMonthKey(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!m) return { year: new Date().getFullYear(), month: 1 };
  return { year: parseInt(m[1], 10), month: parseInt(m[2], 10) };
}

/** @param {import('./etatAvancementFichesCatalog.js').ETAT_AVANCEMENT_SOCIAL_ITEMS[0]} item @param {string} monthKey */
export function isItemDueInMonth(item, monthKey) {
  const { month } = parseMonthKey(monthKey);
  const e = item.echeance || inferEcheanceFromLabel(item.label);

  if (e.periodicite === 'hebdomadaire' || e.periodicite === 'mensuel' || e.periodicite === 'ponctuel') {
    return true;
  }
  if (e.periodicite === 'trimestriel') {
    const mois = e.mois || [3, 6, 9, 12];
    return mois.includes(month);
  }
  if (e.periodicite === 'annuel') {
    const mois = e.mois || [12];
    return mois.includes(month);
  }
  return true;
}

/** @param {Record<string, unknown>} sectionState @param {string} itemId @param {string} monthKey */
export function getItemDoneForMonth(sectionState, itemId, monthKey) {
  const row = sectionState?.[itemId];
  if (row == null) return false;
  if (typeof row === 'boolean') return row;
  if (typeof row === 'object' && row.months && typeof row.months === 'object') {
    return !!row.months[monthKey];
  }
  return false;
}

/** @param {Record<string, unknown>} sectionState @param {string} itemId @param {string} monthKey @param {boolean} done */
export function setItemDoneForMonth(sectionState, itemId, monthKey, done) {
  const prev = sectionState?.[itemId];
  let months = {};
  if (prev && typeof prev === 'object' && prev.months && typeof prev.months === 'object') {
    months = { ...prev.months };
  }
  if (done) months[monthKey] = true;
  else delete months[monthKey];
  return { ...sectionState, [itemId]: { months } };
}

/**
 * @param {CatalogItemWithEcheance[]} items
 * @param {Record<string, unknown>} sectionState
 * @param {number} year
 */
export function countYearTableProgress(items, sectionState, year) {
  const monthKeys = getMonthKeysForYear(year);
  let total = 0;
  let checked = 0;
  for (const it of items) {
    for (const mk of monthKeys) {
      if (!isItemDueInMonth(it, mk)) continue;
      total += 1;
      if (getItemDoneForMonth(sectionState, it.id, mk)) checked += 1;
    }
  }
  return {
    checked,
    total,
    pct: total ? Math.round((checked / total) * 100) : 0,
  };
}

/** @param {Record<string, unknown>} sectionState @param {number} year */
export function migrateSectionStateToMonthly(sectionState, year) {
  if (!sectionState || typeof sectionState !== 'object') return {};
  const monthKeys = getMonthKeysForYear(year);
  const next = {};

  for (const [id, val] of Object.entries(sectionState)) {
    const months = {};

    if (typeof val === 'boolean') {
      if (val) {
        for (const mk of monthKeys) months[mk] = true;
      }
      next[id] = { months };
      continue;
    }

    if (val && typeof val === 'object') {
      if (val.months && typeof val.months === 'object') {
        next[id] = { months: { ...val.months } };
        continue;
      }
      if (val.weeks && typeof val.weeks === 'object') {
        for (const [wk, ok] of Object.entries(val.weeks)) {
          if (!ok) continue;
          const range = getWeekRangeFromKey(wk);
          for (const mk of monthKeys) {
            const { year: y, month: mo } = parseMonthKey(mk);
            const start = new Date(y, mo - 1, 1);
            const end = new Date(y, mo, 0, 23, 59, 59, 999);
            if (range.end >= start && range.start <= end) months[mk] = true;
          }
        }
        next[id] = { months };
        continue;
      }
    }
    next[id] = { months: {} };
  }
  return next;
}

/**
 * @param {Record<string, unknown>} sectionState
 * @param {CatalogItemWithEcheance[]} items
 * @param {string[]} monthKeys
 * @param {boolean} checked
 * @param {{ onlyDue?: boolean }} [opts]
 */
export function applyMonthCheckAll(sectionState, items, monthKeys, checked, opts = {}) {
  let next = { ...sectionState };
  for (const it of items) {
    for (const mk of monthKeys) {
      if (opts.onlyDue && !isItemDueInMonth(it, mk)) continue;
      next = setItemDoneForMonth(next, it.id, mk, checked);
    }
  }
  return next;
}

/** @param {object} ex */
export function getPlanningYearFromExercice(ex) {
  if (!ex || typeof ex !== 'object') return new Date().getFullYear();
  for (const key of ['dateFin', 'dateDebut', 'fin', 'debut']) {
    const raw = ex[key];
    if (!raw) continue;
    try {
      const d = new Date(String(raw).split('T')[0] || raw);
      if (!Number.isNaN(d.getTime())) return d.getFullYear();
    } catch (_) {}
  }
  const code = String(ex.codeExercice || ex.code || '');
  const ym = code.match(/(20\d{2})/);
  if (ym) return parseInt(ym[1], 10);
  return new Date().getFullYear();
}
