export function getInitials(name) {
  if (!name) return '?';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function formatExerciceDateFr(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(String(dateStr).split('T')[0] || dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (_) {
    return String(dateStr);
  }
}

export function formatExerciceRange(ex) {
  if (!ex) return '—';
  const d1 = formatExerciceDateFr(ex.dateDebut);
  const d2 = formatExerciceDateFr(ex.dateFin);
  if (d1 && d2) return `${d1} → ${d2}`;
  return d1 || d2 || '—';
}

/** Code exercice généré côté stockage (ex_… / exo_…) : à ne pas afficher comme « libellé métier ». */
export function looksLikeTechnicalExerciceCode(code) {
  const c = String(code || '').trim();
  if (!c) return false;
  if (/^(ex_|exo_|exercice_)/i.test(c)) return true;
  if (c.length >= 22 && /^[a-z0-9_]+$/i.test(c) && !/\s/.test(c)) return true;
  return false;
}

/**
 * Libellé court pour en-têtes HUB : code métier sur la 1re ligne ; si le code est technique, afficher « Exercice »
 * (la 2e ligne porte déjà la période via formatExerciceRange).
 */
export function formatExerciceShortCodeForHub(ex) {
  if (!ex) return 'Exercice';
  const raw = String(ex.codeExercice ?? ex.code_exercice ?? '').trim();
  if (raw && !looksLikeTechnicalExerciceCode(raw)) return raw;
  return 'Exercice';
}

/**
 * Titre lisible (ligne principale) : code métier + période, ou période seule si le code est technique.
 */
export function formatExerciceTitleForUi(ex) {
  if (!ex) return '—';
  const raw = String(ex.codeExercice ?? ex.code_exercice ?? '').trim();
  const range = formatExerciceRange(ex);
  if (raw && !looksLikeTechnicalExerciceCode(raw)) {
    return range !== '—' ? `${raw} · ${range}` : raw;
  }
  return range !== '—' ? `Exercice ${range}` : 'Exercice';
}

/** Société : identifiant interne type soc_… / long hash — réservé au hint, pas au libellé principal. */
export function looksLikeTechnicalSocieteCode(code) {
  const c = String(code || '').trim();
  if (!c) return false;
  if (/^(soc_|societe_)/i.test(c)) return true;
  if (c.length >= 28 && /^[a-z0-9]+$/i.test(c)) return true;
  return false;
}

export function statutExerciceLabel(ex) {
  if (!ex) return '';
  if (typeof ex.getStatutDossierLabel === 'function') return ex.getStatutDossierLabel();
  return ex.statut === 'cloture' ? 'Clôturé' : 'En cours';
}

export function getHubLegacyIframe() {
  if (typeof document === 'undefined') return null;
  return document.querySelector('iframe[title="Tableau de bord"]');
}

export function postToLegacyDashboard(payload) {
  const iframe = getHubLegacyIframe();
  try {
    if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(payload, '*');
  } catch (_) {}
}

export function formatRoleLabel(role, userType) {
  if (userType === 'compteEtablissement') return 'Compte établissement';
  const r = String(role || 'user').trim();
  if (r === 'super-admin') return 'Administrateur';
  if (r === 'admin') return 'Administrateur';
  return 'Collaborateur';
}

export function hubCompletionPctColor(pct) {
  if (pct == null || !Number.isFinite(pct)) return 'rgba(255,255,255,.95)';
  if (pct >= 100) return '#86efac';
  if (pct >= 75) return '#bfdbfe';
  if (pct >= 50) return '#fde047';
  return '#fca5a5';
}

/** Ligne de l’exercice actif — tableau Hub (liste exercices, données liées, etc.). */
export const hubActiveExerciseRowTrStyle = {
  background: 'linear-gradient(90deg, rgba(13, 148, 136, 0.26) 0%, rgba(204, 251, 241, 0.65) 38%, rgba(255, 255, 255, 1) 100%)',
  boxShadow: 'inset 5px 0 0 0 #0d9488, 0 0 0 1px rgba(13, 148, 136, 0.28)',
};

/** Pastille « Actif » dans la colonne dédiée. */
export const hubActiveExerciseBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 12px',
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  color: '#fff',
  background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)',
  boxShadow: '0 2px 10px rgba(13, 148, 136, 0.38)',
  border: '1px solid rgba(255, 255, 255, 0.25)',
};
