/**
 * Utilisateurs Ma Société — vue React native (remplace l’iframe legacy).
 * Création de comptes via dataManager (même moteur que le legacy) ; liste, mise à jour des fiches, droits modules sur JSON adminAccounts.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getAdministrateurRecord,
  adminDisplayName,
  sortMergedAdministrateurs,
  formatEffectiveLastConnection,
} from '../lib/adminAccountsHub';
import {
  getAdminAccounts,
  readExerciceJuridiqueHub,
  getExercicesHubSnapshot,
  hubUpdateAdministrateurProfil,
} from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import {
  UMS_RESTRICTABLE_MODULES,
  UMS_PERMISSIONS_EXCLUDED,
  UMS_MODULE_LABELS,
  canAccessUtilisateursMaSocieteHub,
  countCreesParActor,
  defaultPermissionsPremierAdmin,
  defaultPermissionsUtilisateurMaSociete,
  emailDejaUtiliseMaSociete,
  genererIdentifiantMaSociete,
  genererMotDePasseMaSociete,
  identifiantDejaUtiliseMaSociete,
  listUtilisateursEnAttenteIdentifiants,
  listUtilisateursMaSociete,
  validateMaSocieteEmailForCreate,
} from '../lib/utilisateursMaSocieteHub';
import { createNotification } from '../lib/notificationService';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { getStored } from '../lib/storage/storageLayer.js';
import { STORAGE_KEYS } from '../lib/storage/storageConstants.js';
import { persistAdminAccountsPayload } from '../lib/storage/storageAdminAccounts.js';
import {
  isDemoOwnerAccount,
  loadRepairAndPersistDemoMaSociete,
} from '../lib/demoMaSocieteRepair.js';

const LIGHT = {
  page: {
    ...NV.page,
    background: 'linear-gradient(168deg, #eef6f7 0%, #f4f8fc 42%, #ffffff 100%)',
    color: '#0f172a',
  },
  header: {
    ...NV.header,
    marginBottom: 18,
    background: '#ffffff',
    border: '1px solid rgba(15, 23, 42, 0.09)',
    boxShadow: '0 2px 12px rgba(15, 23, 42, 0.06)',
  },
  title: { ...NV.headerTitle, color: '#0f172a' },
  sub: { ...NV.headerSub, color: '#64748b' },
  card: {
    background: '#ffffff',
    border: '1px solid rgba(15, 23, 42, 0.09)',
    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
    color: '#0f172a',
  },
};

function readSocCode(s) {
  return String(s?.codeInterne ?? s?.code_interne ?? s?.societeCodeInterne ?? '').trim();
}

function roleLabel(role) {
  if (role === 'super-admin') return '⭐ Super-Admin';
  if (role === 'admin') return '👑 Admin';
  return '👤 Utilisateur';
}

/** E-mail dirigeant (instances legacy `Dirigeant` ou objet plain). */
function adminEmailCell(admin) {
  if (!admin?.dirigeant) return '—';
  const d = admin.dirigeant;
  try {
    if (typeof d.getEmail === 'function') {
      const em = String(d.getEmail() || '').trim();
      if (em) return em;
    }
  } catch (_) {
    /* ignore */
  }
  return String(d.email || '').trim() || '—';
}

/** Lit dirigeant (instance ou objet plat) pour préremplir le formulaire d’édition. */
function readDirigeantForForm(d) {
  if (!d || typeof d !== 'object') {
    return {
      titre: 'M.',
      prenom: '',
      nom: '',
      email: '',
      telephone: '',
      adresse: '',
      codePostal: '',
      ville: '',
      estAssocie: false,
    };
  }
  const read = (prop, methods) => {
    for (const m of methods) {
      try {
        if (typeof d[m] === 'function') {
          const v = String(d[m]() ?? '').trim();
          if (v) return v;
        }
      } catch (_) {
        /* ignore */
      }
    }
    return String(d[prop] ?? '').trim();
  };
  const titreRaw = String(d.titre || read('titre', [])).trim();
  const titre = titreRaw === 'Mme' ? 'Mme' : 'M.';
  return {
    titre,
    prenom: read('prenom', ['getPrenom']),
    nom: read('nom', ['getNom']),
    email: read('email', ['getEmail']),
    telephone: read('telephone', ['getTelephone']),
    adresse: read('adresse', ['getAdresse']),
    codePostal: read('codePostal', ['getCodePostal']),
    ville: read('ville', ['getVille']),
    estAssocie: d.estAssocie === true,
  };
}

function adminPrenomCell(admin) {
  const p = readDirigeantForForm(admin?.dirigeant).prenom;
  return p || '—';
}

function adminNomCell(admin) {
  const n = readDirigeantForForm(admin?.dirigeant).nom;
  return n || '—';
}

/** Mise à jour autorisée : soi-même (y compris super-admin, auto-édition) ; les autres comptes seulement si administrateur de session (hors ligne super-admin d’un tiers). */
function canUpdateListedUser(adminRow, sessionUser, isAdminActorSession) {
  if (!adminRow) return false;
  if (adminRow.role === 'super-admin') {
    return adminRow.id === sessionUser?.id;
  }
  return adminRow.id === sessionUser?.id || !!isAdminActorSession;
}

/** Identifiant unique pour une mise à jour (évite les collisions en série). */
function pickUniqueUsernameMaSociete(administrateurs, excludeUserId) {
  for (let i = 0; i < 48; i += 1) {
    const u = genererIdentifiantMaSociete();
    if (!identifiantDejaUtiliseMaSociete(u, administrateurs, excludeUserId)) return u;
  }
  return genererIdentifiantMaSociete();
}

async function copyTextSafe(text, successMessage) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no_clipboard');
    await navigator.clipboard.writeText(text);
    toast.success(successMessage || 'Copié dans le presse-papiers.');
  } catch {
    toast.error('Copie impossible (HTTPS requis ou permission refusée).');
  }
}

/**
 * Notifie uniquement le compte concerné (vue Notifications).
 * @param {string|null|undefined} newPassword — si défini et ≥ 8 car., le message inclut le mot de passe.
 */
async function notifyMaSocieteLoginCredentials({
  actorAdminId,
  targetAdmin,
  newUsername,
  newPassword,
  societeId,
  societeLabel,
}) {
  const targetId = targetAdmin?.id != null ? String(targetAdmin.id).trim() : '';
  if (!targetId) return;
  const actorId = actorAdminId != null ? String(actorAdminId).trim() : '';
  const soc = societeLabel ? String(societeLabel).trim() : '';
  const socFr = soc ? ` — société « ${soc} »` : '';
  const un = String(newUsername || '').trim();
  const hasNewPwd = newPassword != null && String(newPassword).length >= 8;
  const pw = hasNewPwd ? String(newPassword) : '';

  let title;
  let message;

  if (hasNewPwd) {
    title = `Accès de connexion régénérés${socFr}`;
    message = `Un administrateur a régénéré vos identifiant et mot de passe${socFr}.\n\nNouvel identifiant : ${un}\nNouveau mot de passe : ${pw}\n\nConservez ces informations en lieu sûr.`;
  } else {
    title = `Identifiant de connexion modifié${socFr}`;
    message = `Votre identifiant de connexion a été mis à jour${socFr}.\n\nNouvel identifiant : ${un}\n\nLe mot de passe n’a pas été modifié.`;
  }

  try {
    await createNotification({
      type: 'systeme',
      category: 'general',
      priority: hasNewPwd ? 'high' : 'normal',
      title,
      message,
      destinataire_admin_id: targetId,
      societe_id: societeId || null,
      metadata: { kind: 'ma_societe_credentials', targetUserId: targetId, actorAdminId: actorId || null },
    });
  } catch {
    /* notification optionnelle */
  }
}

export default function UtilisateursMaSocieteView() {
  const { user, currentSociete } = useAuth();
  const [tick, setTick] = useState(0);
  const [engineLoad, setEngineLoad] = useState('loading');
  const [engineRetryTick, setEngineRetryTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [permsAdmin, setPermsAdmin] = useState(null);
  const [permSelection, setPermSelection] = useState([]);
  const [editAdmin, setEditAdmin] = useState(null);
  const [editForm, setEditForm] = useState({
    titre: 'M.',
    prenom: '',
    nom: '',
    email: '',
    telephone: '',
    adresse: '',
    codePostal: '',
    ville: '',
    estAssocie: false,
    username: '',
    motDePasse: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  /** Sélection pour régénération groupée : id → true */
  const [bulkPick, setBulkPick] = useState({});
  const [bulkRegenBusy, setBulkRegenBusy] = useState(false);
  const [bulkRegenSummary, setBulkRegenSummary] = useState(null);
  const [mainTab, setMainTab] = useState('liste');

  const societeCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);

  const actor = useMemo(() => (user?.id ? getAdministrateurRecord(user.id) : null), [user?.id, tick]);

  const administrateurs = useMemo(() => {
    const { administrateurs: list } = getAdminAccounts();
    return Array.isArray(list) ? list : [];
  }, [tick]);

  const scopeUsers = useMemo(
    () => (actor && societeCode ? listUtilisateursMaSociete(actor, administrateurs, societeCode) : []),
    [actor, administrateurs, societeCode]
  );

  const exerciceActifId = useMemo(() => {
    if (!user?.id || !societeCode) return null;
    const snap = getExercicesHubSnapshot(user.id, societeCode);
    return snap?.activeId || null;
  }, [user?.id, societeCode, tick]);

  const juridiqueCore = useMemo(() => {
    if (!user?.id || !societeCode || !exerciceActifId) return null;
    const r = readExerciceJuridiqueHub(user.id, societeCode, exerciceActifId);
    return r?.core || null;
  }, [user?.id, societeCode, exerciceActifId, tick]);

  const pendingIdentifiants = useMemo(
    () => listUtilisateursEnAttenteIdentifiants(scopeUsers, juridiqueCore),
    [scopeUsers, juridiqueCore]
  );

  const allowed = canAccessUtilisateursMaSocieteHub(user, actor);
  const isAdminActor = user?.role === 'admin' || user?.role === 'super-admin';

  useEffect(() => {
    if (!isAdminActor && mainTab === 'creer') setMainTab('liste');
  }, [isAdminActor, mainTab]);

  useEffect(() => {
    let cancelled = false;
    setEngineLoad('loading');
    import('../lib/signupFlow')
      .then((m) => m.loadSignupEngine())
      .then(() => {
        if (!cancelled) setEngineLoad('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setEngineLoad('error');
          toast.error('Moteur métier indisponible. Réessayez ou rechargez la page.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [engineRetryTick]);

  const engineReady = engineLoad === 'ready';

  useEffect(() => {
    if (!permsAdmin) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !savingPerms) setPermsAdmin(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [permsAdmin, savingPerms]);

  useEffect(() => {
    if (!editAdmin) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !savingEdit) setEditAdmin(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editAdmin, savingEdit]);

  useEffect(() => {
    if (mainTab !== 'liste') setBulkPick({});
  }, [mainTab]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const onSaved = () => setTick((t) => t + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
  }, []);

  useEffect(() => {
    if (!user || !isDemoOwnerAccount(user)) return;
    const fixed = loadRepairAndPersistDemoMaSociete();
    if (fixed > 0) setTick((t) => t + 1);
  }, [user?.id, user?.username]);

  const [form, setForm] = useState({
    titre: 'M.',
    prenom: '',
    nom: '',
    email: '',
    telephone: '',
    adresse: '',
    codePostal: '',
    ville: '',
    estAssocie: false,
    identifiant: '',
    motDePasse: '',
  });

  useEffect(() => {
    if (!form.identifiant) setForm((f) => ({ ...f, identifiant: genererIdentifiantMaSociete() }));
    if (!form.motDePasse) setForm((f) => ({ ...f, motDePasse: genererMotDePasseMaSociete() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- init seulement
  }, []);

  const emailTaken = useMemo(
    () => emailDejaUtiliseMaSociete(form.email, null, scopeUsers),
    [form.email, scopeUsers]
  );

  const sortedScopeUsers = useMemo(() => sortMergedAdministrateurs(scopeUsers), [scopeUsers]);

  const filteredTableUsers = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return sortedScopeUsers;
    return sortedScopeUsers.filter((a) => {
      const df = readDirigeantForForm(a?.dirigeant);
      const prenom = (df.prenom || '').toLowerCase();
      const nom = (df.nom || '').toLowerCase();
      const name = adminDisplayName(a).toLowerCase();
      const mail = String(a.dirigeant?.email || '').toLowerCase();
      try {
        if (a.dirigeant && typeof a.dirigeant.getEmail === 'function') {
          const ge = String(a.dirigeant.getEmail() || '').toLowerCase();
          if (ge.includes(q)) return true;
        }
      } catch (_) {}
      const un = String(a.username || '').toLowerCase();
      const creator = a?.createdBy ? administrateurs.find((x) => x && x.id === a.createdBy) : null;
      const cname = creator ? adminDisplayName(creator).toLowerCase() : '';
      return (
        name.includes(q) ||
        prenom.includes(q) ||
        nom.includes(q) ||
        mail.includes(q) ||
        un.includes(q) ||
        cname.includes(q)
      );
    });
  }, [sortedScopeUsers, tableSearch, administrateurs]);

  const selectableFiltered = useMemo(
    () =>
      filteredTableUsers.filter(
        (a) => a?.id != null && String(a.id) !== '' && canUpdateListedUser(a, user, isAdminActor)
      ),
    [filteredTableUsers, user, isAdminActor]
  );
  const bulkPickCount = useMemo(() => Object.keys(bulkPick).filter((k) => bulkPick[k]).length, [bulkPick]);
  const allFilteredPicked = useMemo(() => {
    if (!selectableFiltered.length) return false;
    return selectableFiltered.every((a) => bulkPick[String(a.id)]);
  }, [selectableFiltered, bulkPick]);

  const emailValidation = useMemo(() => validateMaSocieteEmailForCreate(form.email), [form.email]);
  const identifiantTaken = useMemo(
    () => identifiantDejaUtiliseMaSociete(form.identifiant, administrateurs),
    [form.identifiant, administrateurs]
  );
  const editEmailValidation = useMemo(() => validateMaSocieteEmailForCreate(editForm.email), [editForm.email]);
  const editIdentTaken = useMemo(
    () =>
      editAdmin
        ? identifiantDejaUtiliseMaSociete(editForm.username, administrateurs, editAdmin.id)
        : false,
    [editAdmin, editForm.username, administrateurs]
  );
  const editEmailTaken = useMemo(
    () =>
      editAdmin ? emailDejaUtiliseMaSociete(editForm.email, editAdmin.id, scopeUsers) : false,
    [editAdmin, editForm.email, scopeUsers]
  );
  const editPwdLen = String(editForm.motDePasse || '').trim().length;
  const editCanSubmit =
    !!editAdmin &&
    !savingEdit &&
    editEmailValidation.ok &&
    !editIdentTaken &&
    !editEmailTaken &&
    String(editForm.prenom || '').trim() &&
    String(editForm.nom || '').trim() &&
    String(editForm.username || '').trim() &&
    (editPwdLen === 0 || editPwdLen >= 8);
  const passwordOk = String(form.motDePasse || '').length >= 8;

  const nbCrees = actor ? countCreesParActor(actor.id, scopeUsers) : 0;
  const roleNouveau = nbCrees === 0 ? 'admin' : 'user';

  const formCanSubmit =
    engineReady &&
    !submitting &&
    emailValidation.ok &&
    !emailTaken &&
    !identifiantTaken &&
    passwordOk &&
    String(form.prenom || '').trim() &&
    String(form.nom || '').trim();

  const submitCreate = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const dm = typeof window !== 'undefined' ? window.dataManager : null;
    if (!dm || typeof dm.createAdministrateur !== 'function') {
      toast.error('Moteur de données indisponible.');
      return;
    }
    if (!actor || !societeCode) {
      toast.error('Société courante introuvable.');
      return;
    }
    const emailNorm = emailValidation.ok ? emailValidation.email : String(form.email || '').trim().toLowerCase();
    const prenom = String(form.prenom || '').trim();
    const nom = String(form.nom || '').trim();
    if (!emailNorm || !prenom || !nom || !form.motDePasse) {
      toast.error('Prénom, nom, email et mot de passe sont requis.');
      return;
    }
    if (!emailValidation.ok) {
      toast.error(emailValidation.message || 'Email invalide.');
      return;
    }
    if (!passwordOk) {
      toast.error('Le mot de passe doit contenir au moins 8 caractères (exigence du moteur de données).');
      return;
    }
    if (emailTaken) {
      toast.error('Cet email est déjà utilisé par un utilisateur de la société.');
      return;
    }
    if (identifiantTaken) {
      toast.error('Cet identifiant est déjà utilisé. Regénérez-le.');
      return;
    }
    const societes = Array.isArray(actor.societes) ? actor.societes : [];
    const societeRef = societes.find((s) => readSocCode(s) === societeCode) || societes[0] || null;
    if (!societeRef) {
      toast.error('Impossible de résoudre la société courante pour la création.');
      return;
    }
    setSubmitting(true);
    try {
      const dirigeantData = {
        titre: form.titre || 'M.',
        nom,
        prenom,
        email: emailNorm,
        telephone: String(form.telephone || '').trim(),
        adresse: String(form.adresse || '').trim(),
        codePostal: String(form.codePostal || '').trim(),
        ville: String(form.ville || '').trim(),
        estAssocie: !!form.estAssocie,
      };
      const permissions =
        roleNouveau === 'admin'
          ? defaultPermissionsPremierAdmin()
          : defaultPermissionsUtilisateurMaSociete();
      const identifiant = String(form.identifiant || '').trim() || genererIdentifiantMaSociete();
      const result = dm.createAdministrateur(emailNorm, form.motDePasse, dirigeantData, { societeRef }, roleNouveau);
      if (!result.success) {
        toast.error(result.error || 'Échec de la création.');
        return;
      }
      const created = result.admin;
      if (identifiant) created.username = identifiant;
      created.createdBy = actor.id;
      created.permissions = permissions;
      created.sirets = [];
      created.siretsHistory = [];
      created.active = true;
      const now = new Date().toISOString();
      created.dateEntree = now;
      created.dateSortie = null;
      const byLabel =
        `${actor.dirigeant?.prenom || ''} ${actor.dirigeant?.nom || ''}`.trim() ||
        actor.dirigeant?.email ||
        actor.username ||
        'admin';
      created.activationHistory = [{ action: 'activate', date: now, by: actor.id, byUsername: byLabel }];
      try {
        dm.saveToLocalStorage();
      } catch (err) {
        console.warn(err);
        toast.error('Compte créé mais la sauvegarde locale a échoué. Réessayez une action qui sauvegarde.');
      }
      if (typeof window !== 'undefined' && typeof window.creerOuMettreAJourFicheAssocieUtilisateur === 'function') {
        try {
          window.creerOuMettreAJourFicheAssocieUtilisateur(created);
        } catch (_) {
          /* legacy optionnel */
        }
      }
      const nomComplet = `${prenom} ${nom}`.trim();
      try {
        await createNotification({
          type: 'systeme',
          category: 'general',
          priority: 'high',
          title: `Compte créé : ${nomComplet}`,
          message: `Nouveau compte Ma Société : identifiant « ${identifiant} », e-mail « ${emailNorm} ». Mot de passe communiqué séparément (création).`,
          metadata: {
            kind: 'ma_societe_user_created',
            email: emailNorm,
            userId: actor.id,
            targetUserId: created.id,
            identifiant,
          },
          destinataire_admin_id: created.id,
        });
      } catch {
        /* notification optionnelle */
      }
      toast.success('Utilisateur créé. Pensez à transmettre identifiant et mot de passe.');
      setForm((f) => ({
        ...f,
        prenom: '',
        nom: '',
        email: '',
        telephone: '',
        adresse: '',
        codePostal: '',
        ville: '',
        estAssocie: false,
        identifiant: genererIdentifiantMaSociete(),
        motDePasse: genererMotDePasseMaSociete(),
      }));
      dispatchFinaxisDataSaved();
      refresh();
      setMainTab('liste');
    } finally {
      setSubmitting(false);
    }
  };

  const openPerms = (adm) => {
    const base = UMS_RESTRICTABLE_MODULES.filter((m) => !UMS_PERMISSIONS_EXCLUDED.includes(m));
    const current = Array.isArray(adm.permissions) ? adm.permissions : [];
    const initial =
      current.length > 0 ? base.filter((m) => current.includes(m)) : [...base];
    setPermsAdmin(adm);
    setPermSelection(initial);
  };

  /** Préremplit le formulaire depuis le dirigeant du compte courant (équivalent legacy « Utiliser mes données »). */
  const fillFormFromActorProfile = useCallback(() => {
    const d = actor?.dirigeant;
    if (!d || typeof d !== 'object') {
      toast.error('Profil dirigeant introuvable pour ce compte.');
      return;
    }
    const read = (prop, methods) => {
      for (const m of methods) {
        try {
          if (typeof d[m] === 'function') {
            const v = String(d[m]() ?? '').trim();
            if (v) return v;
          }
        } catch (_) {
          /* instance legacy partielle */
        }
      }
      return String(d[prop] ?? '').trim();
    };
    const titreRaw = String(d.titre || '').trim();
    const titre = titreRaw === 'Mme' || titreRaw === 'M.' ? titreRaw : 'M.';
    setForm((f) => ({
      ...f,
      titre,
      prenom: read('prenom', ['getPrenom']) || f.prenom,
      nom: read('nom', ['getNom']) || f.nom,
      email: read('email', ['getEmail']) || f.email,
      telephone: read('telephone', ['getTelephone']) || f.telephone,
      adresse: read('adresse', ['getAdresse']) || f.adresse,
      codePostal: read('codePostal', ['getCodePostal']) || f.codePostal,
      ville: read('ville', ['getVille']) || f.ville,
      estAssocie: d.estAssocie === true,
    }));
    toast.success('Champs préremplis depuis votre profil (vérifiez l’e-mail avant création).');
  }, [actor]);

  const copyIdentifiantEtMotDePasse = useCallback(() => {
    const bloc = `Identifiant : ${form.identifiant}\nMot de passe : ${form.motDePasse}`;
    copyTextSafe(bloc, 'Identifiant et mot de passe copiés dans le presse-papiers.');
  }, [form.identifiant, form.motDePasse]);

  const copyEditIdentifiantEtMotDePasse = useCallback(() => {
    const pwd = String(editForm.motDePasse || '').trim();
    if (pwd.length < 8) {
      toast.error('Générez un mot de passe d’au moins 8 caractères pour copier identifiant + mot de passe.');
      return;
    }
    const bloc = `Identifiant : ${editForm.username}\nMot de passe : ${pwd}`;
    copyTextSafe(bloc, 'Identifiant et mot de passe copiés dans le presse-papiers.');
  }, [editForm.username, editForm.motDePasse]);

  const savePerms = () => {
    if (!permsAdmin?.id || savingPerms) return;
    setSavingPerms(true);
    try {
      const raw = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS);
      if (raw == null) {
        toast.error('Données administrateurs introuvables (stockage vide).');
        return;
      }
      const baseMods = UMS_RESTRICTABLE_MODULES.filter((m) => !UMS_PERMISSIONS_EXCLUDED.includes(m));
      const toSave =
        permSelection.length >= baseMods.length ? [] : [...permSelection];
      let basePayload;
      let administrateurs;
      if (Array.isArray(raw)) {
        administrateurs = raw.map((a) =>
          a && a.id === permsAdmin.id ? { ...a, permissions: toSave } : a
        );
        basePayload = { administrateurs, comptesEtablissement: [] };
      } else {
        administrateurs = (raw.administrateurs || []).map((a) =>
          a && a.id === permsAdmin.id ? { ...a, permissions: toSave } : a
        );
        basePayload = { ...raw, administrateurs };
      }
      persistAdminAccountsPayload(basePayload, administrateurs);
      dispatchFinaxisDataSaved();
      toast.success('Droits enregistrés.');
      setPermsAdmin(null);
      refresh();
    } catch (err) {
      console.warn(err);
      toast.error('Impossible d’enregistrer les droits. Vérifiez l’espace disque / le mode privé.');
    } finally {
      setSavingPerms(false);
    }
  };

  const openEditAdmin = useCallback((adm) => {
    if (!canUpdateListedUser(adm, user, isAdminActor)) return;
    const base = readDirigeantForForm(adm?.dirigeant);
    setEditForm({
      ...base,
      username: String(adm?.username || '').trim(),
      motDePasse: '',
    });
    setEditAdmin(adm);
  }, [user, isAdminActor]);

  const submitEdit = useCallback(async () => {
    if (!editAdmin?.id || savingEdit || !editCanSubmit) return;
    setSavingEdit(true);
    try {
      const payload = {
        titre: editForm.titre,
        prenom: String(editForm.prenom || '').trim(),
        nom: String(editForm.nom || '').trim(),
        email: String(editForm.email || '').trim(),
        telephone: String(editForm.telephone || '').trim(),
        adresse: String(editForm.adresse || '').trim(),
        codePostal: String(editForm.codePostal || '').trim(),
        ville: String(editForm.ville || '').trim(),
        estAssocie: !!editForm.estAssocie,
        username: String(editForm.username || '').trim(),
      };
      const pwd = String(editForm.motDePasse || '').trim();
      if (pwd.length >= 8) payload.motDePasse = pwd;
      const prevUn = String(editAdmin.username || '').trim();
      const newUn = String(editForm.username || '').trim();
      const usernameChanged = newUn !== prevUn;
      const passwordUpdated = pwd.length >= 8;
      const r = hubUpdateAdministrateurProfil(editAdmin.id, payload, { editingAsUserId: user?.id });
      if (!r.success) {
        toast.error(r.error || 'Mise à jour impossible.');
        return;
      }
      if (usernameChanged || passwordUpdated) {
        try {
          await notifyMaSocieteLoginCredentials({
            actorAdminId: user?.id,
            targetAdmin: editAdmin,
            newUsername: newUn,
            newPassword: passwordUpdated ? pwd : null,
            societeId: currentSociete?.id ?? null,
            societeLabel: formatDenominationSociale(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '') || societeCode || '',
          });
        } catch {
          /* notification optionnelle */
        }
      }
      toast.success('Utilisateur mis à jour.');
      setEditAdmin(null);
      dispatchFinaxisDataSaved();
      refresh();
    } finally {
      setSavingEdit(false);
    }
  }, [
    editAdmin,
    editForm.titre,
    editForm.prenom,
    editForm.nom,
    editForm.email,
    editForm.telephone,
    editForm.adresse,
    editForm.codePostal,
    editForm.ville,
    editForm.estAssocie,
    editForm.username,
    editForm.motDePasse,
    savingEdit,
    editCanSubmit,
    refresh,
    user?.id,
    currentSociete?.id,
    currentSociete?.raisonSociale,
    societeCode,
  ]);

  const runBulkRegenerateCredentials = useCallback(async () => {
    const ids = Object.keys(bulkPick).filter((k) => bulkPick[k]);
    if (!ids.length || bulkRegenBusy) return;
    const n = ids.length;
    if (
      !(await hubConfirm({
        title: 'Regénérer les accès',
        body: `Regénérer l'identifiant et le mot de passe pour ${n} utilisateur(s) ? Les anciens codes cesseront de fonctionner.`,
        danger: true,
        confirmLabel: 'Regénérer',
      }))
    ) {
      return;
    }
    setBulkRegenBusy(true);
    const successes = [];
    const failures = [];
    try {
      for (const id of ids) {
        const { administrateurs: list } = getAdminAccounts();
        const arr = Array.isArray(list) ? list : [];
        const admin = arr.find((x) => x && String(x.id) === id);
        const labelFallback = admin ? adminDisplayName(admin) : id;
        if (!admin || !canUpdateListedUser(admin, user, isAdminActor)) {
          failures.push({ id, label: labelFallback, error: 'Non autorisé ou compte introuvable.' });
          continue;
        }
        const username = pickUniqueUsernameMaSociete(arr, admin.id);
        const password = genererMotDePasseMaSociete(12);
        const r = hubUpdateAdministrateurProfil(
          admin.id,
          { username, motDePasse: password },
          { editingAsUserId: user?.id }
        );
        if (r.success) {
          successes.push({
            id: String(admin.id),
            label: adminDisplayName(admin),
            username,
            password,
          });
          try {
            await notifyMaSocieteLoginCredentials({
              actorAdminId: user?.id,
              targetAdmin: admin,
              newUsername: username,
              newPassword: password,
              societeId: currentSociete?.id ?? null,
              societeLabel: formatDenominationSociale(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '') || societeCode || '',
            });
          } catch {
            /* notification optionnelle */
          }
        } else {
          failures.push({
            id: String(admin.id),
            label: adminDisplayName(admin),
            error: r.error || 'Erreur inconnue.',
          });
        }
      }
      dispatchFinaxisDataSaved();
      refresh();
      setBulkPick({});
      if (successes.length && failures.length) {
        toast.warn(`${successes.length} mis à jour, ${failures.length} échec(s). Détails dans la fenêtre.`);
      } else if (failures.length && !successes.length) {
        toast.error('Aucune mise à jour réussie. Voir le détail dans la fenêtre.');
      } else if (successes.length) {
        toast.success(`${successes.length} utilisateur(s) mis à jour.`);
      }
      setBulkRegenSummary({ successes, failures });
    } catch (e) {
      console.warn(e);
      toast.error(e?.message || 'Erreur lors de la régénération groupée.');
    } finally {
      setBulkRegenBusy(false);
    }
  }, [
    bulkPick,
    bulkRegenBusy,
    user,
    isAdminActor,
    refresh,
    currentSociete?.id,
    currentSociete?.raisonSociale,
    societeCode,
  ]);

  const headerIcon = headerIconGradient('#0d9488', '#6366f1');

  if (!allowed) {
    return (
      <div className="native-view-modern" style={LIGHT.page}>
        <header style={LIGHT.header}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
            <div style={headerIcon} aria-hidden>
              👥
            </div>
            <div>
              <h1 style={LIGHT.title}>Utilisateurs Ma Société</h1>
              <p style={LIGHT.sub}>Accès réservé (administrateur ou droit « utilisateurs Ma Société »).</p>
            </div>
          </div>
        </header>
        <div className="card view-card-harmonized" style={{ padding: 24, ...LIGHT.card }}>
          Vous n&apos;avez pas les droits pour ouvrir ce module.
        </div>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={LIGHT.page}>
      <header style={LIGHT.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', width: '100%' }}>
          <div style={headerIcon} aria-hidden>
            👥
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={LIGHT.title}>Utilisateurs Ma Société</h1>
            <p style={LIGHT.sub}>
              Collaborateurs de <strong>{formatDenominationSociale(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '') || societeCode || '—'}</strong> — création,
              mise à jour des fiches et droits d&apos;accès aux modules.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link to="/dashboard/administration" className="btn btn-outline btn-sm">
              ← Administration
            </Link>
            <Link to="/dashboard/importsEnAttente" className="btn btn-outline btn-sm">
              Imports en attente
            </Link>
          </div>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
        aria-label="Synthèse"
      >
        <div className="card view-card-harmonized" style={{ padding: '12px 16px', minWidth: 132, ...LIGHT.card }}>
          <div style={{ fontSize: 11, color: '#64748b', letterSpacing: '0.02em' }}>Utilisateurs listés</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#0f172a' }}>{scopeUsers.length}</div>
        </div>
        <div className="card view-card-harmonized" style={{ padding: '12px 16px', minWidth: 132, ...LIGHT.card }}>
          <div style={{ fontSize: 11, color: '#64748b' }}>Créés par vous</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#0d9488' }}>{nbCrees}</div>
        </div>
        <div className="card view-card-harmonized" style={{ padding: '12px 16px', minWidth: 132, ...LIGHT.card }}>
          <div style={{ fontSize: 11, color: '#64748b' }}>Sans compte (import)</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: pendingIdentifiants.length ? '#d97706' : '#64748b' }}>
            {pendingIdentifiants.length}
          </div>
        </div>
        <div className="card view-card-harmonized" style={{ padding: '12px 16px', minWidth: 200, flex: '1 1 200px', ...LIGHT.card }}>
          <div style={{ fontSize: 11, color: '#64748b' }}>Prochain compte</div>
          <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{roleNouveau === 'admin' ? 'Administrateur société' : 'Utilisateur'}</div>
        </div>
      </div>

      {engineLoad === 'loading' ? (
        <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 16, ...LIGHT.card }}>
          Chargement du moteur métier (dataManager)…
        </div>
      ) : null}

      {engineLoad === 'error' ? (
        <div
          className="card view-card-harmonized"
          style={{
            padding: 18,
            marginBottom: 16,
            borderLeft: '4px solid #dc2626',
            ...LIGHT.card,
          }}
        >
          <p style={{ margin: '0 0 12px', fontSize: 14 }}>
            Le moteur de données n&apos;a pas pu être chargé (réseau ou scripts bloqués). Sans lui, la création de
            comptes est désactivée.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEngineRetryTick((n) => n + 1)}>
            Réessayer le chargement
          </button>
        </div>
      ) : null}

      {pendingIdentifiants.length > 0 ? (
        <div
          className="card view-card-harmonized"
          style={{
            padding: 16,
            marginBottom: 16,
            borderLeft: '4px solid #f59e0b',
            ...LIGHT.card,
          }}
        >
          <strong>{pendingIdentifiants.length}</strong> utilisateur(s) importé(s) sans compte (exercice actif —
          juridique). Générez les identifiants depuis la vue{' '}
          <Link to="/dashboard/importsEnAttente">Imports en attente</Link> ou via Import Excel.
        </div>
      ) : null}

      <div
        className="card view-card-harmonized"
        style={{ padding: 0, marginBottom: 18, overflow: 'visible', ...LIGHT.card }}
      >
        <div
          role="tablist"
          aria-label="Utilisateurs Ma Société"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0,
            borderBottom: '1px solid rgba(15,23,42,0.08)',
            background: '#f8fafc',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'liste'}
            id="ums-tab-liste"
            onClick={() => setMainTab('liste')}
            style={{
              padding: '14px 20px',
              fontSize: 14,
              fontWeight: 600,
              border: 'none',
              background: mainTab === 'liste' ? '#ffffff' : 'transparent',
              borderBottom: mainTab === 'liste' ? '2px solid #0d9488' : '2px solid transparent',
              marginBottom: -1,
              color: mainTab === 'liste' ? '#0f172a' : '#64748b',
              cursor: 'pointer',
            }}
          >
            Utilisateurs visibles ({scopeUsers.length})
          </button>
          {isAdminActor ? (
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'creer'}
              id="ums-tab-creer"
              onClick={() => setMainTab('creer')}
              style={{
                padding: '14px 20px',
                fontSize: 14,
                fontWeight: 600,
                border: 'none',
                background: mainTab === 'creer' ? '#ffffff' : 'transparent',
                borderBottom: mainTab === 'creer' ? '2px solid #0d9488' : '2px solid transparent',
                marginBottom: -1,
                color: mainTab === 'creer' ? '#0f172a' : '#64748b',
                cursor: 'pointer',
              }}
            >
              Créer un utilisateur
            </button>
          ) : null}
        </div>

        {mainTab === 'liste' ? (
          <div role="tabpanel" aria-labelledby="ums-tab-liste">
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid rgba(15,23,42,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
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
                <div style={{ fontWeight: 600, fontSize: 13, color: '#475569' }}>
                  Liste complète du périmètre ({filteredTableUsers.length}
                  {tableSearch.trim() ? ` filtrés / ${scopeUsers.length}` : ''})
                </div>
                <input
                  type="search"
                  className="form-input"
                  placeholder="Rechercher (prénom, nom, e-mail, identifiant)…"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  style={{ minWidth: 200, maxWidth: 360, flex: '1 1 200px', fontSize: 13 }}
                  aria-label="Filtrer la liste"
                />
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!bulkPickCount || bulkRegenBusy}
                  onClick={runBulkRegenerateCredentials}
                >
                  {bulkRegenBusy
                    ? 'Régénération…'
                    : `Regénérer identifiant + mot de passe (${bulkPickCount})`}
                </button>
                {bulkPickCount ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={bulkRegenBusy}
                    onClick={() => setBulkPick({})}
                  >
                    Vider la sélection
                  </button>
                ) : null}
                <span style={{ fontSize: 12, color: '#64748b', flex: '1 1 200px', lineHeight: 1.45 }}>
                  Cochez les lignes autorisées, puis appliquez la régénération groupée (même effet qu&apos;une mise à jour
                  avec nouveaux codes).
                </span>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
                <thead>
                  <tr style={{ background: '#f8fafc' }}>
                    <th style={{ padding: 10, width: 44, textAlign: 'center' }} title="Sélection pour régénération groupée">
                      <input
                        type="checkbox"
                        checked={allFilteredPicked}
                        disabled={bulkRegenBusy || !selectableFiltered.length}
                        onChange={() => {
                          setBulkPick((prev) => {
                            const allOn =
                              selectableFiltered.length > 0 &&
                              selectableFiltered.every((x) => prev[String(x.id)]);
                            const next = { ...prev };
                            if (allOn) {
                              selectableFiltered.forEach((x) => {
                                delete next[String(x.id)];
                              });
                            } else {
                              selectableFiltered.forEach((x) => {
                                next[String(x.id)] = true;
                              });
                            }
                            return next;
                          });
                        }}
                        aria-label="Tout sélectionner ou désélectionner (lignes visibles modifiables)"
                      />
                    </th>
                    <th style={{ padding: 10 }}>Prénom</th>
                    <th style={{ padding: 10 }}>Nom</th>
                    <th style={{ padding: 10 }}>Email</th>
                    <th style={{ padding: 10 }}>Identifiant</th>
                    <th style={{ padding: 10 }}>Rôle</th>
                    <th style={{ padding: 10 }}>Créé par</th>
                    <th style={{ padding: 10 }}>Statut</th>
                    <th style={{ padding: 10 }}>Dernière connexion</th>
                    <th style={{ padding: 10 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTableUsers.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                        {scopeUsers.length === 0
                          ? 'Aucun utilisateur dans le périmètre de cette société pour votre compte.'
                          : 'Aucun résultat pour cette recherche.'}
                      </td>
                    </tr>
                  ) : (
                    filteredTableUsers.map((a) => {
                      const rowKey = a?.id != null && a.id !== '' ? String(a.id) : `row-${String(a.username || '')}-${adminEmailCell(a)}`;
                      const creator = a?.createdBy
                        ? administrateurs.find((x) => x && x.id === a.createdBy)
                        : null;
                      const creatorLabel = creator ? adminDisplayName(creator) : '—';
                      return (
                        <tr key={rowKey}>
                          <td style={{ padding: 10, textAlign: 'center', verticalAlign: 'middle' }}>
                            {canUpdateListedUser(a, user, isAdminActor) ? (
                              <input
                                type="checkbox"
                                checked={!!bulkPick[String(a.id)]}
                                disabled={bulkRegenBusy}
                                onChange={() => {
                                  const sid = String(a.id);
                                  setBulkPick((p) => {
                                    const n = { ...p };
                                    if (n[sid]) delete n[sid];
                                    else n[sid] = true;
                                    return n;
                                  });
                                }}
                                aria-label={`Sélectionner ${adminDisplayName(a)}`}
                              />
                            ) : (
                              <span style={{ color: '#e2e8f0' }} aria-hidden>
                                —
                              </span>
                            )}
                          </td>
                          <td style={{ padding: 10 }}>{adminPrenomCell(a)}</td>
                          <td style={{ padding: 10 }}>{adminNomCell(a)}</td>
                          <td style={{ padding: 10 }}>{adminEmailCell(a)}</td>
                          <td style={{ padding: 10, fontFamily: 'monospace', wordBreak: 'break-all' }}>{a.username || '—'}</td>
                          <td style={{ padding: 10 }}>{roleLabel(a.role)}</td>
                          <td style={{ padding: 10, fontSize: 12, color: '#475569' }}>{creatorLabel}</td>
                          <td style={{ padding: 10 }}>
                            {a.active === false ? (
                              <span style={{ color: '#dc2626', fontWeight: 600 }}>Inactif</span>
                            ) : (
                              <span style={{ color: '#15803d' }}>Actif</span>
                            )}
                          </td>
                          <td style={{ padding: 10, whiteSpace: 'nowrap' }}>{formatEffectiveLastConnection(a)}</td>
                          <td style={{ padding: 10 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              {canUpdateListedUser(a, user, isAdminActor) ? (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => openEditAdmin(a)}
                                >
                                  Mettre à jour
                                </button>
                              ) : null}
                              {a.id !== user?.id && a.role !== 'super-admin' && isAdminActor ? (
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => openPerms(a)}>
                                  Droits modules
                                </button>
                              ) : null}
                              {!canUpdateListedUser(a, user, isAdminActor) &&
                              !(a.id !== user?.id && a.role !== 'super-admin' && isAdminActor) ? (
                                <span style={{ color: '#94a3b8' }}>—</span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {mainTab === 'creer' && isAdminActor ? (
          <div
            role="tabpanel"
            aria-labelledby="ums-tab-creer"
            style={{
              padding: '20px 20px 32px',
              minHeight: 280,
              maxWidth: 960,
              margin: '0 auto',
            }}
          >
            {engineLoad === 'loading' ? (
              <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>Chargement du moteur métier…</p>
            ) : null}
            {engineLoad === 'error' ? (
              <p style={{ margin: 0, color: '#b91c1c', fontSize: 14 }}>
                Moteur indisponible — corrigez le chargement (bouton « Réessayer » plus haut) pour activer la création.
              </p>
            ) : null}
            {engineReady ? (
              <>
                <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Créer un utilisateur</h2>
                <p style={{ margin: '0 0 18px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
                  Le <strong>premier</strong> collaborateur que vous créez sur cet espace reçoit le rôle{' '}
                  <strong>administrateur</strong> de la société ; les suivants le rôle <strong>utilisateur</strong>. La
                  connexion se fait avec l&apos;<strong>identifiant</strong> et le <strong>mot de passe</strong>{' '}
                  (l&apos;e-mail sert surtout au carnet et aux notifications).
                </p>
                <div
                  style={{
                    marginBottom: 18,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid rgba(13, 148, 136, 0.28)',
                    background: 'rgba(13, 148, 136, 0.06)',
                    fontSize: 12,
                    color: '#334155',
                    lineHeight: 1.55,
                  }}
                >
                  <strong>Frais kilométriques</strong> : le <strong>premier administrateur</strong> reçoit l’accès à
                  tous les modules autorisés (dont Frais km). Chaque <strong>utilisateur</strong> créé ensuite reçoit un
                  jeu de droits par défaut qui inclut explicitement le module{' '}
                  <strong>Frais kilométriques</strong> (saisie trajets, règles, véhicules) — vous pouvez l’ajuster avec le
                  bouton « Droits modules » après création.
                </div>

                {nbCrees === 0 && actor?.dirigeant ? (
                  <div
                    style={{
                      marginBottom: 18,
                      padding: '14px 16px',
                      background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.08) 0%, rgba(118, 75, 162, 0.08) 100%)',
                      borderRadius: 12,
                      border: '1px solid rgba(13, 148, 136, 0.22)',
                    }}
                  >
                    <button type="button" className="btn btn-outline btn-sm" onClick={fillFormFromActorProfile}>
                      Utiliser mes données (mon profil)
                    </button>
                    <p style={{ margin: '8px 0 0', fontSize: 11, color: '#64748b' }}>
                      Remplit prénom, nom, coordonnées et case « associé » depuis votre fiche dirigeant (vérifiez
                      l&apos;e-mail : il doit rester unique pour le nouveau compte).
                    </p>
                  </div>
                ) : null}

                <form onSubmit={submitCreate} style={{ display: 'grid', gap: 16, maxWidth: '100%' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 14,
                    }}
                  >
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                      Titre
                      <select
                        className="form-select"
                        value={form.titre}
                        onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))}
                      >
                        <option value="M.">M.</option>
                        <option value="Mme">Mme</option>
                      </select>
                    </label>
                    <span style={{ minHeight: 1 }} />
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                      Prénom *
                      <input
                        className="form-input"
                        required
                        autoComplete="given-name"
                        placeholder="Prénom"
                        value={form.prenom}
                        onChange={(e) => setForm((f) => ({ ...f, prenom: e.target.value }))}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                      Nom *
                      <input
                        className="form-input"
                        required
                        autoComplete="family-name"
                        placeholder="Nom"
                        value={form.nom}
                        onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
                      />
                    </label>

                    <div
                      style={{
                        gridColumn: '1 / -1',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                        gap: 14,
                        alignItems: 'stretch',
                      }}
                    >
                      <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 2 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={submitting}
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              identifiant: genererIdentifiantMaSociete(),
                              motDePasse: genererMotDePasseMaSociete(12),
                            }))
                          }
                        >
                          Regénérer identifiant et mot de passe
                        </button>
                      </div>
                      <div
                        style={{
                          padding: '14px 16px',
                          background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.06) 0%, rgba(15, 118, 110, 0.06) 100%)',
                          borderRadius: 12,
                          border: '1px solid rgba(13, 148, 136, 0.2)',
                          minWidth: 0,
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                          Identifiant de connexion{' '}
                          <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>(généré automatiquement)</span>
                        </div>
                        {identifiantTaken ? (
                          <p style={{ margin: '0 0 8px', color: '#dc2626', fontSize: 12 }}>Déjà pris — regénérez.</p>
                        ) : (
                          <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 12 }}>
                            Connexion avec cet identifiant (pas l&apos;e-mail par défaut).
                          </p>
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            className="form-input"
                            readOnly
                            value={form.identifiant}
                            style={{ fontFamily: 'monospace', flex: '1 1 160px', minWidth: 0, fontWeight: 600, color: '#0f766e' }}
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setForm((f) => ({ ...f, identifiant: genererIdentifiantMaSociete() }))}
                          >
                            Regénérer
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => copyTextSafe(form.identifiant, 'Identifiant copié.')}>
                            Copier identifiant
                          </button>
                        </div>
                      </div>
                      <div
                        style={{
                          padding: '14px 16px',
                          background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.06) 0%, rgba(37, 99, 235, 0.06) 100%)',
                          borderRadius: 12,
                          border: '1px solid rgba(59, 130, 246, 0.2)',
                          minWidth: 0,
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                          Mot de passe{' '}
                          <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>(min. 8 caractères, généré)</span>
                        </div>
                        {!passwordOk ? (
                          <p style={{ margin: '0 0 8px', color: '#d97706', fontSize: 12 }}>Trop court pour le moteur de données.</p>
                        ) : (
                          <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 12 }}>
                            Communiquez-le hors application ; effacez le presse-papiers après envoi si besoin.
                          </p>
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            className="form-input"
                            readOnly
                            value={form.motDePasse}
                            style={{ fontFamily: 'monospace', flex: '1 1 160px', minWidth: 0, fontWeight: 600 }}
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setForm((f) => ({ ...f, motDePasse: genererMotDePasseMaSociete(12) }))}
                          >
                            Regénérer
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => copyTextSafe(form.motDePasse, 'Mot de passe copié.')}
                          >
                            Copier mot de passe
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={copyIdentifiantEtMotDePasse}>
                            Copier identifiant + mot de passe
                          </button>
                        </div>
                      </div>
                    </div>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                      <span>
                        E-mail *{' '}
                        {emailTaken ? <span style={{ color: '#dc2626' }}>(déjà utilisé)</span> : null}{' '}
                        {!emailValidation.ok && form.email?.trim() ? (
                          <span style={{ color: '#dc2626' }}>({emailValidation.message})</span>
                        ) : null}
                      </span>
                      <input
                        className="form-input"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="email@exemple.com"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      />
                      <span style={{ fontSize: 11, color: '#64748b' }}>Un e-mail unique par utilisateur (carnet, notifications).</span>
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                      Téléphone
                      <input
                        className="form-input"
                        autoComplete="tel"
                        placeholder="06 12 34 56 78"
                        value={form.telephone}
                        onChange={(e) => setForm((f) => ({ ...f, telephone: e.target.value }))}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                      Adresse
                      <input
                        className="form-input"
                        autoComplete="street-address"
                        placeholder="Adresse postale"
                        value={form.adresse}
                        onChange={(e) => setForm((f) => ({ ...f, adresse: e.target.value }))}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                      Code postal
                      <input
                        className="form-input"
                        autoComplete="postal-code"
                        placeholder="75001"
                        maxLength={10}
                        value={form.codePostal}
                        onChange={(e) => setForm((f) => ({ ...f, codePostal: e.target.value }))}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                      Ville
                      <input
                        className="form-input"
                        autoComplete="address-level2"
                        placeholder="Paris"
                        value={form.ville}
                        onChange={(e) => setForm((f) => ({ ...f, ville: e.target.value }))}
                      />
                    </label>
                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        fontSize: 13,
                        gridColumn: '1 / -1',
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: '1px solid rgba(59, 130, 246, 0.25)',
                        background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.06) 0%, rgba(37, 99, 235, 0.06) 100%)',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={form.estAssocie}
                          onChange={(e) => setForm((f) => ({ ...f, estAssocie: e.target.checked }))}
                          style={{ width: 18, height: 18, accentColor: '#0d9488' }}
                        />
                        Cet utilisateur est associé de la société
                      </span>
                      <span style={{ fontSize: 12, color: '#64748b', lineHeight: 1.45 }}>
                        Si coché, la fiche « Mon profil » du collaborateur indiquera qu&apos;il est associé.
                      </span>
                    </label>

                    <div
                      style={{
                        gridColumn: '1 / -1',
                        padding: '12px 14px',
                        background: '#f8fafc',
                        borderRadius: 10,
                        border: '1px solid rgba(15, 23, 42, 0.1)',
                      }}
                    >
                      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Rôle attribué à la création</div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>
                        {roleNouveau === 'admin' ? 'Administrateur (premier utilisateur que vous créez)' : 'Utilisateur'}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px 18px',
                      background: 'rgba(100, 116, 139, 0.08)',
                      borderRadius: 12,
                      border: '1px solid rgba(100, 116, 139, 0.22)',
                    }}
                  >
                    <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
                      <strong>Après la création</strong> : les <strong>droits d&apos;accès aux modules</strong> (dont{' '}
                      <strong>Frais kilométriques</strong> pour les comptes utilisateur) et les <strong>SIRET / établissements</strong>{' '}
                      se configurent depuis l&apos;onglet{' '}
                      <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 8px' }} onClick={() => setMainTab('liste')}>
                        Utilisateurs visibles
                      </button>{' '}
                      (bouton « Droits modules » sur chaque ligne, et vues hub associées pour les SIRET).
                    </p>
                  </div>

                  <button type="submit" className="btn btn-success" style={{ padding: '12px 22px', fontWeight: 600 }} disabled={!formCanSubmit}>
                    {submitting ? 'Création…' : 'Créer et envoyer la notification'}
                  </button>
                </form>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {permsAdmin ? (
        <div style={modalOverlay} role="presentation" onClick={() => !savingPerms && setPermsAdmin(null)}>
          <div
            role="dialog"
            aria-modal
            aria-labelledby="ums-perm-title"
            style={modalPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="ums-perm-title" style={{ margin: 0, fontSize: 18 }}>
                Droits — {adminDisplayName(permsAdmin)}
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
                Cochez les modules accessibles pour ce compte <strong>utilisateur</strong>. Lorsque tous les modules
                applicables sont cochés, l&apos;enregistrement revient à une liste vide (= accès complet, comme dans
                l&apos;ancien tableau de bord).
              </p>
              <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={savingPerms}
                  onClick={() => {
                    const base = UMS_RESTRICTABLE_MODULES.filter((m) => !UMS_PERMISSIONS_EXCLUDED.includes(m));
                    setPermSelection([...base]);
                  }}
                >
                  Tout cocher (accès complet)
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={savingPerms}
                  onClick={() => openPerms(permsAdmin)}
                >
                  Réinitialiser depuis le compte
                </button>
              </div>
            </div>
            <div style={{ padding: 16, maxHeight: '50vh', overflow: 'auto' }}>
              {UMS_RESTRICTABLE_MODULES.filter((m) => !UMS_PERMISSIONS_EXCLUDED.includes(m)).map((m) => (
                <label
                  key={m}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', fontSize: 13, borderBottom: '1px solid #f1f5f9' }}
                >
                  <input
                    type="checkbox"
                    style={{ marginTop: 3 }}
                    checked={permSelection.includes(m)}
                    disabled={savingPerms}
                    onChange={(e) => {
                      if (e.target.checked) setPermSelection((p) => [...new Set([...p, m])]);
                      else setPermSelection((p) => p.filter((x) => x !== m));
                    }}
                  />
                  <span>
                    <span style={{ fontWeight: 600, color: '#0f172a' }}>{UMS_MODULE_LABELS[m] || m}</span>
                    <span style={{ display: 'block', fontFamily: 'monospace', fontSize: 11, color: '#64748b' }}>{m}</span>
                  </span>
                </label>
              ))}
            </div>
            <div style={{ padding: 16, display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={savingPerms} onClick={() => setPermsAdmin(null)}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={savingPerms} onClick={savePerms}>
                {savingPerms ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {editAdmin ? (
        <div style={modalOverlay} role="presentation" onClick={() => !savingEdit && setEditAdmin(null)}>
          <div
            role="dialog"
            aria-modal
            aria-labelledby="ums-edit-title"
            style={modalPanelWide}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="ums-edit-title" style={{ margin: 0, fontSize: 18 }}>
                Mettre à jour — {adminDisplayName(editAdmin)}
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
                Identifiant et mot de passe : même système qu’à la création (généré, regénération, copie). Laisser le mot
                de passe vide pour le conserver. Compte <strong>super-admin</strong> : uniquement le titulaire peut
                modifier sa propre ligne ici ; les autres administrateurs ne peuvent pas modifier le super-admin depuis
                cette liste.
              </p>
            </div>
            <div style={{ padding: 16, maxHeight: '62vh', overflow: 'auto' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 14,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  Titre
                  <select
                    className="form-select"
                    value={editForm.titre}
                    disabled={savingEdit}
                    onChange={(e) => setEditForm((f) => ({ ...f, titre: e.target.value }))}
                  >
                    <option value="M.">M.</option>
                    <option value="Mme">Mme</option>
                  </select>
                </label>
                <span style={{ minHeight: 1 }} />
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  Prénom *
                  <input
                    className="form-input"
                    required
                    disabled={savingEdit}
                    value={editForm.prenom}
                    onChange={(e) => setEditForm((f) => ({ ...f, prenom: e.target.value }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  Nom *
                  <input
                    className="form-input"
                    required
                    disabled={savingEdit}
                    value={editForm.nom}
                    onChange={(e) => setEditForm((f) => ({ ...f, nom: e.target.value }))}
                  />
                </label>

                <div
                  style={{
                    gridColumn: '1 / -1',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                    gap: 14,
                    alignItems: 'stretch',
                  }}
                >
                  <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 2 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={savingEdit}
                      onClick={() =>
                        setEditForm((f) => ({
                          ...f,
                          username: genererIdentifiantMaSociete(),
                          motDePasse: genererMotDePasseMaSociete(12),
                        }))
                      }
                    >
                      Regénérer identifiant et mot de passe
                    </button>
                  </div>
                  <div
                    style={{
                      padding: '14px 16px',
                      background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.06) 0%, rgba(15, 118, 110, 0.06) 100%)',
                      borderRadius: 12,
                      border: '1px solid rgba(13, 148, 136, 0.2)',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                      Identifiant de connexion{' '}
                      <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>(généré automatiquement)</span>
                    </div>
                    {editIdentTaken ? (
                      <p style={{ margin: '0 0 8px', color: '#dc2626', fontSize: 12 }}>Déjà pris — regénérez.</p>
                    ) : (
                      <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 12 }}>
                        Connexion avec cet identifiant (pas l&apos;e-mail par défaut).
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        className="form-input"
                        readOnly
                        value={editForm.username}
                        style={{
                          fontFamily: 'monospace',
                          flex: '1 1 160px',
                          minWidth: 0,
                          fontWeight: 600,
                          color: '#0f766e',
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit}
                        onClick={() =>
                          setEditForm((f) => ({ ...f, username: genererIdentifiantMaSociete() }))
                        }
                      >
                        Regénérer
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit}
                        onClick={() => copyTextSafe(editForm.username, 'Identifiant copié.')}
                      >
                        Copier identifiant
                      </button>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '14px 16px',
                      background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.06) 0%, rgba(37, 99, 235, 0.06) 100%)',
                      borderRadius: 12,
                      border: '1px solid rgba(59, 130, 246, 0.2)',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                      Mot de passe{' '}
                      <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>
                        (optionnel — min. 8 caractères si changement)
                      </span>
                    </div>
                    {editPwdLen > 0 && editPwdLen < 8 ? (
                      <p style={{ margin: '0 0 8px', color: '#d97706', fontSize: 12 }}>Trop court pour le moteur de données.</p>
                    ) : editPwdLen === 0 ? (
                      <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 12 }}>
                        Vide = conserver le mot de passe actuel. « Regénérer » crée un nouveau mot de passe à transmettre
                        au collaborateur.
                      </p>
                    ) : (
                      <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 12 }}>
                        Communiquez-le hors application ; effacez le presse-papiers après envoi si besoin.
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        className="form-input"
                        readOnly
                        value={editForm.motDePasse}
                        placeholder="(inchangé)"
                        style={{ fontFamily: 'monospace', flex: '1 1 160px', minWidth: 0, fontWeight: 600 }}
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit}
                        onClick={() => setEditForm((f) => ({ ...f, motDePasse: genererMotDePasseMaSociete(12) }))}
                      >
                        Regénérer
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit || editPwdLen < 8}
                        onClick={() => copyTextSafe(editForm.motDePasse, 'Mot de passe copié.')}
                      >
                        Copier mot de passe
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit}
                        onClick={() => setEditForm((f) => ({ ...f, motDePasse: '' }))}
                      >
                        Ne pas modifier
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={savingEdit}
                        onClick={copyEditIdentifiantEtMotDePasse}
                      >
                        Copier identifiant + mot de passe
                      </button>
                    </div>
                  </div>
                </div>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                  <span>
                    E-mail *{' '}
                    {editEmailTaken ? <span style={{ color: '#dc2626' }}>(déjà utilisé)</span> : null}{' '}
                    {!editEmailValidation.ok && editForm.email.trim() ? (
                      <span style={{ color: '#dc2626' }}>({editEmailValidation.message})</span>
                    ) : null}
                  </span>
                  <input
                    className="form-input"
                    type="email"
                    disabled={savingEdit}
                    value={editForm.email}
                    onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                  Téléphone
                  <input
                    className="form-input"
                    disabled={savingEdit}
                    value={editForm.telephone}
                    onChange={(e) => setEditForm((f) => ({ ...f, telephone: e.target.value }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, gridColumn: '1 / -1' }}>
                  Adresse
                  <input
                    className="form-input"
                    disabled={savingEdit}
                    value={editForm.adresse}
                    onChange={(e) => setEditForm((f) => ({ ...f, adresse: e.target.value }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  Code postal
                  <input className="form-input" disabled={savingEdit} value={editForm.codePostal} onChange={(e) => setEditForm((f) => ({ ...f, codePostal: e.target.value }))} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  Ville
                  <input className="form-input" disabled={savingEdit} value={editForm.ville} onChange={(e) => setEditForm((f) => ({ ...f, ville: e.target.value }))} />
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 13,
                    gridColumn: '1 / -1',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(15,23,42,0.1)',
                    background: '#f8fafc',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={editForm.estAssocie}
                    disabled={savingEdit}
                    onChange={(e) => setEditForm((f) => ({ ...f, estAssocie: e.target.checked }))}
                    style={{ width: 18, height: 18, accentColor: '#0d9488' }}
                  />
                  Associé de la société
                </label>
              </div>
            </div>
            <div style={{ padding: 16, display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={savingEdit} onClick={() => setEditAdmin(null)}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={savingEdit || !editCanSubmit} onClick={submitEdit}>
                {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {bulkRegenSummary ? (
        <div
          style={modalOverlay}
          role="presentation"
          onClick={() => {
            if (!bulkRegenBusy) setBulkRegenSummary(null);
          }}
        >
          <div
            role="dialog"
            aria-modal
            aria-labelledby="ums-bulk-regen-title"
            style={{ ...modalPanelWide, maxWidth: 720 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="ums-bulk-regen-title" style={{ margin: 0, fontSize: 18 }}>
                Régénération groupée
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
                {bulkRegenSummary.successes.length} réussite(s)
                {bulkRegenSummary.failures.length ? `, ${bulkRegenSummary.failures.length} échec(s)` : ''}. Copiez la
                liste puis transmettez les accès hors application ; effacez le presse-papiers après envoi si besoin.
              </p>
            </div>
            <div style={{ padding: 16, maxHeight: '52vh', overflow: 'auto' }}>
              {bulkRegenSummary.successes.length ? (
                <table className="table" style={{ width: '100%', fontSize: 12, marginBottom: bulkRegenSummary.failures.length ? 16 : 0 }}>
                  <thead>
                    <tr style={{ background: '#f0fdfa' }}>
                      <th style={{ padding: 8 }}>Utilisateur</th>
                      <th style={{ padding: 8 }}>Identifiant</th>
                      <th style={{ padding: 8 }}>Mot de passe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bulkRegenSummary.successes.map((s) => (
                      <tr key={s.id}>
                        <td style={{ padding: 8 }}>{s.label}</td>
                        <td style={{ padding: 8, fontFamily: 'monospace', wordBreak: 'break-all' }}>{s.username}</td>
                        <td style={{ padding: 8, fontFamily: 'monospace', wordBreak: 'break-all' }}>{s.password}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {bulkRegenSummary.failures.length ? (
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8, color: '#b91c1c' }}>Échecs</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#475569' }}>
                    {bulkRegenSummary.failures.map((f) => (
                      <li key={f.id} style={{ marginBottom: 6 }}>
                        <strong>{f.label}</strong> — {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <div style={{ padding: 16, display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setBulkRegenSummary(null)}>
                Fermer
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const lines = [
                    ...bulkRegenSummary.successes.map(
                      (s) => `${s.label}\t${s.username}\t${s.password}`
                    ),
                    ...bulkRegenSummary.failures.map((f) => `${f.label}\t—\t${f.error}`),
                  ];
                  copyTextSafe(lines.join('\n'), 'Liste copiée (nom, identifiant, mot de passe ou erreur).');
                }}
              >
                Copier la liste (TSV)
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const modalOverlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(148, 163, 184, 0.38)',
  zIndex: 100000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
  backdropFilter: 'blur(4px)',
};

const modalPanel = {
  background: '#fff',
  borderRadius: 16,
  maxWidth: 520,
  width: '100%',
  maxHeight: '90vh',
  overflow: 'hidden',
  boxShadow: '0 25px 80px rgba(0,0,0,0.22)',
};

const modalPanelWide = {
  ...modalPanel,
  maxWidth: 640,
};
