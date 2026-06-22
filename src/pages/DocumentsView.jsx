import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot } from '../lib/storageKeys';
import {
  listAllDocuments,
  saveDocumentRecord,
  removeDocumentRecord,
  getFileArrayBuffer,
  formatFileSize,
} from '../lib/documentIndexedDb';
import {
  buildGedTaxonomy,
  gedLocationLabel,
  moduleDashboardPath,
  normalizeGedMeta,
} from '../lib/ged/gedTaxonomy';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { readExerciceComptabiliteHub } from '../lib/storage/storageHubComptabilite.js';
import { fusionnerIndexDocumentsGedRapprochementVerrouilles } from '../lib/comptabilite/rapprochementBancaireGed.js';
import GedDocumentPreviewModal from '../components/ged/GedDocumentPreviewModal.jsx';
import GedEmailTransmitModal from '../components/ged/GedEmailTransmitModal.jsx';
import { filterGedTaxonomyByFill } from '../lib/ged/gedTreeFillFilter.js';
import { resolveGedFileName, buildGedEmailDefaultSubject } from '../lib/ged/gedDocumentNames.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

const MAX_BYTES = 50 * 1024 * 1024;

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#6366f1', '#8b5cf6'),
  btnPrimary: btnPrimaryGradient('#6366f1', '#8b5cf6'),
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(99, 102, 241, 0.08)',
    borderBottom: '1px solid var(--nv-border)',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'middle',
  },
};

function gedKey(rubriqueId, moduleId, sousRubriqueId) {
  return `${rubriqueId || ''}|${moduleId || ''}|${sousRubriqueId || ''}`;
}

/** Documents sans exercice rattaché. */
const GED_EXERCICE_NONE = '__sans_exercice__';

function sortExercicesByCodeDesc(exercices) {
  return [...(exercices || [])].sort((a, b) =>
    String(b.codeExercice || b.id || '').localeCompare(
      String(a.codeExercice || a.id || ''),
      'fr',
      { numeric: true },
    ),
  );
}

function filterDocsByExerciceId(docs, exerciceId) {
  if (!exerciceId) return docs;
  if (exerciceId === GED_EXERCICE_NONE) return docs.filter((d) => !d.exerciceId);
  return docs.filter((d) => String(d.exerciceId || '') === String(exerciceId));
}

function computeGedDocCounts(docs) {
  const map = new Map();
  map.set('all', docs.length);
  for (const d of docs) {
    const g = normalizeGedMeta(d);
    const k1 = g.rubriqueId;
    const k2 = `${g.rubriqueId}|${g.moduleId}`;
    const k3 = gedKey(g.rubriqueId, g.moduleId, g.sousRubriqueId);
    map.set(k1, (map.get(k1) || 0) + 1);
    map.set(k2, (map.get(k2) || 0) + 1);
    map.set(k3, (map.get(k3) || 0) + 1);
  }
  return map;
}

function GedTree({
  taxonomy,
  selection,
  onSelect,
  counts,
  expandedRubriques,
  expandedModules,
  onToggleRubrique,
  onToggleModule,
  nested = false,
}) {
  const allCount = counts.get('all') || 0;
  const pick = (patch) =>
    onSelect({
      exerciceId: selection.exerciceId,
      rubriqueId: '',
      moduleId: '',
      sousRubriqueId: '',
      ...patch,
    });

  return (
    <nav
      aria-label={nested ? 'Plan OEC de l’exercice' : 'Arborescence GED'}
      style={{
        fontSize: 13,
        lineHeight: 1.45,
        userSelect: 'none',
      }}
    >
      {!nested ? (
        <button
          type="button"
          onClick={() => pick({ exerciceId: '', rubriqueId: '', moduleId: '', sousRubriqueId: '' })}
          style={treeBtnStyle(!selection.exerciceId && !selection.rubriqueId)}
        >
          <span>📚</span>
          <span style={{ flex: 1, fontWeight: 700 }}>Toute la GED</span>
          <CountBadge n={allCount} />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => pick({ rubriqueId: '', moduleId: '', sousRubriqueId: '' })}
          style={treeBtnStyle(
            Boolean(selection.exerciceId) && !selection.rubriqueId && !selection.moduleId,
          )}
        >
          <span>📁</span>
          <span style={{ flex: 1, fontWeight: 600 }}>Tout l’exercice</span>
          <CountBadge n={allCount} />
        </button>
      )}

      {taxonomy.map((rub) => {
        const rubOpen = expandedRubriques.has(rub.id);
        const rubCount = counts.get(rub.id) || 0;
        return (
          <div key={rub.id} style={{ marginTop: 4 }}>
            <button
              type="button"
              onClick={() => {
                onToggleRubrique(rub.id);
                pick({ rubriqueId: rub.id, moduleId: '', sousRubriqueId: '' });
              }}
              style={treeBtnStyle(selection.rubriqueId === rub.id && !selection.moduleId)}
            >
              <span style={{ width: 14, opacity: 0.7 }}>{rubOpen ? '▼' : '▶'}</span>
              <span>{rub.icon}</span>
              <span style={{ flex: 1, fontWeight: 700 }} title={rub.description}>
                {rub.displayLabel || rub.label}
              </span>
              <CountBadge n={rubCount} />
            </button>
            {rubOpen &&
              rub.modules.map((mod) => {
                const modKey = `${rub.id}|${mod.moduleId}`;
                const modOpen = expandedModules.has(modKey);
                const modCount = counts.get(modKey) || 0;
                return (
                  <div key={mod.moduleId} style={{ marginLeft: 12 }}>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleModule(modKey);
                        pick({
                          rubriqueId: rub.id,
                          moduleId: mod.moduleId,
                          sousRubriqueId: '',
                        });
                      }}
                      style={treeBtnStyle(
                        selection.rubriqueId === rub.id &&
                          selection.moduleId === mod.moduleId &&
                          !selection.sousRubriqueId,
                      )}
                    >
                      <span style={{ width: 14, opacity: 0.7 }}>{modOpen ? '▼' : '▶'}</span>
                      <span>{mod.icon}</span>
                      <span style={{ flex: 1, fontWeight: 600 }}>{mod.label}</span>
                      <CountBadge n={modCount} />
                    </button>
                    {modOpen &&
                      mod.sousRubriques.map((sr) => {
                        const srKey = gedKey(rub.id, mod.moduleId, sr.id);
                        const srCount = counts.get(srKey) || 0;
                        const active =
                          selection.rubriqueId === rub.id &&
                          selection.moduleId === mod.moduleId &&
                          selection.sousRubriqueId === sr.id;
                        return (
                          <button
                            key={sr.id}
                            type="button"
                            onClick={() =>
                              pick({
                                rubriqueId: rub.id,
                                moduleId: mod.moduleId,
                                sousRubriqueId: sr.id,
                              })
                            }
                            style={{
                              ...treeBtnStyle(active),
                              marginLeft: 20,
                              fontSize: 12,
                            }}
                          >
                            <span style={{ opacity: 0.5 }}>·</span>
                            <span style={{ flex: 1 }}>{sr.label}</span>
                            <CountBadge n={srCount} />
                          </button>
                        );
                      })}
                  </div>
                );
              })}
          </div>
        );
      })}
    </nav>
  );
}

function treeBtnStyle(active) {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '7px 10px',
    marginBottom: 2,
    border: 'none',
    borderRadius: 8,
    background: active ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
    color: active ? '#4338ca' : 'var(--nv-text)',
    cursor: 'pointer',
    textAlign: 'left',
    font: 'inherit',
  };
}

function CountBadge({ n }) {
  if (!n) return null;
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        padding: '2px 7px',
        borderRadius: 999,
        background: 'rgba(99, 102, 241, 0.12)',
        color: '#4f46e5',
      }}
    >
      {n}
    </span>
  );
}

export default function DocumentsView() {
  const { user, currentSociete } = useAuth();
  const socCode = readSocCode(currentSociete);
  const taxonomy = useMemo(() => buildGedTaxonomy(), []);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const exercices = hubSnap.exercices || [];
  const exercicesSorted = useMemo(() => sortExercicesByCodeDesc(exercices), [exercices]);

  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [listMode, setListMode] = useState(true);

  const [selection, setSelection] = useState(() => {
    const exId = hubSnap.activeId ? String(hubSnap.activeId) : '';
    const rub = taxonomy[0];
    const mod = rub?.modules?.[0];
    const sr = mod?.sousRubriques?.[0];
    return {
      exerciceId: exId,
      rubriqueId: rub?.id || '',
      moduleId: mod?.moduleId || '',
      sousRubriqueId: sr?.id || '',
    };
  });

  const [expandedExercices, setExpandedExercices] = useState(() => {
    const init = new Set();
    if (hubSnap.activeId) init.add(String(hubSnap.activeId));
    return init;
  });
  const [expandedRubriques, setExpandedRubriques] = useState(() => new Set(taxonomy.map((r) => r.id)));
  const [expandedModules, setExpandedModules] = useState(() => new Set());

  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [upName, setUpName] = useState('');
  const [upEx, setUpEx] = useState(() => (hubSnap.activeId ? String(hubSnap.activeId) : ''));
  const [upTags, setUpTags] = useState('');
  const [upDesc, setUpDesc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [previewDocId, setPreviewDocId] = useState(null);
  const [rubriqueFillFilter, setRubriqueFillFilter] = useState('all');
  const [selectedDocIds, setSelectedDocIds] = useState(() => new Set());
  const [emailModalOpen, setEmailModalOpen] = useState(false);

  const [rapproVerrouilles, setRapproVerrouilles] = useState(() => new Map());

  const reloadRapproVerrouilles = useCallback(() => {
    if (!user?.id || !socCode || !exercices.length) {
      setRapproVerrouilles(new Map());
      return;
    }
    const comptaList = [];
    for (const ex of exercices) {
      const r = readExerciceComptabiliteHub(user.id, socCode, ex.id, {
        skipSideEffectPersist: true,
        preservePlan: true,
      });
      if (r.success && r.comptabilite) comptaList.push(r.comptabilite);
    }
    setRapproVerrouilles(fusionnerIndexDocumentsGedRapprochementVerrouilles(comptaList));
  }, [user?.id, socCode, exercices]);

  const reload = useCallback(async () => {
    setLoading(true);
    reloadRapproVerrouilles();
    try {
      const all = await listAllDocuments();
      setDocs(all);
    } catch (e) {
      toast.error(e.message || 'Impossible de lire IndexedDB');
      setDocs([]);
    }
    setLoading(false);
  }, [reloadRapproVerrouilles]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!hubSnap.activeId) return;
    const id = String(hubSnap.activeId);
    setUpEx(id);
    setExpandedExercices((prev) => new Set([...prev, id]));
  }, [hubSnap.activeId]);

  useEffect(() => {
    if (!selection.moduleId) return;
    const key = `${selection.rubriqueId}|${selection.moduleId}`;
    setExpandedModules((prev) => new Set([...prev, key]));
    setExpandedRubriques((prev) => new Set([...prev, selection.rubriqueId]));
  }, [selection.rubriqueId, selection.moduleId]);

  const docCountsGlobal = useMemo(() => computeGedDocCounts(docs), [docs]);

  const taxonomyFilteredGlobal = useMemo(
    () => filterGedTaxonomyByFill(taxonomy, docCountsGlobal, rubriqueFillFilter),
    [taxonomy, docCountsGlobal, rubriqueFillFilter],
  );

  const docCountsByExercice = useMemo(() => {
    const map = new Map();
    map.set('', docCountsGlobal);
    for (const ex of exercicesSorted) {
      map.set(String(ex.id), computeGedDocCounts(filterDocsByExerciceId(docs, ex.id)));
    }
    map.set(GED_EXERCICE_NONE, computeGedDocCounts(filterDocsByExerciceId(docs, GED_EXERCICE_NONE)));
    return map;
  }, [docs, docCountsGlobal, exercicesSorted]);

  const sansExerciceCount = useMemo(
    () => filterDocsByExerciceId(docs, GED_EXERCICE_NONE).length,
    [docs],
  );

  const exerciceLabel = useCallback(
    (id) => {
      if (!id) return null;
      if (id === GED_EXERCICE_NONE) return 'Sans exercice';
      const ex = exercices.find((e) => String(e.id) === String(id));
      return ex?.codeExercice || ex?.id || id;
    },
    [exercices],
  );

  const filtered = useMemo(() => {
    let rows = filterDocsByExerciceId(docs, selection.exerciceId);
    if (selection.rubriqueId) {
      rows = rows.filter((d) => normalizeGedMeta(d).rubriqueId === selection.rubriqueId);
    }
    if (selection.moduleId) {
      rows = rows.filter((d) => normalizeGedMeta(d).moduleId === selection.moduleId);
    }
    if (selection.sousRubriqueId) {
      rows = rows.filter((d) => normalizeGedMeta(d).sousRubriqueId === selection.sousRubriqueId);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter((d) => {
        const g = normalizeGedMeta(d);
        const blob = [
          d.name,
          d.description,
          d.codeExercice,
          exerciceLabel(d.exerciceId),
          gedLocationLabel(g.rubriqueId, g.moduleId, g.sousRubriqueId),
          (d.tags || []).join(' '),
        ]
          .join(' ')
          .toLowerCase();
        return blob.includes(q);
      });
    }
    return rows.sort((a, b) => String(b.dateUpload).localeCompare(String(a.dateUpload)));
  }, [docs, selection, search, exerciceLabel]);

  const selectionLabel = useMemo(() => {
    if (!selection.exerciceId && !selection.rubriqueId) return 'Toute la GED';
    const parts = [];
    if (selection.exerciceId) parts.push(exerciceLabel(selection.exerciceId));
    if (selection.rubriqueId) {
      parts.push(
        gedLocationLabel(selection.rubriqueId, selection.moduleId, selection.sousRubriqueId),
      );
    } else if (selection.exerciceId) {
      parts.push('Tout l’exercice');
    }
    return parts.filter(Boolean).join(' › ');
  }, [selection, exerciceLabel]);

  const stats = useMemo(() => {
    const totalSize = filtered.reduce((s, d) => s + (d.fileSize || 0), 0);
    const modules = new Set(filtered.map((d) => normalizeGedMeta(d).moduleId)).size;
    return { totalSize, modules };
  }, [filtered]);

  const selectedDocuments = useMemo(
    () => docs.filter((d) => selectedDocIds.has(d.id)),
    [docs, selectedDocIds],
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((d) => selectedDocIds.has(d.id));

  const toggleDocSelected = (id) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((d) => next.delete(d.id));
      } else {
        filtered.forEach((d) => next.add(d.id));
      }
      return next;
    });
  };

  const emailDefaultSubject = useMemo(() => {
    const soc = String(currentSociete?.denomination || currentSociete?.raisonSociale || '').trim();
    return buildGedEmailDefaultSubject(selectedDocuments, { societeLabel: soc });
  }, [currentSociete, selectedDocuments]);

  const previewMeta = useMemo(
    () => (previewDocId != null ? docs.find((d) => d.id === previewDocId) ?? null : null),
    [docs, previewDocId],
  );

  const openPreview = (id) => {
    if (!docs.some((d) => d.id === id)) {
      toast.error('Document introuvable');
      return;
    }
    setPreviewDocId(id);
  };

  const onDownload = async (id) => {
    try {
      const meta = docs.find((d) => d.id === id);
      const buf = await getFileArrayBuffer(id);
      if (!meta || !buf) {
        toast.error('Fichier introuvable');
        return;
      }
      const blob = new Blob([buf], { type: meta.fileType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resolveGedFileName(meta);
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Téléchargement lancé');
    } catch (e) {
      toast.error(e.message || 'Erreur');
    }
  };

  const docRapproVerrouille = (id) => rapproVerrouilles.get(Number(id));

  const onDelete = async (id) => {
    const lock = docRapproVerrouille(id);
    if (lock) {
      toast.error(lock.message);
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Supprimer le document',
        body: 'Supprimer ce document définitivement ?',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await removeDocumentRecord(id);
      toast.success('Document supprimé');
      reload();
    } catch (e) {
      toast.error(e.message || 'Erreur');
    }
  };

  const uploadRef = useRef({});
  uploadRef.current = { file, upName, selection, upEx, upTags, upDesc };

  const performUpload = useCallback(async () => {
    const snap = uploadRef.current;
    const f = snap.file;
    if (!f) return false;
    if (!String(snap.upName || '').trim()) return false;
    const exId = String(snap.selection?.exerciceId || snap.upEx || '').trim();
    if (!exId || exId === GED_EXERCICE_NONE) {
      toast.error('Sélectionnez un code exercice dans l’arborescence (niveau exercice).');
      return false;
    }
    if (!snap.selection?.rubriqueId || !snap.selection?.moduleId || !snap.selection?.sousRubriqueId) {
      toast.error('Sélectionnez une rubrique, un module et une sous-rubrique dans l’arborescence.');
      return false;
    }
    const exRow = exercices.find((e) => String(e.id) === exId);
    const codeEx = String(exRow?.codeExercice || exRow?.id || '').trim();
    if (f.size > MAX_BYTES) {
      toast.error('Fichier trop volumineux (max 50 Mo)');
      return false;
    }
    setUploading(true);
    try {
      const buf = await f.arrayBuffer();
      const meta = {
        name: String(snap.upName).trim() || f.name.replace(/\.[^/.]+$/, ''),
        rubriqueId: snap.selection.rubriqueId,
        moduleId: snap.selection.moduleId,
        sousRubriqueId: snap.selection.sousRubriqueId,
        categorie: snap.selection.sousRubriqueId,
        exerciceId: exId,
        codeExercice: codeEx || null,
        tags: (() => {
          const base = snap.upTags
            ? snap.upTags.split(',').map((t) => t.trim()).filter(Boolean)
            : [];
          const tagEx = codeEx ? `exercice:${codeEx}` : '';
          if (tagEx && !base.includes(tagEx)) base.unshift(tagEx);
          return base;
        })(),
        description: String(snap.upDesc || '').trim() || null,
        fileName: f.name || `${String(snap.upName).trim() || 'document'}.bin`,
        fileType: f.type || 'application/octet-stream',
        fileSize: f.size,
        dateUpload: new Date().toISOString(),
      };
      await saveDocumentRecord(meta, buf);
      setUploadOpen(false);
      setFile(null);
      setUpName('');
      setUpTags('');
      setUpDesc('');
      reload();
      return true;
    } catch (err) {
      toast.error(err.message || 'Upload impossible');
      return false;
    } finally {
      setUploading(false);
    }
  }, [reload, exercices]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: uploadOpen && Boolean(file),
    resetKey: uploadOpen ? `upload-${gedKey(selection.rubriqueId, selection.moduleId, selection.sousRubriqueId)}` : null,
    deps: [file, upName, selection, upEx, upTags, upDesc, uploadOpen],
    onPersist: performUpload,
    delayMs: 1200,
  });

  const toggleRubrique = (id) => {
    setExpandedRubriques((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleModule = (id) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExercice = (id) => {
    setExpandedExercices((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            🗂️
          </div>
          <div>
            <h1 style={NV.headerTitle}>GED — Gestion documentaire</h1>
            <p style={NV.headerSub}>
              Classement par <strong>code exercice</strong>, puis plan cabinet OEC (dossier
              permanent et cycles annuels) — modules FINAXIS et sous-rubriques · stockage local
              IndexedDB.
            </p>
          </div>
        </div>
        <button type="button" style={S.btnPrimary} onClick={() => setUploadOpen((v) => !v)}>
          {uploadOpen ? 'Fermer le dépôt' : 'Déposer un document'}
        </button>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(260px, 320px) minmax(0, 1fr)',
          gap: 18,
          alignItems: 'start',
        }}
      >
        <aside
          style={{
            ...NV.card,
            padding: '14px 12px',
            position: 'sticky',
            top: 8,
            maxHeight: 'calc(100dvh - 180px)',
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--nv-muted)',
              marginBottom: 10,
              padding: '0 8px',
            }}
          >
            Codes exercices · plan OEC
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              marginBottom: 12,
              padding: '0 4px',
            }}
          >
            {[
              { id: 'all', label: 'Toutes' },
              { id: 'filled', label: 'Complètes' },
              { id: 'empty', label: 'Vides' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRubriqueFillFilter(opt.id)}
                style={{
                  flex: '1 1 auto',
                  padding: '6px 8px',
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 8,
                  border: '1px solid var(--nv-border)',
                  cursor: 'pointer',
                  background:
                    rubriqueFillFilter === opt.id
                      ? 'rgba(99, 102, 241, 0.16)'
                      : 'transparent',
                  color: rubriqueFillFilter === opt.id ? '#4338ca' : 'var(--nv-text)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <GedTree
            taxonomy={taxonomyFilteredGlobal}
            selection={selection}
            onSelect={setSelection}
            counts={docCountsGlobal}
            expandedRubriques={expandedRubriques}
            expandedModules={expandedModules}
            onToggleRubrique={toggleRubrique}
            onToggleModule={toggleModule}
          />
          {exercicesSorted.map((ex) => {
            const exId = String(ex.id);
            const exOpen = expandedExercices.has(exId);
            const exDocs = filterDocsByExerciceId(docs, exId);
            const exCounts = docCountsByExercice.get(exId) || computeGedDocCounts(exDocs);
            const exTaxonomy = filterGedTaxonomyByFill(taxonomy, exCounts, rubriqueFillFilter);
            const exActive =
              selection.exerciceId === exId && !selection.rubriqueId && !selection.moduleId;
            return (
              <div key={exId} style={{ marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    toggleExercice(exId);
                    setSelection({
                      exerciceId: exId,
                      rubriqueId: '',
                      moduleId: '',
                      sousRubriqueId: '',
                    });
                  }}
                  style={treeBtnStyle(exActive || (selection.exerciceId === exId && !selection.sousRubriqueId))}
                >
                  <span style={{ width: 14, opacity: 0.7 }}>{exOpen ? '▼' : '▶'}</span>
                  <span>📅</span>
                  <span style={{ flex: 1, fontWeight: 800 }}>{ex.codeExercice || ex.id}</span>
                  <CountBadge n={exDocs.length} />
                </button>
                {exOpen ? (
                  <div style={{ marginLeft: 8, marginTop: 2 }}>
                    <GedTree
                      nested
                      taxonomy={exTaxonomy}
                      selection={
                        selection.exerciceId === exId
                          ? selection
                          : {
                              exerciceId: exId,
                              rubriqueId: '',
                              moduleId: '',
                              sousRubriqueId: '',
                            }
                      }
                      onSelect={(patch) =>
                        setSelection({
                          exerciceId: exId,
                          rubriqueId: patch.rubriqueId ?? '',
                          moduleId: patch.moduleId ?? '',
                          sousRubriqueId: patch.sousRubriqueId ?? '',
                        })
                      }
                      counts={exCounts}
                      expandedRubriques={expandedRubriques}
                      expandedModules={expandedModules}
                      onToggleRubrique={toggleRubrique}
                      onToggleModule={toggleModule}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
          {sansExerciceCount > 0 ? (
            <div style={{ marginTop: 6 }}>
              <button
                type="button"
                onClick={() =>
                  setSelection({
                    exerciceId: GED_EXERCICE_NONE,
                    rubriqueId: '',
                    moduleId: '',
                    sousRubriqueId: '',
                  })
                }
                style={treeBtnStyle(selection.exerciceId === GED_EXERCICE_NONE)}
              >
                <span>⚠️</span>
                <span style={{ flex: 1, fontWeight: 600 }}>Sans exercice</span>
                <CountBadge n={sansExerciceCount} />
              </button>
            </div>
          ) : null}
        </aside>

        <div style={{ minWidth: 0 }}>
          <div
            style={{
              ...NV.card,
              padding: '14px 18px',
              marginBottom: 16,
              borderLeft: '4px solid #6366f1',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 12,
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
                  Emplacement GED
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>{selectionLabel}</div>
              </div>
              {selection.moduleId ? (
                <Link
                  to={moduleDashboardPath(selection.moduleId)}
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--nv-accent)',
                    textDecoration: 'none',
                  }}
                >
                  Ouvrir le module →
                </Link>
              ) : null}
            </div>
          </div>

          {uploadOpen && (
            <div style={{ ...NV.card, padding: '20px 22px', marginBottom: 20 }}>
              <h2 style={{ ...NV.sectionTitle, marginBottom: 8 }}>Déposer dans : {selectionLabel}</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12 }}>
                Le document sera rangé dans la sous-rubrique sélectionnée à gauche. Envoi automatique
                après sélection du fichier et saisie du nom.
              </p>
              <div
                style={{
                  display: 'grid',
                  gap: 14,
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
                }}
              >
                <label style={{ gridColumn: '1 / -1' }}>
                  <span style={NV.label}>Fichier *</span>
                  <input
                    type="file"
                    style={{ ...NV.input, padding: 10 }}
                    accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx"
                    onChange={(ev) => {
                      const f = ev.target.files?.[0];
                      setFile(f || null);
                      if (f && !upName) setUpName(f.name.replace(/\.[^/.]+$/, ''));
                    }}
                  />
                  {file && (
                    <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
                      {file.name} · {formatFileSize(file.size)}
                    </span>
                  )}
                </label>
                <label>
                  <span style={NV.label}>Nom *</span>
                  <input
                    style={NV.input}
                    value={upName}
                    onChange={(e) => setUpName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  <span style={NV.label}>Code exercice *</span>
                  <select
                    style={NV.input}
                    value={selection.exerciceId || upEx}
                    onChange={(e) => {
                      const v = e.target.value;
                      setUpEx(v);
                      setSelection((s) => ({ ...s, exerciceId: v }));
                    }}
                  >
                    <option value="">— Choisir dans l’arborescence —</option>
                    {exercicesSorted.map((ex) => (
                      <option key={ex.id} value={String(ex.id)}>
                        {ex.codeExercice || ex.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ gridColumn: '1 / -1' }}>
                  <span style={NV.label}>Tags (virgules)</span>
                  <input style={NV.input} value={upTags} onChange={(e) => setUpTags(e.target.value)} />
                </label>
                <label style={{ gridColumn: '1 / -1' }}>
                  <span style={NV.label}>Description</span>
                  <textarea
                    style={{ ...NV.input, minHeight: 72 }}
                    value={upDesc}
                    onChange={(e) => setUpDesc(e.target.value)}
                  />
                </label>
              </div>
              <div style={{ marginTop: 16, display: 'flex', gap: 10, alignItems: 'center' }}>
                <AutosaveStatusBadge
                  label={uploading ? 'Envoi…' : presentation.label}
                  color={uploading ? '#d97706' : presentation.color}
                  saveStatus={uploading ? 'saving' : saveStatus}
                />
              </div>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 130px), 1fr))',
              gap: 12,
              marginBottom: 18,
            }}
          >
            <div style={{ ...NV.card, padding: '14px 16px' }}>
              <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
                Documents
              </div>
              <div style={{ fontSize: 24, fontWeight: 800 }}>{filtered.length}</div>
            </div>
            <div style={{ ...NV.card, padding: '14px 16px' }}>
              <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
                Volume
              </div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{formatFileSize(stats.totalSize)}</div>
            </div>
            <div style={{ ...NV.card, padding: '14px 16px' }}>
              <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
                Modules
              </div>
              <div style={{ fontSize: 24, fontWeight: 800 }}>{stats.modules}</div>
            </div>
          </div>

          <div
            style={{
              ...NV.card,
              padding: '14px 16px',
              marginBottom: 16,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'flex-end',
            }}
          >
            <label style={{ flex: '1 1 200px' }}>
              <span style={NV.label}>Recherche</span>
              <input
                style={NV.input}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nom, description, emplacement GED, tags…"
              />
            </label>
            <button type="button" style={NV.btnOutline} onClick={() => setListMode((v) => !v)}>
              {listMode ? 'Vue cartes' : 'Vue liste'}
            </button>
            <button type="button" style={NV.btnGhost} onClick={reload} disabled={loading}>
              Actualiser
            </button>
          </div>

          {!loading && filtered.length > 0 ? (
            <div
              style={{
                ...NV.card,
                padding: '12px 16px',
                marginBottom: 16,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 12,
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Tout sélectionner dans la liste affichée"
                />
                Tout sélectionner ({filtered.length})
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--nv-muted)' }}>
                  {selectedDocuments.length > 0
                    ? `${selectedDocuments.length} sélectionné${selectedDocuments.length > 1 ? 's' : ''}`
                    : 'Cochez les documents à transmettre'}
                </span>
                <button
                  type="button"
                  style={{
                    ...S.btnPrimary,
                    opacity: selectedDocuments.length ? 1 : 0.5,
                    cursor: selectedDocuments.length ? 'pointer' : 'not-allowed',
                  }}
                  disabled={!selectedDocuments.length}
                  onClick={() => setEmailModalOpen(true)}
                >
                  Transmettre par e-mail
                </button>
                {selectedDocuments.length > 0 ? (
                  <button
                    type="button"
                    style={NV.btnGhost}
                    onClick={() => setSelectedDocIds(new Set())}
                  >
                    Effacer la sélection
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {loading && <p style={{ color: 'var(--nv-muted)' }}>Chargement…</p>}

          {!loading && filtered.length === 0 && (
            <div style={{ ...NV.banner, textAlign: 'center', padding: '48px 24px' }}>
              <div style={{ fontSize: 56, marginBottom: 12 }}>🗂️</div>
              <p style={{ margin: 0, fontSize: 15 }}>
                Aucun document pour cet emplacement. Sélectionnez une sous-rubrique et déposez un
                fichier.
              </p>
            </div>
          )}

          {!loading && listMode && filtered.length > 0 && (
            <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid var(--nv-border)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...S.th, width: 40 }} aria-label="Sélection" />
                    <th style={S.th}>Document</th>
                    <th style={S.th}>Emplacement GED</th>
                    <th style={S.th}>Exercice</th>
                    <th style={S.th}>Taille</th>
                    <th style={S.th}>Date</th>
                    <th style={S.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((d) => {
                    const g = normalizeGedMeta(d);
                    const rapproLock = docRapproVerrouille(d.id);
                    const checked = selectedDocIds.has(d.id);
                    return (
                      <tr key={d.id}>
                        <td style={S.td}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDocSelected(d.id)}
                            aria-label={`Sélectionner ${d.name}`}
                          />
                        </td>
                        <td style={S.td}>
                          <div style={{ fontWeight: 700 }}>{d.name}</div>
                          {rapproLock ? (
                            <div style={{ fontSize: 11, color: '#b45309', marginTop: 4 }}>
                              🔒 Rapprochement verrouillé — non supprimable
                            </div>
                          ) : null}
                          {d.description && (
                            <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>{d.description}</div>
                          )}
                        </td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {gedLocationLabel(g.rubriqueId, g.moduleId, g.sousRubriqueId)}
                        </td>
                        <td style={S.td}>
                          {d.codeExercice || exerciceLabel(d.exerciceId) || '—'}
                        </td>
                        <td style={S.td}>{formatFileSize(d.fileSize)}</td>
                        <td style={S.td}>
                          {d.dateUpload
                            ? new Date(d.dateUpload).toLocaleDateString('fr-FR')
                            : '—'}
                        </td>
                        <td style={S.td}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button type="button" style={NV.btnGhost} onClick={() => openPreview(d.id)}>
                              Prévisualiser
                            </button>
                            <button type="button" style={NV.btnGhost} onClick={() => onDownload(d.id)}>
                              Télécharger
                            </button>
                            <button
                              type="button"
                              style={{
                                ...NV.btnGhost,
                                opacity: rapproLock ? 0.45 : 1,
                                cursor: rapproLock ? 'not-allowed' : 'pointer',
                              }}
                              disabled={Boolean(rapproLock)}
                              title={rapproLock?.message || 'Supprimer'}
                              onClick={() => onDelete(d.id)}
                            >
                              Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!loading && !listMode && filtered.length > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: 16,
              }}
            >
              {filtered.map((d) => {
                const g = normalizeGedMeta(d);
                const rapproLock = docRapproVerrouille(d.id);
                const checked = selectedDocIds.has(d.id);
                return (
                  <div
                    key={d.id}
                    style={{
                      ...NV.card,
                      padding: '16px 18px',
                      borderTop: rapproLock ? '4px solid #f59e0b' : '4px solid #6366f1',
                      outline: checked ? '2px solid rgba(99, 102, 241, 0.45)' : undefined,
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        cursor: 'pointer',
                        marginBottom: 8,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocSelected(d.id)}
                        style={{ marginTop: 3 }}
                      />
                      <h3 style={{ margin: 0, fontSize: 16, flex: 1 }}>{d.name}</h3>
                    </label>
                    {rapproLock ? (
                      <p style={{ margin: '0 0 8px', fontSize: 11, color: '#b45309' }}>
                        🔒 Lié à un rapprochement verrouillé
                      </p>
                    ) : null}
                    <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--nv-muted)' }}>
                      {gedLocationLabel(g.rubriqueId, g.moduleId, g.sousRubriqueId)}
                    </p>
                    <p style={{ margin: '0 0 12px', fontSize: 12 }}>
                      {formatFileSize(d.fileSize)}
                      {d.codeExercice || exerciceLabel(d.exerciceId)
                        ? ` · ${d.codeExercice || exerciceLabel(d.exerciceId)}`
                        : ''}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" style={NV.btnGhost} onClick={() => openPreview(d.id)}>
                        Prévisualiser
                      </button>
                      <button type="button" style={NV.btnGhost} onClick={() => onDownload(d.id)}>
                        Télécharger
                      </button>
                      <button
                        type="button"
                        style={{
                          ...NV.btnGhost,
                          opacity: rapproLock ? 0.45 : 1,
                          cursor: rapproLock ? 'not-allowed' : 'pointer',
                        }}
                        disabled={Boolean(rapproLock)}
                        title={rapproLock?.message || 'Supprimer'}
                        onClick={() => onDelete(d.id)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <GedDocumentPreviewModal
        open={previewDocId != null}
        meta={previewMeta}
        onClose={() => setPreviewDocId(null)}
        onDownload={onDownload}
      />

      <GedEmailTransmitModal
        open={emailModalOpen}
        documents={selectedDocuments}
        defaultSubject={emailDefaultSubject}
        onClose={() => setEmailModalOpen(false)}
        onSuccess={() => setSelectedDocIds(new Set())}
      />
    </div>
  );
}
