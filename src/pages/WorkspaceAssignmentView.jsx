/**
 * Espaces société — gestion des SIRET par collaborateur (cases à cocher persistantes).
 * Un utilisateur peut gérer 1, plusieurs ou tous les SIRET du dossier : cocher = attribuer, décocher = retirer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getAdministrateurRecord, sortMergedAdministrateurs } from '../lib/adminAccountsHub';
import { getAdminAccounts } from '../lib/storage/storageAdminAccounts.js';
import { listUtilisateursMaSociete } from '../lib/utilisateursMaSocieteHub';
import {
  canAccessWorkspaceAssignmentHub,
  copyLinkedWorkspacesBetweenUsers,
  ensureSuperAdminFullRegistryPortfolio,
  getLinkedWorkspaceIds,
  isWorkspaceLinkedToUser,
  linkWorkspaceToAdmin,
  setAllDossierSiretLinksForUser,
  toggleSiretLinkForUser,
  unlinkWorkspaceFromAdmin,
} from '../lib/workspaceAssignmentHub';
import { PlatformWorkspacesDB } from '../lib/storage/storagePlatformWorkspaces.js';
import { toast } from '../lib/toastService';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { getDashboardModuleHref } from '../config/viewRegistry';
import {
  formatSiretEtabDisplay,
  syncRegistreEspacesHubToPlatformRegistry,
  workspacePutSourceForRegistreRow,
} from '../lib/hubWorkspaceEtablissements.js';
import {
  notifyWorkspaceBulkSiretChange,
  notifyWorkspacePortfolioCopy,
  notifyWorkspaceSiretToggled,
} from '../lib/workspaceAssignmentNotifications.js';
import {
  isDemoOwnerAccount,
  loadRepairAndPersistDemoMaSociete,
} from '../lib/demoMaSocieteRepair.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function adminLabel(a) {
  if (!a) return '—';
  const d = a.dirigeant && typeof a.dirigeant === 'object' ? a.dirigeant : {};
  const full = `${d.prenom || ''} ${d.nom || ''}`.trim();
  if (full) return full;
  return String(a.username || a.id || '').trim() || '—';
}

/** Nombre de SIRET qui seraient ajoutés en copiant le portefeuille source → cible (sans modifier la source). */
function countPortfolioCopyDelta(sourceId, targetId) {
  const sourceIds = getLinkedWorkspaceIds(sourceId);
  let added = 0;
  let skipped = 0;
  for (const wid of sourceIds) {
    if (isWorkspaceLinkedToUser(targetId, wid)) skipped += 1;
    else added += 1;
  }
  return { added, skipped, total: sourceIds.length };
}

/** Mêmes espaces SIRET liés (ensembles identiques), hors cas même collaborateur. */
function portfoliosIdentical(sourceId, targetId) {
  if (!sourceId || !targetId) return false;
  const a = [...getLinkedWorkspaceIds(sourceId)].map(String).sort();
  const b = [...getLinkedWorkspaceIds(targetId)].map(String).sort();
  if (a.length !== b.length) return false;
  return a.every((id, i) => id === b[i]);
}

function adminSearchHaystack(a) {
  if (!a || typeof a !== 'object') return '';
  const d = a.dirigeant && typeof a.dirigeant === 'object' ? a.dirigeant : {};
  return [adminLabel(a), a.username, a.id, a.email, d.prenom, d.nom, a.role]
    .filter((x) => x != null && String(x).trim() !== '')
    .map((x) => String(x).toLowerCase())
    .join(' ');
}

function targetMatchesFilter(admin, queryLower) {
  const q = String(queryLower || '').trim().toLowerCase();
  if (!q) return true;
  const hay = adminSearchHaystack(admin);
  return q.split(/\s+/).filter(Boolean).every((t) => hay.includes(t));
}

function normSiret14Digits(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 14);
}

function collaboratorRoleShort(role) {
  if (role === 'super-admin') return 'Super-admin';
  if (role === 'admin') return 'Admin';
  if (role === 'compte-etablissement') return 'Compte établissement';
  return 'Utilisateur';
}

function adminSharesSocCode(admin, socCode) {
  const w = String(socCode || '').trim().toLowerCase();
  if (!w) return false;
  const codes = new Set();
  const cur = String(admin?.societeCouranteCodeInterne ?? admin?.societe_courante_code_interne ?? '')
    .trim()
    .toLowerCase();
  if (cur) codes.add(cur);
  (admin?.societes || []).forEach((s) => {
    if (!s || typeof s !== 'object') return;
    const c = String(s.codeInterne ?? s.code_interne ?? '').trim().toLowerCase();
    if (c) codes.add(c);
  });
  return codes.has(w);
}

/** SIRET → première ligne dossier (établ. puis participations puis filiales). */
function buildHubEntryBySiretMap(hubRows) {
  const m = new Map();
  for (const e of hubRows || []) {
    const sn = normSiret14Digits(e?.siret || e?.numeroSIRET);
    if (sn.length !== 14 || m.has(sn)) continue;
    m.set(sn, e);
  }
  return m;
}

function workspaceToRegistreEntry(w, hubEntryBySiret) {
  const sn = normSiret14Digits(w?.siretNorm || w?.siret);
  const hub = hubEntryBySiret?.get(sn);
  const kind = hub?.__kind || 'registre';
  const rs =
    String(hub?.denomination || '').trim() ||
    String(w?.raisonSociale ?? w?.raison_sociale ?? '').trim() ||
    'Espace registre';
  return {
    siret: sn,
    numeroSIRET: sn,
    denomination: rs,
    __kind: kind,
    codeInterne:
      String(hub?.codeInterne || '').trim() ||
      (sn.length === 14 ? `REG_${sn}` : String(w?.id || '')),
    __workspaceId: w?.id != null ? String(w.id) : '',
  };
}

/** État des liaisons d’un compte : par SIRET (fiable) et par id workspace. */
function buildUserLinkedSiretState(registryWorkspaces, targetId) {
  const linkedWorkspaceIds = new Set(
    getLinkedWorkspaceIds(targetId).map((x) => String(x).trim()).filter(Boolean)
  );
  const byId = new Map();
  for (const w of registryWorkspaces || []) {
    if (w?.id) byId.set(String(w.id), w);
  }
  const linkedSiretNorms = new Set();
  for (const wid of linkedWorkspaceIds) {
    const w = byId.get(wid);
    if (!w) continue;
    const sn = normSiret14Digits(w?.siretNorm || w?.siret);
    if (sn.length === 14) linkedSiretNorms.add(sn);
  }
  return { linkedWorkspaceIds, linkedSiretNorms, byId };
}

function resolveWorkspaceIdForSiretRow(row, registryWorkspaces, targetId) {
  if (!row?.siretOk) return null;
  const { linkedWorkspaceIds, byId } = buildUserLinkedSiretState(registryWorkspaces, targetId);
  for (const wid of linkedWorkspaceIds) {
    const w = byId.get(wid);
    if (w && normSiret14Digits(w?.siretNorm || w?.siret) === row.siretNorm) {
      return wid;
    }
  }
  const fromRow = String(row.e?.__workspaceId || '').trim();
  if (fromRow && linkedWorkspaceIds.has(fromRow)) return fromRow;
  return fromRow || null;
}

function catalogRowIsLinked(row, linkedState, wsIdBySiretNorm) {
  const widDirect = String(row.e?.__workspaceId || '').trim();
  if (widDirect && linkedState.linkedWorkspaceIds.has(widDirect)) return true;
  if (!row.siretOk) return false;
  if (linkedState.linkedSiretNorms.has(row.siretNorm)) return true;
  const wid = wsIdBySiretNorm.get(row.siretNorm) || widDirect || null;
  return Boolean(wid && linkedState.linkedWorkspaceIds.has(wid));
}

function countLinkedInCatalog(eligibleRows, linkedState, wsIdBySiretNorm) {
  let n = 0;
  for (const row of eligibleRows) {
    if (catalogRowIsLinked(row, linkedState, wsIdBySiretNorm)) n += 1;
  }
  return n;
}

/** Ligne cochable : SIRET valide ou espace registre identifié par id. */
function rowIsAssignable(row) {
  if (!row) return false;
  if (row.siretOk) return true;
  return Boolean(String(row.e?.__workspaceId || '').trim());
}

/**
 * Admin : lignes dossier (établ., participations, filiales).
 * Super-admin : tous les espaces IndexedDB + lignes dossier absentes du registre.
 */
function buildSiretCatalogRows(hubRows, registryWorkspaces, isSuperAdmin) {
  if (!isSuperAdmin) {
    return (hubRows || []).map((e, idx) => registreRowMeta(e, idx));
  }

  const hubBySiret = buildHubEntryBySiretMap(hubRows);
  const registryRows = (registryWorkspaces || []).map((w, idx) =>
    registreRowMeta(workspaceToRegistreEntry(w, hubBySiret), idx)
  );
  const registrySiretNorms = new Set(
    registryRows.filter((r) => r.siretOk).map((r) => r.siretNorm)
  );
  const registryWsIds = new Set(
    registryRows.map((r) => String(r.e?.__workspaceId || '').trim()).filter(Boolean)
  );

  const dossierExtras = [];
  for (const e of hubRows || []) {
    const wid = String(e?.__workspaceId || '').trim();
    if (wid && registryWsIds.has(wid)) continue;
    const sn = normSiret14Digits(e?.siret || e?.numeroSIRET);
    if (sn.length === 14 && registrySiretNorms.has(sn)) continue;
    dossierExtras.push(
      registreRowMeta(e, registryRows.length + dossierExtras.length)
    );
  }

  return [...registryRows, ...dossierExtras].sort((a, b) =>
    String(a.denomination || '').localeCompare(String(b.denomination || ''), 'fr', {
      sensitivity: 'base',
    })
  );
}

function computeRegistrySiretStats(registryWorkspaces) {
  const all = Array.isArray(registryWorkspaces) ? registryWorkspaces : [];
  const validNorms = [];
  for (const w of all) {
    const n = normSiret14Digits(w?.siretNorm || w?.siret);
    if (n.length === 14) validNorms.push(n);
  }
  const uniqueValid = new Set(validNorms);
  return {
    total: all.length,
    validCount: validNorms.length,
    uniqueValid: uniqueValid.size,
    invalid: all.length - validNorms.length,
    duplicateValid: validNorms.length - uniqueValid.size,
  };
}

function originMetaFromKind(kind) {
  if (kind === 'filiale') return { letter: 'F', title: 'Filiales' };
  if (kind === 'participation') return { letter: 'P', title: 'Participations' };
  if (kind === 'etablissement') return { letter: 'E', title: 'Établissements' };
  return { letter: '—', title: 'Registre applicatif (hors dossier)' };
}

function registreRowMeta(e, idx) {
  const kind = e?.__kind || 'etablissement';
  const { letter: originLetter, title: originTitle } = originMetaFromKind(kind);
  const typeLabel =
    kind === 'filiale'
      ? 'Filiale'
      : kind === 'participation'
        ? 'Participation'
        : kind === 'registre'
          ? 'Registre'
          : 'Établissement';
  const typeStyle =
    kind === 'filiale'
      ? { background: 'rgba(99,102,241,0.12)', color: '#4338ca' }
      : kind === 'participation'
        ? { background: 'rgba(14,165,233,0.12)', color: '#0369a1' }
        : kind === 'registre'
          ? { background: 'rgba(99,102,241,0.12)', color: '#4338ca' }
          : { background: 'rgba(148,163,184,0.15)', color: '#475569' };
  const siretNorm = normSiret14Digits(e?.siret || e?.numeroSIRET);
  const code = String(e?.codeInterne || '').trim();
  const siege =
    kind === 'etablissement' &&
    (code.startsWith('ETAB_SIEGE_') ||
      String(e?.denomination || '')
        .toLowerCase()
        .includes('siège'));
  const wsKey = String(e?.__workspaceId || '').trim();
  return {
    key: wsKey ? `ws-${wsKey}` : `row-${idx}-${code || siretNorm || kind}`,
    e,
    idx,
    kind,
    originLetter,
    originTitle,
    typeLabel,
    typeStyle,
    siretNorm,
    code,
    siege,
    denomination: String(e?.denomination || '—').trim() || '—',
    siretOk: siretNorm.length === 14,
  };
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0d9488', '#6366f1'),
  split: {
    display: 'grid',
    gridTemplateColumns: 'minmax(260px, 340px) minmax(0, 1fr)',
    gap: 18,
    alignItems: 'start',
  },
  card: {
    ...NV.card,
    padding: 18,
    border: '1px solid var(--nv-border)',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  },
  th: {
    textAlign: 'left',
    padding: '8px 10px',
    borderBottom: '1px solid #e2e8f0',
    color: '#64748b',
    fontWeight: 700,
  },
  td: {
    padding: '8px 10px',
    borderBottom: '1px solid #f1f5f9',
    color: '#334155',
  },
  thOrigin: {
    width: 44,
    textAlign: 'center',
    padding: '10px 6px',
    fontSize: 11,
    fontWeight: 800,
    color: '#475569',
    borderBottom: '2px solid #e2e8f0',
    whiteSpace: 'nowrap',
  },
  tdOrigin: {
    width: 44,
    textAlign: 'center',
    padding: '10px 6px',
    verticalAlign: 'middle',
    borderBottom: '1px solid #f1f5f9',
  },
  originBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 26,
    height: 26,
    padding: '0 6px',
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    lineHeight: 1,
  },
  thNum: {
    width: 40,
    textAlign: 'center',
    padding: '10px 6px',
    fontSize: 11,
    fontWeight: 800,
    color: '#475569',
    borderBottom: '2px solid #e2e8f0',
    whiteSpace: 'nowrap',
  },
  tdNum: {
    width: 40,
    textAlign: 'center',
    padding: '10px 6px',
    verticalAlign: 'middle',
    borderBottom: '1px solid #f1f5f9',
    fontSize: 12,
    fontWeight: 700,
    color: '#64748b',
    fontVariantNumeric: 'tabular-nums',
  },
  thCb: {
    width: 48,
    textAlign: 'center',
    padding: '8px 6px',
    borderBottom: '1px solid #e2e8f0',
    verticalAlign: 'middle',
  },
  tdCb: {
    width: 48,
    textAlign: 'center',
    padding: '8px 6px',
    borderBottom: '1px solid #f1f5f9',
    verticalAlign: 'middle',
  },
  statStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 18,
  },
  dossierBanner: {
    ...NV.card,
    padding: '14px 18px',
    marginBottom: 18,
    border: '1px solid rgba(13,148,136,0.22)',
    background: 'linear-gradient(180deg, rgba(240,253,250,0.95) 0%, #fff 100%)',
  },
  dossierBannerMeta: {
    margin: '0 0 12px',
    fontSize: 13,
    color: '#475569',
    lineHeight: 1.55,
    fontVariantNumeric: 'tabular-nums',
  },
  dossierBannerLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
  },
  statPill: {
    flex: '1 1 140px',
    minWidth: 120,
    padding: '12px 14px',
    borderRadius: 14,
    border: '1px solid rgba(15,23,42,0.08)',
    background: 'linear-gradient(180deg, #ffffff, #f8fafc)',
    boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
  },
  userPickerList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 6,
    background: '#f8fafc',
    maxHeight: 'min(58vh, 520px)',
    overflowY: 'auto',
  },
  userPickerRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: 10,
    alignItems: 'center',
    width: '100%',
    textAlign: 'left',
    padding: '10px 12px',
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'transparent',
    background: '#fff',
    cursor: 'pointer',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  },
  userPickerRowActive: {
    borderColor: '#0d9488',
    background: 'linear-gradient(90deg, rgba(240,253,250,0.98), #fff)',
    boxShadow: '0 0 0 1px rgba(13,148,136,0.25)',
  },
  siretCountBadge: {
    fontSize: 12,
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    padding: '4px 10px',
    borderRadius: 999,
    background: 'rgba(13,148,136,0.12)',
    color: '#0f766e',
    whiteSpace: 'nowrap',
  },
  siretCountBadgeMuted: {
    background: '#f1f5f9',
    color: '#64748b',
  },
  zeroSiretMark: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 20,
    height: 20,
    borderRadius: 6,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: '#dc2626',
    flexShrink: 0,
  },
  userPickerBadges: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  collabZeroLegend: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    margin: '0 0 8px',
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.4,
  },
  typeBadge: {
    display: 'inline-block',
    fontSize: 10,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    padding: '3px 8px',
    borderRadius: 8,
  },
  badgeSiret: {
    display: 'inline-block',
    fontSize: 11,
    fontWeight: 700,
    fontFamily: 'ui-monospace, monospace',
    padding: '3px 8px',
    borderRadius: 8,
    background: 'rgba(13,148,136,0.12)',
    color: '#0f766e',
  },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  duplicatePanel: {
    marginBottom: 0,
    padding: '14px 16px',
    borderRadius: 14,
    border: '1px solid rgba(99,102,241,0.22)',
    background: 'linear-gradient(165deg, rgba(238,242,255,0.92) 0%, rgba(255,255,255,0.88) 100%)',
    boxShadow: '0 1px 0 rgba(255,255,255,0.8) inset',
  },
  duplicateHead: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  duplicateTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 800,
    color: '#312e81',
    letterSpacing: '-0.01em',
  },
  duplicateDesc: {
    margin: '4px 0 0',
    fontSize: 12,
    color: '#475569',
    lineHeight: 1.55,
    maxWidth: 520,
  },
  duplicateChips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    alignItems: 'center',
  },
  duplicateChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 10px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    border: '1px solid #e2e8f0',
    background: '#fff',
    color: '#334155',
  },
  duplicateChipActive: {
    border: '1px solid rgba(13,148,136,0.35)',
    background: 'rgba(240,253,250,0.9)',
    color: '#0f766e',
  },
  duplicateChipCount: {
    fontVariantNumeric: 'tabular-nums',
    fontSize: 11,
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: 999,
    background: 'rgba(15,23,42,0.06)',
    color: '#0f172a',
  },
  duplicatePeerRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'flex-end',
    marginTop: 12,
  },
  duplicatePickers: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
    gap: 12,
    alignItems: 'stretch',
    marginTop: 12,
  },
  duplicateColumnLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    marginBottom: 4,
  },
  duplicateColumnHint: {
    margin: '0 0 8px',
    fontSize: 11,
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  duplicateUserList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 6,
    background: '#f8fafc',
    maxHeight: 'min(52vh, 520px)',
    overflowY: 'auto',
    flex: 1,
    minHeight: 160,
  },
  viewTabBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  copyRowSourceActive: {
    borderColor: '#6366f1',
    background: 'linear-gradient(90deg, rgba(238,242,255,0.98), #fff)',
    boxShadow: '0 0 0 1px rgba(99,102,241,0.28)',
  },
  copyRowTargetActive: {
    borderColor: '#0d9488',
    background: 'linear-gradient(90deg, rgba(240,253,250,0.98), #fff)',
    boxShadow: '0 0 0 1px rgba(13,148,136,0.25)',
  },
  copyRowBlocked: {
    opacity: 0.42,
    cursor: 'not-allowed',
  },
  duplicateSwapBtn: {
    alignSelf: 'center',
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid #cbd5e1',
    background: '#fff',
    fontSize: 18,
    lineHeight: 1,
    cursor: 'pointer',
    color: '#475569',
    fontFamily: 'inherit',
  },
  duplicateActions: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: 10,
    marginTop: 12,
  },
  duplicateActionCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: '12px 12px 10px',
    borderRadius: 12,
    border: '1px solid #e2e8f0',
    background: '#fff',
  },
  duplicateActionCardDisabled: {
    opacity: 0.55,
    background: '#f8fafc',
  },
  duplicateActionLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  duplicateActionFlow: {
    fontSize: 13,
    fontWeight: 700,
    color: '#0f172a',
    lineHeight: 1.4,
  },
  duplicateActionHint: {
    fontSize: 11,
    color: '#64748b',
    lineHeight: 1.45,
    minHeight: 32,
  },
  duplicateActionBtn: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  duplicateFootnote: {
    margin: '10px 0 0',
    fontSize: 11,
    color: '#64748b',
    lineHeight: 1.5,
    padding: '8px 10px',
    borderRadius: 8,
    background: 'rgba(248,250,252,0.9)',
    border: '1px solid #f1f5f9',
  },
};

function DossierContextBanner({ currentSociete, socCode, registreHub }) {
  const raisonSociale = String(
    currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? 'Société'
  ).trim();
  const cd = registreHub?.countsDetail || {};
  const dossierCounts = [
    cd.etablissements > 0 ? `${cd.etablissements} étab.` : null,
    cd.participations > 0 ? `${cd.participations} part.` : null,
    cd.filiales > 0 ? `${cd.filiales} fil.` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div style={S.dossierBanner} aria-label="Dossier société courant">
      <p style={S.dossierBannerMeta}>
        <strong style={{ color: '#0f172a' }}>{raisonSociale}</strong>
        {' · code '}
        <code style={{ fontSize: 12 }}>{socCode}</code>
        {registreHub?.exerciceActifId ? (
          <>
            {' · exercice '}
            <code style={{ fontSize: 12 }}>{registreHub.exerciceActifId}</code>
          </>
        ) : null}
        {registreHub?.siretSocietePrincipal ? (
          <> · SIRET réf. {formatSiretEtabDisplay(registreHub.siretSocietePrincipal)}</>
        ) : null}
        {dossierCounts ? (
          <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#64748b' }}>
            Lignes dossier : {dossierCounts}
          </span>
        ) : null}
      </p>
      <div style={S.dossierBannerLinks}>
        <Link to={getDashboardModuleHref('etablissements')} className="btn btn-outline btn-sm">
          Siège & établissements
        </Link>
        <Link to={getDashboardModuleHref('participations')} className="btn btn-outline btn-sm">
          Participations
        </Link>
        <Link to={getDashboardModuleHref('filiales')} className="btn btn-outline btn-sm">
          Filiales
        </Link>
      </div>
    </div>
  );
}


function ZeroSiretMark({ title = 'Aucun SIRET lié', decorative = false }) {
  return (
    <span
      style={S.zeroSiretMark}
      title={decorative ? undefined : title}
      aria-label={decorative ? undefined : title}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
        <path
          d="M2.5 2.5l7 7M9.5 2.5l-7 7"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function ZeroSiretLegend() {
  return (
    <p style={S.collabZeroLegend}>
      <ZeroSiretMark decorative />
      <span>= aucun SIRET lié</span>
    </p>
  );
}

function CopyUserPickerColumn({
  label,
  hint,
  listId,
  selectedId,
  blockedId,
  portfolioPeerId,
  onSelect,
  disabled,
  admins,
  linkedCountByUserId,
  totalEligible,
  socCode,
  variant,
}) {
  const activeStyle = variant === 'source' ? S.copyRowSourceActive : S.copyRowTargetActive;
  return (
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={S.duplicateColumnLabel}>{label}</div>
      <p style={S.duplicateColumnHint}>{hint}</p>
      <div id={listId} style={S.duplicateUserList} role="listbox" aria-label={label}>
        {admins.length === 0 ? (
          <p style={{ margin: 8, fontSize: 12, color: '#94a3b8', fontStyle: 'italic' }}>Aucun collaborateur.</p>
        ) : (
          admins.map((admin) => {
            const idStr = String(admin.id);
            const isSelected = selectedId === idStr;
            const isSameColumn = blockedId === idStr;
            const isIdenticalPortfolio =
              !!portfolioPeerId &&
              portfolioPeerId !== idStr &&
              portfoliosIdentical(idStr, portfolioPeerId);
            const isBlocked = isSameColumn || isIdenticalPortfolio;
            const linked = linkedCountByUserId.get(idStr) ?? 0;
            const badgeStyle =
              linked > 0 ? S.siretCountBadge : { ...S.siretCountBadge, ...S.siretCountBadgeMuted };
            return (
              <button
                key={`${variant}-${idStr}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={disabled || isBlocked}
                title={
                  isSameColumn
                    ? 'Déjà sélectionné dans l’autre colonne'
                    : isIdenticalPortfolio
                      ? 'Portefeuille SIRET identique — duplication inutile'
                      : undefined
                }
                style={{
                  ...S.userPickerRow,
                  ...(isSelected ? activeStyle : {}),
                  ...(isBlocked ? S.copyRowBlocked : {}),
                }}
                onClick={() => {
                  if (disabled || isBlocked) return;
                  onSelect(idStr);
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{adminLabel(admin)}</div>
                  {admin.username ? (
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{admin.username}</div>
                  ) : null}
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                    {collaboratorRoleShort(admin.role)}
                    {adminSharesSocCode(admin, socCode) ? ' · Dossier courant' : ''}
                  </div>
                </div>
                <span style={S.userPickerBadges}>
                  {linked === 0 ? <ZeroSiretMark /> : null}
                  <span style={badgeStyle} title={`${linked} SIRET sur ${totalEligible}`}>
                    {linked}/{totalEligible}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function StatPill({ label, value, hint }) {
  return (
    <div style={S.statPill}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{value}</div>
      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{hint}</div>
    </div>
  );
}

export default function WorkspaceAssignmentView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const [rev, setRev] = useState(0);
  const [workspaces, setWorkspaces] = useState([]);
  const [activeUserId, setActiveUserId] = useState(null);
  const [targetAdminFilter, setTargetAdminFilter] = useState('');
  const [collabSort, setCollabSort] = useState('name');
  const [copySourceUserId, setCopySourceUserId] = useState('');
  const [copyTargetUserId, setCopyTargetUserId] = useState('');
  const [portfolioCopyConfirmOpen, setPortfolioCopyConfirmOpen] = useState(false);
  /** assign = cases SIRET · duplicate = copie portefeuille entre collaborateurs */
  const [wsMainTab, setWsMainTab] = useState('assign');
  const [busy, setBusy] = useState(false);
  const [registreHub, setRegistreHub] = useState({
    success: false,
    rows: [],
    error: '',
    exerciceActifId: null,
    countsDetail: { etablissements: 0, participations: 0, filiales: 0 },
    siretSocietePrincipal: '',
  });
  const selectAllSiretsRef = useRef(null);

  const allowed = canAccessWorkspaceAssignmentHub(user);
  const socCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);

  const societeNotifCtx = useMemo(
    () => ({
      societeId: currentSociete?.id || socCode || null,
      societeLabel:
        String(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '').trim() ||
        socCode ||
        '',
    }),
    [currentSociete, socCode]
  );

  const actor = useMemo(
    () => (user?.id ? getAdministrateurRecord(user.id) : null),
    [user?.id, rev]
  );

  const isSuperAdminActor = user?.role === 'super-admin' || actor?.role === 'super-admin';

  const targetAccounts = useMemo(() => {
    if (!actor?.id || !socCode) return [];
    const { administrateurs: la, comptesEtablissement } = getAdminAccounts();
    const all = Array.isArray(la) ? la : [];
    const scope = listUtilisateursMaSociete(actor, all, socCode);
    const admins = sortMergedAdministrateurs(scope).filter(Boolean);
    const comptes = (Array.isArray(comptesEtablissement) ? comptesEtablissement : [])
      .filter((c) => c && adminSharesSocCode(c, socCode))
      .map((c) => ({
        ...c,
        role: 'compte-etablissement',
      }));
    if (!comptes.length) return admins;
    return sortMergedAdministrateurs([...admins, ...comptes]).filter(Boolean);
  }, [actor, socCode, rev]);

  const wsRightTabs = useMemo(() => {
    const tabs = [{ id: 'assign', label: 'Attribution SIRET' }];
    if (targetAccounts.length > 1) {
      tabs.push({ id: 'duplicate', label: 'Dupliquer portefeuille' });
    }
    return tabs;
  }, [targetAccounts.length]);

  useEffect(() => {
    if (wsMainTab === 'duplicate' && targetAccounts.length <= 1) {
      setWsMainTab('assign');
    }
  }, [wsMainTab, targetAccounts.length]);

  const targetsFiltered = useMemo(() => {
    const q = targetAdminFilter.trim().toLowerCase();
    if (!q) return targetAccounts;
    return targetAccounts.filter((a) => targetMatchesFilter(a, q));
  }, [targetAccounts, targetAdminFilter]);

  const wsIdBySiretNorm = useMemo(() => {
    const m = new Map();
    for (const w of workspaces) {
      const n = normSiret14Digits(w?.siretNorm || w?.siret || '');
      if (n.length === 14 && !m.has(n)) m.set(n, String(w.id));
    }
    return m;
  }, [workspaces]);

  const siretCatalogRows = useMemo(() => {
    const catalog = buildSiretCatalogRows(registreHub.rows, workspaces, isSuperAdminActor);
    if (!isSuperAdminActor || !activeUserId) return catalog;

    const hubBySiret = buildHubEntryBySiretMap(registreHub.rows);
    const state = buildUserLinkedSiretState(workspaces, activeUserId);
    const seen = new Set(catalog.filter((r) => r.siretOk).map((r) => r.siretNorm));
    const extra = [];
    for (const sn of state.linkedSiretNorms) {
      if (seen.has(sn)) continue;
      seen.add(sn);
      let w = null;
      for (const cand of state.byId.values()) {
        if (normSiret14Digits(cand?.siretNorm || cand?.siret) === sn) {
          w = cand;
          break;
        }
      }
      if (w) {
        extra.push(
          registreRowMeta(workspaceToRegistreEntry(w, hubBySiret), catalog.length + extra.length)
        );
      }
    }
    if (!extra.length) return catalog;
    return [...catalog, ...extra].sort((a, b) =>
      String(a.denomination || '').localeCompare(String(b.denomination || ''), 'fr', {
        sensitivity: 'base',
      })
    );
  }, [registreHub.rows, workspaces, isSuperAdminActor, activeUserId]);

  const registrySiretStats = useMemo(
    () => (isSuperAdminActor ? computeRegistrySiretStats(workspaces) : null),
    [isSuperAdminActor, workspaces]
  );

  const assignableRows = useMemo(
    () => siretCatalogRows.filter(rowIsAssignable),
    [siretCatalogRows]
  );

  const linkedCountByUserId = useMemo(() => {
    const m = new Map();
    for (const admin of targetAccounts) {
      const id = String(admin.id);
      const state = buildUserLinkedSiretState(workspaces, id);
      m.set(id, countLinkedInCatalog(assignableRows, state, wsIdBySiretNorm));
    }
    return m;
  }, [targetAccounts, assignableRows, workspaces, wsIdBySiretNorm, rev]);

  const collaboratorsPrepared = useMemo(() => {
    const sorted = [...targetsFiltered];
    sorted.sort((a, b) => {
      const cmpName = adminLabel(a).localeCompare(adminLabel(b), 'fr', { sensitivity: 'base' });
      const ca = linkedCountByUserId.get(String(a.id)) ?? 0;
      const cb = linkedCountByUserId.get(String(b.id)) ?? 0;
      if (collabSort === 'siretDesc') return cb - ca || cmpName;
      if (collabSort === 'siretAsc') return ca - cb || cmpName;
      return cmpName;
    });
    return sorted;
  }, [targetsFiltered, collabSort, linkedCountByUserId]);

  const activeAdmin = useMemo(
    () => targetAccounts.find((a) => String(a.id) === String(activeUserId)) || null,
    [targetAccounts, activeUserId]
  );

  const activeIsSuperAdminTarget = activeAdmin?.role === 'super-admin';

  const activeUserAssignments = useMemo(() => {
    if (!activeUserId) return [];
    const linkedState = buildUserLinkedSiretState(workspaces, activeUserId);
    return siretCatalogRows.map((row) => {
      const isLinked = catalogRowIsLinked(row, linkedState, wsIdBySiretNorm);
      const wid = isLinked
        ? resolveWorkspaceIdForSiretRow(row, workspaces, activeUserId) ||
          wsIdBySiretNorm.get(row.siretNorm) ||
          String(row.e?.__workspaceId || '').trim() ||
          null
        : wsIdBySiretNorm.get(row.siretNorm) ||
          String(row.e?.__workspaceId || '').trim() ||
          null;
      return { ...row, workspaceId: wid, isLinked };
    });
  }, [activeUserId, siretCatalogRows, workspaces, wsIdBySiretNorm, rev]);

  const activeLinkedCount = useMemo(() => {
    if (!activeUserId) return 0;
    return activeUserAssignments.filter((r) => r.isLinked && rowIsAssignable(r)).length;
  }, [activeUserId, activeUserAssignments]);
  const totalEligible = assignableRows.length;
  const catalogRowCount = siretCatalogRows.length;

  const copySourceAdmin = useMemo(
    () => targetAccounts.find((a) => String(a.id) === String(copySourceUserId)) || null,
    [targetAccounts, copySourceUserId]
  );

  const copyTargetAdmin = useMemo(
    () => targetAccounts.find((a) => String(a.id) === String(copyTargetUserId)) || null,
    [targetAccounts, copyTargetUserId]
  );

  const copySourceLinkedCount = copySourceUserId
    ? linkedCountByUserId.get(String(copySourceUserId)) ?? 0
    : 0;
  const copyTargetLinkedCount = copyTargetUserId
    ? linkedCountByUserId.get(String(copyTargetUserId)) ?? 0
    : 0;

  const copyUsersAreSame =
    !!copySourceUserId && !!copyTargetUserId && String(copySourceUserId) === String(copyTargetUserId);

  const copyPreview = useMemo(() => {
    if (!copySourceUserId || !copyTargetUserId || copyUsersAreSame) return null;
    return countPortfolioCopyDelta(String(copySourceUserId), String(copyTargetUserId));
  }, [copySourceUserId, copyTargetUserId, copyUsersAreSame, rev]);

  const copyPortfoliosIdentical = useMemo(() => {
    if (!copySourceUserId || !copyTargetUserId || copyUsersAreSame) return false;
    return portfoliosIdentical(String(copySourceUserId), String(copyTargetUserId));
  }, [copySourceUserId, copyTargetUserId, copyUsersAreSame, rev]);

  const copyActionDisabled =
    busy ||
    copyUsersAreSame ||
    !copySourceUserId ||
    !copyTargetUserId ||
    copySourceLinkedCount === 0 ||
    copyPortfoliosIdentical ||
    (copyPreview?.added ?? 0) === 0;

  const collaboratorsWithSiret = useMemo(
    () =>
      collaboratorsPrepared.filter((admin) => (linkedCountByUserId.get(String(admin.id)) ?? 0) > 0),
    [collaboratorsPrepared, linkedCountByUserId]
  );

  useEffect(() => {
    if (!activeUserId) return;
    const activeStr = String(activeUserId);
    setCopyTargetUserId((prev) => (prev === activeStr ? prev : activeStr));
  }, [activeUserId]);

  useEffect(() => {
    if (!copySourceUserId) return;
    if ((linkedCountByUserId.get(String(copySourceUserId)) ?? 0) > 0) return;
    const targetStr = String(copyTargetUserId || '');
    const preferred = collaboratorsWithSiret.find((a) => String(a.id) !== targetStr);
    setCopySourceUserId(preferred ? String(preferred.id) : null);
  }, [copySourceUserId, copyTargetUserId, collaboratorsWithSiret, linkedCountByUserId]);

  useEffect(() => {
    if (copySourceUserId || collaboratorsWithSiret.length === 0) return;
    const targetStr = String(copyTargetUserId || '');
    const preferred = collaboratorsWithSiret.find((a) => String(a.id) !== targetStr);
    if (preferred) setCopySourceUserId(String(preferred.id));
  }, [copySourceUserId, copyTargetUserId, collaboratorsWithSiret]);

  useEffect(() => {
    if (copyTargetUserId || collaboratorsPrepared.length === 0) return;
    const sourceStr = String(copySourceUserId || '');
    const preferred = collaboratorsPrepared.find((a) => String(a.id) !== sourceStr);
    if (preferred) {
      setCopyTargetUserId(String(preferred.id));
      setActiveUserId(String(preferred.id));
    }
  }, [copyTargetUserId, copySourceUserId, collaboratorsPrepared]);

  const swapCopyUsers = useCallback(() => {
    setCopySourceUserId(copyTargetUserId);
    setCopyTargetUserId(copySourceUserId);
  }, [copySourceUserId, copyTargetUserId]);

  const allSiretsCheckedForActive =
    totalEligible > 0 && activeLinkedCount >= totalEligible;
  const someSiretsCheckedForActive = activeLinkedCount > 0 && !allSiretsCheckedForActive;

  useEffect(() => {
    const el = selectAllSiretsRef.current;
    if (!el) return;
    el.indeterminate = someSiretsCheckedForActive;
  }, [someSiretsCheckedForActive, allSiretsCheckedForActive]);

  /** Hub dossier + registre IndexedDB en une passe (lecture unique du registre). */
  const hydrateHubAndRegistry = useCallback(async () => {
    if (!user?.id || !socCode) {
      setRegistreHub({
        success: false,
        rows: [],
        error: '',
        exerciceActifId: null,
        countsDetail: { etablissements: 0, participations: 0, filiales: 0 },
        siretSocietePrincipal: '',
      });
      setWorkspaces([]);
      return;
    }
    try {
      const rsFallback =
        String(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '').trim() ||
        'Fiche réseau';
      const result = await syncRegistreEspacesHubToPlatformRegistry(user.id, socCode, {
        raisonSocialeFallback: rsFallback,
      });
      setRegistreHub({
        success: result.success,
        rows: result.rows || [],
        error: result.error || '',
        exerciceActifId: result.exerciceActifId || null,
        countsDetail: result.countsDetail || {
          etablissements: 0,
          participations: 0,
          filiales: 0,
        },
        siretSocietePrincipal: result.siretSocietePrincipal || '',
      });
      const rows = await PlatformWorkspacesDB.listAllWorkspacesMeta();
      if (allowed) {
        const portfolio = ensureSuperAdminFullRegistryPortfolio(user, rows);
        if (portfolio.added > 0) {
          setRev((n) => n + 1);
        }
      }
      setWorkspaces(rows);
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'Impossible de synchroniser le registre des espaces.');
      setWorkspaces([]);
    }
  }, [
    user?.id,
    socCode,
    currentSociete?.raisonSociale,
    currentSociete?.raison_sociale,
    allowed,
    user,
  ]);

  useEffect(() => {
    hydrateHubAndRegistry();
  }, [hydrateHubAndRegistry, rev]);

  useEffect(() => {
    const b = () => setRev((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, b);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, b);
  }, []);

  useEffect(() => {
    if (!user || !isDemoOwnerAccount(user)) return;
    const fixed = loadRepairAndPersistDemoMaSociete();
    if (fixed > 0) setRev((n) => n + 1);
  }, [user?.id, user?.username]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.initWorkspaceAssignmentView = () => {
      setRev((n) => n + 1);
      hydrateHubAndRegistry();
    };
    return () => {
      try {
        delete window.initWorkspaceAssignmentView;
      } catch (_) {}
    };
  }, [hydrateHubAndRegistry]);

  useEffect(() => {
    if (targetAccounts.length === 0) {
      setActiveUserId(null);
      return;
    }
    const idSet = new Set(targetAccounts.map((a) => String(a.id)));
    setActiveUserId((prev) => {
      if (prev && idSet.has(String(prev))) return prev;
      const first = collaboratorsPrepared[0] || targetAccounts[0];
      return first ? String(first.id) : null;
    });
  }, [targetAccounts, collaboratorsPrepared]);

  const bump = useCallback(() => setRev((x) => x + 1), []);

  const toggleSiretForActiveUser = useCallback(
    async (row) => {
      if (!allowed || busy || !activeUserId || !rowIsAssignable(row)) return;
      if (activeIsSuperAdminTarget) {
        toast.info('Le portefeuille super-admin inclut automatiquement tout le registre.');
        return;
      }
      const workspaceId = String(row.e?.__workspaceId || '').trim();
      const priorLinkedCount = linkedCountByUserId.get(String(activeUserId)) ?? 0;
      setBusy(true);
      try {
        if (workspaceId) {
          const wasLinked = isWorkspaceLinkedToUser(activeUserId, workspaceId);
          const res = wasLinked
            ? unlinkWorkspaceFromAdmin(user, activeUserId, workspaceId)
            : linkWorkspaceToAdmin(user, activeUserId, workspaceId);
          if (!res.success) {
            toast.error(res.error || 'Modification impossible.');
            return;
          }
          const label = row.siretOk
            ? formatSiretEtabDisplay(row.siretNorm)
            : row.denomination || 'Espace registre';
          toast.success(
            wasLinked
              ? `${label} retiré du portefeuille de ${adminLabel(activeAdmin)}.`
              : `${label} attribué à ${adminLabel(activeAdmin)}.`
          );
          if (!activeIsSuperAdminTarget) {
            void notifyWorkspaceSiretToggled({
              actorUser: user,
              targetId: activeUserId,
              linked: !wasLinked,
              siretLabel: label,
              targetHadNoSiret: !wasLinked && priorLinkedCount === 0,
              ...societeNotifCtx,
            }).catch(() => {});
          }
          bump();
          return;
        }
        if (!row.siretOk) return;
        const raisonSociale =
          row.denomination !== '—'
            ? row.denomination
            : String(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '').trim() ||
              'Établissement';
        const res = await toggleSiretLinkForUser(user, activeUserId, {
          siretNorm: row.siretNorm,
          raisonSociale,
          source: workspacePutSourceForRegistreRow(row.e),
          societeCode: socCode,
        });
        if (!res.success) {
          toast.error(res.error || 'Modification impossible.');
          return;
        }
        toast.success(
          res.linked
            ? `SIRET ${formatSiretEtabDisplay(row.siretNorm)} attribué à ${adminLabel(activeAdmin)}.`
            : `SIRET ${formatSiretEtabDisplay(row.siretNorm)} retiré du portefeuille.`
        );
        if (!activeIsSuperAdminTarget) {
          void notifyWorkspaceSiretToggled({
            actorUser: user,
            targetId: activeUserId,
            linked: res.linked,
            siretLabel: formatSiretEtabDisplay(row.siretNorm),
            targetHadNoSiret: res.linked && priorLinkedCount === 0,
            ...societeNotifCtx,
          }).catch(() => {});
        }
        bump();
      } finally {
        setBusy(false);
      }
    },
    [
      allowed,
      busy,
      activeUserId,
      activeAdmin,
      activeIsSuperAdminTarget,
      user,
      linkedCountByUserId,
      currentSociete,
      socCode,
      societeNotifCtx,
      bump,
    ]
  );

  const setAllSiretsForActiveUser = useCallback(
    async (linked) => {
      if (!allowed || busy || !activeUserId) return;
      if (activeIsSuperAdminTarget && !linked) {
        toast.info('Le portefeuille super-admin ne peut pas être vidé (registre complet).');
        return;
      }
      const priorLinkedCount = linkedCountByUserId.get(String(activeUserId)) ?? 0;
      setBusy(true);
      try {
        const rsFallback =
          String(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '').trim() ||
          'Fiche réseau';
        const bulkRows = isSuperAdminActor
          ? assignableRows.map((r) => r.e)
          : registreHub.rows;
        const res = await setAllDossierSiretLinksForUser(user, activeUserId, {
          registreRows: bulkRows,
          linked,
          societeCode: socCode,
          raisonSocialeFallback: rsFallback,
        });
        if (!res.success) {
          toast.error(res.error || 'Action impossible.');
          return;
        }
        if (res.changed > 0) {
          toast.success(
            linked
              ? `${res.changed} SIRET attribué(s) à ${adminLabel(activeAdmin)}.`
              : `${res.changed} SIRET retiré(s).`
          );
          if (!activeIsSuperAdminTarget) {
            void notifyWorkspaceBulkSiretChange({
              actorUser: user,
              targetId: activeUserId,
              linked,
              count: res.changed,
              targetHadNoSiret: linked && priorLinkedCount === 0,
              ...societeNotifCtx,
            }).catch(() => {});
          }
          bump();
        } else {
          toast.info(linked ? 'Tous les SIRET sont déjà attribués.' : 'Aucun SIRET à retirer.');
        }
      } finally {
        setBusy(false);
      }
    },
    [
      allowed,
      busy,
      activeUserId,
      activeAdmin,
      activeIsSuperAdminTarget,
      user,
      linkedCountByUserId,
      registreHub.rows,
      assignableRows,
      isSuperAdminActor,
      currentSociete,
      socCode,
      societeNotifCtx,
      bump,
    ]
  );

  const executePortfolioCopy = useCallback(async () => {
    if (!allowed || busy || !copySourceUserId || !copyTargetUserId) return;
    if (copyUsersAreSame) {
      toast.error('Choisissez deux collaborateurs différents.');
      return;
    }
    const sourceId = String(copySourceUserId);
    const targetId = String(copyTargetUserId);
    if (!copySourceAdmin || !copyTargetAdmin) return;

    const targetHadNoSiret = copyTargetLinkedCount === 0;
    setBusy(true);
    try {
      const res = copyLinkedWorkspacesBetweenUsers(user, sourceId, targetId);
      if (!res.success) {
        toast.error(res.error || 'Copie impossible.');
        return;
      }
      if (res.added > 0) {
        toast.success(
          `${res.added} SIRET copié(s) : ${adminLabel(copySourceAdmin)} → ${adminLabel(copyTargetAdmin)}.` +
            (res.skipped > 0 ? ` ${res.skipped} déjà présent(s), inchangé(s).` : '')
        );
        void notifyWorkspacePortfolioCopy({
          actorUser: user,
          sourceId,
          targetId,
          sourceName: adminLabel(copySourceAdmin),
          targetName: adminLabel(copyTargetAdmin),
          added: res.added,
          targetHadNoSiret,
          ...societeNotifCtx,
        }).catch(() => {});
        bump();
      } else {
        toast.info(
          `Aucun nouveau SIRET : ${adminLabel(copyTargetAdmin)} possède déjà tous les SIRET de ${adminLabel(copySourceAdmin)}.`
        );
      }
    } finally {
      setBusy(false);
    }
  }, [
    allowed,
    busy,
    copySourceUserId,
    copyTargetUserId,
    copyUsersAreSame,
    copySourceAdmin,
    copyTargetAdmin,
    copyTargetLinkedCount,
    user,
    societeNotifCtx,
    bump,
  ]);

  const requestPortfolioCopy = useCallback(() => {
    if (!allowed || busy || !copySourceUserId || !copyTargetUserId || !copySourceAdmin || !copyTargetAdmin) {
      return;
    }
    if (copyUsersAreSame) {
      toast.error('La source et la cible doivent être deux collaborateurs différents.');
      return;
    }
    if (copySourceLinkedCount === 0) {
      toast.info(`${adminLabel(copySourceAdmin)} n'a aucun SIRET lié à copier.`);
      return;
    }
    if (copyPortfoliosIdentical) {
      toast.info(
        `${adminLabel(copySourceAdmin)} et ${adminLabel(copyTargetAdmin)} ont le même portefeuille SIRET — aucune copie nécessaire.`
      );
      return;
    }
    if ((copyPreview?.added ?? 0) === 0) {
      toast.info(
        `${adminLabel(copyTargetAdmin)} possède déjà tous les SIRET de ${adminLabel(copySourceAdmin)}.`
      );
      return;
    }
    setPortfolioCopyConfirmOpen(true);
  }, [
    allowed,
    busy,
    copySourceUserId,
    copyTargetUserId,
    copySourceAdmin,
    copyTargetAdmin,
    copyUsersAreSame,
    copySourceLinkedCount,
    copyPortfoliosIdentical,
    copyPreview,
  ]);

  const confirmPortfolioCopy = useCallback(() => {
    setPortfolioCopyConfirmOpen(false);
    void executePortfolioCopy();
  }, [executePortfolioCopy]);

  if (!allowed) {
    return (
      <div className="native-view-modern" style={NV.page}>
        <div style={NV.header}>
          <div style={NV.headerLeft}>
            <div style={S.headerIcon}>🗂️</div>
            <div>
              <h2 style={NV.headerTitle}>Espaces société</h2>
              <p style={NV.headerSub}>Réservé aux administrateurs ou au droit « workspaceAssignment ».</p>
            </div>
          </div>
        </div>
        <div style={{ ...S.card, maxWidth: 560 }}>
          <p style={{ margin: 0, color: '#475569', lineHeight: 1.6 }}>
            Vous n'avez pas accès à cette vue. Connectez-vous avec un compte <strong>admin</strong> ou{' '}
            <strong>super-admin</strong>, ou demandez la permission <code>workspaceAssignment</code>.
          </p>
          <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link to="/dashboard/maSocieteModules" className="btn btn-outline btn-sm">
              ← Modules
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate(getDashboardModuleHref('gestionComptes'))}
            >
              Gestion des comptes
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={NV.page}>
      <div style={NV.header}>
        <div style={NV.headerLeft}>
          <div style={S.headerIcon}>🗂️</div>
          <div>
            <h2 style={NV.headerTitle}>Espaces société</h2>
            <p style={NV.headerSub}>
              Choisissez un <strong>collaborateur</strong>, puis cochez les <strong>SIRET qu'il gère</strong> (1,
              plusieurs ou tous). Les cases restent cochées tant que le SIRET est attribué ; décochez pour retirer
              l'accès.
            </p>
          </div>
        </div>
        <div style={NV.actions}>
          <button type="button" style={NV.btnOutline} onClick={bump} disabled={busy}>
            🔄 Actualiser
          </button>
        </div>
      </div>

      {socCode ? (
        <DossierContextBanner
          currentSociete={currentSociete}
          socCode={socCode}
          registreHub={registreHub}
        />
      ) : null}

      <div style={S.statStrip} aria-label="Synthèse espaces société">
        <StatPill label="Collaborateurs" value={targetAccounts.length} hint="Périmètre Ma Société" />
        <StatPill
          label={isSuperAdminActor ? 'Lignes catalogue' : 'SIRET du dossier'}
          value={isSuperAdminActor ? catalogRowCount : totalEligible}
          hint={
            isSuperAdminActor
              ? `${totalEligible} attribuable(s) · aligné sur le registre`
              : 'Établ., participations, filiales'
          }
        />
        <StatPill
          label="Espaces registre"
          value={workspaces.length}
          hint={
            registrySiretStats
              ? [
                  registrySiretStats.uniqueValid > 0
                    ? `${registrySiretStats.uniqueValid} SIRET unique(s)`
                    : null,
                  registrySiretStats.invalid > 0 ? `${registrySiretStats.invalid} sans SIRET valide` : null,
                  registrySiretStats.duplicateValid > 0
                    ? `${registrySiretStats.duplicateValid} doublon(s) SIRET`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'IndexedDB applicatif'
              : 'IndexedDB applicatif'
          }
        />
        <StatPill
          label="SIRET gérés"
          value={activeAdmin ? `${activeLinkedCount} / ${totalEligible}` : '—'}
          hint={activeAdmin ? adminLabel(activeAdmin) : 'Sélectionnez un collaborateur'}
        />
      </div>

      {!socCode ? (
        <div style={{ ...S.card, color: '#64748b', fontSize: 14 }}>
          Sélectionnez une société dans le tableau de bord pour gérer les SIRET des collaborateurs.
        </div>
      ) : (
        <>
          <div style={S.split}>
            <div style={S.card}>
              <h3 style={{ ...NV.sectionTitle, marginTop: 0 }}>Collaborateurs</h3>
              <p style={{ ...NV.hint, marginTop: -6 }}>
                Cliquez sur un collaborateur pour afficher et modifier ses SIRET (cases à cocher à droite).
              </p>
              {targetAccounts.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>Aucun utilisateur dans votre périmètre.</p>
              ) : (
                <>
                  <div style={{ marginBottom: 12 }}>
                    <label
                      htmlFor="ws-target-admin-filter"
                      style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 }}
                    >
                      Rechercher
                    </label>
                    <input
                      id="ws-target-admin-filter"
                      type="search"
                      value={targetAdminFilter}
                      onChange={(e) => setTargetAdminFilter(e.target.value)}
                      placeholder="Nom, identifiant, e-mailâ€¦"
                      autoComplete="off"
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid #cbd5e1',
                        fontSize: 14,
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <label
                      htmlFor="ws-collab-sort"
                      style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 }}
                    >
                      Trier par
                    </label>
                    <select
                      id="ws-collab-sort"
                      value={collabSort}
                      onChange={(e) => setCollabSort(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 13,
                        background: '#fff',
                      }}
                    >
                      <option value="name">Nom (A → Z)</option>
                      <option value="siretDesc">SIRET gérés (↓)</option>
                      <option value="siretAsc">SIRET gérés (↑)</option>
                    </select>
                  </div>
                  <ZeroSiretLegend />
                  <div style={S.userPickerList} role="listbox" aria-label="Liste des collaborateurs">
                    {collaboratorsPrepared.length === 0 ? (
                      <p style={{ margin: 8, fontSize: 13, color: '#94a3b8', fontStyle: 'italic' }}>Aucun résultat.</p>
                    ) : (
                      collaboratorsPrepared.map((admin) => {
                        const idStr = String(admin.id);
                        const isActive = String(activeUserId) === idStr;
                        const linked = linkedCountByUserId.get(idStr) ?? 0;
                        const badgeStyle =
                          linked > 0 ? S.siretCountBadge : { ...S.siretCountBadge, ...S.siretCountBadgeMuted };
                        return (
                          <button
                            key={idStr}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            style={{ ...S.userPickerRow, ...(isActive ? S.userPickerRowActive : {}) }}
                            onClick={() => setActiveUserId(idStr)}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{adminLabel(admin)}</div>
                              {admin.username ? (
                                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{admin.username}</div>
                              ) : null}
                              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                                {collaboratorRoleShort(admin.role)}
                                {adminSharesSocCode(admin, socCode) ? ' · Dossier courant' : ''}
                              </div>
                            </div>
                            <span style={S.userPickerBadges}>
                              {linked === 0 ? <ZeroSiretMark /> : null}
                              <span style={badgeStyle} title={`${linked} SIRET géré(s) sur ${totalEligible}`}>
                                {linked}/{totalEligible}
                              </span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>

            <div style={S.card}>
              <div style={S.viewTabBar} role="tablist" aria-label="Sections espaces société">
                {wsRightTabs.map((t) => {
                  const active = wsMainTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      id={`ws-tab-${t.id}`}
                      aria-controls={`ws-panel-${t.id}`}
                      aria-selected={active}
                      style={{
                        padding: '10px 16px',
                        borderRadius: 12,
                        border: active
                          ? '2px solid rgba(13, 148, 136, 0.55)'
                          : '1px solid rgba(15, 23, 42, 0.12)',
                        background: active ? 'rgba(13, 148, 136, 0.09)' : '#fff',
                        color: active ? '#065f46' : '#64748b',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                      onClick={() => setWsMainTab(t.id)}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {wsMainTab === 'assign' ? (
              <div role="tabpanel" id="ws-panel-assign" aria-labelledby="ws-tab-assign">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: 12,
                  alignItems: 'flex-start',
                  marginBottom: 12,
                }}
              >
                <div>
                  <h3 style={{ ...NV.sectionTitle, marginTop: 0, marginBottom: 4 }}>
                    SIRET gérés
                    {activeAdmin ? ` — ${adminLabel(activeAdmin)}` : ''}
                  </h3>
                  {activeAdmin ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                      <strong>{activeLinkedCount}</strong> sur <strong>{totalEligible}</strong> SIRET coché
                      {activeLinkedCount > 1 ? 's' : ''}. Cochez ou décochez pour attribuer ou retirer un espace.
                      {isSuperAdminActor ? (
                        <>
                          {' '}
                          <span style={{ color: '#4338ca', fontWeight: 600 }}>
                            (Super-admin : portefeuille aligné sur les {workspaces.length} espace(s) du
                            registre)
                          </span>
                        </>
                      ) : null}
                      {activeAdmin?.role === 'super-admin' ? (
                        <>
                          {' '}
                          <span style={{ color: '#0f766e', fontWeight: 600 }}>
                            Tous les espaces registre sont attribués automatiquement à ce compte.
                          </span>
                        </>
                      ) : null}
                    </p>
                  ) : (
                    <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>Sélectionnez un collaborateur à gauche.</p>
                  )}
                </div>
                {activeAdmin && totalEligible > 0 && !activeIsSuperAdminTarget ? (
                  <div style={S.toolbar}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => setAllSiretsForActiveUser(true)}
                    >
                      Tout cocher
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busy || activeLinkedCount === 0}
                      onClick={() => setAllSiretsForActiveUser(false)}
                    >
                      Tout décocher
                    </button>
                  </div>
                ) : null}
              </div>

              {!activeAdmin ? (
                <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', fontStyle: 'italic' }}>
                  Les cases à cocher apparaîtront ici une fois un collaborateur sélectionné.
                </p>
              ) : registreHub.error && !registreHub.success ? (
                <p style={{ margin: 0, color: '#b45309', fontSize: 13 }}>{registreHub.error}</p>
              ) : activeUserAssignments.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', fontStyle: 'italic' }}>
                  {isSuperAdminActor
                    ? 'Aucun espace dans le registre applicatif.'
                    : 'Aucune ligne SIRET dans le dossier (établissements, participations, filiales).'}
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={S.table} aria-label="SIRET attribués au collaborateur">
                    <thead>
                      <tr>
                        <th style={S.thCb}>
                          <input
                            ref={selectAllSiretsRef}
                            type="checkbox"
                            checked={allSiretsCheckedForActive}
                            disabled={busy || totalEligible === 0 || activeIsSuperAdminTarget}
                            onChange={() =>
                              allSiretsCheckedForActive
                                ? setAllSiretsForActiveUser(false)
                                : setAllSiretsForActiveUser(true)
                            }
                            aria-label="Tout cocher ou tout décocher pour ce collaborateur"
                          />
                        </th>
                        <th style={S.thNum}>N°</th>
                        <th style={S.thOrigin} title="E établissements · P participations · F filiales">
                          Orig.
                        </th>
                        <th style={S.th}>Raison sociale</th>
                        <th style={S.th}>SIRET</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeUserAssignments.map((row, rowIndex) => (
                        <tr
                          key={row.key}
                          style={row.isLinked ? { background: 'rgba(240,253,250,0.55)' } : undefined}
                        >
                          <td style={S.tdCb}>
                            <input
                              type="checkbox"
                              checked={row.isLinked}
                              disabled={busy || !rowIsAssignable(row) || activeIsSuperAdminTarget}
                              onChange={() => toggleSiretForActiveUser(row)}
                              aria-label={
                                row.isLinked ? `Retirer ${row.denomination}` : `Attribuer ${row.denomination}`
                              }
                            />
                          </td>
                          <td style={S.tdNum} aria-label={`Ligne ${rowIndex + 1}`}>
                            {rowIndex + 1}
                          </td>
                          <td style={S.tdOrigin}>
                            <span
                              style={{ ...S.originBadge, ...row.typeStyle }}
                              title={row.originTitle}
                              aria-label={row.originTitle}
                            >
                              {row.originLetter}
                            </span>
                          </td>
                          <td style={S.td}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{row.denomination}</div>
                            {row.siege ? (
                              <span style={{ fontSize: 11, fontWeight: 700, color: '#0d9488', marginLeft: 6 }}>
                                SIÈGE
                              </span>
                            ) : null}
                          </td>
                          <td style={S.td}>
                            {row.siretOk ? (
                              <span style={S.badgeSiret}>{formatSiretEtabDisplay(row.siretNorm)}</span>
                            ) : (
                              <span style={{ fontSize: 12, color: '#94a3b8' }} title="14 chiffres requis">
                                SIRET incomplet
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>
              ) : null}

              {wsMainTab === 'duplicate' && targetAccounts.length > 1 ? (
              <div role="tabpanel" id="ws-panel-duplicate" aria-labelledby="ws-tab-duplicate">
                <div style={S.duplicatePanel} role="region" aria-label="Dupliquer le portefeuille SIRET">
                  <p style={{ ...S.duplicateDesc, marginTop: 0, marginBottom: 12 }}>
                    Cliquez sur un collaborateur dans chaque colonne : <strong>source</strong> (portefeuille copié)
                    puis <strong>cible</strong> (qui reçoit les SIRET). Le portefeuille source reste inchangé.
                  </p>

                  <div style={S.duplicatePickers}>
                    <CopyUserPickerColumn
                      label="De (source)"
                      hint="Collaborateurs avec au moins un SIRET"
                      listId="ws-copy-source-list"
                      selectedId={copySourceUserId}
                      blockedId={copyTargetUserId}
                      portfolioPeerId={copyTargetUserId}
                      onSelect={setCopySourceUserId}
                      disabled={busy}
                      admins={collaboratorsWithSiret}
                      linkedCountByUserId={linkedCountByUserId}
                      totalEligible={totalEligible}
                      socCode={socCode}
                      variant="source"
                    />
                    <button
                      type="button"
                      style={S.duplicateSwapBtn}
                      disabled={busy || !copySourceUserId || !copyTargetUserId}
                      title="Inverser source et cible"
                      aria-label="Inverser source et cible"
                      onClick={swapCopyUsers}
                    >
                      ⇄
                    </button>
                    <CopyUserPickerColumn
                      label="Vers (cible)"
                      hint="Tous les collaborateurs · y compris sans SIRET"
                      listId="ws-copy-target-list"
                      selectedId={copyTargetUserId}
                      blockedId={copySourceUserId}
                      portfolioPeerId={copySourceUserId}
                      onSelect={(id) => {
                        setCopyTargetUserId(id);
                        setActiveUserId(id);
                      }}
                      disabled={busy}
                      admins={collaboratorsPrepared}
                      linkedCountByUserId={linkedCountByUserId}
                      totalEligible={totalEligible}
                      socCode={socCode}
                      variant="target"
                    />
                  </div>

                  <div
                    style={{
                      ...S.duplicateActionCard,
                      marginTop: 12,
                      ...(copyActionDisabled && !busy
                        ? S.duplicateActionCardDisabled
                        : {}),
                    }}
                  >
                    <span style={S.duplicateActionLabel}>Copier le portefeuille</span>
                    <span style={S.duplicateActionFlow}>
                      {copySourceAdmin ? adminLabel(copySourceAdmin) : '…'} →{' '}
                      {copyTargetAdmin ? adminLabel(copyTargetAdmin) : '…'}
                    </span>
                    <span style={S.duplicateActionHint}>
                      {copyUsersAreSame
                        ? 'La source et la cible doivent être deux collaborateurs différents.'
                        : !copySourceUserId || !copyTargetUserId
                          ? 'Sélectionnez les deux collaborateurs.'
                          : copySourceLinkedCount === 0
                            ? `${adminLabel(copySourceAdmin)} n'a aucun SIRET lié à copier.`
                            : copyPortfoliosIdentical
                              ? `Portefeuilles identiques (${copySourceLinkedCount} SIRET) — duplication désactivée.`
                              : copyPreview
                                ? copyPreview.added > 0
                                  ? `${copyPreview.added} nouveau(x) SIRET seront ajoutés chez ${adminLabel(copyTargetAdmin)}${
                                      copyPreview.skipped > 0
                                        ? ` (${copyPreview.skipped} déjà présent(s)).`
                                        : '.'
                                    }`
                                  : `${adminLabel(copyTargetAdmin)} possède déjà tous les SIRET de ${adminLabel(copySourceAdmin)}.`
                                : '—'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={S.duplicateActionBtn}
                      disabled={copyActionDisabled}
                      onClick={requestPortfolioCopy}
                    >
                      Copier vers la cible
                      {copyPreview && copyPreview.added > 0 ? ` (+${copyPreview.added})` : ''}
                    </button>
                  </div>

                  {collaboratorsWithSiret.length === 0 ? (
                    <p style={S.duplicateFootnote}>
                      Aucun collaborateur n&apos;a encore de SIRET lié dans ce dossier — cochez des lignes dans le
                      tableau pour constituer un portefeuille source.
                    </p>
                  ) : null}
                </div>
              </div>
              ) : null}
            </div>
          </div>
        </>
      )}

      <HubModal
        open={portfolioCopyConfirmOpen}
        onEscape={() => !busy && setPortfolioCopyConfirmOpen(false)}
        icon="📋"
        title="Confirmer la copie du portefeuille"
        bodyAlign="left"
        panelMaxWidth={480}
        footerLayout="row"
        body={
          copySourceAdmin && copyTargetAdmin ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14, color: '#475569', lineHeight: 1.55 }}>
              <p style={{ margin: 0 }}>
                Copier les SIRET liés de{' '}
                <strong style={{ color: '#0f172a' }}>{adminLabel(copySourceAdmin)}</strong> vers{' '}
                <strong style={{ color: '#0f172a' }}>{adminLabel(copyTargetAdmin)}</strong> ?
              </p>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(238,242,255,0.9)',
                  border: '1px solid rgba(99,102,241,0.22)',
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 800, color: '#4338ca', marginBottom: 6 }}>
                  {copyPreview?.added ?? 0} nouveau(x) SIRET seront ajoutés
                </div>
                {copyPreview && copyPreview.skipped > 0 ? (
                  <div style={{ color: '#64748b' }}>
                    {copyPreview.skipped} déjà présent(s) chez {adminLabel(copyTargetAdmin)} — inchangé(s).
                  </div>
                ) : null}
                <div style={{ marginTop: 8, color: '#64748b' }}>
                  Source : {copySourceLinkedCount}/{totalEligible} · Cible actuelle : {copyTargetLinkedCount}/
                  {totalEligible}
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                Le portefeuille de <strong>{adminLabel(copySourceAdmin)}</strong> reste inchangé.
              </p>
            </div>
          ) : (
            <p style={{ margin: 0 }}>Collaborateurs invalides.</p>
          )
        }
        footer={
          <>
            <HubModalBtn
              variant="ghost"
              disabled={busy}
              onClick={() => setPortfolioCopyConfirmOpen(false)}
              block={false}
            >
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="primary" disabled={busy} onClick={() => confirmPortfolioCopy()} block={false}>
              Confirmer la copie
            </HubModalBtn>
          </>
        }
      />
    </div>
  );
}
