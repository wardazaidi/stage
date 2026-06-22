import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { APP_DISPLAY_NAME } from '../config/appBrand';
import { useAuth } from '../contexts/useAuth';
import {
  loadSignupEngine,
  generateCodeInterne50,
  calculerDatesExercice,
  runSignup,
  hasSuperAdminInDataManager,
} from '../lib/signupFlow';
import {
  validateEmail,
  validateSIRET,
  validatePhone,
  validateRequired,
  validateDate,
  validateForm,
} from '../lib/formValidation';

function formatDateFr(dateString) {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return dateString;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function Signup() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [hasSuperAdmin, setHasSuperAdmin] = useState(null);

  const [titre, setTitre] = useState('');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [email, setEmail] = useState('');
  const [telephone, setTelephone] = useState('');
  const [dirigeantAssocie, setDirigeantAssocie] = useState(false);
  const [raisonSociale, setRaisonSociale] = useState('');
  const [siret, setSiret] = useState('');
  const [codeInterne, setCodeInterne] = useState('');
  const [gestionSalaries, setGestionSalaries] = useState('Non');
  const [etablissementsSecondaires, setEtablissementsSecondaires] = useState('Non');
  const [filialesParticipations, setFilialesParticipations] = useState('Non');
  const [dateCloture, setDateCloture] = useState(() => {
    const y = new Date().getFullYear();
    return `${y}-12-31`;
  });

  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [loading, setLoading] = useState(false);
  const [pwdModal, setPwdModal] = useState(null);
  const [pendingEmail, setPendingEmail] = useState('');

  const exercicePreview = useMemo(() => calculerDatesExercice(dateCloture), [dateCloture]);
  const siretDigits = (siret || '').replace(/\D/g, '');

  useEffect(() => {
    let cancelled = false;
    loadSignupEngine()
      .then(() => {
        if (cancelled) return;
        setCodeInterne(generateCodeInterne50());
        setHasSuperAdmin(hasSuperAdminInDataManager());
        setEngineReady(true);
      })
      .catch((e) => {
        if (!cancelled) setEngineError(e.message || 'Chargement impossible');
      });
    return () => { cancelled = true; };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation complète avant envoi (cahier des charges §13.4)
    const { isValid, errors } = validateForm([
      { field: 'titre',         result: validateRequired(titre, 'Le titre') },
      { field: 'nom',           result: validateRequired(nom, 'Le nom') },
      { field: 'prenom',        result: validateRequired(prenom, 'Le prénom') },
      { field: 'email',         result: validateEmail(email) },
      { field: 'telephone',     result: validatePhone(telephone) },
      { field: 'raisonSociale', result: validateRequired(raisonSociale, 'La raison sociale') },
      { field: 'siret',         result: validateSIRET(siret) },
      { field: 'dateCloture',   result: validateDate(dateCloture, 'La date de clôture') },
    ]);

    // Marquer tous les champs comme touchés pour afficher les erreurs
    setTouched({
      titre: true, nom: true, prenom: true, email: true,
      telephone: true, raisonSociale: true, siret: true, dateCloture: true,
    });
    setFieldErrors(errors);

    if (!isValid) {
      setError('Veuillez corriger les erreurs ci-dessous avant de continuer.');
      return;
    }

    if (!engineReady) {
      setError('Patientez, chargement des données…');
      return;
    }
    const formData = {
      titre: titre.trim(),
      nom: nom.trim(),
      prenom: prenom.trim(),
      email: email.trim(),
      telephone: telephone.trim(),
      dirigeantAssocie,
      raisonSociale: raisonSociale.trim(),
      siret: siret.trim(),
      codeInterne: codeInterne.trim(),
      gestionSalaries,
      etablissementsSecondaires,
      filialesParticipations,
      dateCloture,
      role: 'admin',
    };
    setLoading(true);
    const result = await runSignup(formData);
    setLoading(false);
    if (!result.success) {
      setError(result.error || 'Erreur');
      return;
    }
    setPendingEmail(formData.email.toLowerCase());
    setPwdModal(result.password);
  };

  /** Valide un champ individuel au blur */
  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const validators = {
      titre:         () => validateRequired(titre, 'Le titre'),
      nom:           () => validateRequired(nom, 'Le nom'),
      prenom:        () => validateRequired(prenom, 'Le prénom'),
      email:         () => validateEmail(email),
      telephone:     () => validatePhone(telephone),
      raisonSociale: () => validateRequired(raisonSociale, 'La raison sociale'),
      siret:         () => validateSIRET(siret),
      dateCloture:   () => validateDate(dateCloture, 'La date de clôture'),
    };
    if (validators[field]) {
      const result = validators[field]();
      setFieldErrors((prev) => ({
        ...prev,
        [field]: result.valid ? undefined : result.error,
      }));
    }
  };

  /** Met à jour un champ et revalide en temps réel si déjà touché */
  const handleChange = (field, value, setter, validator) => {
    setter(value);
    if (touched[field]) {
      const result = validator(value);
      setFieldErrors((prev) => ({
        ...prev,
        [field]: result.valid ? undefined : result.error,
      }));
    }
  };

  const finishAfterPassword = async () => {
    if (!pendingEmail || !pwdModal) return;
    setPwdModal(null);
    const r = await login(pendingEmail, pwdModal);
    if (r.success) {
      navigate('/select-company', { replace: true });
    } else {
      setError(r.error || 'Connexion après inscription impossible. Connectez-vous manuellement.');
      navigate('/login', { replace: true });
    }
  };

  if (engineError) {
    return (
      <div className="auth-container">
        <div className="auth-box animate-fade-in" style={{ textAlign: 'center' }}>
          <h1>Erreur</h1>
          <p style={{ color: 'var(--text-secondary)' }}>{engineError}</p>
          <Link to="/login">Retour à la connexion</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-box signup-box animate-fade-in native-card-modern">
        <div className="auth-header">
          <h1>🏢 Créer votre compte</h1>
          <p>Gérez votre société en toute simplicité — {APP_DISPLAY_NAME}</p>
        </div>

        {!engineReady && (
          <p style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>Chargement du moteur de données…</p>
        )}

        {engineReady && hasSuperAdmin === false && (
          <div style={{ display: 'block', background: 'linear-gradient(135deg, #9333ea 0%, #7e22ce 100%)', color: 'white', padding: 16, borderRadius: 12, marginBottom: 20, textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⭐</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Premier compte — Super-Administrateur</div>
            <div style={{ fontSize: 13, opacity: 0.95, lineHeight: 1.5 }}>
              Vous serez le premier utilisateur : rôle Super-Administrateur avec accès à tous les comptes.
            </div>
          </div>
        )}
        {engineReady && hasSuperAdmin === true && (
          <div style={{ display: 'block', background: 'linear-gradient(135deg, #0d9488 0%, #0891b2 100%)', color: 'white', padding: 16, borderRadius: 12, marginBottom: 20, textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>👑</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Compte Administrateur</div>
            <div style={{ fontSize: 13, opacity: 0.95, lineHeight: 1.5 }}>
              Un Super-Administrateur existe déjà. Votre compte sera créé en tant qu&apos;administrateur de votre société.
            </div>
          </div>
        )}

        <form id="signupForm" onSubmit={handleSubmit} noValidate>
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16, color: 'var(--modern-primary, var(--primary-color))' }}>👤 Dirigeant</h3>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="su-titre">Titre <span className="required">*</span></label>
              <select
                id="su-titre"
                className={`form-select${touched.titre && fieldErrors.titre ? ' field-error' : touched.titre && !fieldErrors.titre ? ' field-valid' : ''}`}
                value={titre}
                onChange={(ev) => handleChange('titre', ev.target.value, setTitre, (v) => validateRequired(v, 'Le titre'))}
                onBlur={() => handleBlur('titre')}
              >
                <option value="">Sélectionnez…</option>
                <option value="M.">Monsieur</option>
                <option value="Mme">Madame</option>
              </select>
              {touched.titre && fieldErrors.titre && (
                <p className="field-error-msg" role="alert">{fieldErrors.titre}</p>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="su-nom">Nom <span className="required">*</span></label>
              <input
                id="su-nom"
                className={`form-input${touched.nom && fieldErrors.nom ? ' field-error' : touched.nom && !fieldErrors.nom ? ' field-valid' : ''}`}
                value={nom}
                onChange={(ev) => handleChange('nom', ev.target.value, setNom, (v) => validateRequired(v, 'Le nom'))}
                onBlur={() => handleBlur('nom')}
              />
              {touched.nom && fieldErrors.nom && (
                <p className="field-error-msg" role="alert">{fieldErrors.nom}</p>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="su-prenom">Prénom <span className="required">*</span></label>
              <input
                id="su-prenom"
                className={`form-input${touched.prenom && fieldErrors.prenom ? ' field-error' : touched.prenom && !fieldErrors.prenom ? ' field-valid' : ''}`}
                value={prenom}
                onChange={(ev) => handleChange('prenom', ev.target.value, setPrenom, (v) => validateRequired(v, 'Le prénom'))}
                onBlur={() => handleBlur('prenom')}
              />
              {touched.prenom && fieldErrors.prenom && (
                <p className="field-error-msg" role="alert">{fieldErrors.prenom}</p>
              )}
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="su-email">Email <span className="required">*</span></label>
              <input
                id="su-email"
                type="email"
                className={`form-input${touched.email && fieldErrors.email ? ' field-error' : touched.email && !fieldErrors.email ? ' field-valid' : ''}`}
                value={email}
                onChange={(ev) => handleChange('email', ev.target.value, setEmail, validateEmail)}
                onBlur={() => handleBlur('email')}
              />
              {touched.email && fieldErrors.email && (
                <p className="field-error-msg" role="alert">{fieldErrors.email}</p>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="su-tel">Téléphone <span className="required">*</span></label>
              <input
                id="su-tel"
                type="tel"
                className={`form-input${touched.telephone && fieldErrors.telephone ? ' field-error' : touched.telephone && !fieldErrors.telephone ? ' field-valid' : ''}`}
                value={telephone}
                onChange={(ev) => handleChange('telephone', ev.target.value, setTelephone, validatePhone)}
                onBlur={() => handleBlur('telephone')}
              />
              {touched.telephone && fieldErrors.telephone && (
                <p className="field-error-msg" role="alert">{fieldErrors.telephone}</p>
              )}
            </div>
          </div>

          <div className="form-group" style={{ marginTop: 16, padding: 16, background: '#eff6ff', borderRadius: 8, borderLeft: '4px solid #3b82f6' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={dirigeantAssocie} onChange={(ev) => setDirigeantAssocie(ev.target.checked)} style={{ width: 20, height: 20 }} />
              <span>Je suis également associé de cette société</span>
            </label>
          </div>

          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '24px 0 16px', color: 'var(--modern-primary, var(--primary-color))' }}>⚖️ Société</h3>
          <div className="form-group">
            <label htmlFor="su-rs">Raison sociale <span className="required">*</span></label>
            <input
              id="su-rs"
              className={`form-input${touched.raisonSociale && fieldErrors.raisonSociale ? ' field-error' : touched.raisonSociale && !fieldErrors.raisonSociale ? ' field-valid' : ''}`}
              value={raisonSociale}
              onChange={(ev) => handleChange('raisonSociale', ev.target.value, setRaisonSociale, (v) => validateRequired(v, 'La raison sociale'))}
              onBlur={() => handleBlur('raisonSociale')}
            />
            {touched.raisonSociale && fieldErrors.raisonSociale && (
              <p className="field-error-msg" role="alert">{fieldErrors.raisonSociale}</p>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="su-siret">SIRET <span className="required">*</span></label>
            <input
              id="su-siret"
              className={`form-input${touched.siret && fieldErrors.siret ? ' field-error' : touched.siret && siretDigits.length === 14 && !fieldErrors.siret ? ' field-valid' : ''}`}
              inputMode="numeric"
              maxLength={14}
              value={siret}
              onChange={(ev) => {
                const val = ev.target.value.replace(/\D/g, '').slice(0, 14);
                handleChange('siret', val, setSiret, validateSIRET);
              }}
              onBlur={() => handleBlur('siret')}
            />
            <div className={`siret-counter${siretDigits.length === 14 ? ' complete' : ' incomplete'}`} style={{ marginTop: 4, fontSize: 12 }}>
              {siretDigits.length}/14 chiffres
            </div>
            {touched.siret && fieldErrors.siret && (
              <p className="field-error-msg" role="alert">{fieldErrors.siret}</p>
            )}
          </div>
          <input type="hidden" name="codeInterne" value={codeInterne} readOnly />

          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '24px 0 16px', color: 'var(--modern-primary, var(--primary-color))' }}>📊 Exercice</h3>
          <div className="form-group">
            <label htmlFor="su-cloture">Date de clôture <span className="required">*</span></label>
            <input
              id="su-cloture"
              type="date"
              className={`form-input${touched.dateCloture && fieldErrors.dateCloture ? ' field-error' : touched.dateCloture && !fieldErrors.dateCloture ? ' field-valid' : ''}`}
              value={dateCloture}
              onChange={(ev) => handleChange('dateCloture', ev.target.value, setDateCloture, (v) => validateDate(v, 'La date de clôture'))}
              onBlur={() => handleBlur('dateCloture')}
            />
            {touched.dateCloture && fieldErrors.dateCloture && (
              <p className="field-error-msg" role="alert">{fieldErrors.dateCloture}</p>
            )}
          </div>
          <div className="exercice-preview" style={{ marginBottom: 16 }}>
            <h4>📋 Aperçu exercice</h4>
            <p>Du <strong>{formatDateFr(exercicePreview.dateDebut)}</strong> au <strong>{formatDateFr(exercicePreview.dateFin)}</strong> — {exercicePreview.duree} — code <strong>{exercicePreview.code}</strong></p>
          </div>

          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '24px 0 16px', color: 'var(--modern-primary, var(--primary-color))' }}>Paramètres (défaut)</h3>
          <div className="form-group">
            <span style={{ fontSize: 13, fontWeight: 600 }}>Gestion salariés</span>
            <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
              <label><input type="radio" name="gs" checked={gestionSalaries === 'Oui'} onChange={() => setGestionSalaries('Oui')} /> Oui</label>
              <label><input type="radio" name="gs" checked={gestionSalaries === 'Non'} onChange={() => setGestionSalaries('Non')} /> Non</label>
            </div>
          </div>
          <div className="form-group">
            <span style={{ fontSize: 13, fontWeight: 600 }}>Établissements</span>
            <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
              <label><input type="radio" name="es" checked={etablissementsSecondaires === 'Oui'} onChange={() => setEtablissementsSecondaires('Oui')} /> Oui</label>
              <label><input type="radio" name="es" checked={etablissementsSecondaires === 'Non'} onChange={() => setEtablissementsSecondaires('Non')} /> Non</label>
            </div>
          </div>
          <div className="form-group">
            <span style={{ fontSize: 13, fontWeight: 600 }}>Filiales / participations</span>
            <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
              <label><input type="radio" name="fp" checked={filialesParticipations === 'Oui'} onChange={() => setFilialesParticipations('Oui')} /> Oui</label>
              <label><input type="radio" name="fp" checked={filialesParticipations === 'Non'} onChange={() => setFilialesParticipations('Non')} /> Non</label>
            </div>
          </div>

          <div style={{ padding: 16, background: '#ecfdf5', borderRadius: 12, borderLeft: '4px solid #10b981', marginBottom: 16, fontSize: 13 }}>
            <strong>Mot de passe</strong> : un mot de passe sécurisé de 10 caractères sera généré à l&apos;inscription. Une fenêtre vous permettra de le copier ; il sera aussi envoyé dans <strong>Notifications</strong>.
          </div>

          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 16 }}>
              <span className="icon">⚠️</span>
              <div className="alert-content"><p style={{ margin: 0 }}>{error}</p></div>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={!engineReady || loading}>
            <span>{loading ? 'Création…' : 'Créer mon compte'}</span>
          </button>
        </form>

        <div className="auth-links" style={{ marginTop: 20 }}>
          <p>Déjà un compte ? <Link to="/login">Se connecter</Link></p>
        </div>
      </div>

      {pwdModal && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 100000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwd-modal-title"
        >
          <div style={{ background: 'white', borderRadius: 16, padding: 28, maxWidth: 420, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.35)' }}>
            <div style={{ textAlign: 'center', marginBottom: 12 }}><span style={{ fontSize: 48 }}>🔐</span></div>
            <h3 id="pwd-modal-title" style={{ margin: '0 0 8px', fontSize: 18 }}>Votre mot de passe</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#6b7280' }}>
              Copiez-le et conservez-le. Il est aussi enregistré dans Notifications.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f3f4f6', padding: '12px 16px', borderRadius: 10, marginBottom: 16 }}>
              <code style={{ flex: 1, fontFamily: 'monospace', fontSize: 16, letterSpacing: 2 }}>{pwdModal}</code>
              <button type="button" className="btn btn-primary" style={{ padding: '8px 16px' }} onClick={() => navigator.clipboard.writeText(pwdModal).catch(() => {})}>Copier</button>
            </div>
            <button type="button" className="btn btn-success" style={{ width: '100%', padding: 14 }} onClick={finishAfterPassword}>
              J&apos;ai copié — continuer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
