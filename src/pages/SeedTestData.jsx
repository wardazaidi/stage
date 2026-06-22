import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEFAULT_VIEW, normalizeDashboardViewId } from '../config/viewRegistry';
import { DEMO_ALPHA_SIRET } from '../lib/demoSeedConstants';
import {
  integrateAllTestData,
  integrateTestDataBySiret,
  enrichFraisKilometriquesForSiret,
} from '../lib/testDataIntegration';
import { purgeDemoSocietesClutter } from '../lib/purgeDemoSocietes';

const SEED_SCRIPT_CHAIN = [
  '/js/core/logger.js',
  '/js/auth/security-utils.js',
  '/js/core/storage-keys.js',
  '/js/core/storage-manager.js',
  '/js/utils/migration-manager.js',
  '/js/core/dataManager.js',
  '/js/utils/test-data-seeder.js',
];

function loadScriptSequential(src) {
  return new Promise((resolve, reject) => {
    const key = src.replace(/[^a-zA-Z0-9]/g, '_');
    const existing = document.querySelector(`script[data-finaxis-seed-chain="${key}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.dataset.finaxisSeedChain = key;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Échec chargement : ${src}`));
    document.head.appendChild(s);
  });
}

export default function SeedTestData() {
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [logText, setLogText] = useState('Chargement des scripts…');
  const [status, setStatus] = useState({ text: 'En attente', warn: true });
  const [merge, setMerge] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        await SEED_SCRIPT_CHAIN.reduce(
          (p, src) => p.then(() => loadScriptSequential(src)),
          Promise.resolve()
        );
        if (cancelled) return;
        setEngineReady(true);
        const ready = window.dataManagerReady || Promise.resolve();
        await ready;
        if (cancelled) return;
        setLogText(
          'Scripts chargés.\n\nCliquez sur un scénario.\n\nNote: ces données sont écrites dans le stockage courant (localStorage / mode fichier / API si configurée).'
        );
        setStatus({ text: 'Prêt', warn: false });
      } catch (e) {
        if (!cancelled) {
          setEngineError(e?.message || String(e));
          setStatus({ text: 'Problème scripts', warn: true });
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, []);

  const runScenario = useCallback(
    async (name) => {
      if (!window.TestDataSeeder) {
        setLogText('❌ TestDataSeeder non disponible.');
        return;
      }
      setBusy(true);
      setStatus({ text: 'Exécution…', warn: true });
      setLogText('⏳ Seed en cours…');
      try {
        const result =
          name === 'integrate-all'
            ? await integrateAllTestData({ siret: DEMO_ALPHA_SIRET })
            : name === 'integrate-all-demo'
              ? await integrateAllTestData({ siret: DEMO_ALPHA_SIRET, fullDemo: true })
              : name === 'enrich-siret'
                ? await integrateTestDataBySiret({ siret: DEMO_ALPHA_SIRET })
                : name === 'frais-km'
                  ? await enrichFraisKilometriquesForSiret({ siret: DEMO_ALPHA_SIRET })
                  : name === 'purge-demo-societes'
                    ? await purgeDemoSocietesClutter()
                    : await window.TestDataSeeder.run(name, {
                        merge: name === 'demo' ? false : merge,
                      });
        const creds =
          typeof window.TestDataSeeder?.getCredentialsFromSeedResult === 'function'
            ? window.TestDataSeeder.getCredentialsFromSeedResult(result?.demo ?? result)
            : '';
        const rep = result?.report || null;
        let repTxt = '';
        if (rep) {
          repTxt =
            `\n\nRapport (${rep.mode || '—'})\n` +
            `- Créés: admins=${rep.created?.admins ?? 0}` +
            `, sociétés=${rep.created?.societes ?? 0}` +
            `, exercices=${rep.created?.exercices ?? 0}` +
            `, comptes établissement=${rep.created?.comptesEtablissement ?? 0}\n` +
            `- Réutilisés: admins=${rep.reused?.admins ?? 0}` +
            `, sociétés=${rep.reused?.societes ?? 0}` +
            `, exercices=${rep.reused?.exercices ?? 0}\n` +
            `- Ajouts dans listes: établissements=${rep.merged?.etablissements ?? 0}` +
            `, participations=${rep.merged?.participations ?? 0}` +
            `, véhicules=${rep.merged?.vehicules ?? 0}` +
            `, trajets=${rep.merged?.trajets ?? 0}` +
            `, documents=${rep.merged?.documents ?? 0}` +
            `, clients=${rep.merged?.clients ?? 0}\n` +
            `- Doublons détectés: ${rep.duplicates?.length ?? 0}\n` +
            (Array.isArray(rep.errors) && rep.errors.length
              ? `- Erreurs:\n${rep.errors.map((e) => `  · ${e}`).join('\n')}\n`
              : '');
        }
        const repTxt2 =
          result?.replacementSummary != null
            ? `\n\nRéécritures / remplacements: ${JSON.stringify(result.replacementSummary, null, 2)}\n`
            : '';
        const adminStock =
          typeof result?.administrateursStockes === 'number'
            ? `\n\nAdministrateurs enregistrés (stockage actif) : ${result.administrateursStockes}`
            : '';
        const siretLine =
          result?.siret != null
            ? `\n\nSIRET enrichi : ${result.siret}${result.raisonSociale ? ` — ${result.raisonSociale}` : ''}\n`
            : '';
        const purgeLine =
          Array.isArray(result?.purgedSirets) && result.purgedSirets.length
            ? `\n\nSociétés supprimées (SIRET) : ${result.purgedSirets.join(', ')}\n` +
              `Conservé : ${result.keepSiret || '—'}\n` +
              `Espaces registre retirés : ${result.removedWorkspaces ?? 0}\n`
            : '';
        const ikLine =
          result?.fraisKm?.moisValides?.length != null
            ? `\nFrais km — mois validés : ${(result.fraisKm.moisValides || []).join(', ') || '—'}\n`
            : '';
        setLogText(
          `✅ Terminé: ${result?.scenario ?? name}${siretLine}${purgeLine}${ikLine}\nComptes (rôle | email | mot de passe)\n${creds || '—'}${adminStock}${repTxt}${repTxt2}\nRechargez le tableau de bord (F5) si la liste ne se met pas à jour.`
        );
        setStatus({ text: 'OK', warn: false });
      } catch (e) {
        console.error(e);
        setLogText(`❌ Erreur seed: ${e?.message || String(e)}`);
        setStatus({ text: 'Erreur', warn: true });
      }
      setBusy(false);
    },
    [merge]
  );

  useEffect(() => {
    if (!engineReady || busy) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('auto') === 'integrate-test-data' || params.get('auto') === 'integrate-all') {
        runScenario('integrate-all');
      } else if (params.get('auto') === 'enrich-siret') {
        runScenario('enrich-siret');
      } else if (params.get('auto') === 'purge-demo-societes') {
        runScenario('purge-demo-societes');
      } else if (params.get('auto') === 'frais-km') {
        runScenario('frais-km');
      }
    } catch (_) {}
  }, [engineReady, busy, runScenario]);

  const dashPath = `/dashboard/${normalizeDashboardViewId(DEFAULT_VIEW)}`;

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        minHeight: '100dvh',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .seed-page-wrap {
          box-sizing: border-box;
          flex: 1;
          width: 100%;
          max-width: none;
          margin: 0;
          padding: clamp(16px, 3vw, 32px);
          font-family: Inter, system-ui, sans-serif;
        }
        .seed-card {
          background: linear-gradient(180deg,#ffffff,#f8fafc); border-radius: 20px;
          box-shadow: 0 4px 24px rgba(15,23,42,.08), 0 24px 48px -28px rgba(13,148,136,.12);
          border: 1px solid rgba(15,23,42,.08); overflow: hidden;
        }
        .seed-card header { padding: 24px 26px 14px; border-bottom: 1px solid rgba(15,23,42,.07); }
        .seed-title { margin: 0; font-size: 1.5rem; font-weight: 800; color: #0a1020; letter-spacing: -.02em; }
        .seed-subtitle { margin: 10px 0 0; font-size: 14px; line-height: 1.55; color: rgba(15,23,42,.72); }
        .seed-body { padding: 20px 24px 26px; }
        .seed-row { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; margin-bottom: 14px; }
        .seed-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .seed-btn {
          display: inline-flex; align-items: center; justify-content: center;
          padding: 10px 16px; border-radius: 10px; font-weight: 600; font-size: 13px;
          border: 1px solid transparent; cursor: pointer; text-decoration: none; color: inherit;
        }
        .seed-btn:disabled { opacity: .5; cursor: not-allowed; }
        .seed-btn-primary { background: linear-gradient(135deg,#14b8a6,#0d9488); color: #fff; box-shadow: 0 8px 22px rgba(13,148,136,.28); }
        .seed-btn-outline { background: #fff; border-color: rgba(15,23,42,.15); color: #0f172a; }
        .seed-btn-secondary { background: #f1f5f9; border-color: rgba(15,23,42,.12); color: #334155; }
        .seed-badge {
          display: inline-flex; align-items: center; gap: 8px;
          background: rgba(16,185,129,.12); color: #065f46;
          border: 1px solid rgba(16,185,129,.22); padding: 8px 10px; border-radius: 999px;
          font-size: 12px; font-weight: 700;
        }
        .seed-badge.warn {
          background: rgba(245,158,11,.12); color: #7c2d12; border-color: rgba(245,158,11,.25);
        }
        .seed-hint { font-size: 13px; color: rgba(15,23,42,.65); line-height: 1.45; }
        .seed-output {
          margin-top: 16px; padding: 14px 16px; border-radius: 12px;
          background: #0f172a; color: #e2e8f0; font-size: 12px; line-height: 1.5;
          white-space: pre-wrap; min-height: 120px; font-family: ui-monospace, monospace;
        }
      `}</style>
      <div className="seed-page-wrap">
        <div className="seed-card">
          <header>
            <h1 className="seed-title">Données de test (Seed)</h1>
            <p className="seed-subtitle">
              Cette page React charge le même moteur que l&apos;ancienne page HTML : jeux de données de démo pour
              tester les vues (comptes, sociétés, exercices, etc.).
            </p>
          </header>
          <div className="seed-body">
            {engineError && (
              <p className="seed-hint" style={{ color: '#b45309', marginBottom: 12 }}>
                {engineError}
              </p>
            )}
            <div className="seed-row">
              <div className="seed-actions">
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('integrate-all')}
                  title={`Enrichit toutes les vues + frais km pour SIRET ${DEMO_ALPHA_SIRET} (sans effacer le reste)`}
                >
                  Intégrer données test
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('minimal')}
                >
                  Jeu minimal
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('complet')}
                >
                  Jeu complet
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('demo')}
                  title="Compte demo@demo.com / Demo2026! avec données exhaustives dans toutes les vues"
                >
                  🎯 Compte démo (exhaustif)
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('enrich-siret')}
                  title={`Enrichit la société SIRET ${DEMO_ALPHA_SIRET} (toutes les vues, sans effacer le reste)`}
                >
                  Enrichir SIRET {DEMO_ALPHA_SIRET.slice(-4)}
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-secondary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('purge-demo-societes')}
                  title="Supprime SOCIÉTÉ DÉMO / FZN CONSEILS (999111000* et 999222000* sauf 99911100000078)"
                >
                  Supprimer sociétés démo listées
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-primary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('frais-km')}
                  title={`Trajets IK, mois validés/verrouillés et documents — SIRET ${DEMO_ALPHA_SIRET}`}
                >
                  Frais kilométriques (démo)
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-outline"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('cas-limites')}
                >
                  Cas limites
                </button>
                <button
                  type="button"
                  className="seed-btn seed-btn-secondary"
                  disabled={!engineReady || busy}
                  onClick={() => runScenario('clear')}
                >
                  Nettoyer
                </button>
                <Link className="seed-btn seed-btn-outline" to="/login">
                  Aller au login
                </Link>
                <Link className="seed-btn seed-btn-outline" to={dashPath}>
                  Ouvrir le tableau de bord
                </Link>
              </div>
              <span className={`seed-badge${status.warn ? ' warn' : ''}`}>{status.text}</span>
            </div>
            <div className="seed-hint" style={{ marginBottom: 12 }}>
              Astuce: après « Jeu complet », vous pouvez tester plusieurs profils (super-admin, utilisateur, compte
              établissement).
            </div>
            <div className="seed-row" style={{ alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} />
                <span>
                  <strong>Fusionner</strong> (ne pas écraser — ignoré pour le scénario <strong>Démo</strong>, qui
                  réinitialise tout)
                </span>
              </label>
            </div>
            <div className="seed-output" aria-live="polite">
              {logText}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
