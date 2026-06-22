import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { APP_DISPLAY_NAME } from '../config/appBrand';
import { useAuth } from '../contexts/useAuth';
import { resetAllData, authenticateByEmailOnly } from '../lib/storageKeys';
import { validateEmail, validateForm } from '../lib/formValidation';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { DEMO_ACCOUNT_EMAIL } from '../lib/demoSeedVersion';
import { runRobustDemoSeed } from '../lib/demoSeedRunner';

/** E-mail de démonstration / premier Super-Admin — affiché sur la page de connexion */
const DEMO_SUPERADMIN_EMAIL = 'superadmin@demba.com';

export default function Login() {
  const [email, setEmail] = useState(DEMO_SUPERADMIN_EMAIL);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoStatus, setDemoStatus] = useState('');
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const { login, logout } = useAuth();
  const navigate = useNavigate();

  /** E-mail du jeu DEMO dans le formulaire : repère vert / rouge comme tout compte. */
  const applyDemoCredentialsToForm = () => {
    setError('');
    setFieldErrors({});
    setEmail(DEMO_ACCOUNT_EMAIL);
  };

  const handleLoadDemoAccount = async () => {
    setError('');
    applyDemoCredentialsToForm();
    setDemoLoading(true);
    setDemoStatus('Vérification du compte démo…');
    try {
      setDemoStatus('Chargement du moteur de données…');
      const already = authenticateByEmailOnly(DEMO_ACCOUNT_EMAIL);
      setDemoStatus(
        already.success
          ? 'Enrichissement du jeu démo (données existantes conservées)…'
          : 'Premier chargement : génération du jeu de données complet…'
      );
      await runRobustDemoSeed({
        preserveExisting: already.success,
        onAttempt: (n) => {
          setDemoStatus(
            n > 1
              ? `Nouvelle tentative de génération (${n})…`
              : already.success
                ? 'Enrichissement du jeu démo…'
                : 'Génération du jeu de données…'
          );
        },
      });
      setDemoStatus('Connexion en cours…');
      const result = await login(DEMO_ACCOUNT_EMAIL);
      if (!result?.success) {
        throw new Error(result?.error || 'Connexion automatique impossible');
      }
      setDemoStatus('Compte démo prêt !');
      navigate('/select-company', { replace: true });
    } catch (e) {
      setError(`Erreur lors du chargement du compte démo : ${e?.message || e}`);
      setDemoStatus('');
    } finally {
      setDemoLoading(false);
    }
  };

  const executeResetAllData = () => {
    setResetConfirmOpen(false);
    logout();
    resetAllData();
    setError('');
    window.location.reload();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation des champs avant envoi
    const { isValid, errors } = validateForm([{ field: 'email', result: validateEmail(email) }]);
    setFieldErrors(errors);
    setTouched({ email: true });
    if (!isValid) return;

    const trimEmail = email.trim().toLowerCase();
    setLoading(true);
    const result = await login(trimEmail);
    setLoading(false);
    if (result.success) {
      navigate('/select-company', { replace: true });
    } else {
      setError(result.error || 'Erreur de connexion');
    }
  };

  /** Valide un champ individuel au blur (quand l'utilisateur quitte le champ) */
  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const rules = {
      email: () => validateEmail(email),
    };
    if (rules[field]) {
      const result = rules[field]();
      setFieldErrors((prev) => ({
        ...prev,
        [field]: result.valid ? undefined : result.error,
      }));
    }
  };

  /**
   * Connexion : vert dès que la valeur est valide (comptes existants / identifiants préremplis),
   * rouge seulement après interaction ou tentative de soumission (fieldErrors).
   */
  const emailCheck = useMemo(() => validateEmail(email), [email]);
  const emailFieldClass =
    touched.email && fieldErrors.email ? ' field-error' : email.trim() && emailCheck.valid ? ' field-valid' : '';

  return (
    <div className="auth-container login-page-shell">
      <div className="auth-box animate-fade-in">
        <div className="auth-header login-hero-top">
          <span className="login-badge-secure">Données locales · mot de passe lu automatiquement</span>
          <div
            style={{
              fontSize: 52,
              marginBottom: 14,
              lineHeight: 1,
              filter: 'drop-shadow(0 8px 20px rgba(13, 148, 136, 0.25))',
            }}
            aria-hidden
          >
            🏢
          </div>
          <h1 style={{ margin: '0 0 8px', letterSpacing: '-0.03em' }}>{APP_DISPLAY_NAME}</h1>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, maxWidth: 360, marginLeft: 'auto', marginRight: 'auto' }}>
            Accédez au HUB : saisissez vos identifiants ou utilisez les accès de démonstration ci-dessous.
          </p>
        </div>

        <div className="login-superadmin-hint native-card-modern" style={{ marginBottom: 22, padding: '16px 18px', textAlign: 'left' }}>
          <p style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>
            Compte Super-Administrateur Créé
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)' }}>
            Saisissez uniquement l’e-mail : le mot de passe associé est lu automatiquement dans ce navigateur.
          </p>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, wordBreak: 'break-all' }}>
            📧 Adresse email: <span style={{ color: 'var(--primary-color)' }}>{DEMO_SUPERADMIN_EMAIL}</span>
          </p>
        </div>

        <div
          className="native-card-modern"
          style={{
            marginBottom: 22,
            padding: '16px 18px',
            textAlign: 'left',
            background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.08), rgba(13, 148, 136, 0.06))',
            border: '1px solid rgba(20, 184, 166, 0.25)',
          }}
        >
          <p style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>
            🎯 Compte Démo (jeu de données complet)
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Génère automatiquement 2 sociétés fictives (SIRET non‑attribuables), 3 exercices, associés,
            véhicules, clients, factures, notifications, calendrier — toutes les vues remplies avec des
            <strong> données entièrement factices</strong> — puis connecte le compte&nbsp;
            <strong>{DEMO_ACCOUNT_EMAIL}</strong> en 1 clic. Le champ e-mail du formulaire est prérempli (contour
            vert lorsque le format est valide), y compris pendant le chargement.
            Les fois suivantes, le même bouton se contente de vous reconnecter au démo déjà créé, sans effacer
            vos changements locaux.
          </p>
          <button
            type="button"
            onClick={applyDemoCredentialsToForm}
            disabled={demoLoading || loading}
            style={{
              width: '100%',
              marginBottom: 10,
              background: '#fff',
              color: '#0f766e',
              border: '1px solid rgba(13, 148, 136, 0.45)',
              padding: '11px 14px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 700,
              cursor: demoLoading || loading ? 'not-allowed' : 'pointer',
              opacity: demoLoading || loading ? 0.65 : 1,
            }}
          >
            Remplir l’e-mail avec {DEMO_ACCOUNT_EMAIL}
          </button>
          <button
            type="button"
            onClick={handleLoadDemoAccount}
            disabled={demoLoading || loading}
            style={{
              width: '100%',
              background: demoLoading
                ? 'linear-gradient(135deg, #94a3b8 0%, #64748b 100%)'
                : 'linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)',
              color: 'white',
              border: 'none',
              padding: 14,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 700,
              cursor: demoLoading || loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              boxShadow: demoLoading ? 'none' : '0 8px 22px rgba(13, 148, 136, 0.3)',
              transition: 'all 0.2s ease',
            }}
          >
            <span>{demoLoading ? '⏳' : '🚀'}</span>
            <span>{demoLoading ? (demoStatus || 'Préparation…') : 'Charger le compte démo (1 clic)'}</span>
          </button>
          {demoStatus && demoLoading && (
            <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center' }}>
              {demoStatus}
            </p>
          )}
          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--text-secondary)', textAlign: 'center', lineHeight: 1.45 }}>
            Initialise ou réinitialise le jeu démo. Une fois connecté en <strong>demo@demo.com</strong>, les mises à jour du
            jeu (nouvelles données de test) se <strong>rechargent automatiquement</strong> au prochain F5 — sans repasser par
            cette page. Pour tout effacer manuellement : « Réinitialiser toutes les données ».
          </p>
        </div>

        <form id="loginForm" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="email">
              Adresse email <span className="required">*</span>
            </label>
            <input
              type="email"
              id="email"
              name="email"
              className={`form-input${emailFieldClass}`}
              placeholder="votre@email.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (touched.email) {
                  const r = validateEmail(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, email: r.valid ? undefined : r.error }));
                }
              }}
              onBlur={() => handleBlur('email')}
              required
              autoComplete="email"
            />
            {touched.email && fieldErrors.email && (
              <p className="field-error-msg" role="alert">{fieldErrors.email}</p>
            )}
          </div>

          {error && (
            <div
              className="alert alert-danger"
              style={{
                marginBottom: 16,
                borderRadius: 14,
                border: '1px solid rgba(248, 113, 113, 0.45)',
                background: 'linear-gradient(135deg, rgba(254,242,242,0.95) 0%, rgba(255,255,255,0.95) 100%)',
                boxShadow: '0 4px 18px rgba(220, 38, 38, 0.08)',
              }}
            >
              <span className="icon">⚠️</span>
              <div className="alert-content">
                <p style={{ margin: 0 }}>{error}</p>
              </div>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
            {loading ? 'Connexion en cours…' : 'Se connecter'}
          </button>
        </form>

        <div className="auth-links">
          <p>
            Pas encore de compte ? <Link to="/signup">Créer un compte</Link>
          </p>
        </div>

        <div style={{ marginTop: 24, paddingTop: 22, borderTop: '1px solid rgba(226, 232, 240, 0.95)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, textAlign: 'center' }}>
            Zone technique
          </div>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #f87171 0%, #dc2626 100%)',
              color: 'white',
              border: 'none',
              padding: '13px 16px',
              borderRadius: 12,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 8px 22px rgba(220, 38, 38, 0.28)',
            }}
          >
            <span aria-hidden>🗑️</span>
            <span>Réinitialiser toutes les données</span>
          </button>
          <p style={{ fontSize: 11, color: '#64748b', textAlign: 'center', marginTop: 10, lineHeight: 1.5 }}>
            Efface comptes, sociétés et fichiers locaux. Le super-administrateur par défaut sera recréé au prochain chargement.
          </p>
        </div>

        <HubModal
          open={resetConfirmOpen}
          danger
          icon="🗑️"
          title="Réinitialiser toutes les données ?"
          bodyAlign="left"
          panelMaxWidth={480}
          footerLayout="row"
          onEscape={() => setResetConfirmOpen(false)}
          body={
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.65 }}>
                Cette action <strong>efface définitivement</strong> les données stockées dans ce navigateur : comptes administrateurs,
                sociétés, exercices, préférences et journaux locaux.
              </p>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'rgba(254, 242, 242, 0.85)',
                  border: '1px solid rgba(252, 165, 165, 0.65)',
                  fontSize: 13,
                  color: '#991b1b',
                  lineHeight: 1.55,
                }}
              >
                Irréversible sur cet appareil. Idéal pour un environnement de démo ou après un test — pas pour une production avec données réelles non sauvegardées ailleurs.
              </div>
              <p style={{ margin: 0, fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
                La page sera rechargée ; vous pourrez vous reconnecter ou laisser l’application recréer le compte super-admin par défaut.
              </p>
            </div>
          }
          footer={
            <>
              <HubModalBtn variant="ghost" block={false} onClick={() => setResetConfirmOpen(false)}>
                Annuler
              </HubModalBtn>
              <HubModalBtn variant="danger" block={false} onClick={executeResetAllData}>
                Tout effacer et recharger
              </HubModalBtn>
            </>
          }
        />
      </div>
    </div>
  );
}
