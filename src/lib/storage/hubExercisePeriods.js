function hubPeriodsOverlapIso(aDebut, aFin, bDebut, bFin) {
  try {
    const da = new Date(String(aDebut).split('T')[0]);
    const fa = new Date(String(aFin).split('T')[0]);
    const db = new Date(String(bDebut).split('T')[0]);
    const fb = new Date(String(bFin).split('T')[0]);
    if ([da, fa, db, fb].some((x) => Number.isNaN(x.getTime()))) return false;
    return da <= fb && fa >= db;
  } catch (_) {
    return false;
  }
}

function hubFindOverlappingExercice(list, dateDebut, dateFin, excludeId) {
  const skip = excludeId != null ? String(excludeId).trim() : '';
  for (const ex of list || []) {
    if (!ex?.id) continue;
    if (skip && String(ex.id) === skip) continue;
    if (hubPeriodsOverlapIso(dateDebut, dateFin, ex.dateDebut, ex.dateFin)) return ex;
  }
  return null;
}

/** Parse `YYYY-MM-DD` en date locale minuit (sans décalage UTC). */
function hubParseIsoDateLocal(iso) {
  const [y, m, d] = String(iso || '').split('T')[0].split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function hubFmtIsoDateLocal(d) {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

/**
 * Période d’exactement 12 mois civils : la date de fin est la veille du jour anniversaire
 * (+12 mois) après la date de début (aligné gestion fiscal classique).
 */
export function hubExercisePeriodIsExactlyTwelveMonths(dateDebut, dateFin) {
  const deb = hubParseIsoDateLocal(dateDebut);
  const fin = hubParseIsoDateLocal(dateFin);
  if (!deb || !fin || fin < deb) return false;
  const anniv = new Date(deb.getFullYear(), deb.getMonth() + 12, deb.getDate());
  const expectedFin = new Date(anniv.getFullYear(), anniv.getMonth(), anniv.getDate() - 1);
  return hubFmtIsoDateLocal(fin) === hubFmtIsoDateLocal(expectedFin);
}

/** Exercice avec la date de début la plus ancienne (puis date de fin, puis id). */
export function hubFindChronologicallyFirstExercice(list) {
  const xs = (list || []).filter((e) => e?.id && e.dateDebut && e.dateFin);
  if (!xs.length) return null;
  return [...xs].sort((a, b) => {
    const ad = String(a.dateDebut).split('T')[0];
    const bd = String(b.dateDebut).split('T')[0];
    const c = ad.localeCompare(bd);
    if (c !== 0) return c;
    const cf = String(a.dateFin).split('T')[0].localeCompare(String(b.dateFin).split('T')[0]);
    if (cf !== 0) return cf;
    return String(a.id).localeCompare(String(b.id));
  })[0];
}

/** Exercice chronologiquement précédent (N−1) dans la liste société. */
export function hubFindExercicePrecedent(exercicesList, exerciceId) {
  const xs = (exercicesList || []).filter((e) => e?.id && e.dateDebut && e.dateFin);
  if (!xs.length || !exerciceId) return null;
  const sorted = [...xs].sort((a, b) => {
    const ad = String(a.dateDebut).split('T')[0];
    const bd = String(b.dateDebut).split('T')[0];
    const c = ad.localeCompare(bd);
    if (c !== 0) return c;
    const cf = String(a.dateFin).split('T')[0].localeCompare(String(b.dateFin).split('T')[0]);
    if (cf !== 0) return cf;
    return String(a.id).localeCompare(String(b.id));
  });
  const idx = sorted.findIndex((e) => e.id === exerciceId);
  if (idx <= 0) return null;
  return sorted[idx - 1];
}

/** Lendemain de `dateFinIso`, puis période de 12 mois à partir de ce jour. */
export function hubSuggestTwelveMonthPeriodAfterExerciseEnd(dateFinIso) {
  const fin = hubParseIsoDateLocal(dateFinIso);
  if (!fin) return null;
  const deb = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 1);
  const anniv = new Date(deb.getFullYear(), deb.getMonth() + 12, deb.getDate());
  const fin2 = new Date(anniv.getFullYear(), anniv.getMonth(), anniv.getDate() - 1);
  return { debut: hubFmtIsoDateLocal(deb), fin: hubFmtIsoDateLocal(fin2) };
}

/** Veille de `dateDebutIso`, puis période de 12 mois se terminant ce jour-là. */
export function hubSuggestTwelveMonthPeriodBeforeExerciseStart(dateDebutIso) {
  const deb = hubParseIsoDateLocal(dateDebutIso);
  if (!deb) return null;
  const prevFin = new Date(deb.getFullYear(), deb.getMonth(), deb.getDate() - 1);
  const prevDeb = new Date(deb.getFullYear(), deb.getMonth() - 12, deb.getDate());
  return { debut: hubFmtIsoDateLocal(prevDeb), fin: hubFmtIsoDateLocal(prevFin) };
}

const HUB_CHAIN_PERIOD_MAX_ITER = 64;

/**
 * Comme {@link hubSuggestTwelveMonthPeriodAfterExerciseEnd}, mais décale la période vers l’avant
 * (fenêtres de 12 mois civils consécutives) jusqu’à ce qu’elle ne chevauche aucun exercice de `exercicesList`
 * (hors `excludeId`).
 */
export function hubSuggestTwelveMonthPeriodAfterExerciseEndSafe(dateFinIso, exercicesList, excludeId) {
  const fin = hubParseIsoDateLocal(dateFinIso);
  if (!fin) return null;
  let deb = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 1);
  const skip = excludeId != null ? String(excludeId).trim() : '';
  for (let i = 0; i < HUB_CHAIN_PERIOD_MAX_ITER; i++) {
    const anniv = new Date(deb.getFullYear(), deb.getMonth() + 12, deb.getDate());
    const fin2 = new Date(anniv.getFullYear(), anniv.getMonth(), anniv.getDate() - 1);
    const d1 = hubFmtIsoDateLocal(deb);
    const d2 = hubFmtIsoDateLocal(fin2);
    const conflict = hubFindOverlappingExercice(exercicesList, d1, d2, skip);
    if (!conflict) return { debut: d1, fin: d2 };
    const cx = hubParseIsoDateLocal(conflict.dateFin);
    if (!cx) return null;
    deb = new Date(cx.getFullYear(), cx.getMonth(), cx.getDate() + 1);
  }
  return null;
}

/**
 * Comme {@link hubSuggestTwelveMonthPeriodBeforeExerciseStart}, mais recule l’ancre tant que la période
 * proposée chevauche encore un exercice existant (hors `excludeId`).
 */
export function hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe(dateDebutIso, exercicesList, excludeId) {
  let anchor = hubParseIsoDateLocal(dateDebutIso);
  if (!anchor) return null;
  const skip = excludeId != null ? String(excludeId).trim() : '';
  for (let i = 0; i < HUB_CHAIN_PERIOD_MAX_ITER; i++) {
    const p = hubSuggestTwelveMonthPeriodBeforeExerciseStart(hubFmtIsoDateLocal(anchor));
    if (!p) return null;
    const conflict = hubFindOverlappingExercice(exercicesList, p.debut, p.fin, skip);
    if (!conflict) return p;
    const cd = hubParseIsoDateLocal(conflict.dateDebut);
    if (!cd) return null;
    anchor = cd;
  }
  return null;
}
