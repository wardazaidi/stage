import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  createExerciceHub,
  deleteExerciceHub,
  ensureDefaultExerciceForSocieteHub,
  getExercicesHubSnapshot,
  hubSuggestTwelveMonthPeriodAfterExerciseEndSafe,
  hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe,
  setSocieteExerciceActifId,
  updateExerciceMetaHub,
} from '../lib/storageKeys';
import { computeHubGlobalCompletionBreakdown } from '../lib/hubGlobalCompletion';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { formatExerciceRange, statutExerciceLabel } from '../components/dashboardLayoutUtils';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function sortExercisesDesc(list) {
  return [...(list || [])].sort((a, b) => String(b?.dateFin || '').localeCompare(String(a?.dateFin || '')));
}

/** Affiche une date ISO `YYYY-MM-DD` en `JJ/MM/AAAA` pour les cartes d’enchaînement. */
function formatIsoDateFr(iso) {
  const raw = String(iso || '').split('T')[0];
  const [y, m, d] = raw.split('-');
  if (!y || !m || !d) return raw || '—';
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

function isCloture(ex) {
  return String(ex?.statut || '').toLowerCase() === 'cloture';
}

function dureeApprox(debut, fin) {
  try {
    const a = new Date(String(debut).split('T')[0]);
    const b = new Date(String(fin).split('T')[0]);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return '—';
    const diff = Math.max(0, Math.round((b - a) / 86400000));
    const m = Math.floor(diff / 30);
    return m > 0 ? `≈ ${m} mois (${diff} j.)` : `${diff} jour(s)`;
  } catch (_) {
    return '—';
  }
}

function truncatePreview(str, max = 140) {
  const s = String(str ?? '').trim();
  if (!s) return '—';
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

function formatAssociePreviewLine(a) {
  if (!a || typeof a !== 'object') return '';
  const raison = String(a.raisonSociale ?? a.denomination ?? a.denominationSociale ?? '').trim();
  if (raison) return raison;
  const nom = String(a.nom ?? '').trim();
  const prenom = String(a.prenom ?? '').trim();
  const full = [prenom, nom].filter(Boolean).join(' ');
  return full || '';
}

/**
 * Aperçu des blocs juridique / social / fiscal effectivement repris lors d’une création avec `copyFromExerciceId`
 * (clone JSON profond de l’exercice source dans `createExerciceHub`).
 */
function buildDuplicateDataPreview(ex) {
  const jur = ex?.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
  const soc = ex?.social && typeof ex.social === 'object' ? ex.social : {};
  const fis = ex?.fiscal && typeof ex.fiscal === 'object' ? ex.fiscal : {};

  const jurLines = [];
  jurLines.push({ k: 'Raison sociale', v: truncatePreview(jur.raisonSociale, 100) });
  jurLines.push({
    k: 'Forme juridique',
    v: truncatePreview(jur.formeJuridique ?? jur.forme_juridique, 80),
  });
  jurLines.push({ k: 'SIRET', v: truncatePreview(jur.siret, 24) });
  if (jur.capitalSocial !== undefined && jur.capitalSocial !== null && String(jur.capitalSocial).trim() !== '') {
    jurLines.push({ k: 'Capital social', v: String(jur.capitalSocial) });
  }
  const gs = String(jur.gestionSalaries ?? jur.gestion_salaries ?? '').trim();
  if (gs) jurLines.push({ k: 'Gestion salariés', v: gs });
  const associes = Array.isArray(jur.associes) ? jur.associes : [];
  jurLines.push({
    k: 'Associés',
    v: `${associes.length} ligne(s)`,
  });
  const veh = Array.isArray(jur.vehicules) ? jur.vehicules : [];
  if (veh.length) jurLines.push({ k: 'Véhicules', v: `${veh.length} ligne(s)` });
  const etab = jur.etablissementsSecondaires ?? jur.etablissements_secondaires;
  const etabArr = Array.isArray(etab) ? etab : [];
  if (etabArr.length) jurLines.push({ k: 'Établissements secondaires', v: `${etabArr.length}` });
  const partArr = Array.isArray(jur.participations) ? jur.participations : [];
  if (partArr.length) jurLines.push({ k: 'Participations', v: `${partArr.length}` });
  const traj = jur.trajetsParDate && typeof jur.trajetsParDate === 'object' ? jur.trajetsParDate : {};
  const nTraj = Object.keys(traj).length;
  if (nTraj) jurLines.push({ k: 'Trajets / IK (entrées)', v: `${nTraj} jour(s)` });
  const obj = String(jur.objetSocial ?? jur.objet_social ?? '').trim();
  if (obj) jurLines.push({ k: 'Objet social', v: truncatePreview(obj, 160) });

  const associeNames = associes
    .slice(0, 12)
    .map(formatAssociePreviewLine)
    .filter(Boolean);

  const walkSocialFiscal = (objFlat, maxKeys) => {
    const keys = Object.keys(objFlat || {});
    const lines = [];
    for (const key of keys.slice(0, maxKeys)) {
      const val = objFlat[key];
      if (val != null && typeof val === 'object' && !Array.isArray(val)) {
        lines.push({ k: key, v: `${Object.keys(val).length} champ(s)` });
      } else if (Array.isArray(val)) {
        lines.push({ k: key, v: `${val.length} élément(s)` });
      } else {
        lines.push({ k: key, v: truncatePreview(val, 100) });
      }
    }
    if (keys.length > maxKeys) {
      lines.push({ k: '…', v: `${keys.length - maxKeys} autre(s) clé(s)` });
    }
    return { lines, keyCount: keys.length };
  };

  const socialBlock = walkSocialFiscal(soc, 14);
  const fiscalBlock = walkSocialFiscal(fis, 14);

  return {
    jurLines,
    associeNames,
    socialLines: socialBlock.lines,
    fiscalLines: fiscalBlock.lines,
    socialKeyCount: socialBlock.keyCount,
    fiscalKeyCount: fiscalBlock.keyCount,
  };
}

function PreviewDl({ rows }) {
  const n = rows.length;
  return (
    <dl style={{ margin: 0, borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(226, 232, 240, 0.95)' }}>
      {rows.map((row, i) => (
        <div
          key={`${row.k}-${i}`}
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(108px, 38%) 1fr',
            gap: 10,
            padding: '8px 10px',
            borderBottom: i < n - 1 ? '1px solid rgba(241, 245, 249, 0.95)' : 'none',
            fontSize: 12,
            lineHeight: 1.45,
            background: i % 2 === 0 ? 'rgba(255,255,255,0.92)' : 'rgba(248, 250, 252, 0.75)',
          }}
        >
          <dt style={{ margin: 0, color: '#64748b', fontWeight: 600 }}>{row.k}</dt>
          <dd style={{ margin: 0, color: '#0f172a', wordBreak: 'break-word', fontVariantNumeric: 'tabular-nums' }}>{row.v}</dd>
        </div>
      ))}
    </dl>
  );
}

function VoletCard({ icon, title, accent, children }) {
  const border = accent === 'sky' ? 'rgba(14, 165, 233, 0.2)' : accent === 'amber' ? 'rgba(245, 158, 11, 0.22)' : 'rgba(99, 102, 241, 0.18)';
  const bar =
    accent === 'sky'
      ? 'linear-gradient(180deg, #0ea5e9, #38bdf8)'
      : accent === 'amber'
        ? 'linear-gradient(180deg, #d97706, #fbbf24)'
        : 'linear-gradient(180deg, #6366f1, #8b5cf6)';
  return (
    <div
      style={{
        position: 'relative',
        borderRadius: 14,
        padding: '14px 14px 16px',
        background: 'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(248,250,252,0.92) 100%)',
        border: `1px solid ${border}`,
        boxShadow: '0 2px 12px rgba(15, 23, 42, 0.04)',
      }}
    >
      <div style={{ position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: '0 4px 4px 0', background: bar }} />
      <div style={{ paddingLeft: 12, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 18, lineHeight: 1 }} aria-hidden>
          {icon}
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#334155', letterSpacing: '0.04em', textTransform: 'uppercase' }}>{title}</span>
      </div>
      <div style={{ paddingLeft: 12 }}>{children}</div>
    </div>
  );
}

/** Carte période pour les modales création suivant / précédent. */
function PeriodPreviewCard({ variant, debutLabel, finLabel, debutIso, finIso }) {
  const indigo = variant === 'indigo';
  return (
    <div
      style={{
        position: 'relative',
        borderRadius: 18,
        overflow: 'hidden',
        padding: '18px 18px 16px',
        background: indigo
          ? 'linear-gradient(145deg, rgba(99,102,241,0.11) 0%, rgba(255,255,255,0.98) 42%, rgba(238,242,255,0.55) 100%)'
          : 'linear-gradient(145deg, rgba(14,165,233,0.1) 0%, rgba(255,255,255,0.98) 42%, rgba(224,242,254,0.48) 100%)',
        border: indigo ? '1px solid rgba(99, 102, 241, 0.24)' : '1px solid rgba(14, 165, 233, 0.26)',
        boxShadow: '0 12px 40px -16px rgba(99, 102, 241, 0.18), 0 4px 14px -6px rgba(15, 23, 42, 0.08)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: indigo ? 'linear-gradient(90deg, #6366f1 0%, #8b5cf6 55%, #a78bfa 100%)' : 'linear-gradient(90deg, #0284c7 0%, #0ea5e9 50%, #38bdf8 100%)',
        }}
      />
      <div
        style={{
          fontSize: 10,
          fontWeight: 800,
          color: indigo ? '#4f46e5' : '#0369a1',
          textTransform: 'uppercase',
          letterSpacing: '0.14em',
          marginBottom: 12,
        }}
      >
        Nouvelle période · 12 mois civils
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 5, fontWeight: 600 }}>Début</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{debutLabel}</div>
        </div>
        <span style={{ color: indigo ? '#c7d2fe' : '#bae6fd', fontSize: 24, fontWeight: 200, flexShrink: 0 }} aria-hidden>
          →
        </span>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 5, fontWeight: 600 }}>Fin</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{finLabel}</div>
        </div>
      </div>
      <div
        style={{
          marginTop: 14,
          paddingTop: 12,
          borderTop: '1px solid rgba(226,232,240,0.85)',
          fontSize: 11,
          color: '#94a3b8',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          letterSpacing: '0.02em',
        }}
      >
        {debutIso} · {finIso}
      </div>
    </div>
  );
}

/** Détail repliable : données copiées depuis l’exercice source (volets juridique, social, fiscal). */
function DuplicateDataPreview({ ex }) {
  const [detailOpen, setDetailOpen] = useState(true);
  if (!ex) return null;
  const p = buildDuplicateDataPreview(ex);
  return (
    <div
      style={{
        marginTop: 4,
        borderRadius: 18,
        border: '1px solid rgba(226, 232, 240, 0.95)',
        background: 'linear-gradient(180deg, rgba(248,250,252,0.98) 0%, rgba(241,245,249,0.65) 100%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setDetailOpen((v) => !v)}
        aria-expanded={detailOpen}
        style={{
          width: '100%',
          textAlign: 'left',
          cursor: 'pointer',
          fontWeight: 700,
          fontSize: 13,
          color: '#312e81',
          background: 'linear-gradient(180deg, rgba(238,242,255,0.85) 0%, rgba(224,231,255,0.35) 100%)',
          border: 'none',
          borderBottom: detailOpen ? '1px solid rgba(199, 210, 254, 0.65)' : 'none',
          padding: '12px 16px',
          fontFamily: 'inherit',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            aria-hidden
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
              color: '#fff',
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 4px 12px rgba(79, 70, 229, 0.35)',
            }}
          >
            📋
          </span>
          <span>
            {detailOpen ? 'Masquer le détail copié' : 'Afficher le détail des données'}
            <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: '#64748b', marginTop: 2 }}>
              Juridique · Social · Fiscal
            </span>
          </span>
        </span>
        <span
          aria-hidden
          style={{
            fontSize: 11,
            color: '#6366f1',
            transform: detailOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
          }}
        >
          ▼
        </span>
      </button>
      {detailOpen ? (
        <div style={{ padding: '14px 16px 18px' }}>
          <div
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              padding: '12px 14px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.9)',
              border: '1px solid rgba(226, 232, 240, 0.95)',
              marginBottom: 14,
            }}
          >
            <span style={{ fontSize: 20, lineHeight: 1, flexShrink: 0 }} aria-hidden>
              ℹ️
            </span>
            <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.6 }}>
              Le dossier exercice source est dupliqué en profondeur : blocs <strong>juridique</strong>, <strong>social</strong> et{' '}
              <strong>fiscal</strong>, et données associées. Seuls <strong>identifiant</strong>, <strong>code exercice</strong>,{' '}
              <strong>période</strong> et <strong>statut</strong> sont recalculés pour le nouvel exercice.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <VoletCard icon="⚖️" title="Volet juridique" accent="indigo">
              <PreviewDl rows={p.jurLines} />
              {p.associeNames.length > 0 ? (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, marginBottom: 6 }}>Aperçu associés</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#334155', lineHeight: 1.55 }}>
                    {p.associeNames.map((name, i) => (
                      <li key={i}>{name}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </VoletCard>
            <VoletCard icon="👥" title="Volet social" accent="sky">
              {p.socialKeyCount === 0 ? (
                <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>Aucune donnée saisie — objet vide repris tel quel.</p>
              ) : (
                <PreviewDl rows={p.socialLines} />
              )}
            </VoletCard>
            <VoletCard icon="📊" title="Volet fiscal" accent="amber">
              {p.fiscalKeyCount === 0 ? (
                <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>Aucune donnée saisie — objet vide repris tel quel.</p>
              ) : (
                <PreviewDl rows={p.fiscalLines} />
              )}
            </VoletCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#6366f1', '#4f46e5'),
  btnPrimary: btnPrimaryGradient('#6366f1', '#4f46e5'),
  /** Carte surface unique pour toute la page (alignée sur les panneaux d’enchaînement) */
  surfaceCard: {
    width: '100%',
    boxSizing: 'border-box',
    position: 'relative',
    borderRadius: 22,
    overflow: 'visible',
    border: '1px solid rgba(255, 255, 255, 0.72)',
    background:
      'linear-gradient(145deg, rgba(255,255,255,0.96) 0%, rgba(248,250,252,0.99) 45%, rgba(238,242,255,0.4) 100%)',
    boxShadow:
      '0 0 0 1px rgba(99, 102, 241, 0.06), 0 4px 8px -2px rgba(15, 23, 42, 0.05), 0 20px 48px -20px rgba(99, 102, 241, 0.16)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    padding: '22px 24px',
  },
  surfaceCardDanger: {
    width: '100%',
    boxSizing: 'border-box',
    position: 'relative',
    borderRadius: 22,
    overflow: 'visible',
    border: '1px solid rgba(254, 202, 202, 0.85)',
    background: 'linear-gradient(145deg, rgba(254,242,242,0.98) 0%, rgba(255,255,255,0.96) 55%, rgba(255,247,237,0.35) 100%)',
    boxShadow: '0 0 0 1px rgba(185, 28, 28, 0.06), 0 18px 44px -18px rgba(220, 38, 38, 0.14)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    padding: '22px 24px',
  },
  pageCardStack: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: 18,
    boxSizing: 'border-box',
  },
  /** Panneau « suivant / précédent » — style carte moderne (verre, ombre douce) */
  chainPanel: {
    position: 'relative',
    borderRadius: 22,
    overflow: 'visible',
    minWidth: 0,
    border: '1px solid rgba(255, 255, 255, 0.65)',
    background:
      'linear-gradient(155deg, rgba(255,255,255,0.92) 0%, rgba(248,250,252,0.98) 45%, rgba(238,242,255,0.55) 100%)',
    boxShadow:
      '0 0 0 1px rgba(99, 102, 241, 0.06), 0 2px 4px rgba(15, 23, 42, 0.02), 0 20px 50px -20px rgba(99, 102, 241, 0.18), 0 12px 32px -16px rgba(15, 23, 42, 0.08)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    display: 'flex',
    flexDirection: 'column',
  },
  chainPanelAccentTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    background: 'linear-gradient(90deg, #6366f1 0%, #8b5cf6 50%, #a78bfa 100%)',
    opacity: 0.95,
  },
  chainPanelMuted: {
    position: 'relative',
    borderRadius: 22,
    overflow: 'visible',
    minWidth: 0,
    border: '1px dashed rgba(148, 163, 184, 0.45)',
    background: 'linear-gradient(180deg, rgba(248,250,252,0.95) 0%, rgba(241,245,249,0.88) 100%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7)',
    display: 'flex',
    flexDirection: 'column',
  },
  chainPanelHead: {
    padding: '18px 20px 14px',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    borderBottom: '1px solid rgba(226, 232, 240, 0.65)',
  },
  chainPanelBody: {
    padding: '18px 20px 22px',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
  },
  chainIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 20,
    flexShrink: 0,
    boxShadow: '0 4px 14px rgba(99, 102, 241, 0.25)',
  },
  chainDateBox: {
    marginTop: 14,
    marginBottom: 16,
    padding: '16px 18px',
    borderRadius: 16,
    background: 'linear-gradient(180deg, #ffffff 0%, rgba(248,250,252,0.96) 100%)',
    border: '1px solid rgba(226, 232, 240, 0.9)',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255,255,255,1)',
  },
  chainBtn: {
    marginTop: 'auto',
    width: '100%',
    justifyContent: 'center',
    padding: '14px 22px',
    fontSize: 14,
    fontWeight: 700,
    letterSpacing: '0.02em',
    borderRadius: 14,
    border: 'none',
    boxShadow: '0 4px 14px rgba(99, 102, 241, 0.35), inset 0 1px 0 rgba(255,255,255,0.2)',
    cursor: 'pointer',
    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
  },
};

export default function ExerciceActionsView({ embedded = false }) {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [revision, setRevision] = useState(0);
  const [snap, setSnap] = useState({ exercices: [], activeId: null });
  const [busy, setBusy] = useState(false);
  /** Confirmation moderne (remplace window.confirm) */
  const [confirmKind, setConfirmKind] = useState(null); // 'suivant' | 'precedent' | 'cloture' | 'supprimer' | null
  const [selectedId, setSelectedId] = useState(() => {
    try {
      const s = sessionStorage.getItem('finaxis_exercice_actions_id');
      return s ? String(s).trim() : '';
    } catch (_) {
      return '';
    }
  });

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setSnap({ exercices: [], activeId: null });
      return;
    }
    ensureDefaultExerciceForSocieteHub(user.id, socCode);
    setSnap(getExercicesHubSnapshot(user.id, socCode));
  }, [user?.id, socCode]);

  useEffect(() => {
    reload();
  }, [reload, revision]);

  useEffect(() => {
    if (!selectedId) return;
    try {
      sessionStorage.setItem('finaxis_exercice_actions_id', selectedId);
    } catch (_) {}
  }, [selectedId]);

  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  const sorted = useMemo(() => sortExercisesDesc(snap.exercices), [snap.exercices]);

  /** Un seul exercice → toujours celui-là ; plusieurs → par défaut l’exercice actif, sinon le plus récent (fin max), si sélection vide ou invalide. */
  useEffect(() => {
    const list = snap.exercices || [];
    const ordered = sortExercisesDesc(list);
    const idSet = new Set(list.filter((e) => e?.id).map((e) => String(e.id)));
    if (idSet.size === 0) {
      if (selectedId !== '') setSelectedId('');
      return;
    }
    if (ordered.length === 1) {
      const only = String(ordered[0].id);
      if (selectedId !== only) setSelectedId(only);
      return;
    }
    const latestId = ordered[0]?.id != null ? String(ordered[0].id) : '';
    const activeStr = snap.activeId != null ? String(snap.activeId) : '';
    const defaultMulti =
      activeStr && idSet.has(activeStr) ? activeStr : latestId;
    if (!defaultMulti) return;
    if (!selectedId || !idSet.has(String(selectedId))) {
      setSelectedId(defaultMulti);
    }
  }, [snap.exercices, snap.activeId, selectedId]);

  const ex = useMemo(
    () => sorted.find((e) => e && String(e.id) === String(selectedId)) || null,
    [sorted, selectedId]
  );

  const bd = useMemo(() => {
    if (!user?.id || !socCode || !selectedId) return null;
    return computeHubGlobalCompletionBreakdown(user.id, socCode, snap, { exerciceId: selectedId });
  }, [user?.id, socCode, selectedId, snap]);

  const suivantDates = ex
    ? hubSuggestTwelveMonthPeriodAfterExerciseEndSafe(ex.dateFin, snap.exercices, ex.id)
    : null;
  const precedentDates = ex
    ? hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe(ex.dateDebut, snap.exercices, ex.id)
    : null;
  const nbEx = snap.exercices?.length ?? 0;
  const premierId = snap.exercices?.[0]?.id;
  const peutSupprimer = nbEx > 1;
  const estActif = snap.activeId != null && ex?.id != null && String(snap.activeId) === String(ex.id);
  const estCloture = ex ? isCloture(ex) : false;
  const montrerPrecedent = nbEx === 1;

  const goIncomplete = (type, taux) => {
    const t = typeof taux === 'number' ? taux : 0;
    try {
      sessionStorage.setItem('finaxis_completion_incomplete_taux', String(t));
      sessionStorage.setItem('finaxis_completion_incomplete_type', type);
      sessionStorage.setItem('finaxis_completion_incomplete_return_view', 'exercices');
      sessionStorage.setItem('finaxis_completion_return_tab', 'actions');
    } catch (_) {}
    navigate({
      pathname: '/dashboard/exercices',
      search: '?tab=completude',
      state: { type, taux: t, returnTab: 'actions' },
    });
  };

  const executerCreerSuivant = async () => {
    if (!user?.id || !socCode || !ex?.id || !suivantDates) return;
    setBusy(true);
    try {
      const r = await Promise.resolve(
        createExerciceHub(user.id, socCode, {
          dateDebut: suivantDates.debut,
          dateFin: suivantDates.fin,
          copyFromExerciceId: String(ex.id),
          setActive: false,
        })
      );
      if (!r.success) toast.error(r.error || 'Échec');
      else {
        toast.success('Exercice suivant créé (données dupliquées).');
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const preparerSuivant = async () => {
    if (!user?.id || !socCode || !ex?.id) return;
    if (!suivantDates) {
      toast.error(
        'Impossible de proposer une période « suivante » sans chevauchement avec un exercice existant. Vérifiez la liste des exercices.',
      );
      return;
    }
    const pct = bd?.globalPct ?? 0;
    if (pct < 100) {
      goIncomplete('suivant', pct);
      return;
    }
    setConfirmKind('suivant');
  };

  const executerCreerPrecedent = async () => {
    if (!user?.id || !socCode || !ex?.id || !precedentDates || !montrerPrecedent) return;
    setBusy(true);
    try {
      const r = await Promise.resolve(
        createExerciceHub(user.id, socCode, {
          dateDebut: precedentDates.debut,
          dateFin: precedentDates.fin,
          copyFromExerciceId: String(ex.id),
          setActive: false,
        })
      );
      if (!r.success) toast.error(r.error || 'Échec');
      else {
        toast.success('Exercice précédent créé (données dupliquées).');
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const preparerPrecedent = async () => {
    if (!user?.id || !socCode || !ex?.id || !montrerPrecedent) return;
    if (!precedentDates) {
      toast.error(
        'Impossible de proposer une période « précédente » sans chevauchement. Vérifiez la liste des exercices.',
      );
      return;
    }
    const pct = bd?.globalPct ?? 0;
    if (pct < 100) {
      goIncomplete('precedent', pct);
      return;
    }
    setConfirmKind('precedent');
  };

  const executerCloture = async () => {
    if (!user?.id || !socCode || !ex?.id) return;
    setBusy(true);
    try {
      const r = await Promise.resolve(updateExerciceMetaHub(user.id, socCode, ex.id, { statut: 'cloture' }));
      if (!r.success) toast.error(r.error || 'Impossible');
      else {
        toast.success('Exercice clôturé.');
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const cloturer = () => {
    if (!user?.id || !socCode || !ex?.id) return;
    setConfirmKind('cloture');
  };

  const decloturer = async () => {
    if (!user?.id || !socCode || !ex?.id) return;
    setBusy(true);
    try {
      const r = await Promise.resolve(updateExerciceMetaHub(user.id, socCode, ex.id, { statut: 'en_cours' }));
      if (!r.success) toast.error(r.error || 'Impossible');
      else {
        toast.success('Exercice rouvert.');
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const definirActif = async () => {
    if (!user?.id || !socCode || !ex?.id) return;
    const r = setSocieteExerciceActifId(user.id, socCode, ex.id);
    if (!r.success) toast.error(r.error || 'Impossible');
    else {
      toast.success('Exercice actif mis à jour.');
      setRevision((n) => n + 1);
    }
  };

  const executerSuppression = async () => {
    if (!user?.id || !socCode || !ex?.id) return;
    setBusy(true);
    try {
      const r = await Promise.resolve(deleteExerciceHub(user.id, socCode, ex.id));
      if (!r.success) toast.error(r.error || 'Impossible');
      else {
        toast.success('Exercice supprimé.');
        setSelectedId('');
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const supprimer = () => {
    if (!user?.id || !socCode || !ex?.id) return;
    setConfirmKind('supprimer');
  };

  const traiterConfirmation = async () => {
    const k = confirmKind;
    setConfirmKind(null);
    if (!k) return;
    if (k === 'suivant') await executerCreerSuivant();
    else if (k === 'precedent') await executerCreerPrecedent();
    else if (k === 'cloture') await executerCloture();
    else if (k === 'supprimer') await executerSuppression();
  };

  if (!currentSociete) {
    const empty = <p style={{ padding: embedded ? '12px 0' : 24, color: '#64748b' }}>Choisissez une société.</p>;
    if (embedded) return empty;
    return (
      <div className="native-view-modern" style={S.page}>
        {empty}
      </div>
    );
  }

  const body = (
    <>
      {!embedded ? (
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>📊</div>
            <div>
              <h2 style={S.headerTitle}>Actions sur l’exercice</h2>
              <p style={S.headerSub}>
                Clôture, activation et enchaînement des exercices : la préparation du suivant ou du précédent inclut la duplication des données depuis l’exercice sélectionné — aligné sur le gestionnaire legacy.
              </p>
            </div>
          </div>
          <div style={S.actions}>
            <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
              Liste des exercices
            </button>
          </div>
        </div>
      ) : null}

      <div style={S.pageCardStack}>
        <div style={S.surfaceCard}>
          <label style={S.label}>Exercice cible</label>
          <select style={{ ...S.input, width: '100%', maxWidth: '100%' }} value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            <option value="">— Choisir —</option>
            {sorted.map((e) => (
              <option key={e.id} value={e.id}>
                {e.codeExercice || e.id} · {formatExerciceRange(e)}
                {snap.activeId && String(snap.activeId) === String(e.id) ? ' · actif' : ''}
              </option>
            ))}
          </select>
        </div>

        {!ex ? (
          <div style={S.surfaceCard}>
            <p style={{ margin: 0, color: '#64748b', fontSize: 14, lineHeight: 1.55 }}>
              Sélectionnez un exercice pour afficher les actions.
            </p>
          </div>
        ) : (
          <>
            <div style={S.surfaceCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#0f172a' }}>{ex.codeExercice || '—'}</h3>
                <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>{formatExerciceRange(ex)}</p>
                <p style={{ margin: '10px 0 0', fontSize: 13, color: '#475569' }}>
                  Durée indicative : <strong>{dureeApprox(ex.dateDebut, ex.dateFin)}</strong>
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {estActif ? (
                  <span style={{ padding: '6px 12px', borderRadius: 8, background: '#059669', color: '#fff', fontSize: 12, fontWeight: 700 }}>
                    Actif
                  </span>
                ) : null}
                <span style={{ padding: '6px 12px', borderRadius: 8, background: estCloture ? '#dc2626' : '#0ea5e9', color: '#fff', fontSize: 12, fontWeight: 700 }}>
                  {statutExerciceLabel(ex)}
                </span>
              </div>
            </div>
            {bd ? (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #f1f5f9' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b', marginBottom: 6 }}>Complétion (cet exercice)</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: bd.globalPct >= 100 ? '#059669' : '#d97706' }}>{bd.globalPct}%</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  Juridique {bd.jurPct}% · Fiscal {bd.fisPct}% · Social {bd.socPct === null ? '—' : `${bd.socPct}%`}
                </div>
              </div>
            ) : null}
          </div>

          <div style={S.surfaceCard}>
            <h4 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Actions principales
            </h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" style={S.btnOutline} disabled={busy} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
                ✏️ Modifier (liste exercices)
              </button>
              {!estCloture ? (
                <button type="button" style={{ ...S.btnOutline, color: '#b91c1c', borderColor: 'rgba(185,28,28,.35)' }} disabled={busy} onClick={cloturer}>
                  🔒 Clôturer
                </button>
              ) : (
                <button type="button" style={S.btnOutline} disabled={busy} onClick={decloturer}>
                  🔓 Déclôturer
                </button>
              )}
            </div>
            {estCloture && premierId != null && String(ex.id) !== String(premierId) ? (
              <p style={{ margin: '12px 0 0', fontSize: 12, color: '#b45309' }}>
                Un exercice clôturé qui n’est pas le premier en liste peut être soumis à des restrictions côté legacy ; utilisez la liste des exercices pour les dates.
              </p>
            ) : null}
          </div>

          <div style={S.surfaceCard}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, rgba(99,102,241,0.15) 0%, rgba(124,58,237,0.12) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                  flexShrink: 0,
                }}
                aria-hidden
              >
                ⧉
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>Enchaînement des exercices</h4>
                <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  Création + duplication des données
                </p>
              </div>
            </div>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: '#475569', lineHeight: 1.6 }}>
              Le <strong>premier</strong> exercice peut avoir une durée libre (liste → modifier). Chaque enchaînement couvre <strong>12 mois civils</strong>. La création n’est
              confirmée qu’avec une complétion à 100&nbsp;% — sinon redirection vers <strong>Complétion</strong>.
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                gap: 22,
                width: '100%',
                minWidth: 0,
                paddingBottom: 6,
              }}
            >
              {/* Suivant */}
              <div style={S.chainPanel} role="region" aria-label="Création exercice suivant">
                <div style={S.chainPanelAccentTop} aria-hidden />
                <div style={S.chainPanelHead}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        ...S.chainIconWrap,
                        background: 'linear-gradient(145deg, #6366f1 0%, #7c3aed 100%)',
                        color: '#fff',
                      }}
                      aria-hidden
                    >
                      →
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', letterSpacing: '-0.03em', lineHeight: 1.25 }}>
                        Exercice suivant
                      </div>
                      <div style={{ marginTop: 4, fontSize: 12, color: '#64748b', fontWeight: 500 }}>
                        Enchaînement après la clôture de période
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: '#4f46e5',
                      background: 'linear-gradient(135deg, rgba(99,102,241,0.14) 0%, rgba(124,58,237,0.1) 100%)',
                      padding: '6px 12px',
                      borderRadius: 100,
                      border: '1px solid rgba(99, 102, 241, 0.2)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    +12 mois
                  </span>
                </div>
                <div style={S.chainPanelBody}>
                  <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.6 }}>
                    Période commençant le <strong>lendemain</strong> de la fin de <strong>{ex.codeExercice || ex.id}</strong>. Données{' '}
                    <strong>juridique · social · fiscal</strong> copiées (création soumise à complétion 100&nbsp;%).
                  </p>
                  {suivantDates ? (
                    <div style={S.chainDateBox}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 12,
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            color: '#6366f1',
                            textTransform: 'uppercase',
                            letterSpacing: '0.1em',
                          }}
                        >
                          Période calculée
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            color: '#64748b',
                            background: 'rgba(15, 23, 42, 0.04)',
                            padding: '4px 8px',
                            borderRadius: 6,
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                          }}
                        >
                          12 mois civils
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'stretch',
                          gap: 0,
                          borderRadius: 12,
                          overflow: 'hidden',
                          border: '1px solid rgba(226, 232, 240, 0.9)',
                        }}
                      >
                        <div style={{ flex: 1, padding: '12px 14px', background: 'rgba(99, 102, 241, 0.04)' }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                            Début
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>
                            {formatIsoDateFr(suivantDates.debut)}
                          </div>
                          <code style={{ display: 'block', marginTop: 6, fontSize: 10, color: '#94a3b8', fontFamily: 'inherit' }}>{suivantDates.debut}</code>
                        </div>
                        <div
                          style={{
                            width: 40,
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)',
                            color: '#a5b4fc',
                            fontSize: 20,
                            fontWeight: 200,
                          }}
                          aria-hidden
                        >
                          →
                        </div>
                        <div style={{ flex: 1, padding: '12px 14px', textAlign: 'right', background: 'rgba(124, 58, 237, 0.04)' }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                            Fin
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>
                            {formatIsoDateFr(suivantDates.fin)}
                          </div>
                          <code style={{ display: 'block', marginTop: 6, fontSize: 10, color: '#94a3b8', fontFamily: 'inherit' }}>{suivantDates.fin}</code>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ ...S.chainDateBox, color: '#94a3b8', fontSize: 13, textAlign: 'center' }}>
                      Période non calculable — vérifiez les dates de l’exercice.
                    </div>
                  )}
                  <button
                    type="button"
                    style={{
                      ...S.btnPrimary,
                      ...S.chainBtn,
                      opacity: busy || !suivantDates ? 0.55 : 1,
                      cursor: busy || !suivantDates ? 'not-allowed' : 'pointer',
                    }}
                    disabled={busy || !suivantDates}
                    onClick={preparerSuivant}
                    aria-label={`Préparer la création de l’exercice suivant avec duplication des données depuis ${ex.codeExercice || ex.id}`}
                  >
                    Préparer création + duplication
                  </button>
                  <p style={{ margin: '12px 0 0', fontSize: 11, color: '#94a3b8', textAlign: 'center', lineHeight: 1.5, maxWidth: 280, marginLeft: 'auto', marginRight: 'auto' }}>
                    Complétion 100&nbsp;% requise · aligné legacy
                  </p>
                </div>
              </div>

              {/* Précédent */}
              <div
                style={montrerPrecedent && precedentDates ? S.chainPanel : S.chainPanelMuted}
                role="region"
                aria-label="Création exercice précédent"
              >
                {montrerPrecedent && precedentDates ? (
                  <div
                    style={{ ...S.chainPanelAccentTop, background: 'linear-gradient(90deg, #0ea5e9 0%, #38bdf8 50%, #7dd3fc 100%)' }}
                    aria-hidden
                  />
                ) : (
                  <div
                    style={{ ...S.chainPanelAccentTop, background: 'linear-gradient(90deg, #cbd5e1 0%, #e2e8f0 100%)', opacity: 0.9 }}
                    aria-hidden
                  />
                )}
                <div style={S.chainPanelHead}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        ...S.chainIconWrap,
                        background:
                          montrerPrecedent && precedentDates
                            ? 'linear-gradient(145deg, #0ea5e9 0%, #0284c7 100%)'
                            : 'linear-gradient(145deg, #94a3b8 0%, #64748b 100%)',
                        color: '#fff',
                        boxShadow:
                          montrerPrecedent && precedentDates
                            ? '0 4px 14px rgba(14, 165, 233, 0.3)'
                            : '0 2px 8px rgba(15, 23, 42, 0.12)',
                      }}
                      aria-hidden
                    >
                      ←
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', letterSpacing: '-0.03em', lineHeight: 1.25 }}>
                        Exercice précédent
                      </div>
                      <div style={{ marginTop: 4, fontSize: 12, color: '#64748b', fontWeight: 500 }}>Un seul exercice en portefeuille</div>
                    </div>
                  </div>
                  {montrerPrecedent && precedentDates ? (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        color: '#0284c7',
                        background: 'linear-gradient(135deg, rgba(14,165,233,0.14) 0%, rgba(56,189,248,0.1) 100%)',
                        padding: '6px 12px',
                        borderRadius: 100,
                        border: '1px solid rgba(14, 165, 233, 0.22)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      −12 mois
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#94a3b8',
                        background: 'rgba(241, 245, 249, 0.95)',
                        padding: '6px 12px',
                        borderRadius: 100,
                        border: '1px solid rgba(226, 232, 240, 0.9)',
                      }}
                    >
                      Inactif
                    </span>
                  )}
                </div>
                <div style={S.chainPanelBody}>
                  <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.6 }}>
                    Réservé si <strong>un seul</strong> exercice : période se terminant la veille du début actuel, avec <strong>duplication</strong> des données.
                  </p>
                  {montrerPrecedent && precedentDates ? (
                    <>
                      <div style={S.chainDateBox}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: 12,
                            flexWrap: 'wrap',
                            gap: 8,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              color: '#0284c7',
                              textTransform: 'uppercase',
                              letterSpacing: '0.1em',
                            }}
                          >
                            Période calculée
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              color: '#64748b',
                              background: 'rgba(15, 23, 42, 0.04)',
                              padding: '4px 8px',
                              borderRadius: 6,
                              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                            }}
                          >
                            12 mois civils
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'stretch',
                            gap: 0,
                            borderRadius: 12,
                            overflow: 'hidden',
                            border: '1px solid rgba(226, 232, 240, 0.9)',
                          }}
                        >
                          <div style={{ flex: 1, padding: '12px 14px', background: 'rgba(14, 165, 233, 0.05)' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                              Début
                            </div>
                            <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>
                              {formatIsoDateFr(precedentDates.debut)}
                            </div>
                            <code style={{ display: 'block', marginTop: 6, fontSize: 10, color: '#94a3b8', fontFamily: 'inherit' }}>{precedentDates.debut}</code>
                          </div>
                          <div
                            style={{
                              width: 40,
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)',
                              color: '#7dd3fc',
                              fontSize: 20,
                              fontWeight: 200,
                            }}
                            aria-hidden
                          >
                            →
                          </div>
                          <div style={{ flex: 1, padding: '12px 14px', textAlign: 'right', background: 'rgba(56, 189, 248, 0.06)' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                              Fin
                            </div>
                            <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>
                              {formatIsoDateFr(precedentDates.fin)}
                            </div>
                            <code style={{ display: 'block', marginTop: 6, fontSize: 10, color: '#94a3b8', fontFamily: 'inherit' }}>{precedentDates.fin}</code>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        style={{
                          ...S.btnPrimary,
                          ...S.chainBtn,
                          opacity: busy ? 0.55 : 1,
                          cursor: busy ? 'not-allowed' : 'pointer',
                        }}
                        disabled={busy}
                        onClick={preparerPrecedent}
                        aria-label={`Préparer la création de l’exercice précédent avec duplication depuis ${ex.codeExercice || ex.id}`}
                      >
                        Préparer création + duplication
                      </button>
                      <p style={{ margin: '12px 0 0', fontSize: 11, color: '#94a3b8', textAlign: 'center', lineHeight: 1.5, maxWidth: 280, marginLeft: 'auto', marginRight: 'auto' }}>
                        Complétion 100&nbsp;% requise · aligné legacy
                      </p>
                    </>
                  ) : (
                    <div
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '24px 16px',
                        marginTop: 8,
                        borderRadius: 14,
                        background: 'rgba(255,255,255,0.5)',
                        border: '1px dashed rgba(148, 163, 184, 0.45)',
                      }}
                    >
                      <p style={{ margin: 0, fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 1.65, maxWidth: 288 }}>
                        Utilisez d’abord <strong>Exercice suivant</strong> pour enchaîner, ou gardez un <strong>seul</strong> exercice pour ouvrir cette voie (équivalent
                        legacy).
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {!estActif && !estCloture ? (
            <div style={S.surfaceCard}>
              <button type="button" style={S.btnOutline} disabled={busy} onClick={definirActif}>
                ⭐ Définir comme exercice actif
              </button>
            </div>
          ) : null}

          {peutSupprimer ? (
            <div style={S.surfaceCardDanger}>
              <h4 style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 800, color: '#b91c1c', textTransform: 'uppercase' }}>Zone sensible</h4>
              <button type="button" style={{ ...S.btnOutline, color: '#b91c1c' }} disabled={busy} onClick={supprimer}>
                🗑️ Supprimer cet exercice
              </button>
            </div>
          ) : (
            <div style={S.surfaceCard}>
              <p style={{ margin: 0, fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
                La suppression est désactivée : il doit rester au moins un exercice.
              </p>
            </div>
          )}
        </>
      )}
      </div>

      <HubModal
        open={confirmKind !== null}
        onEscape={() => !busy && setConfirmKind(null)}
        icon={
          confirmKind === 'supprimer'
            ? '🗑️'
            : confirmKind === 'cloture'
              ? '🔒'
              : confirmKind === 'precedent'
                ? '←'
                : confirmKind === 'suivant'
                  ? '→'
                  : '✓'
        }
        title={
          confirmKind === 'suivant'
            ? 'Créer l’exercice suivant'
            : confirmKind === 'precedent'
              ? 'Créer l’exercice précédent'
              : confirmKind === 'cloture'
                ? 'Clôturer cet exercice'
                : confirmKind === 'supprimer'
                  ? 'Supprimer cet exercice'
                  : ''
        }
        danger={confirmKind === 'supprimer'}
        bodyAlign="left"
        panelMaxWidth={confirmKind === 'suivant' || confirmKind === 'precedent' ? 600 : 440}
        scrollBody={confirmKind === 'suivant' || confirmKind === 'precedent'}
        bodyScrollMaxHeight="min(56vh, 520px)"
        footerLayout={confirmKind === 'suivant' || confirmKind === 'precedent' ? 'row' : 'column'}
        body={
          confirmKind === 'suivant' && suivantDates && ex ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#3730a3',
                    background: 'linear-gradient(135deg, rgba(238,242,255,0.95) 0%, rgba(224,231,255,0.65) 100%)',
                    border: '1px solid rgba(165, 180, 252, 0.65)',
                    boxShadow: '0 2px 8px rgba(79, 70, 229, 0.08)',
                  }}
                >
                  <span aria-hidden>📋</span>
                  Source · {ex.codeExercice || ex.id}
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#64748b',
                    padding: '5px 10px',
                    borderRadius: 8,
                    background: 'rgba(241, 245, 249, 0.95)',
                    border: '1px solid rgba(226, 232, 240, 0.9)',
                  }}
                >
                  Duplication intégrale du dossier
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.65 }}>
                Un nouvel exercice sera créé avec copie des volets <strong>juridique</strong>, <strong>social</strong> et{' '}
                <strong>fiscal</strong> depuis l’exercice sélectionné. Vérifiez la <strong>nouvelle période</strong> ci-dessous,
                puis le détail des données reportées si besoin.
              </p>
              <PeriodPreviewCard
                variant="indigo"
                debutLabel={formatIsoDateFr(suivantDates.debut)}
                finLabel={formatIsoDateFr(suivantDates.fin)}
                debutIso={suivantDates.debut}
                finIso={suivantDates.fin}
              />
              <DuplicateDataPreview ex={ex} />
            </div>
          ) : confirmKind === 'suivant' && ex ? (
            <p style={{ margin: 0, fontSize: 14, color: '#b45309', lineHeight: 1.65 }}>
              Aucune période suivante libre n’a pu être calculée (conflit avec d’autres exercices). Ouvrez la{' '}
              <strong>liste des exercices</strong> pour ajuster les dates ou supprimer un doublon.
            </p>
          ) : confirmKind === 'precedent' && precedentDates && ex ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#0c4a6e',
                    background: 'linear-gradient(135deg, rgba(224,242,254,0.95) 0%, rgba(186,230,253,0.45) 100%)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    boxShadow: '0 2px 8px rgba(14, 165, 233, 0.1)',
                  }}
                >
                  <span aria-hidden>📋</span>
                  Source · {ex.codeExercice || ex.id}
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#64748b',
                    padding: '5px 10px',
                    borderRadius: 8,
                    background: 'rgba(241, 245, 249, 0.95)',
                    border: '1px solid rgba(226, 232, 240, 0.9)',
                  }}
                >
                  Un seul exercice → création de la période précédente
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.65 }}>
                La période précédente sera créée avec les mêmes données dupliquées depuis <strong>{ex.codeExercice || ex.id}</strong>.
                Contrôlez les dates proposées puis le détail copié avant de confirmer.
              </p>
              <PeriodPreviewCard
                variant="sky"
                debutLabel={formatIsoDateFr(precedentDates.debut)}
                finLabel={formatIsoDateFr(precedentDates.fin)}
                debutIso={precedentDates.debut}
                finIso={precedentDates.fin}
              />
              <DuplicateDataPreview ex={ex} />
            </div>
          ) : confirmKind === 'precedent' && ex ? (
            <p style={{ margin: 0, fontSize: 14, color: '#b45309', lineHeight: 1.65 }}>
              Aucune période précédente libre n’a pu être calculée. Vérifiez qu’un seul exercice est présent et que les dates sont cohérentes.
            </p>
          ) : confirmKind === 'cloture' ? (
            <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.65 }}>
              Le statut passera à <strong>Clôturé</strong>. Vous pourrez le rouvrir ensuite avec « Déclôturer » si besoin.
            </p>
          ) : confirmKind === 'supprimer' ? (
            <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.65 }}>
              Toutes les données liées à cet exercice seront <strong>effacées définitivement</strong>. Cette action ne peut pas être annulée.
            </p>
          ) : null
        }
        footer={
          <>
            <HubModalBtn
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirmKind(null)}
              block={confirmKind !== 'suivant' && confirmKind !== 'precedent'}
            >
              Annuler
            </HubModalBtn>
            <HubModalBtn
              variant={confirmKind === 'supprimer' ? 'danger' : 'primary'}
              disabled={
                busy ||
                (confirmKind === 'suivant' && !suivantDates) ||
                (confirmKind === 'precedent' && !precedentDates)
              }
              onClick={() => void traiterConfirmation()}
              block={confirmKind !== 'suivant' && confirmKind !== 'precedent'}
              style={
                confirmKind !== 'supprimer'
                  ? {
                      background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                      boxShadow: '0 10px 28px rgba(79, 70, 229, 0.38)',
                    }
                  : undefined
              }
            >
              {confirmKind === 'supprimer'
                ? 'Supprimer définitivement'
                : confirmKind === 'cloture'
                  ? 'Clôturer'
                  : confirmKind === 'suivant' || confirmKind === 'precedent'
                    ? 'Confirmer la création'
                    : 'Confirmer'}
            </HubModalBtn>
          </>
        }
      />
    </>
  );

  if (embedded) return body;
  return (
    <div className="native-view-modern" style={S.page}>
      {body}
    </div>
  );
}
