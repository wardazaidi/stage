import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  readExerciceFiscalHub,
} from '../lib/storageKeys';
import {
  loadTemplatesMap,
  saveTemplatesMap,
  replaceVariables,
  buildDocumentMergeContext,
} from '../lib/documentTemplatesLocal';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function catLabel(cat) {
  const m = {
    juridique: 'Juridique',
    fiscal: 'Fiscal',
    social: 'Social',
    autre: 'Autre',
  };
  return m[cat] || cat || '';
}

function downloadTextFile(baseName, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName.replace(/[^a-zA-Z0-9-_]/g, '_')}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function printDocument(title, text) {
  const w = window.open('', '_blank', 'noopener,noreferrer');
  if (!w) {
    toast.warn('Autorisez les fenêtres pop-up pour imprimer.');
    return;
  }
  const esc = (s) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  w.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>`
      + `<style>body{font-family:Georgia,serif;padding:24px;white-space:pre-wrap;}</style></head><body>`
      + `<h1 style="font-size:18px">${esc(title)}</h1><pre style="font-family:inherit;font-size:12px;">${esc(
        text
      )}</pre>`
      + `<script>window.onload=function(){window.print();}<\/script></body></html>`
  );
  w.document.close();
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#8b5cf6', '#7c3aed'),
  btnPrimary: btnPrimaryGradient('#8b5cf6', '#7c3aed'),
};

export default function DocumentsGenView() {
  const { user, currentSociete } = useAuth();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;

  const [templates, setTemplates] = useState(() => loadTemplatesMap());
  const [previewId, setPreviewId] = useState(null);
  const [previewText, setPreviewText] = useState('');

  const [extras, setExtras] = useState({
    lieu: '',
    heureFin: '',
    questionsDiverses: '',
    affectationResultat: '',
    resultatNet: '',
    montantPart: '',
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('autre');
  const [editContent, setEditContent] = useState('');

  const mergeCtxResult = useMemo(() => {
    if (!user?.id || !socCode || !activeId) {
      return { ok: false, code: 'no_exercice', ctx: null };
    }
    const jur = readExerciceJuridiqueHub(user.id, socCode, activeId);
    if (!jur.success) {
      return { ok: false, code: jur.error || 'juridique', ctx: null };
    }
    const fis = readExerciceFiscalHub(user.id, socCode, activeId);
    const associesRaw = Array.isArray(jur.jurRaw?.associes) ? jur.jurRaw.associes : [];
    const ctx = buildDocumentMergeContext({
      jurCore: jur.core,
      fiscalObj: fis.success ? fis.fiscal : {},
      exerciceSnap: jur.exerciceSnapshot,
      user,
      associesRaw,
      extras,
    });
    return { ok: true, code: '', ctx };
  }, [user, socCode, activeId, extras]);

  const persistTemplates = useCallback((next) => {
    saveTemplatesMap(next);
    setTemplates(next);
  }, []);

  useEffect(() => {
    setTemplates(loadTemplatesMap());
  }, []);

  const templateList = useMemo(() => Object.values(templates || {}), [templates]);

  const generateForId = (templateId) => {
    const t = templates[templateId];
    if (!t?.content) {
      toast.error('Modèle introuvable');
      return '';
    }
    if (!mergeCtxResult.ok || !mergeCtxResult.ctx) {
      toast.error(
        mergeCtxResult.code === 'no_exercice'
          ? 'Sélectionnez un exercice actif dans le bandeau.'
          : `Données juridiques indisponibles : ${mergeCtxResult.code}`
      );
      return '';
    }
    return replaceVariables(t.content, mergeCtxResult.ctx);
  };

  const openPreview = (templateId) => {
    const text = generateForId(templateId);
    if (!text) return;
    setPreviewId(templateId);
    setPreviewText(text);
  };

  const openEdit = (templateId) => {
    const t = templates[templateId];
    if (!t) return;
    setEditId(templateId);
    setEditName(t.name || '');
    setEditCategory(t.category || 'autre');
    setEditContent(t.content || '');
    setEditorOpen(true);
  };

  const editorPersistRef = useRef({ editId, editName, editCategory, editContent, templates });
  editorPersistRef.current = { editId, editName, editCategory, editContent, templates };

  const persistEditorSilent = useCallback(async () => {
    const { editId: id, editName: name, editCategory: cat, editContent: content, templates: tpl } =
      editorPersistRef.current;
    if (!id || !String(name || '').trim() || !String(content || '').trim()) return false;
    const next = {
      ...tpl,
      [id]: {
        ...tpl[id],
        id,
        name: String(name).trim(),
        category: cat,
        content,
      },
    };
    persistTemplates(next);
    return true;
  }, [persistTemplates]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: editorOpen && Boolean(editId),
    resetKey: editId,
    deps: [editName, editCategory, editContent, editorOpen, editId],
    onPersist: persistEditorSilent,
    delayMs: 900,
  });

  const createTemplate = () => {
    const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const next = {
      ...templates,
      [id]: {
        id,
        name: 'Nouveau modèle',
        category: 'autre',
        content:
          'Texte avec variables : {{societe.raisonSociale}}, {{dirigeant.nom}}, {{date}}, {{lieu}}.',
      },
    };
    persistTemplates(next);
    openEdit(id);
    toast.success('Modèle créé');
  };

  const deleteTemplate = async (templateId) => {
    if (
      !(await hubConfirm({
        title: 'Supprimer le modèle',
        body: 'Supprimer ce modèle du stockage local ?',
        danger: true,
      }))
    ) {
      return;
    }
    const next = { ...templates };
    delete next[templateId];
    persistTemplates(next);
    if (previewId === templateId) {
      setPreviewId(null);
      setPreviewText('');
    }
    toast.success('Modèle supprimé');
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            📑
          </div>
          <div>
            <h1 style={NV.headerTitle}>Génération de documents</h1>
            <p style={NV.headerSub}>
              Modèles stockés dans localStorage (<code>documentTemplates</code>), fusion avec les données de
              l&apos;exercice actif — même principe que la vue historique.
            </p>
          </div>
        </div>
      </header>

      {!activeId && (
        <div style={NV.banner}>Choisissez un exercice actif dans le bandeau pour remplir les variables.</div>
      )}

      <section style={{ ...NV.card, padding: '18px 22px', marginBottom: 18 }}>
        <h2 style={{ ...NV.sectionTitle, marginBottom: 12 }}>Variables libres</h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))',
            gap: 12,
          }}
        >
          {[
            ['lieu', 'Lieu (PV, attestations…)'],
            ['heureFin', 'Heure de clôture'],
            ['resultatNet', 'Résultat net (€ ou texte)'],
            ['affectationResultat', 'Affectation du résultat'],
            ['questionsDiverses', 'Questions diverses'],
            ['montantPart', 'Montant unitaire part'],
          ].map(([key, label]) => (
            <label key={key}>
              <span style={NV.label}>{label}</span>
              <input
                style={NV.input}
                value={extras[key]}
                onChange={(e) => setExtras((x) => ({ ...x, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
        <button type="button" style={S.btnPrimary} onClick={createTemplate}>
          Nouveau modèle
        </button>
        <button type="button" style={NV.btnGhost} onClick={() => setTemplates(loadTemplatesMap())}>
          Recharger depuis le stockage
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
          gap: 18,
          marginBottom: 24,
        }}
      >
        {templateList.map((t) => (
          <div
            key={t.id}
            style={{
              ...NV.card,
              padding: '18px 20px',
              borderTop: '4px solid #8b5cf6',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>{t.name}</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--nv-muted)' }}>
              {catLabel(t.category)}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" style={NV.btnOutline} onClick={() => openPreview(t.id)}>
                Aperçu
              </button>
              <button
                type="button"
                style={NV.btnOutline}
                onClick={() => {
                  const text = generateForId(t.id);
                  if (text) downloadTextFile(t.name, text);
                }}
              >
                Télécharger .txt
              </button>
              <button
                type="button"
                style={NV.btnOutline}
                onClick={() => {
                  const text = generateForId(t.id);
                  if (text) printDocument(t.name, text);
                }}
              >
                Imprimer
              </button>
              <button type="button" style={NV.btnGhost} onClick={() => openEdit(t.id)}>
                Modifier
              </button>
              <button type="button" style={NV.btnGhost} onClick={() => deleteTemplate(t.id)}>
                Supprimer
              </button>
            </div>
          </div>
        ))}
      </div>

      {previewId && (
        <section style={{ ...NV.card, padding: '18px 22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <h2 style={{ ...NV.sectionTitle, marginBottom: 8 }}>Aperçu — {templates[previewId]?.name}</h2>
            <button type="button" style={NV.btnGhost} onClick={() => setPreviewId(null)}>
              Fermer
            </button>
          </div>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              fontFamily: 'ui-monospace, monospace',
              fontSize: 12,
              lineHeight: 1.55,
              padding: 16,
              background: 'rgba(15,23,42,.04)',
              borderRadius: 10,
              maxHeight: '50vh',
              overflow: 'auto',
              margin: 0,
            }}
          >
            {previewText}
          </pre>
        </section>
      )}

      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,.45)',
            zIndex: 10020,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setEditorOpen(false)}
        >
          <div
            style={{
              background: 'var(--nv-card-bg, #fff)',
              borderRadius: 16,
              maxWidth: 840,
              width: '100%',
              maxHeight: '90vh',
              overflow: 'auto',
              padding: '22px 24px',
              boxShadow: '0 24px 48px rgba(0,0,0,.18)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ ...NV.sectionTitle }}>Éditer le modèle</h2>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span style={NV.label}>Nom</span>
              <input style={NV.input} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <span style={NV.label}>Catégorie</span>
              <select
                style={NV.input}
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
              >
                <option value="juridique">Juridique</option>
                <option value="fiscal">Fiscal</option>
                <option value="social">Social</option>
                <option value="autre">Autre</option>
              </select>
            </label>
            <label style={{ display: 'block', marginBottom: 16 }}>
              <span style={NV.label}>Contenu (variables {'{{societe.raisonSociale}}'}, {'{{#associes}}'}…)</span>
              <textarea
                style={{ ...NV.input, minHeight: 280, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
              <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
              <button type="button" style={NV.btnOutline} onClick={() => setEditorOpen(false)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
