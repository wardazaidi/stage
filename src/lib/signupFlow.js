/**
 * Moteur d'inscription partagé : charge dataManager (scripts legacy non-UI)
 * et exécute la même logique métier que l'ancien signup.js.
 */

const SIGNUP_SCRIPT_CHAIN = [
  '/js/core/storage-keys.js',
  '/js/core/storage-manager.js',
  '/js/utils/migration-manager.js',
  '/js/core/dataManager.js',
  '/js/exercices/diagnostic-exercices.js',
];

let signupScriptsPromise = null;

/** Évite de réinjecter un fichier déjà chargé par le shell / dashboard (SyntaxError: already been declared). */
function scriptSrcAlreadyLoaded(src) {
  const path = String(src || '').replace(/^\//, '');
  if (!path) return false;
  const scripts = typeof document !== 'undefined' ? document.scripts : null;
  if (!scripts) return false;
  for (let i = 0; i < scripts.length; i += 1) {
    const u = scripts[i].src || '';
    if (!u) continue;
    if (u.endsWith(path) || u.includes(`/${path}`)) return true;
  }
  return false;
}

function loadScriptSequential(src) {
  return new Promise((resolve, reject) => {
    const key = src.replace(/[^a-zA-Z0-9]/g, '_');
    const existing = document.querySelector(`script[data-finaxis-signup-chain="${key}"]`);
    if (existing) {
      resolve();
      return;
    }
    if (scriptSrcAlreadyLoaded(src)) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.dataset.finaxisSignupChain = key;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Échec chargement script : ${src}`));
    document.head.appendChild(s);
  });
}

export function loadSignupEngine() {
  if (signupScriptsPromise) return signupScriptsPromise;
  signupScriptsPromise = SIGNUP_SCRIPT_CHAIN.reduce(
    (p, src) => p.then(() => loadScriptSequential(src)),
    Promise.resolve()
  ).catch((err) => {
    signupScriptsPromise = null;
    return Promise.reject(err);
  });
  return signupScriptsPromise;
}

export function generateSignupPassword(length = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let pwd = '';
  for (let i = 0; i < length; i += 1) {
    pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pwd;
}

export function generateCodeInterne50() {
  const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let code = '';
  for (let i = 0; i < 50; i += 1) {
    code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
  }
  return code;
}

export function calculerDatesExercice(dateCloture) {
  const anneeCourante = new Date().getFullYear();
  const dateDebut = `${anneeCourante}-01-01`;
  const dateFin = `${anneeCourante}-12-31`;
  return {
    dateDebut,
    dateFin,
    duree: '12 mois',
    code: `EX${anneeCourante}12`,
  };
}

function addSignupPasswordNotification(admin, password) {
  try {
    const stored = localStorage.getItem('notifications');
    const list = stored ? JSON.parse(stored) : [];
    const username = (admin.email || admin.username || '').trim().toLowerCase();
    const notif = {
      id: Date.now() + Math.random(),
      timestamp: new Date().toISOString(),
      type: 'info',
      category: 'general',
      priority: 'high',
      title: '🔑 Mot de passe de votre compte',
      message:
        `Votre mot de passe de connexion : ${password} — Conservez-le en lieu sûr. Identifiant : ${admin.email || admin.username || ''}`,
      read: false,
      dismissed: false,
      metadata: { userId: admin.id, username },
    };
    list.unshift(notif);
    localStorage.setItem('notifications', JSON.stringify(list));
  } catch (e) {
    console.warn('⚠️ Impossible d\'enregistrer la notification mot de passe:', e);
  }
}

function creerFicheAssocieDirigeant(admin, formData) {
  try {
    if (!admin.societe) return;
    const exercice = admin.societe.getExerciceActif();
    if (!exercice) return;
    if (!exercice.juridique) {
      if (typeof Juridique !== 'undefined') {
        exercice.juridique = new Juridique();
      } else {
        exercice.juridique = {
          raisonSociale: formData.raisonSociale || '',
          siret: formData.siret || '',
          associes: [],
        };
      }
    }
    if (!exercice.juridique.associes) {
      exercice.juridique.associes = [];
    }
    const associeExistant = exercice.juridique.associes.find((a) => {
      const associe = typeof Associe !== 'undefined' ? Associe.fromJSON(a) : a;
      return associe.nom === formData.nom && associe.prenom === formData.prenom;
    });
    if (associeExistant) return;

    let nouvelAssocie;
    if (typeof Associe !== 'undefined') {
      const today = new Date().toISOString().split('T')[0];
      nouvelAssocie = new Associe(
        formData.titre,
        formData.nom,
        formData.prenom,
        formData.email,
        formData.telephone,
        0,
        0,
        '',
        '',
        '',
        today,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        0,
        0,
        0
      );
      nouvelAssocie.typeAssocie = 'physique';
    } else {
      nouvelAssocie = {
        titre: formData.titre,
        nom: formData.nom,
        prenom: formData.prenom,
        email: formData.email,
        telephone: formData.telephone,
        nombreParts: 0,
        montantParts: 0,
        adresse: '',
        codePostal: '',
        ville: '',
        dateEntree: new Date().toISOString().split('T')[0],
        dateSortie: '',
        etatCivil: '',
        utiliseVehicule: 'Non',
        typeAssocie: 'physique',
      };
    }
    if (typeof Associe !== 'undefined') {
      exercice.juridique.associes.push(nouvelAssocie.toJSON());
    } else {
      exercice.juridique.associes.push(nouvelAssocie);
    }
  } catch (error) {
    console.error('❌ Erreur lors de la création de la fiche associé:', error);
  }
}

export function validateSignupForm(dm, data) {
  if (!data.titre || !data.nom || !data.prenom || !data.email || !data.telephone) {
    return { valid: false, error: 'Veuillez remplir toutes les informations du dirigeant' };
  }
  if (!data.raisonSociale || !data.siret) {
    return { valid: false, error: 'Veuillez remplir toutes les informations de la société' };
  }
  if (!data.dateCloture) {
    return { valid: false, error: 'Veuillez sélectionner une date de clôture' };
  }
  if (!data.role || data.role !== 'admin') {
    return { valid: false, error: 'Le rôle Administrateur est obligatoire' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(data.email)) {
    return { valid: false, error: 'Email invalide' };
  }
  const siretClean = (data.siret || '').replace(/\D/g, '');
  if (!/^\d{14}$/.test(siretClean)) {
    return { valid: false, error: 'Le SIRET doit contenir exactement 14 chiffres' };
  }
  if (siretClean === '00000000000000') {
    return { valid: false, error: 'Le SIRET ne peut pas être égal à 00000000000000' };
  }
  if (dm.siretExiste(data.siret)) {
    return { valid: false, error: 'Ce SIRET est déjà utilisé' };
  }
  if (dm.findAdministrateurByEmail(data.email)) {
    return { valid: false, error: 'Cet email est déjà utilisé par un compte existant' };
  }
  return { valid: true };
}

/**
 * @returns {Promise<{ success: true, password: string, admin: object } | { success: false, error: string }>}
 */
export async function runSignup(formData) {
  const dm = typeof window !== 'undefined' ? window.dataManager : null;
  if (!dm || typeof dm.createAdministrateur !== 'function') {
    return { success: false, error: 'Moteur de données indisponible. Rechargez la page.' };
  }

  const v = validateSignupForm(dm, formData);
  if (!v.valid) return { success: false, error: v.error };

  const generatedPassword = generateSignupPassword(10);
  await new Promise((r) => setTimeout(r, 400));

  const exerciceDates = calculerDatesExercice(formData.dateCloture);

  const result = dm.createAdministrateur(
    formData.email,
    generatedPassword,
    {
      titre: formData.titre,
      nom: formData.nom,
      prenom: formData.prenom,
      email: formData.email,
      telephone: formData.telephone,
      estAssocie: formData.dirigeantAssocie === true,
    },
    {
      raisonSociale: formData.raisonSociale,
      siret: formData.siret,
      codeInterne: formData.codeInterne,
      exercice: {
        dateDebut: exerciceDates.dateDebut,
        dateFin: exerciceDates.dateFin,
      },
      parametres: {
        gestionSalaries: formData.gestionSalaries,
        etablissementsSecondaires: formData.etablissementsSecondaires,
        filialesParticipations: formData.filialesParticipations,
      },
    },
    formData.role
  );

  if (!result.success) {
    return { success: false, error: result.error || 'Échec de la création du compte' };
  }

  addSignupPasswordNotification(result.admin, generatedPassword);

  if (formData.dirigeantAssocie && result.admin.societe) {
    creerFicheAssocieDirigeant(result.admin, formData);
  }

  if (typeof diagnosticExercices !== 'undefined') {
    try {
      const verification = diagnosticExercices.verifierCompteCreation(result.admin);
      if (!verification.valide) {
        diagnosticExercices.anomalies = [];
        diagnosticExercices.diagnostiquerAdmin(result.admin);
        diagnosticExercices.reparerTout();
      }
    } catch (e) {
      console.warn('diagnosticExercices:', e);
    }
  }

  try {
    if (typeof dm.saveToLocalStorage === 'function') dm.saveToLocalStorage();
  } catch (_) {}

  return { success: true, password: generatedPassword, admin: result.admin };
}

export function hasSuperAdminInDataManager() {
  const dm = typeof window !== 'undefined' ? window.dataManager : null;
  if (!dm || typeof dm.getAllAdministrateurs !== 'function') return true;
  const all = dm.getAllAdministrateurs();
  return all.some((a) => a && typeof a.isSuperAdmin === 'function' && a.isSuperAdmin());
}
