/**
 * Import Excel — vue React native (modèles .xlsx + import hub).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot } from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { formatMontant, round2 } from '../lib/comptabilite/comptabiliteTypes.js';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { refreshLegacyAdministratorSnapshot, dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import {
  downloadExcelTemplate,
  readExcelFirstSheetAoA,
  importSocietesExcelHub,
  importAssociesExcelHub,
  importJournalComptaExcelHub,
  previewJournalComptaExcelHub,
} from '../lib/excelImportHub';

const PAGE = {
  ...NV.page,
  background: 'linear-gradient(168deg, #ecfdf5 0%, #f0fdfa 28%, #f8fafc 55%, #ffffff 100%)',
  color: '#0f172a',
};

const IMPORT_TYPES = [
  {
    id: 'journalCompta',
    title: 'Journal comptabilité',
    subtitle: 'Prévisualisation puis écritures',
    icon: '📒',
    accent: '#6366f1',
    needsHub: true,
  },
  {
    id: 'associes',
    title: 'Associés',
    subtitle: 'File d’attente exercice actif',
    icon: '👤',
    accent: '#0d9488',
    needsHub: true,
  },
  {
    id: 'societes',
    title: 'Sociétés',
    subtitle: 'File compte administrateur',
    icon: '🏢',
    accent: '#059669',
    needsHub: false,
  },
];

const TEMPLATE_CATALOG = [
  {
    type: 'journalCompta',
    label: 'Journal comptabilité',
    desc: 'Col. A→I : Date, Journal, Pièce, N° facture, Libellé, Compte, Libellé ligne, Débit, Crédit (ancien modèle A→H accepté)',
    icon: '📒',
    accent: '#6366f1',
    importReady: true,
  },
  {
    type: 'societes',
    label: 'Sociétés',
    desc: 'Liste de sociétés à confirmer dans Imports en attente',
    icon: '🏢',
    accent: '#059669',
    importReady: true,
  },
  {
    type: 'associes',
    label: 'Associés',
    desc: 'Associés en attente sur l’exercice actif',
    icon: '👤',
    accent: '#0d9488',
    importReady: true,
  },
  {
    type: 'etablissements',
    label: 'Établissements',
    desc: 'Modèle structure établissements secondaires',
    icon: '🏬',
    accent: '#64748b',
    importReady: false,
  },
  {
    type: 'filiales',
    label: 'Filiales & participations',
    desc: 'Modèle filiales et participations',
    icon: '🏛️',
    accent: '#64748b',
    importReady: false,
  },
  {
    type: 'utilisateurs',
    label: 'Utilisateurs',
    desc: 'Modèle collaborateurs Ma Société',
    icon: '👥',
    accent: '#64748b',
    importReady: false,
  },
  {
    type: 'complet',
    label: 'Carnet multi-feuilles',
    desc: 'Associés, établissements, filiales, utilisateurs',
    icon: '📦',
    accent: '#7c3aed',
    importReady: false,
  },
];

const STATUS_META = {
  ok: { label: 'À importer', bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' },
  duplicate: { label: 'Doublon', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' },
  error: { label: 'Erreur', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};

function readSocCode(s) {
  return String(s?.codeInterne ?? s?.code_interne ?? s?.societeCodeInterne ?? '').trim();
}

function formatPreviewDate(iso) {
  const s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

function ecritureControleResult(ec) {
  const totalDebit = round2(ec.totalDebit ?? 0);
  const totalCredit = round2(ec.totalCredit ?? 0);
  const ecart = round2(totalDebit - totalCredit);
  return {
    totalDebit,
    totalCredit,
    ecart,
    equilibree: ecart === 0,
  };
}

function StatPill({ children, tone = 'neutral' }) {
  const tones = {
    ok: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
    warn: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
    err: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
    neutral: { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' },
    brand: { bg: '#eef2ff', color: '#4338ca', border: '#c7d2fe' },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span
      className="ix-stat-pill"
      style={{
        padding: '6px 12px',
        borderRadius: 999,
        background: t.bg,
        color: t.color,
        border: `1px solid ${t.border}`,
        fontWeight: 700,
        fontSize: 12,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

function SectionCard({ accent, icon, title, subtitle, children, className = '' }) {
  return (
    <section className={`ix-section-card ${className}`.trim()} data-accent={accent}>
      <div className="ix-section-card__bar" style={{ background: accent }} aria-hidden />
      <div className="ix-section-card__head">
        <div className="ix-section-card__icon" style={{ background: `${accent}18`, color: accent }}>
          {icon}
        </div>
        <div>
          <h2 className="ix-section-card__title">{title}</h2>
          {subtitle ? <p className="ix-section-card__sub">{subtitle}</p> : null}
        </div>
      </div>
      <div className="ix-section-card__body">{children}</div>
    </section>
  );
}

function JournalComptaPreviewPanel({ draft, busy, onClearExistingChange, onCancel, onConfirm }) {
  const { fileName, preview, clearExistingEcritures } = draft;
  const { stats, existingEcrituresCount, ecritures } = preview;

  return (
    <SectionCard
      accent="#6366f1"
      icon="👁️"
      title="Prévisualisation du journal"
      subtitle={`Fichier : ${fileName}`}
      className="ix-preview-panel"
    >
      <div className="ix-preview-stats">
        <StatPill tone="ok">{stats.okCount} à importer</StatPill>
        {stats.duplicateCount > 0 ? <StatPill tone="warn">{stats.duplicateCount} doublon(s)</StatPill> : null}
        {stats.errorCount > 0 ? <StatPill tone="err">{stats.errorCount} erreur(s)</StatPill> : null}
        <StatPill tone="neutral">{stats.lignes} ligne(s)</StatPill>
        <StatPill tone="brand">{existingEcrituresCount} en base</StatPill>
      </div>

      {existingEcrituresCount > 0 ? (
        <div className="ix-mode-picker">
          <p className="ix-mode-picker__label">Écritures déjà présentes dans l’exercice</p>
          <label className={`ix-mode-option ${!clearExistingEcritures ? 'ix-mode-option--active' : ''}`}>
            <input
              type="radio"
              name="journalImportMode"
              checked={!clearExistingEcritures}
              onChange={() => onClearExistingChange(false)}
              disabled={busy}
            />
            <span className="ix-mode-option__icon">➕</span>
            <span>
              <strong>Conserver et ajouter</strong>
              <small>
                {existingEcrituresCount} écriture(s) conservée(s)
                {stats.duplicateCount > 0 ? ` · ${stats.duplicateCount} doublon(s) ignoré(s)` : ''}
              </small>
            </span>
          </label>
          <label className={`ix-mode-option ${clearExistingEcritures ? 'ix-mode-option--active ix-mode-option--danger' : ''}`}>
            <input
              type="radio"
              name="journalImportMode"
              checked={clearExistingEcritures}
              onChange={() => onClearExistingChange(true)}
              disabled={busy}
            />
            <span className="ix-mode-option__icon">🗑️</span>
            <span>
              <strong>Remplacer tout</strong>
              <small>Supprimer {existingEcrituresCount} écriture(s) avant import</small>
            </span>
          </label>
        </div>
      ) : null}

      <div className="ix-table-wrap">
        <table className="ix-table">
          <thead>
            <tr>
              <th>Statut</th>
              <th>Date</th>
              <th>Jnl</th>
              <th>Pièce</th>
              <th>N° facture</th>
              <th>Libellé</th>
              <th>Compte</th>
              <th className="ix-num">Débit</th>
              <th className="ix-num">Crédit</th>
              <th className="ix-num">Contrôle</th>
            </tr>
          </thead>
          <tbody>
            {ecritures.length === 0 ? (
              <tr>
                <td colSpan={10} className="ix-empty">
                  Aucune écriture détectée — vérifiez les en-têtes du modèle.
                </td>
              </tr>
            ) : (
              ecritures.flatMap((ec) => {
                const meta = STATUS_META[ec.status] || STATUS_META.error;
                const controle = ecritureControleResult(ec);
                return ec.lignes.map((ln, idx) => (
                  <tr
                    key={`${ec.key}-${idx}`}
                    className={idx === 0 ? 'ix-ecriture-start' : 'ix-ecriture-line'}
                    style={{ ['--ix-row-accent']: meta.border }}
                  >
                    <td className="ix-status" style={{ color: meta.color }}>
                      <span
                        className="ix-status-badge"
                        style={{ background: meta.bg, borderColor: meta.border, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                      {idx === 0 && ec.errorMessage ? (
                        <div className="ix-status-msg">{ec.errorMessage}</div>
                      ) : null}
                    </td>
                    <td>{formatPreviewDate(ec.date)}</td>
                    <td>
                      <code className="ix-jnl">{ec.journalCode}</code>
                    </td>
                    <td>{ec.piece}</td>
                    <td>{ec.numeroFacture || ''}</td>
                    <td className="ix-libelle">{ec.libelle}</td>
                    <td>
                      <code className="ix-compte">{ln.compteNumero}</code>
                      {ln.libelle ? <div className="ix-compte-sub">{ln.libelle}</div> : null}
                    </td>
                    <td className="ix-num">{formatMontant(ln.debit ?? 0)}</td>
                    <td className="ix-num">{formatMontant(ln.credit ?? 0)}</td>
                    <td className={`ix-num ix-controle ${controle.equilibree ? 'ix-controle--ok' : 'ix-controle--ko'}`}>
                      {controle.equilibree ? (
                        formatMontant(0)
                      ) : (
                        <>
                          <span className="ix-controle-ecart">{formatMontant(controle.ecart)}</span>
                          <div className="ix-controle-detail">
                            {formatMontant(controle.totalDebit)} ≠ {formatMontant(controle.totalCredit)}
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ));
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="ix-actions">
        <button
          type="button"
          className="ix-btn ix-btn--primary"
          disabled={busy || stats.okCount === 0}
          onClick={onConfirm}
        >
          Confirmer l&apos;import · {stats.okCount} écriture{stats.okCount > 1 ? 's' : ''}
        </button>
        <button type="button" className="ix-btn ix-btn--ghost" disabled={busy} onClick={onCancel}>
          Annuler
        </button>
        <Link to="/dashboard/comptabiliteGenerale" className="ix-btn ix-btn--outline">
          Comptabilité générale →
        </Link>
      </div>
    </SectionCard>
  );
}

export default function ImportExcelView() {
  const { user, currentSociete } = useAuth();
  const [busy, setBusy] = useState(false);
  const [importType, setImportType] = useState('journalCompta');
  const [journalDraft, setJournalDraft] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const fileInputRef = useRef(null);

  const societeCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);
  const exerciceActifId = useMemo(() => {
    if (!user?.id || !societeCode) return null;
    return getExercicesHubSnapshot(user.id, societeCode)?.activeId || null;
  }, [user?.id, societeCode]);

  const hubReady = Boolean(societeCode && exerciceActifId);
  const activeImport = IMPORT_TYPES.find((t) => t.id === importType) || IMPORT_TYPES[0];
  const headerIcon = headerIconGradient('#059669', '#6366f1');

  useEffect(() => {
    setJournalDraft(null);
    setSelectedFileName('');
  }, [importType, societeCode, exerciceActifId]);

  const onDownload = async (type) => {
    try {
      setBusy(true);
      await downloadExcelTemplate(type);
      toast.success('Modèle téléchargé.');
    } catch (e) {
      toast.error(e?.message || 'Téléchargement impossible');
    } finally {
      setBusy(false);
    }
  };

  const processFile = useCallback(
    async (file) => {
      if (!file || !user?.id) return;
      setSelectedFileName(file.name);

      if (importType === 'societes') {
        try {
          setBusy(true);
          const { aoa } = await readExcelFirstSheetAoA(file);
          const headers = (aoa[0] || []).map((c) => String(c ?? '').trim());
          const rows = aoa.slice(1);
          const r = importSocietesExcelHub(user.id, headers, rows);
          refreshLegacyAdministratorSnapshot();
          dispatchFinaxisDataSaved();
          toast.success(
            `Sociétés : +${r.added} ajout(s), ${r.updated} mise(s) à jour, ${r.duplicatesSkipped} doublon(s) ignoré(s).`
          );
        } catch (err) {
          toast.error(err?.message || 'Import sociétés impossible');
        } finally {
          setBusy(false);
        }
        return;
      }

      if (importType === 'associes') {
        if (!hubReady) {
          toast.error('Sélectionnez une société et un exercice actif.');
          return;
        }
        try {
          setBusy(true);
          const { aoa } = await readExcelFirstSheetAoA(file);
          const headers = (aoa[0] || []).map((c) => String(c ?? '').trim());
          const rows = aoa.slice(1);
          const r = importAssociesExcelHub(user.id, societeCode, exerciceActifId, headers, rows);
          refreshLegacyAdministratorSnapshot();
          dispatchFinaxisDataSaved();
          toast.success(
            `Associés : +${r.added} en file, ${r.updated} mis à jour, ${r.duplicatesSkipped} ignoré(s).`
          );
        } catch (err) {
          toast.error(err?.message || 'Import associés impossible');
        } finally {
          setBusy(false);
        }
        return;
      }

      if (importType === 'journalCompta') {
        if (!hubReady) {
          toast.error('Sélectionnez une société et un exercice actif.');
          return;
        }
        try {
          setBusy(true);
          const { aoa } = await readExcelFirstSheetAoA(file);
          const preview = previewJournalComptaExcelHub(user.id, societeCode, exerciceActifId, aoa);
          if (!preview.success) {
            toast.error(preview.error || 'Prévisualisation impossible');
            return;
          }
          setJournalDraft({
            fileName: file.name,
            aoa,
            preview,
            clearExistingEcritures: false,
          });
          if (preview.stats.totalEcritures === 0) {
            toast.warn('Aucune écriture détectée — vérifiez les en-têtes du modèle.');
          } else {
            toast.info('Prévisualisation prête.');
          }
        } catch (err) {
          toast.error(err?.message || 'Lecture du fichier impossible');
        } finally {
          setBusy(false);
        }
      }
    },
    [user?.id, importType, hubReady, societeCode, exerciceActifId]
  );

  const confirmJournalImport = async () => {
    if (!journalDraft || !user?.id || !societeCode || !exerciceActifId) return;
    const { aoa, clearExistingEcritures, preview } = journalDraft;

    if (clearExistingEcritures && preview.existingEcrituresCount > 0) {
      const ok = await hubConfirm({
        title: 'Supprimer les écritures existantes',
        body: `Confirmer la suppression de ${preview.existingEcrituresCount} écriture(s) existante(s) avant import ?`,
        danger: true,
        confirmLabel: 'Supprimer puis importer',
      });
      if (!ok) return;
    }

    try {
      setBusy(true);
      const r = importJournalComptaExcelHub(user.id, societeCode, exerciceActifId, aoa, {
        clearExistingEcritures,
      });
      refreshLegacyAdministratorSnapshot();
      dispatchFinaxisDataSaved();
      let msg = '';
      if (r.removedEcritures > 0) msg += `${r.removedEcritures} supprimée(s). `;
      msg += `${r.added} importée(s), ${r.lignes} ligne(s).`;
      if (r.duplicatesSkipped) msg += ` ${r.duplicatesSkipped} doublon(s).`;
      if (r.added > 0 || r.removedEcritures > 0) toast.success(msg);
      else if (r.errors?.length) toast.warn(`${msg} ${r.errors[0]}`);
      else toast.info('Aucune écriture importée.');
      setJournalDraft(null);
      setSelectedFileName('');
    } catch (err) {
      toast.error(err?.message || 'Import impossible');
    } finally {
      setBusy(false);
    }
  };

  const onImportFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) processFile(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  return (
    <div className="native-view-modern ix-page" style={PAGE}>
      <style>{`
        .ix-page { --ix-radius: 18px; --ix-shadow: 0 8px 32px rgba(15, 23, 42, 0.07); }
        .ix-header-link {
          display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px;
          border-radius: 12px; font-size: 13px; font-weight: 600; text-decoration: none;
          border: 1px solid rgba(255,255,255,0.35); color: #fff; background: rgba(255,255,255,0.1);
          backdrop-filter: blur(8px); transition: background .15s, transform .15s;
        }
        .ix-header-link:hover { background: rgba(255,255,255,0.2); transform: translateY(-1px); color: #fff; }
        .ix-hub-bar {
          display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 22px;
          padding: 14px 18px; border-radius: 14px;
          background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
          border: 1px solid rgba(15,23,42,0.08); box-shadow: 0 2px 12px rgba(15,23,42,0.04);
        }
        .ix-hub-bar__item { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #475569; }
        .ix-hub-bar__dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .ix-section-card {
          position: relative; overflow: hidden; margin-bottom: 22px;
          background: #fff; border-radius: var(--ix-radius);
          border: 1px solid rgba(15,23,42,0.07); box-shadow: var(--ix-shadow);
        }
        .ix-section-card__bar { height: 5px; width: 100%; }
        .ix-section-card__head {
          display: flex; align-items: flex-start; gap: 14px;
          padding: 22px 24px 0;
        }
        .ix-section-card__icon {
          width: 48px; height: 48px; border-radius: 14px;
          display: flex; align-items: center; justify-content: center; font-size: 24px; flex-shrink: 0;
        }
        .ix-section-card__title { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -.02em; color: #0f172a; }
        .ix-section-card__sub { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: #64748b; }
        .ix-section-card__body { padding: 20px 24px 24px; }
        .ix-template-grid {
          display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px;
        }
        .ix-template-card {
          display: flex; flex-direction: column; gap: 12px; padding: 16px;
          border-radius: 14px; border: 1px solid rgba(15,23,42,0.08);
          background: linear-gradient(180deg, #fff 0%, #f8fafc 100%);
          transition: border-color .15s, box-shadow .15s, transform .15s;
        }
        .ix-template-card:hover {
          border-color: rgba(15,23,42,0.14); box-shadow: 0 8px 24px rgba(15,23,42,0.08); transform: translateY(-2px);
        }
        .ix-template-card__top { display: flex; align-items: flex-start; gap: 12px; }
        .ix-template-card__icon {
          width: 42px; height: 42px; border-radius: 12px;
          display: flex; align-items: center; justify-content: center; font-size: 20px; flex-shrink: 0;
        }
        .ix-template-card__title { margin: 0; font-size: 14px; font-weight: 700; color: #0f172a; }
        .ix-template-card__desc { margin: 4px 0 0; font-size: 12px; line-height: 1.45; color: #64748b; }
        .ix-badge {
          display: inline-block; padding: 3px 8px; border-radius: 999px; font-size: 10px;
          font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
        }
        .ix-badge--ready { background: #ecfdf5; color: #047857; }
        .ix-badge--model { background: #f1f5f9; color: #64748b; }
        .ix-template-card__btn {
          margin-top: auto; width: 100%; padding: 10px 14px; border-radius: 10px;
          border: 1px solid rgba(15,23,42,0.12); background: #fff;
          font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer;
          transition: background .15s, border-color .15s;
        }
        .ix-template-card__btn:hover:not(:disabled) { background: #f0fdf4; border-color: #6ee7b7; }
        .ix-template-card__btn:disabled { opacity: .5; cursor: not-allowed; }
        .ix-type-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 20px; }
        .ix-type-card {
          display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px;
          border-radius: 14px; border: 2px solid rgba(15,23,42,0.08); background: #fff;
          cursor: pointer; text-align: left; transition: border-color .15s, box-shadow .15s, transform .15s;
        }
        .ix-type-card:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(15,23,42,0.06); }
        .ix-type-card--active { box-shadow: 0 8px 24px rgba(15,23,42,0.08); }
        .ix-type-card__icon { font-size: 22px; line-height: 1; }
        .ix-type-card__title { display: block; font-size: 14px; font-weight: 700; color: #0f172a; }
        .ix-type-card__sub { display: block; margin-top: 3px; font-size: 11px; color: #64748b; }
        .ix-dropzone {
          border: 2px dashed rgba(5, 150, 105, 0.35); border-radius: 16px; padding: 28px 24px;
          text-align: center; cursor: pointer; background: linear-gradient(180deg, rgba(236,253,245,0.5) 0%, #fff 100%);
          transition: border-color .15s, background .15s, transform .15s;
        }
        .ix-dropzone:hover, .ix-dropzone--over {
          border-color: #10b981; background: rgba(236,253,245,0.85); transform: scale(1.005);
        }
        .ix-dropzone__icon { font-size: 36px; margin-bottom: 10px; }
        .ix-dropzone__title { margin: 0 0 6px; font-size: 15px; font-weight: 700; color: #0f172a; }
        .ix-dropzone__sub { margin: 0; font-size: 13px; color: #64748b; }
        .ix-dropzone__file { margin-top: 12px; font-size: 12px; font-weight: 600; color: #059669; }
        .ix-hint {
          margin-top: 14px; padding: 12px 14px; border-radius: 12px; font-size: 12px; line-height: 1.55;
        }
        .ix-hint--warn { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
        .ix-hint--info { background: #f0fdfa; border: 1px solid #99f6e4; color: #0f766e; }
        .ix-preview-stats { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
        .ix-mode-picker { margin-bottom: 18px; }
        .ix-mode-picker__label { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: #334155; }
        .ix-mode-option {
          display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; margin-bottom: 10px;
          border-radius: 12px; border: 2px solid #e2e8f0; background: #f8fafc; cursor: pointer;
          transition: border-color .15s, background .15s;
        }
        .ix-mode-option input { margin-top: 4px; accent-color: #6366f1; }
        .ix-mode-option strong { display: block; font-size: 13px; color: #0f172a; }
        .ix-mode-option small { display: block; margin-top: 3px; font-size: 12px; color: #64748b; line-height: 1.4; }
        .ix-mode-option--active { border-color: #6366f1; background: #eef2ff; }
        .ix-mode-option--danger.ix-mode-option--active { border-color: #f87171; background: #fef2f2; }
        .ix-mode-option__icon { font-size: 18px; line-height: 1; margin-top: 2px; }
        .ix-table-wrap {
          overflow: auto; max-height: 440px; border-radius: 14px;
          border: 1px solid #e2e8f0; box-shadow: inset 0 1px 0 rgba(255,255,255,0.8);
        }
        .ix-table { width: 100%; border-collapse: collapse; font-size: 12px; margin: 0; }
        .ix-table thead { position: sticky; top: 0; z-index: 1; background: #f0fdf4; }
        .ix-table th {
          padding: 10px 12px; text-align: left; font-size: 11px; font-weight: 700;
          text-transform: uppercase; letter-spacing: .04em; color: #64748b;
          border-bottom: 1px solid #e2e8f0;
        }
        .ix-table td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
        .ix-table tr.ix-ecriture-start td { border-top: 2px solid var(--ix-row-accent, #e2e8f0); }
        .ix-table tr.ix-ecriture-line td { background: #fafafa; }
        .ix-table tr.ix-ecriture-line .ix-status-badge { opacity: 0.85; font-size: 10px; }
        .ix-table .ix-num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
        .ix-controle--ok { color: #047857; font-weight: 700; }
        .ix-controle--ko { color: #b91c1c; }
        .ix-controle-ecart { font-weight: 700; }
        .ix-controle-detail { font-size: 10px; color: #94a3b8; font-weight: 400; margin-top: 2px; }
        .ix-empty { padding: 32px !important; text-align: center; color: #64748b; }
        .ix-status-badge {
          display: inline-block; padding: 4px 10px; border-radius: 999px;
          font-size: 11px; font-weight: 700; border: 1px solid;
        }
        .ix-status-msg { margin-top: 6px; font-size: 11px; font-weight: 500; line-height: 1.35; }
        .ix-jnl, .ix-compte {
          font-size: 11px; padding: 2px 6px; border-radius: 6px;
          background: #f1f5f9; color: #334155;
        }
        .ix-compte-sub { margin-top: 4px; font-size: 11px; color: #64748b; }
        .ix-libelle { max-width: 160px; line-height: 1.4; }
        .ix-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
        .ix-btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          padding: 11px 18px; border-radius: 12px; font-size: 13px; font-weight: 600;
          text-decoration: none; cursor: pointer; border: none; transition: transform .12s, opacity .12s;
        }
        .ix-btn:hover:not(:disabled) { transform: translateY(-1px); }
        .ix-btn:disabled { opacity: .5; cursor: not-allowed; }
        .ix-btn--primary { color: #fff; background: linear-gradient(135deg, #059669, #6366f1); box-shadow: 0 8px 22px rgba(5,150,105,0.25); }
        .ix-btn--ghost { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }
        .ix-btn--outline { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; }
        .ix-steps { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
        .ix-step {
          flex: 1; min-width: 140px; padding: 10px 12px; border-radius: 10px;
          background: #f8fafc; border: 1px solid #e2e8f0; font-size: 11px; color: #64748b;
        }
        .ix-step strong { display: block; font-size: 12px; color: #0f172a; margin-bottom: 2px; }
        .ix-step--active { background: #ecfdf5; border-color: #6ee7b7; color: #047857; }
        .ix-step--active strong { color: #047857; }
      `}</style>

      <header
        style={{
          ...NV.header,
          marginBottom: 20,
          background: 'linear-gradient(135deg, #059669 0%, #0d9488 42%, #6366f1 100%)',
          color: '#fff',
          border: 'none',
          boxShadow: '0 12px 40px rgba(5, 150, 105, 0.28)',
          borderRadius: 20,
          padding: '24px 28px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18, flexWrap: 'wrap' }}>
          <div style={{ ...headerIcon, background: 'rgba(255,255,255,0.22)' }} aria-hidden>
            📥
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={{ ...NV.headerTitle, color: '#fff', margin: 0, fontSize: 'clamp(1.35rem, 2.5vw, 1.75rem)' }}>
              Import Excel
            </h1>
            <p style={{ ...NV.headerSub, color: 'rgba(255,255,255,0.92)', margin: '10px 0 0', maxWidth: 560 }}>
              Modèles structurés, import guidé et prévisualisation du journal comptable avant validation.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/dashboard/importsEnAttente" className="ix-header-link">
              Imports en attente
            </Link>
            <Link to="/dashboard/export" className="ix-header-link">
              Export
            </Link>
          </div>
        </div>
      </header>

      <div className="ix-hub-bar">
        <div className="ix-hub-bar__item">
          <span className="ix-hub-bar__dot" style={{ background: societeCode ? '#10b981' : '#f59e0b' }} />
          Société : <strong>{currentSociete?.raisonSociale || '— non sélectionnée —'}</strong>
        </div>
        <div className="ix-hub-bar__item">
          <span className="ix-hub-bar__dot" style={{ background: exerciceActifId ? '#10b981' : '#f59e0b' }} />
          Exercice actif : <strong>{exerciceActifId ? 'OK' : 'requis pour associés / compta'}</strong>
        </div>
      </div>

      <SectionCard
        accent="#10b981"
        icon="📋"
        title="Modèles Excel"
        subtitle="Colonnes A→I (pièce et N° facture distincts) ou ancien modèle A→H ; en-têtes détectés et ignorés."
      >
        <div className="ix-template-grid">
          {TEMPLATE_CATALOG.map((tpl) => (
            <article key={tpl.type} className="ix-template-card">
              <div className="ix-template-card__top">
                <div className="ix-template-card__icon" style={{ background: `${tpl.accent}14` }}>
                  {tpl.icon}
                </div>
                <div>
                  <span className={`ix-badge ${tpl.importReady ? 'ix-badge--ready' : 'ix-badge--model'}`}>
                    {tpl.importReady ? 'Import hub' : 'Modèle seul'}
                  </span>
                  <h3 className="ix-template-card__title">{tpl.label}</h3>
                  <p className="ix-template-card__desc">{tpl.desc}</p>
                </div>
              </div>
              <button
                type="button"
                className="ix-template-card__btn"
                disabled={busy}
                onClick={() => onDownload(tpl.type)}
              >
                Télécharger .xlsx →
              </button>
            </article>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        accent={activeImport.accent}
        icon="📤"
        title="Importer un fichier"
        subtitle="Choisissez le type, déposez votre classeur ou parcourez vos fichiers."
      >
        <div className="ix-steps">
          <div className="ix-step ix-step--active">
            <strong>1. Type</strong>
            {activeImport.title}
          </div>
          <div className={`ix-step ${selectedFileName || journalDraft ? 'ix-step--active' : ''}`}>
            <strong>2. Fichier</strong>
            {selectedFileName || 'Sélection ou glisser-déposer'}
          </div>
          <div className={`ix-step ${journalDraft ? 'ix-step--active' : ''}`}>
            <strong>3. Validation</strong>
            {importType === 'journalCompta' ? 'Prévisualisation' : 'Import direct'}
          </div>
        </div>

        <div className="ix-type-grid" role="radiogroup" aria-label="Type d'import">
          {IMPORT_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ix-type-card ${importType === t.id ? 'ix-type-card--active' : ''}`}
              style={importType === t.id ? { borderColor: t.accent } : undefined}
              onClick={() => setImportType(t.id)}
            >
              <span className="ix-type-card__icon">{t.icon}</span>
              <span>
                <span className="ix-type-card__title">{t.title}</span>
                <span className="ix-type-card__sub">{t.subtitle}</span>
              </span>
            </button>
          ))}
        </div>

        <input ref={fileInputRef} type="file" accept=".xlsx,.xls" hidden disabled={busy} onChange={onImportFile} />

        <div
          className={`ix-dropzone ${dragOver ? 'ix-dropzone--over' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => !busy && fileInputRef.current?.click()}
          onKeyDown={(ev) => ev.key === 'Enter' && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <div className="ix-dropzone__icon">📄</div>
          <p className="ix-dropzone__title">Cliquer ou déposer un fichier Excel</p>
          <p className="ix-dropzone__sub">Formats acceptés : .xlsx, .xls</p>
          {selectedFileName ? <p className="ix-dropzone__file">📎 {selectedFileName}</p> : null}
        </div>

        {activeImport.needsHub && !hubReady ? (
          <p className="ix-hint ix-hint--warn">
            Sélectionnez une <strong>société</strong> et un <strong>exercice actif</strong> dans le bandeau HUB pour
            importer des associés ou un journal comptable.
          </p>
        ) : null}

        {importType === 'journalCompta' && hubReady ? (
          <p className="ix-hint ix-hint--info">
            Journaux : ACH, VTE, BQ, CAI, OD · Colonnes A→I (pièce ≠ N° facture) ou ancien A→H · En-têtes ignorés ·
            Prévisualisation avant import.
          </p>
        ) : null}

        {importType === 'societes' ? (
          <p className="ix-hint ix-hint--info">
            Les sociétés importées passent par <Link to="/dashboard/importsEnAttente">Imports en attente</Link> pour
            confirmation.
          </p>
        ) : null}
      </SectionCard>

      {journalDraft ? (
        <JournalComptaPreviewPanel
          draft={journalDraft}
          busy={busy}
          onClearExistingChange={(value) =>
            setJournalDraft((prev) => (prev ? { ...prev, clearExistingEcritures: value } : prev))
          }
          onCancel={() => {
            setJournalDraft(null);
            setSelectedFileName('');
          }}
          onConfirm={confirmJournalImport}
        />
      ) : null}
    </div>
  );
}
