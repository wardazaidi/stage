/**
 * Historique des connexions / déconnexions — aligné sur initConnexionsHistoriqueView (dashboard.js).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { clearHistoriqueConnexionsForActor, getAdminAccounts } from '../lib/storageKeys';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

export default function ConnexionsHistoriqueView() {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [filtreSociete, setFiltreSociete] = useState('');
  const [filtreType, setFiltreType] = useState('');
  const [filtreSearch, setFiltreSearch] = useState('');

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const actorRecord = useMemo(() => {
    if (!user?.id) return null;
    try {
      const { administrateurs, comptesEtablissement } = getAdminAccounts();
      if (user.type === 'compteEtablissement') {
        return comptesEtablissement.find((c) => c && c.id === user.id) || null;
      }
      return administrateurs.find((a) => a && a.id === user.id) || null;
    } catch {
      return null;
    }
  }, [user?.id, user?.type, tick]);

  const societesOptions = useMemo(() => {
    const fromActor = actorRecord?.societes;
    if (Array.isArray(fromActor) && fromActor.length) return fromActor;
    const hist = Array.isArray(actorRecord?.historiqueConnexions) ? actorRecord.historiqueConnexions : [];
    const out = [];
    const seen = new Set();
    for (const e of hist) {
      const code = String(e.societeCode || '').trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      out.push({
        codeInterne: code,
        raisonSociale: e.raisonSociale || code,
      });
    }
    return out;
  }, [actorRecord, tick]);

  useEffect(() => {
    const onSaved = () => refresh();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    window.addEventListener('storage', onSaved);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      window.removeEventListener('storage', onSaved);
    };
  }, [refresh]);

  const rawHist = useMemo(() => {
    const persisted = actorRecord ? actorRecord.historiqueConnexions : [];
    const hist = Array.isArray(persisted) ? persisted : [];
    return [...hist].reverse();
  }, [actorRecord, tick]);

  const filtered = useMemo(() => {
    let h = rawHist;
    if (filtreSociete) h = h.filter((e) => e.societeCode === filtreSociete);
    if (filtreType) h = h.filter((e) => e.type === filtreType);
    if (filtreSearch.trim()) {
      const s = filtreSearch.trim().toLowerCase();
      h = h.filter(
        (e) =>
          String(e.raisonSociale || '')
            .toLowerCase()
            .includes(s)
          || String(e.username || '')
            .toLowerCase()
            .includes(s)
          || String(e.nom || '')
            .toLowerCase()
            .includes(s)
      );
    }
    return h;
  }, [rawHist, filtreSociete, filtreType, filtreSearch]);

  const onClear = () => {
    if (user?.id) clearHistoriqueConnexionsForActor(user.id, user.type);
    refresh();
  };

  const headerIcon = headerIconGradient('#0ea5e9', '#6366f1');

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            🔌
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <h1 style={NV.headerTitle}>Historique des connexions</h1>
            <p style={NV.headerSub}>
              Journal des connexions au compte et au HUB par société — données enregistrées localement pour votre
              utilisateur uniquement.
            </p>
            <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              {rawHist.length} entrée(s) enregistrée(s)
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" style={{ color: '#dc2626', borderColor: '#fecaca' }} onClick={onClear}>
            🗑️ Effacer l&apos;historique
          </button>
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <select
            className="form-input"
            style={{ minWidth: 200 }}
            value={filtreSociete}
            onChange={(e) => setFiltreSociete(e.target.value)}
          >
            <option value="">Toutes les sociétés</option>
            {societesOptions.map((s) => {
              const code = String(s.codeInterne || s.code_interne || '').trim();
              const nom =
                formatDenominationSociale(s.raisonSociale || s.raison_sociale || '') || code || '—';
              return (
                <option key={code || nom} value={code}>
                  {nom}
                </option>
              );
            })}
          </select>
          <select
            className="form-input"
            style={{ minWidth: 180 }}
            value={filtreType}
            onChange={(e) => setFiltreType(e.target.value)}
          >
            <option value="">Tous les types</option>
            <option value="connexion">🔓 Connexions</option>
            <option value="déconnexion">🔒 Déconnexions</option>
          </select>
          <input
            type="search"
            className="form-input"
            placeholder="Rechercher (société, utilisateur)…"
            style={{ flex: '1 1 200px', minWidth: 200 }}
            value={filtreSearch}
            onChange={(e) => setFiltreSearch(e.target.value)}
          />
        </div>

        <div style={{ border: '1px solid var(--border-color)', borderRadius: 12, overflow: 'auto' }}>
          {!filtered.length ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-secondary)', fontSize: 15 }}>
              Aucun historique de connexion enregistré.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-light,#f8fafc)', borderBottom: '2px solid var(--border-color)' }}>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 12, color: 'var(--text-secondary)' }}>
                    Date &amp; heure
                  </th>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 12, color: 'var(--text-secondary)' }}>Type</th>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 12, color: 'var(--text-secondary)' }}>Société</th>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 12, color: 'var(--text-secondary)' }}>
                    Utilisateur
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e, idx) => {
                  const isConn = e.type === 'connexion';
                  return (
                    <tr
                      key={`${e.date}-${e.societeCode}-${idx}`}
                      style={{ borderBottom: '1px solid var(--border-color)' }}
                    >
                      <td style={{ padding: '10px 14px', fontSize: 13, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {fmtDate(e.date)}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        {isConn ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 10px',
                              borderRadius: 20,
                              background: '#dcfce7',
                              color: '#166534',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            🔓 Connexion
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 10px',
                              borderRadius: 20,
                              background: '#fee2e2',
                              color: '#991b1b',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            🔒 Déconnexion
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', fontSize: 13, fontWeight: 600 }}>{formatDenominationSociale(e.raisonSociale || '') || '—'}</td>
                      <td style={{ padding: '10px 14px', fontSize: 13 }}>
                        <div style={{ fontWeight: 600 }}>{e.nom || '—'}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{e.username || ''}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
