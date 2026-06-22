/**
 * AccesExterneView — Module de gestion des accès externes à un espace société.
 *
 * Accessible via la vue Administration du HUB.
 * Permet à un administrateur de :
 *   - Accorder un accès "consultation" (lecture) ou "modification" (lecture + écriture)
 *     à un utilisateur externe (identifié par email) sur l'espace de la société courante.
 *   - Gérer le cycle de vie des accès : suspendre, réactiver, modifier, révoquer.
 *   - Copier le lien d'accès partageable (token sécurisé 48 chars).
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/useAuth';
import HubModal, { HubModalBtn } from '../components/HubModal';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { toast } from '../lib/toastService';
import {
  fetchAccesExternes,
  createAccesExterne,
  patchAccesExterne,
  deleteAccesExterne,
  buildAccessLink,
} from '../lib/accesExterneService';
import { enqueueMessagerieFromModule } from '../lib/messagerie/messagerieModuleBridge.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';

/* ─── Constantes ─────────────────────────────────────────────────────────────── */
const NIVEAUX = [
  {
    value: 'consultation',
    label: 'Consultation',
    desc: 'Lecture seule — l\'utilisateur peut consulter les données sans les modifier.',
    color: '#0ea5e9',
    bg: 'rgba(14,165,233,.15)',
    icon: '👁',
  },
  {
    value: 'modification',
    label: 'Modification',
    desc: 'Accès complet — l\'utilisateur peut consulter et modifier toutes les données.',
    color: '#0d9488',
    bg: 'rgba(13,148,136,.15)',
    icon: '✏️',
  },
];

function getNiveau(value) {
  return NIVEAUX.find(n => n.value === value) || NIVEAUX[0];
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso));
  } catch { return iso; }
}

function formatDateTime(iso) {
  if (!iso) return 'Jamais';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso));
  } catch { return iso; }
}

function isExpired(expiresAt) {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function getStatutEffectif(acces) {
  if (acces.statut === 'suspendu') return 'suspendu';
  if (acces.statut === 'expire' || isExpired(acces.expires_at)) return 'expire';
  return 'actif';
}

/* ─── Sous-composants ────────────────────────────────────────────────────────── */

function StatutBadge({ acces }) {
  const statut = getStatutEffectif(acces);
  const cfg = {
    actif:    { label: 'Actif',    bg: 'rgba(34,197,94,.18)',   color: '#000000', dot: '#22c55e' },
    suspendu: { label: 'Suspendu', bg: 'rgba(245,158,11,.18)',  color: '#000000', dot: '#f59e0b' },
    expire:   { label: 'Expiré',   bg: 'rgba(239,68,68,.18)',   color: '#000000', dot: '#ef4444' },
  }[statut] || { label: statut, bg: 'rgba(148,163,184,.18)', color: '#000000', dot: '#94a3b8' };

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      background: cfg.bg, color: cfg.color,
      fontSize: 11, fontWeight: 700, letterSpacing: .3,
      padding: '3px 9px', borderRadius: 99,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
      {cfg.label}
    </span>
  );
}

function NiveauBadge({ niveau }) {
  const n = getNiveau(niveau);
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      background: n.bg, color: '#000000',
      fontSize: 11, fontWeight: 700, letterSpacing: .3,
      padding: '3px 9px', borderRadius: 99,
    }}>
      <span aria-hidden>{n.icon}</span>
      {n.label}
    </span>
  );
}

function CopyBtn({ text, title = 'Copier' }) {
  const [copied, setCopied] = useState(false);
  const t = useRef(null);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // fallback pour contextes non-sécurisés
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.focus();
      el.select();
      try { document.execCommand('copy'); } catch { /* nothing */ }
      document.body.removeChild(el);
    }
    setCopied(true);
    clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={handleCopy}
      title={title}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4,
        padding: '4px 10px', borderRadius: 7,
        background: copied ? 'rgba(34,197,94,.18)' : 'rgba(255,255,255,.08)',
        border: `1px solid ${copied ? 'rgba(34,197,94,.4)' : 'rgba(255,255,255,.14)'}`,
        color: copied ? '#4ade80' : 'rgba(255,255,255,.8)',
        fontSize: 11, fontWeight: 600, cursor: 'pointer',
        transition: 'all .2s',
      }}
    >
      {copied ? '✓ Copié !' : '🔗 Copier le lien'}
    </button>
  );
}

/* ─── Formulaire d'ajout / modification ──────────────────────────────────────── */

function AccesForm({ initial, societe, onSave, onCancel, saving }) {
  const [email,     setEmail]     = useState(initial?.email     || '');
  const [prenom,    setPrenom]    = useState(initial?.prenom    || '');
  const [nom,       setNom]       = useState(initial?.nom       || '');
  const [niveau,    setNiveau]    = useState(initial?.niveau    || 'consultation');
  const [expiresAt, setExpiresAt] = useState(
    initial?.expires_at ? initial.expires_at.slice(0, 10) : ''
  );
  const [note,      setNote]      = useState(initial?.note      || '');
  const [errors,    setErrors]    = useState({});
  const formRef = useRef({});

  const isEdit = !!initial;
  formRef.current = { email, prenom, nom, niveau, expiresAt, note };

  const persistFormSilent = useCallback(async () => {
    const f = formRef.current;
    if (!f.email.trim() || !f.email.includes('@') || !f.niveau) return false;
    onSave({
      email: f.email.trim().toLowerCase(),
      prenom: f.prenom.trim() || null,
      nom: f.nom.trim() || null,
      niveau: f.niveau,
      expires_at: f.expiresAt || null,
      note: f.note.trim() || null,
    });
    return true;
  }, [onSave]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: isEdit,
    resetKey: initial?.id || null,
    deps: [email, prenom, nom, niveau, expiresAt, note, isEdit],
    onPersist: persistFormSilent,
    delayMs: 900,
  });

  function validate() {
    const e = {};
    if (!email.trim() || !email.includes('@')) e.email = 'Email valide requis';
    if (!niveau) e.niveau = 'Niveau requis';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit(ev) {
    ev.preventDefault();
    if (!validate()) return;
    onSave({
      email:      email.trim().toLowerCase(),
      prenom:     prenom.trim() || null,
      nom:        nom.trim()    || null,
      niveau,
      expires_at: expiresAt || null,
      note:       note.trim()   || null,
    });
  }

  return (
    <form onSubmit={isEdit ? (ev) => ev.preventDefault() : handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Société cible */}
      <div style={S.formGroup}>
        <label style={S.label}>Société concernée</label>
        <div style={{
          padding: '8px 12px', borderRadius: 8,
          background: 'rgba(13,148,136,.12)',
          border: '1px solid rgba(13,148,136,.3)',
          color: '#5eead4',
          fontSize: 13, fontWeight: 600,
        }}>
          {formatDenominationSociale(societe?.raisonSociale || societe?.raison_sociale || '') || societe?.codeInterne || '—'}
          {societe?.siret && (
            <span style={{ marginLeft: 10, fontSize: 11, color: 'rgba(94,234,212,.7)', fontWeight: 400 }}>
              SIRET : {societe.siret}
            </span>
          )}
        </div>
      </div>

      {/* Email */}
      <div style={S.formGroup}>
        <label style={S.label}>Email de l'utilisateur externe <span style={{ color: '#f87171' }}>*</span></label>
        <input
          type="email"
          value={email}
          onChange={e => { setEmail(e.target.value); setErrors(ev => ({ ...ev, email: undefined })); }}
          placeholder="exemple@domaine.com"
          disabled={isEdit}
          style={{ ...S.input, ...(isEdit ? S.inputDisabled : {}), ...(errors.email ? S.inputError : {}) }}
          autoFocus={!isEdit}
        />
        {errors.email && <span style={S.errorMsg}>{errors.email}</span>}
      </div>

      {/* Prénom + Nom */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={S.formGroup}>
          <label style={S.label}>Prénom</label>
          <input
            type="text"
            value={prenom}
            onChange={e => setPrenom(e.target.value)}
            placeholder="Jean"
            style={S.input}
          />
        </div>
        <div style={S.formGroup}>
          <label style={S.label}>Nom</label>
          <input
            type="text"
            value={nom}
            onChange={e => setNom(e.target.value)}
            placeholder="Dupont"
            style={S.input}
          />
        </div>
      </div>

      {/* Niveau d'accès */}
      <div style={S.formGroup}>
        <label style={S.label}>Niveau d'accès <span style={{ color: '#f87171' }}>*</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {NIVEAUX.map(n => (
            <label
              key={n.value}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: 12,
                padding: '10px 14px', borderRadius: 10, cursor: 'pointer',
                background: niveau === n.value ? n.bg : 'rgba(255,255,255,.04)',
                border: `1px solid ${niveau === n.value ? n.color + '55' : 'rgba(255,255,255,.1)'}`,
                transition: 'all .15s',
              }}
            >
              <input
                type="radio"
                name="niveau"
                value={n.value}
                checked={niveau === n.value}
                onChange={() => setNiveau(n.value)}
                style={{ marginTop: 2, accentColor: n.color }}
              />
              <div>
                <div style={{ color: n.color, fontWeight: 700, fontSize: 13 }}>
                  {n.icon} {n.label}
                </div>
                <div style={{ color: 'rgba(148,163,184,.85)', fontSize: 11, marginTop: 2 }}>
                  {n.desc}
                </div>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Date d'expiration */}
      <div style={S.formGroup}>
        <label style={S.label}>
          Date d'expiration
          <span style={{ marginLeft: 8, color: 'rgba(148,163,184,.6)', fontSize: 11 }}>
            (optionnel — laisser vide = accès permanent)
          </span>
        </label>
        <input
          type="date"
          value={expiresAt}
          onChange={e => setExpiresAt(e.target.value)}
          min={new Date().toISOString().slice(0, 10)}
          style={S.input}
        />
      </div>

      {/* Note interne */}
      <div style={S.formGroup}>
        <label style={S.label}>
          Note interne
          <span style={{ marginLeft: 8, color: 'rgba(148,163,184,.6)', fontSize: 11 }}>
            (optionnel — visible seulement par vous)
          </span>
        </label>
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Ex : Expert-comptable associé, accès temporaire jusqu'à bilan…"
          rows={2}
          style={{ ...S.input, resize: 'vertical', minHeight: 60 }}
        />
      </div>

      {/* Boutons */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' }}>
        {isEdit ? (
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
        ) : null}
        <HubModalBtn variant="ghost" onClick={onCancel} disabled={saving}>
          {isEdit ? 'Fermer' : 'Annuler'}
        </HubModalBtn>
        {!isEdit ? (
          <HubModalBtn variant="primary" onClick={handleSubmit} disabled={saving}>
            {saving ? 'Création…' : 'Accorder l\'accès'}
          </HubModalBtn>
        ) : null}
      </div>
    </form>
  );
}

/* ─── Carte / ligne d'accès ───────────────────────────────────────────────────── */

function AccesRow({ acces, onEdit, onToggleSuspend, onRevoke }) {
  const statutEffectif = getStatutEffectif(acces);
  const link = buildAccessLink(acces.token);
  const contactName = [acces.prenom, acces.nom].filter(Boolean).join(' ') || null;

  return (
    <div className="native-card-modern" style={{
      ...S.row,
      opacity: statutEffectif !== 'actif' ? .75 : 1,
      borderLeft: `3px solid ${statutEffectif === 'actif' ? '#22c55e' : statutEffectif === 'suspendu' ? '#f59e0b' : '#ef4444'}`,
    }}>

      {/* Identité utilisateur */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ color: '#e2e8f0', fontWeight: 700, fontSize: 13 }}>
            {contactName || acces.email}
          </span>
          {contactName && (
            <span style={{ color: 'rgba(148,163,184,.7)', fontSize: 12 }}>
              &lt;{acces.email}&gt;
            </span>
          )}
          <NiveauBadge niveau={acces.niveau} />
          <StatutBadge acces={acces} />
        </div>

        <div style={{ display: 'flex', gap: 16, marginTop: 5, flexWrap: 'wrap' }}>
          {acces.expires_at && (
            <span style={S.meta}>
              <span aria-hidden>⏳</span>
              Expire le {formatDate(acces.expires_at)}
              {isExpired(acces.expires_at) && (
                <span style={{ color: '#f87171', marginLeft: 4 }}>(expiré)</span>
              )}
            </span>
          )}
          <span style={S.meta}>
            <span aria-hidden>🔗</span>
            Dernière connexion : {formatDateTime(acces.derniere_connexion)}
          </span>
          <span style={S.meta}>
            <span aria-hidden>📅</span>
            Accordé le {formatDate(acces.created_at)}
          </span>
        </div>

        {acces.note && (
          <div style={{ marginTop: 6, color: 'rgba(148,163,184,.7)', fontSize: 11, fontStyle: 'italic' }}>
            {acces.note}
          </div>
        )}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
        <CopyBtn text={link} title="Copier le lien d'accès à partager avec l'utilisateur" />

        <button
          onClick={() => onEdit(acces)}
          title="Modifier les informations ou le niveau"
          style={S.actionBtn}
        >
          ✏️
        </button>

        <button
          onClick={() => onToggleSuspend(acces)}
          title={statutEffectif === 'suspendu' ? 'Réactiver cet accès' : 'Suspendre temporairement cet accès'}
          style={{
            ...S.actionBtn,
            color: statutEffectif === 'suspendu' ? '#4ade80' : '#fbbf24',
          }}
        >
          {statutEffectif === 'suspendu' ? '▶️' : '⏸'}
        </button>

        <button
          onClick={() => onRevoke(acces)}
          title="Révoquer et supprimer définitivement cet accès"
          style={{ ...S.actionBtn, color: '#f87171' }}
        >
          🗑
        </button>
      </div>
    </div>
  );
}

/* ─── Composant principal ────────────────────────────────────────────────────── */

export default function AccesExterneView() {
  const { user, currentSociete } = useAuth();

  const [accesses,      setAccesses]      = useState([]);
  const [loading,       setLoading]       = useState(false);
  const [error,         setError]         = useState(null);

  // Filtres
  const [filterStatut,  setFilterStatut]  = useState('all');
  const [filterNiveau,  setFilterNiveau]  = useState('all');

  // Modals
  const [showAddModal,  setShowAddModal]  = useState(false);
  const [editingAcces,  setEditingAcces]  = useState(null);   // obj | null
  const [revokeTarget,  setRevokeTarget]  = useState(null);   // obj | null
  const [saving,        setSaving]        = useState(false);

  /* ── Chargement ── */
  const load = useCallback(async () => {
    if (!currentSociete?.codeInterne) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAccesExternes(currentSociete.codeInterne);
      setAccesses(Array.isArray(data) ? data : []);
    } catch (err) {
      setError('Impossible de charger les accès externes.');
      console.error('AccesExterneView load', err);
    } finally {
      setLoading(false);
    }
  }, [currentSociete?.codeInterne]);

  useEffect(() => { load(); }, [load]);

  /* ── Filtrage ── */
  const filtered = accesses.filter(a => {
    const statut = getStatutEffectif(a);
    if (filterStatut !== 'all' && statut !== filterStatut) return false;
    if (filterNiveau !== 'all' && a.niveau !== filterNiveau) return false;
    return true;
  });

  /* ── Stats ── */
  const stats = {
    total:    accesses.length,
    actifs:   accesses.filter(a => getStatutEffectif(a) === 'actif').length,
    suspendus: accesses.filter(a => getStatutEffectif(a) === 'suspendu').length,
    expires:  accesses.filter(a => getStatutEffectif(a) === 'expire').length,
    consultation: accesses.filter(a => a.niveau === 'consultation').length,
    modification: accesses.filter(a => a.niveau === 'modification').length,
  };

  /* ── Créer un accès ── */
  async function handleCreate(fields) {
    setSaving(true);
    try {
      const payload = {
        ...fields,
        societe_code:  currentSociete.codeInterne,
        societe_siret: currentSociete.siret  || null,
        societe_nom: formatDenominationSociale(currentSociete.raisonSociale || '') || null,
      };
      const result = await createAccesExterne(payload);
      if (!result) throw new Error('Création échouée');
      setAccesses(prev => [result, ...prev]);
      setShowAddModal(false);
      const socLabel =
        formatDenominationSociale(currentSociete?.raisonSociale || '') ||
        currentSociete?.codeInterne ||
        '';
      const link = buildAccessLink(result.token);
      const contact = [result.prenom, result.nom].filter(Boolean).join(' ') || result.email;
      const niveauLabel = fields.niveau === 'modification' ? 'modification' : 'consultation';
      enqueueMessagerieFromModule({
        moduleId: 'accesExterne',
        kind: 'acces',
        to: result.email,
        toLabel: contact,
        subject: `Accès externe FINAXIS — ${socLabel || 'espace société'}`,
        body: `Bonjour,\n\nUn accès externe (${niveauLabel}) vous a été accordé sur l'espace « ${socLabel || payload.societe_code} ».\n\nLien d'accès :\n${link}\n\nCe lien est personnel et sécurisé. Ne le partagez pas.\n\n— FINAXIS`,
        societeId: currentSociete?.codeInterne || payload.societe_code,
        societeLabel: socLabel,
        sensitive: true,
        dedupKey: `acces_ext:${result.id}`,
        metadata: { kind: 'acces_externe', accesId: result.id },
      });
      toast.success(`Accès ${fields.niveau} accordé à ${fields.email}. Message ajouté à la Messagerie.`);
    } catch (err) {
      toast.error(`Erreur lors de la création : ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  /* ── Modifier un accès ── */
  async function handleEdit(fields) {
    if (!editingAcces) return;
    setSaving(true);
    try {
      await patchAccesExterne(editingAcces.id, fields);
      setAccesses(prev => prev.map(a =>
        a.id === editingAcces.id ? { ...a, ...fields, updated_at: new Date().toISOString() } : a
      ));
      setEditingAcces(null);
      toast.success('Accès mis à jour.');
    } catch (err) {
      toast.error(`Erreur : ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  /* ── Suspendre / Réactiver ── */
  async function handleToggleSuspend(acces) {
    const statut = getStatutEffectif(acces);
    const next = statut === 'suspendu' ? 'actif' : 'suspendu';
    try {
      await patchAccesExterne(acces.id, { statut: next });
      setAccesses(prev => prev.map(a =>
        a.id === acces.id ? { ...a, statut: next, updated_at: new Date().toISOString() } : a
      ));
      toast.success(next === 'suspendu'
        ? `Accès de ${acces.email} suspendu.`
        : `Accès de ${acces.email} réactivé.`
      );
    } catch (err) {
      toast.error(`Erreur : ${err.message}`);
    }
  }

  /* ── Révoquer (confirmer puis supprimer) ── */
  async function handleRevokeConfirm() {
    if (!revokeTarget) return;
    try {
      await deleteAccesExterne(revokeTarget.id);
      setAccesses(prev => prev.filter(a => a.id !== revokeTarget.id));
      toast.info(`Accès de ${revokeTarget.email} révoqué.`);
    } catch (err) {
      toast.error(`Erreur : ${err.message}`);
    } finally {
      setRevokeTarget(null);
    }
  }

  /* ── Rendu ── */

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.emptyState}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
          <div style={{ color: '#e2e8f0', fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
            Aucun espace sélectionné
          </div>
          <div style={{ color: 'rgba(148,163,184,.8)', fontSize: 14 }}>
            Connectez-vous à une société pour gérer ses accès externes.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>

      {/* ── Modal : Ajouter un accès ── */}
      <HubModal
        open={showAddModal}
        icon="🔐"
        title="Accorder un accès externe"
        onEscape={() => !saving && setShowAddModal(false)}
        body={
          <AccesForm
            societe={currentSociete}
            onSave={handleCreate}
            onCancel={() => setShowAddModal(false)}
            saving={saving}
          />
        }
      />

      {/* ── Modal : Modifier un accès ── */}
      <HubModal
        open={!!editingAcces}
        icon="✏️"
        title="Modifier l'accès externe"
        onEscape={() => !saving && setEditingAcces(null)}
        body={
          editingAcces && (
            <AccesForm
              initial={editingAcces}
              societe={currentSociete}
              onSave={handleEdit}
              onCancel={() => setEditingAcces(null)}
              saving={saving}
            />
          )
        }
      />

      {/* ── Modal : Confirmer révocation ── */}
      <HubModal
        open={!!revokeTarget}
        icon="🗑"
        title="Révoquer l'accès"
        danger
        onEscape={() => setRevokeTarget(null)}
        body={
          revokeTarget && (
            <>
              <p style={{ color: 'rgba(226,232,240,.85)', margin: 0 }}>
                Vous allez révoquer définitivement l'accès de{' '}
                <strong style={{ color: '#e2e8f0' }}>
                  {[revokeTarget.prenom, revokeTarget.nom].filter(Boolean).join(' ') || revokeTarget.email}
                </strong>
                {' '}({revokeTarget.email}) à l'espace de{' '}
                <strong style={{ color: '#e2e8f0' }}>
                  {formatDenominationSociale(currentSociete.raisonSociale || '') || currentSociete.codeInterne}
                </strong>.
              </p>
              <p style={{ color: '#f87171', fontSize: 13, marginTop: 12, marginBottom: 0 }}>
                Cette action est irréversible. Le lien d'accès partagé ne fonctionnera plus immédiatement.
              </p>
            </>
          )
        }
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setRevokeTarget(null)}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="danger" onClick={handleRevokeConfirm}>
              Révoquer définitivement
            </HubModalBtn>
          </>
        }
      />

      {/* ── En-tête ── */}
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>🔐</span>
            <div>
              <h1 style={S.title}>🔐 Accès Externes</h1>
              <div style={S.subtitle}>
                Gérez les accès partagés à l'espace de{' '}
                <strong style={{ color: '#5eead4' }}>
                  SOCIÉTÉ DÉMO BÊTA
                </strong>
                <span style={{ marginLeft: 0, color: 'rgba(94,234,212,.65)', fontWeight: 400 }}>
                  — SIRET 99911120000059
                </span>
              </div>
            </div>
          </div>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          style={S.btnAdd}
          onMouseEnter={e => Object.assign(e.currentTarget.style, { background: '#0d9488', transform: 'translateY(-1px)' })}
          onMouseLeave={e => Object.assign(e.currentTarget.style, { background: S.btnAdd.background, transform: 'none' })}
        >
          <span>＋</span>
          <span>Nouvel accès</span>
        </button>
      </div>

      {/* ── Stats ── */}
      <div style={S.statsRow}>
        {[
          { label: 'Total',        value: stats.total,        color: '#94a3b8' },
          { label: 'Actifs',       value: stats.actifs,       color: '#4ade80' },
          { label: 'Suspendus',    value: stats.suspendus,    color: '#fbbf24' },
          { label: 'Expirés',      value: stats.expires,      color: '#f87171' },
          { label: 'Consultation', value: stats.consultation, color: '#0ea5e9' },
          { label: 'Modification', value: stats.modification, color: '#0d9488' },
        ].map(s => (
          <div key={s.label} style={{ ...S.statChip, borderColor: s.color + '44' }}>
            <span style={{ color: '#000000', fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{s.value}</span>
            <span style={{ color: '#000000', fontSize: 11 }}>{s.label}</span>
          </div>
        ))}
      </div>

      {/* ── Filtres ── */}
      <div style={S.filterBar}>
        <div style={S.filterGroup}>
          <span style={S.filterLabel}>Statut :</span>
          {['all', 'actif', 'suspendu', 'expire'].map(v => (
            <button
              key={v}
              onClick={() => setFilterStatut(v)}
              style={{
                ...S.filterBtn,
                ...(filterStatut === v ? S.filterBtnActive : {}),
              }}
            >
              {v === 'all' ? 'Tous' : v === 'actif' ? 'Actifs' : v === 'suspendu' ? 'Suspendus' : 'Expirés'}
            </button>
          ))}
        </div>
        <div style={S.filterGroup}>
          <span style={S.filterLabel}>Niveau :</span>
          {['all', 'consultation', 'modification'].map(v => (
            <button
              key={v}
              onClick={() => setFilterNiveau(v)}
              style={{
                ...S.filterBtn,
                ...(filterNiveau === v ? S.filterBtnActive : {}),
              }}
            >
              {v === 'all' ? 'Tous' : getNiveau(v).label}
            </button>
          ))}
        </div>

        <div style={{ marginLeft: 'auto' }}>
          <button
            onClick={load}
            disabled={loading}
            style={{ ...S.filterBtn, opacity: loading ? .5 : 1 }}
            title="Actualiser"
          >
            {loading ? '⟳' : '↻'} Actualiser
          </button>
        </div>
      </div>

      {/* ── Contenu ── */}
      <div style={S.content}>

        {loading && accesses.length === 0 && (
          <div style={S.emptyState}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>⟳</div>
            <div style={{ color: 'rgba(148,163,184,.8)' }}>Chargement…</div>
          </div>
        )}

        {error && !loading && (
          <div style={{ ...S.emptyState, color: '#f87171' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⚠️</div>
            <div style={{ fontWeight: 600 }}>{error}</div>
            <button onClick={load} style={{ ...S.filterBtn, marginTop: 12 }}>Réessayer</button>
          </div>
        )}

        {!loading && !error && accesses.length === 0 && (
          <div style={S.emptyState}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🔓</div>
            <div style={{ color: '#e2e8f0', fontSize: 17, fontWeight: 700, marginBottom: 8 }}>
              Aucun accès externe configuré
            </div>
            <div style={{ color: '#000000', fontSize: 14, marginBottom: 20, maxWidth: 380, textAlign: 'center' }}>
              Accordez un accès consultation ou modification à un utilisateur externe en cliquant sur «&nbsp;Nouvel accès&nbsp;».
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              style={S.btnAdd}
            >
              <span>＋</span>
              <span>Accorder un premier accès</span>
            </button>
          </div>
        )}

        {!error && filtered.length === 0 && accesses.length > 0 && (
          <div style={S.emptyState}>
            <div style={{ color: 'rgba(148,163,184,.7)', fontSize: 14 }}>
              Aucun accès ne correspond aux filtres sélectionnés.
            </div>
          </div>
        )}

        {filtered.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map(acces => (
              <AccesRow
                key={acces.id}
                acces={acces}
                onEdit={setEditingAcces}
                onToggleSuspend={handleToggleSuspend}
                onRevoke={setRevokeTarget}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Pied de page informatif ── */}
      <div style={S.footer}>
        <span style={{ fontSize: 13 }}>ℹ️</span>
        <span>
          Les liens d'accès générés sont sécurisés par un token unique de 48 caractères.
          Tout accès peut être révoqué à tout moment — le lien cesse immédiatement de fonctionner.
          {' '}Les accès avec expiration sont automatiquement désactivés à la date indiquée.
        </span>
      </div>
    </div>
  );
}

/* ─── Styles ────────────────────────────────────────────────────────────────── */
const S = {
  page: {
    flex: '1 1 auto',
    alignSelf: 'stretch',
    width: '100%',
    minHeight: '100%',
    overflow: 'auto',
    background: 'linear-gradient(165deg, #eef6f7 0%, #e6f1f8 44%, #e9f7f6 100%)',
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
    boxSizing: 'border-box',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '22px 26px 18px',
    borderBottom: '1px solid rgba(15,23,42,.1)',
    background: 'linear-gradient(180deg, rgba(255,255,255,.86), rgba(255,255,255,.68))',
    flexWrap: 'wrap',
    gap: 14,
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  },
  headerLeft: {
    minWidth: 0,
  },
  title: {
    margin: 0,
    color: '#0f172a',
    fontSize: 22,
    fontWeight: 800,
    letterSpacing: '-0.03em',
  },
  subtitle: {
    color: '#334155',
    fontSize: 13,
    marginTop: 6,
    lineHeight: 1.45,
  },
  btnAdd: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '11px 20px',
    background: 'linear-gradient(135deg, #0f766e, #0369a1)',
    border: '1px solid rgba(45,212,191,.45)',
    borderRadius: 12,
    color: '#fff',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'filter .15s, transform .15s',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    boxShadow: '0 12px 30px -12px rgba(3,105,161,.68)',
  },
  statsRow: {
    display: 'flex',
    gap: 12,
    padding: '16px 26px',
    borderBottom: '1px solid rgba(15,23,42,.08)',
    overflowX: 'auto',
    flexWrap: 'wrap',
  },
  statChip: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    padding: '10px 18px',
    borderRadius: 12,
    background: 'linear-gradient(145deg, rgba(255,255,255,.92), rgba(248,250,252,.86))',
    border: '1px solid',
    minWidth: 64,
    flexShrink: 0,
    boxShadow: '0 8px 22px rgba(15,23,42,.12)',
  },
  filterBar: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '12px 26px',
    borderBottom: '1px solid rgba(15,23,42,.08)',
    background: 'rgba(255,255,255,.55)',
    flexWrap: 'wrap',
  },
  filterGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  filterLabel: {
    color: '#334155',
    fontSize: 12,
    marginRight: 4,
    whiteSpace: 'nowrap',
  },
  filterBtn: {
    padding: '4px 11px',
    borderRadius: 7,
    background: 'rgba(255,255,255,.8)',
    border: '1px solid rgba(148,163,184,.32)',
    color: '#0f172a',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'background .12s',
  },
  filterBtnActive: {
    background: 'linear-gradient(135deg, rgba(15,118,110,.72), rgba(3,105,161,.62))',
    borderColor: 'rgba(45,212,191,.78)',
    color: '#ffffff',
    fontWeight: 700,
  },
  content: {
    flex: 1,
    padding: '20px 24px 26px',
    minHeight: 200,
  },
  row: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 14,
    padding: '16px 18px',
    borderRadius: 16,
    background: 'linear-gradient(145deg, rgba(255,255,255,.96), rgba(248,250,252,.9))',
    border: '1px solid rgba(148,163,184,.3)',
    transition: 'background .15s, border-color .15s, transform .15s, box-shadow .15s',
    boxShadow: '0 8px 22px rgba(15,23,42,.12)',
  },
  meta: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    color: 'rgba(148,163,184,.7)',
    fontSize: 11,
  },
  actionBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    background: 'rgba(255,255,255,.82)',
    border: '1px solid rgba(148,163,184,.3)',
    color: 'rgba(226,232,240,.8)',
    fontSize: 14,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'background .12s',
    padding: 0,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '60px 20px',
    color: 'rgba(148,163,184,.7)',
    textAlign: 'center',
    minHeight: 220,
  },
  footer: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
    padding: '12px 24px',
    borderTop: '1px solid rgba(255,255,255,.05)',
    color: '#475569',
    fontSize: 12,
    lineHeight: 1.5,
  },
  // Form styles
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  label: {
    color: '#334155',
    fontSize: 13,
    fontWeight: 600,
  },
  input: {
    padding: '9px 12px',
    borderRadius: 8,
    background: '#ffffff',
    border: '1px solid rgba(148,163,184,.35)',
    color: '#0f172a',
    fontSize: 13,
    outline: 'none',
    fontFamily: 'inherit',
    transition: 'border-color .15s',
    boxSizing: 'border-box',
    width: '100%',
  },
  inputDisabled: {
    opacity: .55,
    cursor: 'not-allowed',
    background: 'rgba(255,255,255,.03)',
  },
  inputError: {
    borderColor: 'rgba(239,68,68,.6)',
  },
  errorMsg: {
    color: '#f87171',
    fontSize: 11,
  },
};
