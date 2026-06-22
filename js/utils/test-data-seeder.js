/**
 * Jeu de données de test "réaliste" pour le dashboard.
 * Usage: ouvrir la route React /seed-test-data (ou seed-test-data.html → redirection) puis cliquer sur un scénario.
 */
(function () {
  'use strict';

  const SEED_TAG = 'finaxis_test_seed';
  const SEED_RUNS_KEY = 'finaxis_test_seed_runs';
  const SEED_VIEWFIELDS_BACKUP_KEY = 'finaxis_test_seed_viewfields_backup';
  /** Volume cible par liste dans le jeu démo (analyse UI / tableaux / exports). */
  const DEMO_BULK_COUNT = 25;
  /** Volume cible pour la liste Véhicules (badge navigation + module IK). */
  const DEMO_VEHICULES_COUNT = 10;
  /** Version du jeu démo — aligner src/lib/demoSeedVersion.js (rechargement auto sans reconnexion). */
  const DEMO_SEED_VERSION = '25.05.0';
  /** Aligné src/lib/demoSeedVersion.js — ne pas préfixer finaxis_ (non purgé). */
  const DEMO_SEED_VERSION_LS_KEY = 'demo_seed_version_applied';
  /** SIRET fixe société démo ALPHA — aligner src/lib/demoSeedConstants.js (DEMO_ALPHA_SIRET). */
  const SEED_ENRICH_DEFAULT_SIRET = '99911100000078';

  // Identification robuste des dossiers "TEST FINAXIS" même si le SIRET complet varie.
  // (On se base sur les 12 premiers chiffres pour tolérer les suffixes aléatoires.)
  const TEST_FINAXIS_SIRET_PREFIXES = ['552100554000', '662200661000'];

  function normalizeForSearch(str) {
    try {
      return String(str || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    } catch (_) {
      return String(str || '').trim().toLowerCase();
    }
  }

  function stripSeedFieldsFromObject(obj) {
    if (!obj || typeof obj !== 'object') return;
    try {
      delete obj.__seedTag;
      delete obj.__seedRunId;
      delete obj.__seedCreatedAt;
    } catch (_) {}
  }

  function isFinaxisTestSociete(s) {
    if (!s) return false;
    const s14 = normSiret14(s.siret);
    if (!s14) return false;
    return TEST_FINAXIS_SIRET_PREFIXES.some((p) => String(s14).startsWith(p));
  }

  function isTestLimitsSociete(s) {
    const name = normalizeForSearch(s && s.raisonSociale);
    return name.includes('test limites'); // ex: "societe test limites"
  }

  function newSeedRunId() {
    return 'seed_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  function tag(obj, seedRunId) {
    if (!obj || typeof obj !== 'object') return obj;
    try {
      obj.__seedTag = SEED_TAG;
      obj.__seedRunId = seedRunId || obj.__seedRunId || null;
      obj.__seedCreatedAt = obj.__seedCreatedAt || nowIso();
    } catch (_) {}
    return obj;
  }

  function isTagged(obj) {
    return !!(obj && typeof obj === 'object' && obj.__seedTag === SEED_TAG);
  }

  function isTaggedRun(obj, runId) {
    if (!runId) return isTagged(obj);
    return !!(obj && typeof obj === 'object' && obj.__seedTag === SEED_TAG && obj.__seedRunId === runId);
  }

  function getSeedRuns() {
    try {
      const raw = getKey(SEED_RUNS_KEY);
      const arr = raw ? safeJsonParse(raw, []) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveSeedRuns(runs) {
    try {
      setKey(SEED_RUNS_KEY, Array.isArray(runs) ? runs : []);
    } catch (_) {}
  }

  function registerSeedRun(seedRunId, scenario, mode) {
    const runs = getSeedRuns();
    runs.push({ id: seedRunId, at: nowIso(), scenario: String(scenario || ''), mode: String(mode || '') });
    // garder les 20 derniers
    while (runs.length > 20) runs.shift();
    saveSeedRuns(runs);
  }

  function getLastSeedRunId() {
    const runs = getSeedRuns();
    return runs.length ? runs[runs.length - 1].id : null;
  }

  function backupViewFieldsConfig(seedRunId) {
    try {
      const raw = getKey('finaxis_view_fields_config');
      const prev = raw ? safeJsonParse(raw, null) : null;
      const mapRaw = getKey(SEED_VIEWFIELDS_BACKUP_KEY);
      const map = mapRaw ? safeJsonParse(mapRaw, {}) : {};
      map[seedRunId] = prev;
      setKey(SEED_VIEWFIELDS_BACKUP_KEY, map);
    } catch (_) {}
  }

  function restoreViewFieldsConfig(seedRunId) {
    try {
      const mapRaw = getKey(SEED_VIEWFIELDS_BACKUP_KEY);
      const map = mapRaw ? safeJsonParse(mapRaw, {}) : {};
      if (!map || typeof map !== 'object') return;
      const prev = map[seedRunId];
      if (prev == null) {
        // si c'était null/absent, supprimer la config
        try { if (typeof localStorage !== 'undefined') localStorage.removeItem('finaxis_view_fields_config'); } catch (_) {}
      } else {
        setKey('finaxis_view_fields_config', prev);
      }
      delete map[seedRunId];
      setKey(SEED_VIEWFIELDS_BACKUP_KEY, map);
    } catch (_) {}
  }

  function normSiret14(v) {
    const d = normDigits(v);
    return d.length === 14 ? d : d.padStart(14, '0').slice(-14);
  }

  function societeMatchesSiret(soc, siret14) {
    if (!soc) return false;
    const s = normDigits(soc.siret);
    return s && s.length === 14 && s === siret14;
  }

  /**
   * Supprime des sociétés par SIRET (ciblé), même si non taggées seed.
   * Nettoie:
   * - admin.societes + droits d'accès
   * - comptes établissement rattachés
   * - exercice actif si supprimé
   */
  async function deleteSocietesBySirets(sirets) {
    const dm = ensureDataManager();
    try { if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage(); } catch (_) {}

    const targets = (Array.isArray(sirets) ? sirets : [])
      .map(normSiret14)
      .filter((s) => /^\d{14}$/.test(s) && s !== '00000000000000');

    if (targets.length === 0) return { success: false, removedSocietes: 0, removedCompteEtablissement: 0, error: 'Aucun SIRET valide' };

    let removedSocietes = 0;
    let removedCompteEtablissement = 0;

    // 1) Supprimer comptes établissement liés (societeCodeInterne + siret => on teste les deux)
    try {
      if (Array.isArray(dm.comptesEtablissement)) {
        const kept = [];
        dm.comptesEtablissement.forEach((c) => {
          if (!c) return;
          const soc = dm.getSocieteByCodeInterne && c.societeCodeInterne ? dm.getSocieteByCodeInterne(c.societeCodeInterne) : null;
          const siretSoc = soc && soc.siret ? normDigits(soc.siret) : '';
          const shouldRemove = (siretSoc && targets.includes(siretSoc));
          if (shouldRemove) removedCompteEtablissement++;
          else kept.push(c);
        });
        dm.comptesEtablissement = kept;
      }
    } catch (_) {}

    // 2) Supprimer sociétés de tous les admins
    const admins = Array.isArray(dm.administrateurs) ? dm.administrateurs : [];
    admins.forEach((admin) => {
      if (!admin) return;
      if (Array.isArray(admin.societes)) {
        const before = admin.societes.length;
        admin.societes = admin.societes.filter((soc) => !targets.some((t) => societeMatchesSiret(soc, t)));
        removedSocietes += Math.max(0, before - admin.societes.length);
      }

      // Nettoyer droits d'accès
      if (Array.isArray(admin.droitsAccesSociete) && Array.isArray(admin.societes)) {
        const keepCodes = new Set(admin.societes.map((s) => (s && s.codeInterne) || '').filter(Boolean));
        admin.droitsAccesSociete = admin.droitsAccesSociete.filter((d) => d && keepCodes.has(d.societeCodeInterne));
      }

      // Recaler société courante si supprimée
      if (admin.societeCouranteCodeInterne && Array.isArray(admin.societes)) {
        const still = admin.societes.some((s) => s && s.codeInterne === admin.societeCouranteCodeInterne);
        if (!still) admin.societeCouranteCodeInterne = admin.societes[0] ? admin.societes[0].codeInterne : null;
      }
    });

    // 3) Sauvegarder
    try { if (typeof dm.saveToLocalStorage === 'function') dm.saveToLocalStorage(); } catch (_) {}

    return { success: true, removedSocietes, removedCompteEtablissement, sirets: targets };
  }

  function formatSocieteLabel(s) {
    if (!s) return 'Société';
    const nom = (s.raisonSociale && String(s.raisonSociale).trim()) ? String(s.raisonSociale).trim() : 'Société';
    const siret = s.siret ? normDigits(s.siret) : '';
    return nom + (siret ? (' — ' + siret) : '');
  }

  /**
   * Inventorie les données de test présentes (taggées) pour affichage avant suppression.
   * @param {{ runId?: string|null }} [options]
   * @returns {{
   *  runId: string|null,
   *  runs: Array,
   *  counts: Object,
   *  details: { admins: Array, societes: Array, exercices: Array, comptesEtablissement: Array, notifications: number, calendarReminders: number, viewFieldsConfigTagged: boolean }
   * }}
   */
  function listTestData(options) {
    options = options || {};
    const dm = ensureDataManager();
    const runId = options.runId || null;
    try { if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage(); } catch (_) {}

    const admins = Array.isArray(dm.administrateurs) ? dm.administrateurs : [];
    const comptesEtab = Array.isArray(dm.comptesEtablissement) ? dm.comptesEtablissement : [];
    const details = {
      admins: [],
      societes: [],
      exercices: [],
      comptesEtablissement: [],
      notifications: 0,
      calendarReminders: 0,
      viewFieldsConfigTagged: false
    };

    // Admins / sociétés / exercices
    admins.forEach((a) => {
      if (!a) return;
      if (isTaggedRun(a, runId)) {
        const email = normEmail((a.dirigeant && a.dirigeant.email) || a.username);
        details.admins.push({ id: a.id, email: email || a.username || 'admin', role: a.role || '' });
      }
      const societes = (a.getSocietes && typeof a.getSocietes === 'function') ? a.getSocietes() : (Array.isArray(a.societes) ? a.societes : []);
      (societes || []).forEach((s) => {
        if (!s) return;
        if (isTaggedRun(s, runId)) {
          details.societes.push({ codeInterne: s.codeInterne || '', label: formatSocieteLabel(s) });
        }
        (s.exercices || []).forEach((ex) => {
          if (!ex) return;
          if (isTaggedRun(ex, runId)) {
            details.exercices.push({ code: ex.codeExercice || ex.id || '', societe: formatSocieteLabel(s) });
          }
        });
      });
    });

    // Comptes établissement
    comptesEtab.forEach((c) => {
      if (!c) return;
      if (isTaggedRun(c, runId)) {
        details.comptesEtablissement.push({ id: c.id || '', email: normEmail(c.email || c.username), societeCodeInterne: c.societeCodeInterne || '' });
      }
    });

    // Notifications / rappels
    try {
      const rawN = getKey('notifications');
      const n = rawN ? safeJsonParse(rawN, []) : [];
      if (Array.isArray(n)) {
        details.notifications = n.filter((x) => x && x.__seedTag === SEED_TAG && (!runId || x.__seedRunId === runId)).length;
      }
    } catch (_) {}
    try {
      const rawR = getKey('calendarReminders');
      const r = rawR ? safeJsonParse(rawR, []) : [];
      if (Array.isArray(r)) {
        details.calendarReminders = r.filter((x) => x && x.__seedTag === SEED_TAG && (!runId || x.__seedRunId === runId)).length;
      }
    } catch (_) {}

    // ViewFields config taggée ?
    try {
      const raw = getKey('finaxis_view_fields_config');
      const cfg = raw ? safeJsonParse(raw, null) : null;
      details.viewFieldsConfigTagged = !!(cfg && cfg.__seedTag === SEED_TAG && (!runId || cfg.__seedRunId === runId));
    } catch (_) {}

    const counts = {
      admins: details.admins.length,
      societes: details.societes.length,
      exercices: details.exercices.length,
      comptesEtablissement: details.comptesEtablissement.length,
      notifications: details.notifications,
      calendarReminders: details.calendarReminders,
      viewFieldsConfigTagged: details.viewFieldsConfigTagged ? 1 : 0
    };

    return { runId, runs: getSeedRuns(), counts, details };
  }

  function normEmail(v) {
    return String(v || '').trim().toLowerCase();
  }

  function normDigits(v) {
    return String(v || '').replace(/\D/g, '');
  }

  function isoDate(y, m, d) {
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  }

  function safeJsonParse(raw, fallback) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function setKey(key, value) {
    try {
      if (typeof window.getActiveStorage === 'function') {
        const s = window.getActiveStorage();
        if (s && typeof s.setItem === 'function') {
          s.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
          return;
        }
      }
    } catch (_) {}
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    } catch (_) {}
  }

  function buildAdminAccountsPayloadFromDm(dm) {
    if (!dm) return null;
    try {
      var adminData = (dm.administrateurs || []).map(function (a) {
        return a && typeof a.toJSON === 'function' ? a.toJSON() : null;
      }).filter(Boolean);
      var compteEtabData = (dm.comptesEtablissement || []).map(function (c) {
        return c && typeof c.toJSON === 'function' ? c.toJSON() : null;
      }).filter(Boolean);
      return {
        administrateurs: adminData,
        comptesEtablissement: compteEtabData,
        viewFieldsConfig:
          dm.viewFieldsConfig != null && typeof dm.viewFieldsConfig === 'object'
            ? dm.viewFieldsConfig
            : null
      };
    } catch (_) {
      return null;
    }
  }

  var DEMO_OWNER_EMAIL_SEED = 'demo@demo.com';
  var DEMO_MA_SOCIETE_COLLAB_EMAILS_SEED = [
    'collaborateur@demo.com',
    'lucas.martin@demo.com',
    'sophie.bernard@demo.com',
    'karim.diallo@demo.com',
    'emma.petit@demo.com',
    'thomas.leroy@demo.com'
  ];

  function adminEmailFromRecordSeed(a) {
    return String(
      (a && (a.username || (a.dirigeant && a.dirigeant.email))) || ''
    )
      .trim()
      .toLowerCase();
  }

  /** Force createdBy sur le jeu démo (dirigeant demo@demo.com) avant synchro IndexedDB. */
  function repairDemoMaSocieteCreatedByInPayload(payload) {
    if (!payload || !Array.isArray(payload.administrateurs)) return 0;
    var owner = null;
    for (var i = 0; i < payload.administrateurs.length; i++) {
      var a0 = payload.administrateurs[i];
      if (a0 && adminEmailFromRecordSeed(a0) === DEMO_OWNER_EMAIL_SEED) {
        owner = a0;
        break;
      }
    }
    if (!owner || owner.id == null) return 0;
    var ownerId = String(owner.id);
    var roster = {};
    DEMO_MA_SOCIETE_COLLAB_EMAILS_SEED.forEach(function (e) {
      roster[e] = true;
    });
    var changed = 0;
    payload.administrateurs.forEach(function (a) {
      if (!a) return;
      if (adminEmailFromRecordSeed(a) === DEMO_OWNER_EMAIL_SEED) return;
      if (!roster[adminEmailFromRecordSeed(a)]) return;
      if (String(a.createdBy || '') !== ownerId) {
        a.createdBy = ownerId;
        changed++;
      }
      if (a.active === false) {
        a.active = true;
        changed++;
      }
    });
    return changed;
  }

  /** Aligne dataManager, cache API, localStorage et miroir IndexedDB React (adminMirror). */
  function syncAdminAccountsPayloadToReactHub(payload) {
    if (!payload || typeof payload !== 'object') return 0;
    var n = Array.isArray(payload.administrateurs) ? payload.administrateurs.length : 0;
    try {
      var serialized = JSON.stringify(payload);
      if (typeof localStorage !== 'undefined' && serialized.length <= 4 * 1024 * 1024) {
        localStorage.setItem('adminAccounts', serialized);
      }
    } catch (_) {}
    try {
      if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__) {
        window.__FINAXIS_API_CACHE__.adminAccounts = payload;
      }
    } catch (_) {}
    try {
      if (typeof window.__finaxisHubPrimaryPersistKey === 'function') {
        window.__finaxisHubPrimaryPersistKey('adminAccounts', payload);
      }
    } catch (_) {}
    return n;
  }

  /**
   * Le HUB React lit adminAccounts via IndexedDB (adminMirror) en priorité : après saveToLocalStorage
   * legacy, il faut resynchroniser ce miroir — pas seulement localStorage / __FINAXIS_API_CACHE__.
   * Garder aligné avec FINAXIS_CACHE_KEYS_AFTER_LEGACY_SEED (src/lib/storageKeys.js).
   */
  function invalidateReactFinaxisCacheAfterLegacySeed() {
    var keys = [
      'adminAccounts',
      'gestionCommerciale',
      'gestionCommerciale_numeros',
      'finaxis_notifications_v4',
      'finaxis_notif_settings',
      'finaxis_acces_externes_v1',
      'modificationHistory',
      'calendarReminders',
      'taxesImpotsEcheances',
      'calendarEcheanceStatuts',
      'workflows',
      'finaxis_view_fields_config',
      'notifications'
    ];
    try {
      if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__) {
        keys.forEach(function (k) {
          try {
            delete window.__FINAXIS_API_CACHE__[k];
          } catch (e) {}
        });
        keys.forEach(function (k) {
          if (k === 'adminAccounts') return;
          try {
            if (typeof localStorage === 'undefined') return;
            var raw = localStorage.getItem(k);
            if (!raw) return;
            window.__FINAXIS_API_CACHE__[k] = JSON.parse(raw);
          } catch (e2) {}
        });
      }
    } catch (e) {}
    var adminPayload = null;
    try {
      if (window.dataManager) adminPayload = buildAdminAccountsPayloadFromDm(window.dataManager);
    } catch (_) {}
    if (!adminPayload) {
      try {
        var rawAdmin = typeof localStorage !== 'undefined' ? localStorage.getItem('adminAccounts') : null;
        if (rawAdmin) adminPayload = JSON.parse(rawAdmin);
      } catch (_) {}
    }
    if (adminPayload) {
      try {
        repairDemoMaSocieteCreatedByInPayload(adminPayload);
      } catch (_) {}
    }
    var syncedAdminCount = syncAdminAccountsPayloadToReactHub(adminPayload);
    try {
      if (typeof window.__finaxisRepairDemoMaSociete === 'function') {
        window.__finaxisRepairDemoMaSociete();
      }
    } catch (_) {}
    try {
      if (window.dataManager && typeof window.dataManager.loadFromLocalStorage === 'function') {
        window.dataManager.loadFromLocalStorage();
      }
      if (window.dataManager && typeof window.dataManager.getCurrentAdministrateur === 'function') {
        var adm = window.dataManager.getCurrentAdministrateur();
        if (adm) window.currentAdmin = adm;
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('finaxis:dataSaved'));
      }
    } catch (e) {}
    return syncedAdminCount;
  }

  function getKey(key) {
    try {
      if (typeof window.getActiveStorage === 'function') {
        const s = window.getActiveStorage();
        if (s && typeof s.getItem === 'function') return s.getItem(key);
      }
    } catch (_) {}
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch (_) {}
    return null;
  }

  function randomSiret(prefix14Digits) {
    const base = (prefix14Digits || '').replace(/\D/g, '').slice(0, 12);
    const seed = base.padEnd(12, '0');
    const r = String(Math.floor(Math.random() * 100)).padStart(2, '0');
    const s = (seed + r).slice(0, 14);
    // éviter 000000...
    return s === '00000000000000' ? '12345678901234' : s;
  }

  function ensureDataManager() {
    const dm = typeof window !== 'undefined' ? window.dataManager : null;
    if (!dm) throw new Error('dataManager indisponible (scripts non chargés ?)'); // affiché par la page seed
    return dm;
  }

  function ensureClasses() {
    const missing = [];
    ['Societe', 'Exercice', 'Associe', 'Vehicule', 'Document', 'Client'].forEach((k) => {
      if (typeof window[k] === 'undefined') missing.push(k);
    });
    if (missing.length) throw new Error('Classes manquantes: ' + missing.join(', '));
  }

  function createReport(mode) {
    return {
      mode: mode || 'overwrite',
      created: { admins: 0, comptesEtablissement: 0, societes: 0, exercices: 0 },
      reused: { admins: 0, societes: 0, exercices: 0 },
      merged: { etablissements: 0, participations: 0, vehicules: 0, trajets: 0, documents: 0, clients: 0 },
      skipped: [],
      duplicates: []
    };
  }

  function findSocieteBySiret(dm, siret) {
    const ctx = findSocieteContextBySiret(dm, siret);
    return ctx ? ctx.soc : null;
  }

  function findSocieteContextBySiret(dm, siret) {
    const siretNorm = normSiret14(siret);
    if (!siretNorm || siretNorm.length !== 14 || siretNorm === '00000000000000') return null;
    for (const admin of (dm.administrateurs || [])) {
      const list = admin && admin.getSocietes ? admin.getSocietes() : (admin && Array.isArray(admin.societes) ? admin.societes : []);
      for (const soc of (list || [])) {
        if (!soc) continue;
        if (societeMatchesSiret(soc, siretNorm)) return { admin, soc, siretNorm };
      }
    }
    return null;
  }

  function resolveAdminForEnrich(dm) {
    try {
      const sessionId = getKey('currentUserId');
      if (sessionId) {
        const found = (dm.administrateurs || []).find(function (a) {
          return a && String(a.id) === String(sessionId);
        });
        if (found) return found;
      }
    } catch (_) {}
    const superA = (dm.administrateurs || []).find(function (a) {
      return a && (a.role === 'super-admin' || a.isSuperAdmin === true);
    });
    if (superA) return superA;
    return (dm.administrateurs || [])[0] || null;
  }

  function ensureAdmin(dm, args, report) {
    const email = normEmail(args.loginEmail || (args.dirigeant && args.dirigeant.email));
    const existing = typeof dm.findAdministrateurByEmail === 'function' ? dm.findAdministrateurByEmail(email) : null;
    if (existing) {
      report.reused.admins++;
      report.duplicates.push({ type: 'admin', key: email, action: 'réutilisé' });
      return existing;
    }
    const created = createAdmin(dm, args);
    report.created.admins++;
    return created;
  }

  function ensureSocieteForAdmin(dm, admin, societeData, report) {
    if (!admin || !societeData) return null;
    const wantedSiret = societeData.siret ? normDigits(societeData.siret) : '';
    const wantedName = String(societeData.raisonSociale || '').trim();
    const existingGlobal = wantedSiret ? findSocieteBySiret(dm, wantedSiret) : null;

    // Si la société existe déjà quelque part, on la réutilise (et on donne accès à l'admin si besoin)
    if (existingGlobal) {
      const list = admin.getSocietes ? admin.getSocietes() : (admin.societes || []);
      const has = (list || []).some((s) => s && s.codeInterne === existingGlobal.codeInterne);
      if (!has) {
        if (typeof admin.addSociete === 'function') {
          // ne marche que pour admin propriétaire (createdBy null)
          admin.addSociete(existingGlobal);
        } else {
          admin.societes = admin.societes || [];
          admin.societes.push(existingGlobal);
          admin.societeCouranteCodeInterne = existingGlobal.codeInterne || null;
        }
      }
      report.reused.societes++;
      report.duplicates.push({ type: 'societe', key: wantedSiret || wantedName, action: 'réutilisée' });
      return existingGlobal;
    }

    // Sinon, créer une nouvelle société + exercice(s)
    const soc = new window.Societe(wantedName || 'Société (Test)', wantedSiret || randomSiret('552100554000'));
    if (societeData.parametres && typeof societeData.parametres === 'object') {
      soc.parametres = {
        gestionSalaries: societeData.parametres.gestionSalaries || soc.parametres.gestionSalaries,
        etablissementsSecondaires: societeData.parametres.etablissementsSecondaires || soc.parametres.etablissementsSecondaires,
        filialesParticipations: societeData.parametres.filialesParticipations || soc.parametres.filialesParticipations
      };
    }
    if (societeData.exercice && societeData.exercice.dateDebut && societeData.exercice.dateFin) {
      const ex = new window.Exercice(societeData.exercice.dateDebut, societeData.exercice.dateFin);
      soc.ajouterExercice(ex);
      report.created.exercices++;
    }
    if (typeof admin.addSociete === 'function') admin.addSociete(soc);
    else {
      admin.societes = admin.societes || [];
      admin.societes.push(soc);
      admin.societeCouranteCodeInterne = soc.codeInterne || null;
    }
    report.created.societes++;
    return soc;
  }

  function ensureExercice(soc, dateDebut, dateFin, statut, report) {
    if (!soc) return null;
    const exNew = new window.Exercice(dateDebut, dateFin);
    if (statut && typeof exNew.setStatutDossier === 'function') exNew.setStatutDossier(statut);
    const code = exNew.codeExercice;
    const existing = typeof soc.trouverExerciceParCode === 'function' ? soc.trouverExerciceParCode(code) : null;
    if (existing) {
      report.reused.exercices++;
      report.duplicates.push({ type: 'exercice', key: code, action: 'réutilisé' });
      return existing;
    }
    soc.ajouterExercice(exNew);
    report.created.exercices++;
    return exNew;
  }

  function upsertArray(targetArr, incomingArr, keyFn, reportBucket, report) {
    const out = Array.isArray(targetArr) ? targetArr : [];
    const idx = new Map();
    out.forEach((item) => {
      const k = keyFn(item);
      if (k) idx.set(k, item);
    });
    (incomingArr || []).forEach((item) => {
      const k = keyFn(item);
      if (!k) return;
      if (idx.has(k)) {
        report.duplicates.push({ type: reportBucket, key: k, action: 'ignoré (déjà présent)' });
        return;
      }
      out.push(item);
      idx.set(k, item);
      if (report.merged && report.merged[reportBucket] != null) report.merged[reportBucket]++;
    });
    return out;
  }

  function setViewFieldsConfigSample(dm, seedRunId) {
    const cfg = {
      titles: { juridique: 'Juridique (Test)', social: 'Social (Test)', fiscal: 'Fiscal (Test)' },
      moduleTitles: {
        profile: 'Mon Profil (Test)',
        exercices: 'EXERCICES (Test)',
        diagnostic: '🔍 Diagnostic (Test)'
      },
      // ajouter 2 champs personnalisés, un par section
      juridique: Object.assign({}, (dm && dm.viewFieldsConfig && dm.viewFieldsConfig.juridique) || null, {
        numeroAG: { id: 'viewNumeroAG', type: 'string', default: '' }
      }),
      social: Object.assign({}, (dm && dm.viewFieldsConfig && dm.viewFieldsConfig.social) || null, {
        noteInterneRH: { id: 'noteInterneRH', type: 'string', default: '' }
      })
    };
    tag(cfg, seedRunId);
    dm.viewFieldsConfig = cfg;
    setKey('finaxis_view_fields_config', cfg);
  }

  function addNotificationsSample() {
    const notifications = [
      { id: 'n1', type: 'info', title: 'Bienvenue', message: 'Jeu de données de test chargé.', at: nowIso(), read: false, __seedTag: SEED_TAG },
      { id: 'n2', type: 'warning', title: 'Action requise', message: 'Vérifier les établissements.', at: nowIso(), read: false, __seedTag: SEED_TAG },
      { id: 'n3', type: 'success', title: 'OK', message: 'Synchronisation terminée.', at: nowIso(), read: true, __seedTag: SEED_TAG }
    ];
    setKey('notifications', notifications);
  }

  function addCalendarRemindersSample() {
    const reminders = [
      { id: 'r1', title: 'Déclaration TVA', date: isoDate(new Date().getFullYear(), 4, 20), type: 'fiscal', done: false, __seedTag: SEED_TAG },
      { id: 'r2', title: 'DSN', date: isoDate(new Date().getFullYear(), 5, 5), type: 'social', done: false, __seedTag: SEED_TAG },
      { id: 'r3', title: 'AG annuelle', date: isoDate(new Date().getFullYear(), 6, 30), type: 'juridique', done: true, __seedTag: SEED_TAG }
    ];
    setKey('calendarReminders', reminders);
  }

  function seedExerciceContent(ex, opts) {
    opts = opts || {};
    const year = new Date(ex.dateFin).getFullYear();
    const seedRunId = opts.seedRunId || null;

    // Juridique
    // Champs de base (souvent obligatoires dans la validation)
    ex.juridique.raisonSociale = (opts.raisonSociale || ex.juridique.raisonSociale || '').trim() || 'Société Test Complète';
    ex.juridique.siret = (opts.siret || ex.juridique.siret || '').toString().trim() || randomSiret('552100554000');
    ex.juridique.formeJuridique = opts.formeJuridique || 'SARL';
    ex.juridique.capitalSocial = opts.capitalSocial != null ? opts.capitalSocial : 25000;
    ex.juridique.adresse = opts.adresse || '12 Rue de la République';
    ex.juridique.codePostal = opts.codePostal || '75002';
    ex.juridique.ville = opts.ville || 'Paris';
    ex.juridique.setDateCreation ? ex.juridique.setDateCreation(isoDate(year - 3, 3, 15)) : (ex.juridique.dateCreation = isoDate(year - 3, 3, 15));
    ex.juridique.numeroRCS = 'RCS PARIS ' + String(Math.floor(100000 + Math.random() * 899999));
    ex.juridique.objetSocial = 'Conseil, audit, formation et services numériques.';
    ex.juridique.dureeSociete = 99;
    if (typeof ex.juridique.calculerDateFinSociete === 'function') ex.juridique.calculerDateFinSociete();
    // Bonus “complétion”
    ex.juridique.dateCloture = ex.juridique.dateCloture || '31/12';
    ex.juridique.numeroRCS = ex.juridique.numeroRCS || ('RCS ' + String(ex.juridique.siret || '').slice(0, 9));
    ex.juridique.enableAssocies = true;
    ex.juridique.enableEtablissements = true;
    ex.juridique.enableParticipations = true;
    ex.juridique.nombreEtablissements = 2;
    ex.juridique.nombreParticipations = 1;

    // Associés (2 physiques + 1 morale)
    const a1 = tag(new window.Associe(
      'M.',
      'DUPONT',
      'Jean',
      'jean.dupont@example.test',
      '0611223344',
      60,
      100,
      '8 Avenue Victor Hugo',
      '75116',
      'Paris',
      isoDate(year - 3, 4, 1),
      '',
      'Marié(e)',
      'Oui',
      'Voiture',
      'Peugeot',
      '308',
      'AA-123-AA',
      'Essence',
      isoDate(year - 2, 2, 10),
      45000,
      'Personnel',
      60,
      6,
      isoDate(year - 35, 7, 2),
      'Lyon',
      'Française',
      'CNI',
      '12AB34567',
      isoDate(year + 4, 12, 31),
      'Communauté réduite aux acquêts',
      'DUPONT',
      'Sophie',
      60,
      60,
      6000
    ), seedRunId);

    const a2 = tag(new window.Associe(
      'Mme',
      'MARTIN',
      'Claire',
      'claire.martin@example.test',
      '0677889900',
      40,
      100,
      '3 Rue des Lilas',
      '69006',
      'Lyon',
      isoDate(year - 3, 4, 1),
      '',
      'Célibataire',
      'Non',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      0,
      '',
      0,
      0,
      isoDate(year - 30, 11, 18),
      'Grenoble',
      'Française',
      'Passeport',
      'P1234567',
      isoDate(year + 6, 6, 30),
      '',
      '',
      '',
      40,
      40,
      4000
    ), seedRunId);

    const a3 = tag(new window.Associe(
      '',
      'HOLDING',
      'ALPHA',
      'contact@alpha-holding.example.test',
      '0155001122',
      10,
      100,
      '1 Place de la Bourse',
      '75002',
      'Paris',
      isoDate(year - 2, 1, 1),
      '',
      '',
      'Non',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      0,
      '',
      0,
      0,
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
      1000
    ), seedRunId);
    a3.typeAssocie = 'morale';
    a3.societeDenomination = 'ALPHA HOLDING';
    a3.societeForme = 'SAS';
    a3.societeSIREN = '812345678';
    a3.societeSIRET = randomSiret('812345678000');
    a3.societeAdresse = '1 Place de la Bourse';
    a3.societeCodePostal = '75002';
    a3.societeVille = 'Paris';
    a3.representantNom = 'LEFEVRE';
    a3.representantPrenom = 'Marc';
    a3.representantFonction = 'Président';

    // Documents associés (pour tester upload/listing)
    const d1 = tag(new window.Document('Kbis', 'Kbis', isoDate(year, 1, 15)), seedRunId);
    d1.fileName = `kbis_${ex.codeExercice}.pdf`;
    d1.fileSize = 245678;
    d1.url = 'https://example.test/kbis';
    a1.documents = [tag(new window.Document('CNI Jean Dupont', 'Justificatif', isoDate(year - 1, 12, 1)), seedRunId)];

    ex.juridique.associes = [a1, a2, a3];
    ex.juridique.nombreAssocies = ex.juridique.associes.length;

    // Établissements (avec codeInterne pour comptes établissement)
    const etab1 = {
      codeInterne: 'ETAB_PRINCIPAL_' + ex.codeExercice,
      denomination: (ex.juridique.raisonSociale || 'Société') + ' — Siège',
      siret: (ex.juridique.siret || '').replace(/\D/g, '').slice(0, 14) || randomSiret('552100554000'),
      adresse: ex.juridique.adresse,
      codePostal: ex.juridique.codePostal,
      ville: ex.juridique.ville,
      __seedTag: SEED_TAG,
      __seedRunId: seedRunId
    };
    const etab2 = {
      codeInterne: 'ETAB_SECONDAIRE_' + ex.codeExercice,
      denomination: (ex.juridique.raisonSociale || 'Société') + ' — Agence',
      siret: randomSiret('552100554000'),
      adresse: '5 Rue de Strasbourg',
      codePostal: '31000',
      ville: 'Toulouse',
      __seedTag: SEED_TAG,
      __seedRunId: seedRunId
    };
    ex.juridique.etablissementsSecondaires = [etab1, etab2];

    // Participations
    ex.juridique.participations = [
      {
        societe: 'BETA SERVICES',
        forme: 'SAS',
        siren: '923456781',
        siret: randomSiret('923456781000'),
        pourcentageCapital: 25,
        pourcentageVote: 25,
        role: 'Participation minoritaire',
        __seedTag: SEED_TAG,
        __seedRunId: seedRunId
      }
    ];

    // Véhicules : DEMO_VEHICULES_COUNT fiches complètes (dirigeant + associés)
    ex.juridique.vehicules = buildDemoVehiculesBulk(seedRunId, year, ex.juridique.associes, DEMO_VEHICULES_COUNT);
    const vDir = ex.juridique.vehicules[0] || null;
    const vA1 = ex.juridique.vehicules[1] || vDir;

    // Documents société/exercice
    ex.juridique.documents = [d1, tag(new window.Document('Statuts', 'Statuts', isoDate(year - 3, 3, 15)), seedRunId)];

    // Trajets (frais km) : format libre, mais stable pour l’UI
    ex.juridique.trajets = [
      {
        id: 'tr_' + ex.codeExercice + '_1',
        date: isoDate(year, 2, 12),
        depart: 'Paris',
        arrivee: 'Lille',
        km: 225,
        motif: 'Rendez-vous client',
        vehiculeCodeInterne: vDir && vDir.codeInterne,
        taux: 0.62,
        montant: 139.5,
        creeLe: nowIso(),
        __seedTag: SEED_TAG,
        __seedRunId: seedRunId
      },
      {
        id: 'tr_' + ex.codeExercice + '_2',
        date: isoDate(year, 2, 20),
        depart: 'Paris',
        arrivee: 'Reims',
        km: 144,
        motif: 'Déplacement interne',
        vehiculeCodeInterne: vA1 && vA1.codeInterne,
        taux: 0.62,
        montant: 89.28,
        creeLe: nowIso(),
        __seedTag: SEED_TAG,
        __seedRunId: seedRunId
      }
    ];
    ex.juridique.trajetsParDate = {};
    ex.juridique.trajets.forEach((t) => {
      const k = t.date;
      if (!ex.juridique.trajetsParDate[k]) ex.juridique.trajetsParDate[k] = [];
      ex.juridique.trajetsParDate[k].push(t);
    });

    // Social
    ex.social.numeroURSSAF = 'URSSAF-' + String(Math.floor(100000 + Math.random() * 899999));
    ex.social.numeroSIRET = etab1.siret;
    ex.social.codeNAF = '6201Z';
    ex.social.libelleNAF = 'Programmation informatique';
    ex.social.conventionCollective = 'Syntec';
    ex.social.codeIDCC = '1486';
    ex.social.dateApplicationConvention = isoDate(year - 2, 1, 1);
    ex.social.nombreSalaries = 8;
    ex.social.nombreCDI = 7;
    ex.social.nombreCDD = 1;
    ex.social.nombreTempsPlein = 6;
    ex.social.nombreTempsPartiel = 2;
    ex.social.effectifMoyen = 7.4;
    ex.social.masseSalarialeAnnuelle = 420000;
    ex.social.chargesSociales = 165000;
    ex.social.tauxCharges = 39.3;
    ex.social.caisseRetraite = ex.social.caisseRetraite || 'AGIRC-ARRCO';
    ex.social.numeroCaisseRetraite = ex.social.numeroCaisseRetraite || 'CR-' + String(Math.floor(100000 + Math.random() * 899999));
    ex.social.mutuelleSante = ex.social.mutuelleSante || 'Mutuelle Générale';
    ex.social.numeroMutuelle = ex.social.numeroMutuelle || 'MUT-' + String(Math.floor(100000 + Math.random() * 899999));
    ex.social.medecineduTravail = 'AST Santé Travail';
    ex.social.dateDerniereDUER = isoDate(year, 1, 10);
    ex.social.tauxAccidentTravail = 1.2;
    ex.social.nombreAccidentsTravail = 0;
    ex.social.dureeTravailHebdo = 35;
    ex.social.joursCongesPayes = 25;
    ex.social.commentairesSocial = 'Données de test: convention et effectifs cohérents.';

    // Fiscal
    ex.fiscal.numeroTVA = 'FR' + String(Math.floor(10 + Math.random() * 89)) + '552100554';
    ex.fiscal.regimeFiscal = 'IS';
    ex.fiscal.typeImpot = 'Impôt sur les sociétés';
    ex.fiscal.categorieRevenu = 'BIC';
    ex.fiscal.regimeTVA = 'Réel normal';
    ex.fiscal.jourDepotTVA = '19';
    ex.fiscal.centreImpots = 'SIE Paris Centre';
    ex.fiscal.commentaireFiscal = 'Jeu de test: TVA + IS.';
    ex.fiscal.observationsFiscal = 'À vérifier: dates de dépôt selon période.';

    // Champs personnalisés potentiels (si gestion des champs activée)
    ex.juridique.numeroAG = 'AG-' + ex.codeExercice;
    ex.social.noteInterneRH = 'Note RH ' + ex.codeExercice;
  }

  function fillMissingRequiredFromIncoming(targetEx, incomingEx) {
    if (!targetEx || !incomingEx) return;
    // Juridique
    const tj = targetEx.juridique || {};
    const ij = incomingEx.juridique || {};
    const setIfEmpty = (obj, k, v) => {
      if (obj[k] == null || String(obj[k]).trim() === '' || obj[k] === 0) obj[k] = v;
    };
    [
      'raisonSociale',
      'siret',
      'formeJuridique',
      'capitalSocial',
      'adresse',
      'codePostal',
      'ville',
      'dateCreation',
      'numeroRCS'
    ].forEach((k) => setIfEmpty(tj, k, ij[k]));
    // Fiscal (souvent obligatoire)
    const tf = targetEx.fiscal || {};
    const ifi = incomingEx.fiscal || {};
    [
      'numeroTVA',
      'regimeFiscal',
      'typeImpot',
      'categorieRevenu',
      'regimeTVA',
      'jourDepotTVA',
      'centreImpots'
    ].forEach((k) => setIfEmpty(tf, k, ifi[k]));
    // Social (optionnel mais utile)
    const ts = targetEx.social || {};
    const isoc = incomingEx.social || {};
    ['numeroURSSAF', 'numeroSIRET', 'codeNAF', 'libelleNAF', 'conventionCollective', 'codeIDCC'].forEach((k) =>
      setIfEmpty(ts, k, isoc[k])
    );
  }

  function seedClients(soc) {
    if (!soc) return;
    soc.clients = [
      tag(new window.Client('ACME', 'entreprise', 'ACME France', 'SAS', '784512369', randomSiret('784512369000'), 'RCS Paris 784 512 369', 'Mme Lemoine', 'contact@acme.example.test', '0144556677', '10 Rue du Marché', '75010', 'Paris', 'FR12784512369', 0, 'Client prioritaire'), soc.__seedRunId || null),
      tag(new window.Client('Durand', 'particulier', '', '', '', '', '', 'M. Durand', 'durand@example.test', '0601020304', '2 Rue des Écoles', '33000', 'Bordeaux', '', 5, 'Remise 5%'), soc.__seedRunId || null)
    ];
  }

  function mergeClients(soc, report) {
    if (!soc) return;
    const incoming = [
      tag(new window.Client('ACME', 'entreprise', 'ACME France', 'SAS', '784512369', randomSiret('784512369000'), 'RCS Paris 784 512 369', 'Mme Lemoine', 'contact@acme.example.test', '0144556677', '10 Rue du Marché', '75010', 'Paris', 'FR12784512369', 0, 'Client prioritaire'), soc.__seedRunId || null),
      tag(new window.Client('Durand', 'particulier', '', '', '', '', '', 'M. Durand', 'durand@example.test', '0601020304', '2 Rue des Écoles', '33000', 'Bordeaux', '', 5, 'Remise 5%'), soc.__seedRunId || null)
    ];
    soc.clients = upsertArray(
      Array.isArray(soc.clients) ? soc.clients : [],
      incoming,
      (c) => (c && (c.siret || c.siren || c.email || c.nom) ? String(c.siret || c.siren || c.email || c.nom).trim().toLowerCase() : ''),
      'clients',
      report
    );
  }

  function markSessionForAdmin(admin) {
    if (!admin || !admin.id) return;
    setKey('isLoggedIn', 'true');
    setKey('currentUserId', admin.id);
    setKey('currentCompteEtablissementId', '');
    setKey('currentUserType', 'administrateur');
    setKey('currentUser', (admin.dirigeant && typeof admin.dirigeant.getNomComplet === 'function') ? admin.dirigeant.getNomComplet() : (admin.username || 'Utilisateur'));
    setKey('lastLoginTime', nowIso());
  }

  function createAdmin(dm, args) {
    const res = dm.createAdministrateur(
      args.loginEmail,
      args.password,
      args.dirigeant,
      args.societe,
      args.role || 'user'
    );
    if (!res || !res.success) throw new Error((res && res.error) || 'Échec createAdministrateur');
    return res.admin;
  }

  function createSocieteWithExercises(raisonSociale, siret, exercices) {
    const soc = new window.Societe(raisonSociale, siret);
    (exercices || []).forEach((ex) => soc.ajouterExercice(ex));
    return soc;
  }

  async function seedMinimal(options) {
    const seedRunId = newSeedRunId();
    registerSeedRun(seedRunId, 'minimal', options.merge ? 'merge' : 'overwrite');
    backupViewFieldsConfig(seedRunId);
    const dm = ensureDataManager();
    ensureClasses();
    options = options || {};
    const report = createReport(options.merge ? 'merge' : 'overwrite');

    if (!options.merge && typeof dm.clearAll === 'function') await dm.clearAll(true);
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const year = new Date().getFullYear();
    const admin = options.merge
      ? ensureAdmin(dm, {
          loginEmail: 'superadmin@demba.com',
          password: 'SuperAdmin2024!',
          role: 'super-admin',
          dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000' },
          societe: null
        }, report)
      : createAdmin(dm, {
      loginEmail: 'superadmin@demba.com',
      password: 'SuperAdmin2024!',
      role: 'super-admin',
      dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000' },
      societe: {
        raisonSociale: 'FINAXIS CONSEIL',
        siret: randomSiret('552100554000'),
        parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
        exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
      }
    });
    tag(admin, seedRunId);
    if (!options.merge) report.created.admins = 1;

    // Remplir l’exercice actif
    const soc = options.merge
      ? ensureSocieteForAdmin(dm, admin, {
          raisonSociale: 'FINAXIS CONSEIL',
          siret: randomSiret('552100554000'),
          parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
          exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
        }, report)
      : (admin.getSocieteCourante ? admin.getSocieteCourante() : (admin.societe || null));
    tag(soc, seedRunId);
    // Tagger exercices existants de cette société (au moins l'actif) si créés par seed
    try {
      const ex0 = soc && soc.getExerciceActif ? soc.getExerciceActif() : null;
      if (ex0) tag(ex0, seedRunId);
    } catch (_) {}

    const ex = soc && soc.getExerciceActif ? soc.getExerciceActif() : null;
    if (ex) {
      if (options.merge) {
        const exIncoming = new window.Exercice(ex.dateDebut, ex.dateFin);
        seedExerciceContent(exIncoming, { formeJuridique: 'SARL', seedRunId: seedRunId });
        // Compléter les champs manquants (sans écraser les existants)
        fillMissingRequiredFromIncoming(ex, exIncoming);
        // Fusion douce (sans écraser): on ne remplit que si vide, et on merge les tableaux
        ex.juridique.formeJuridique = ex.juridique.formeJuridique || exIncoming.juridique.formeJuridique;
        ex.juridique.adresse = ex.juridique.adresse || exIncoming.juridique.adresse;
        ex.juridique.codePostal = ex.juridique.codePostal || exIncoming.juridique.codePostal;
        ex.juridique.ville = ex.juridique.ville || exIncoming.juridique.ville;
        ex.juridique.objetSocial = ex.juridique.objetSocial || exIncoming.juridique.objetSocial;
        ex.juridique.documents = upsertArray(ex.juridique.documents || [], exIncoming.juridique.documents || [], (d) => (d && d.codeInterne) || '', 'documents', report);
        ex.juridique.vehicules = upsertArray(ex.juridique.vehicules || [], exIncoming.juridique.vehicules || [], (v) => (v && (v.immatriculation || v.codeInterne) ? String(v.immatriculation || v.codeInterne).toLowerCase() : ''), 'vehicules', report);
        ex.juridique.trajets = upsertArray(ex.juridique.trajets || [], exIncoming.juridique.trajets || [], (t) => (t && t.id) || '', 'trajets', report);
        ex.juridique.etablissementsSecondaires = upsertArray(ex.juridique.etablissementsSecondaires || [], exIncoming.juridique.etablissementsSecondaires || [], (e) => (e && (normDigits(e.siret) || e.codeInterne) ? (normDigits(e.siret) || String(e.codeInterne)) : ''), 'etablissements', report);
        ex.juridique.participations = upsertArray(ex.juridique.participations || [], exIncoming.juridique.participations || [], (p) => (p && (normDigits(p.siret) || (p.siren && p.societe)) ? (normDigits(p.siret) || (String(p.siren) + '_' + String(p.societe))) : ''), 'participations', report);
        mergeClients(soc, report);
      } else {
        seedExerciceContent(ex, { formeJuridique: 'SARL', seedRunId: seedRunId });
        seedClients(soc);
      }
    }

    // Config champs / rappels / notifications
    setViewFieldsConfigSample(dm, seedRunId);
    addNotificationsSample();
    addCalendarRemindersSample();

    // Les sociétés TEST doivent être "comme les sociétés créées" : on retire le tagging seed
    // de l'objet société, sans toucher aux contenus (pour ne pas casser le reste du seed).
    try { if (soc) stripSeedFieldsFromObject(soc); } catch (_) {}

    markSessionForAdmin(admin);
    dm.saveToLocalStorage();

    return {
      scenario: 'minimal',
      report,
      comptes: [{ email: 'superadmin@demba.com', password: 'SuperAdmin2024!', role: admin.role }],
      societes: soc ? [soc.raisonSociale] : []
    };
  }

  async function seedFull(options) {
    const seedRunId = newSeedRunId();
    registerSeedRun(seedRunId, 'complet', options.merge ? 'merge' : 'overwrite');
    backupViewFieldsConfig(seedRunId);
    const dm = ensureDataManager();
    ensureClasses();
    options = options || {};
    const report = createReport(options.merge ? 'merge' : 'overwrite');

    if (!options.merge && typeof dm.clearAll === 'function') await dm.clearAll(true);
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const year = new Date().getFullYear();
    const admin = options.merge
      ? ensureAdmin(dm, {
          loginEmail: 'superadmin@demba.com',
          password: 'SuperAdmin2024!',
          role: 'super-admin',
          dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000', adresse: '1 Rue Centrale', codePostal: '75001', ville: 'Paris', estAssocie: true },
          societe: null
        }, report)
      : createAdmin(dm, {
          loginEmail: 'superadmin@demba.com',
          password: 'SuperAdmin2024!',
          role: 'super-admin',
          dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000', adresse: '1 Rue Centrale', codePostal: '75001', ville: 'Paris', estAssocie: true },
          societe: {
            raisonSociale: 'FINAXIS CONSEIL',
            siret: randomSiret('552100554000'),
            parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
            exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
          }
        });
    tag(admin, seedRunId);
    if (!options.merge) report.created.admins = 1;

    const soc1 = options.merge
      ? ensureSocieteForAdmin(dm, admin, {
          raisonSociale: 'FINAXIS CONSEIL',
          siret: randomSiret('552100554000'),
          parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
          exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
        }, report)
      : admin.getSocieteCourante();
    tag(soc1, seedRunId);
    try { const exA = soc1 && soc1.getExerciceActif ? soc1.getExerciceActif() : null; if (exA) tag(exA, seedRunId); } catch (_) {}

    const ex1 = soc1 && soc1.getExerciceActif ? soc1.getExerciceActif() : null;
    if (ex1) {
      if (options.merge) {
        const incoming = new window.Exercice(ex1.dateDebut, ex1.dateFin);
        seedExerciceContent(incoming, { formeJuridique: 'SARL', capitalSocial: 25000, ville: 'Paris', seedRunId: seedRunId });
        fillMissingRequiredFromIncoming(ex1, incoming);
        ex1.juridique.documents = upsertArray(ex1.juridique.documents || [], incoming.juridique.documents || [], (d) => (d && d.codeInterne) || '', 'documents', report);
        ex1.juridique.vehicules = upsertArray(ex1.juridique.vehicules || [], incoming.juridique.vehicules || [], (v) => (v && (v.immatriculation || v.codeInterne) ? String(v.immatriculation || v.codeInterne).toLowerCase() : ''), 'vehicules', report);
        ex1.juridique.trajets = upsertArray(ex1.juridique.trajets || [], incoming.juridique.trajets || [], (t) => (t && t.id) || '', 'trajets', report);
        ex1.juridique.etablissementsSecondaires = upsertArray(ex1.juridique.etablissementsSecondaires || [], incoming.juridique.etablissementsSecondaires || [], (e) => (e && (normDigits(e.siret) || e.codeInterne) ? (normDigits(e.siret) || String(e.codeInterne)) : ''), 'etablissements', report);
        ex1.juridique.participations = upsertArray(ex1.juridique.participations || [], incoming.juridique.participations || [], (p) => (p && (normDigits(p.siret) || (p.siren && p.societe)) ? (normDigits(p.siret) || (String(p.siren) + '_' + String(p.societe))) : ''), 'participations', report);
        mergeClients(soc1, report);
      } else {
        seedExerciceContent(ex1, { formeJuridique: 'SARL', capitalSocial: 25000, ville: 'Paris', seedRunId: seedRunId });
        seedClients(soc1);
      }
    }

    // Ajouter 2e exercice (clôturé) pour tester navigation / clôture
    const exPrev = soc1 ? ensureExercice(soc1, isoDate(year - 1, 1, 1), isoDate(year - 1, 12, 31), 'cloture', report) : null;
    if (exPrev) tag(exPrev, seedRunId);
    if (exPrev && (!options.merge || report.duplicates.findIndex((d) => d.type === 'exercice' && d.key === exPrev.codeExercice) === -1)) {
      seedExerciceContent(exPrev, { formeJuridique: 'SARL', capitalSocial: 20000, ville: 'Paris', seedRunId: seedRunId });
    }
    if (soc1 && ex1 && typeof soc1.setExerciceActif === 'function') soc1.setExerciceActif(ex1.id);

    // 2e société (autre forme) + exercice
    const siret2 = randomSiret('662200661000');
    const soc2 = options.merge
      ? ensureSocieteForAdmin(dm, admin, {
          raisonSociale: 'FINAXIS LOGISTIQUE',
          siret: siret2,
          parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Non' },
          exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
        }, report)
      : (function () {
          const ex2 = new window.Exercice(isoDate(year, 1, 1), isoDate(year, 12, 31));
          ex2.juridique.raisonSociale = 'FINAXIS LOGISTIQUE';
          ex2.juridique.siret = siret2;
          seedExerciceContent(ex2, { formeJuridique: 'SAS', capitalSocial: 80000, ville: 'Marseille', codePostal: '13002', adresse: '20 Quai du Port', seedRunId: seedRunId });
          const s = createSocieteWithExercises('FINAXIS LOGISTIQUE', ex2.juridique.siret, [ex2]);
          s.parametres = { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Non' };
          admin.addSociete(s);
          seedClients(s);
          report.created.societes++;
          report.created.exercices++;
          return s;
        })();
    tag(soc2, seedRunId);
    try { const exB = soc2 && soc2.getExerciceActif ? soc2.getExerciceActif() : null; if (exB) tag(exB, seedRunId); } catch (_) {}
    if (options.merge && soc2) {
      const ex2a = soc2.getExerciceActif ? soc2.getExerciceActif() : null;
      if (ex2a) {
        const incoming2 = new window.Exercice(ex2a.dateDebut, ex2a.dateFin);
        incoming2.juridique.raisonSociale = 'FINAXIS LOGISTIQUE';
        incoming2.juridique.siret = siret2;
        seedExerciceContent(incoming2, { formeJuridique: 'SAS', capitalSocial: 80000, ville: 'Marseille', codePostal: '13002', adresse: '20 Quai du Port', seedRunId: seedRunId });
        ex2a.juridique.documents = upsertArray(ex2a.juridique.documents || [], incoming2.juridique.documents || [], (d) => (d && d.codeInterne) || '', 'documents', report);
        mergeClients(soc2, report);
      }
    }

    // Créer un utilisateur "Ma Société" (createdBy) qui partage les sociétés du super-admin
    const user = options.merge
      ? ensureAdmin(dm, {
          loginEmail: 'user1@finaxis.example.test',
          password: 'User2026!ok',
          role: 'user',
          dirigeant: { titre: 'Mme', nom: 'NDIAYE', prenom: 'Awa', email: 'user1@finaxis.example.test', telephone: '0700000001' },
          societe: { societeRef: soc1 }
        }, report)
      : createAdmin(dm, {
          loginEmail: 'user1@finaxis.example.test',
          password: 'User2026!ok',
          role: 'user',
          dirigeant: { titre: 'Mme', nom: 'NDIAYE', prenom: 'Awa', email: 'user1@finaxis.example.test', telephone: '0700000001' },
          societe: { societeRef: soc1 } // partage
        });
    if (!options.merge) report.created.admins++;
    tag(user, seedRunId);
    user.createdBy = admin.id;
    user.permissions = ['profile', 'juridique', 'social', 'fiscal', 'associes', 'vehicules', 'etablissements', 'participations', 'fraisKilometriques'];
    user.societeCouranteCodeInterne = soc1.codeInterne;
    user.ajouterDroitAccesPartage(soc1.codeInterne, admin.id);
    user.ajouterDroitAccesPartage(soc2.codeInterne, admin.id);

    // Créer un compte établissement rattaché à l’établissement de l’exercice actif de soc1
    const etab = (ex1.juridique.etablissementsSecondaires || [])[1] || (ex1.juridique.etablissementsSecondaires || [])[0];
    if (etab && etab.codeInterne) {
      const login = 'etab1@finaxis.example.test';
      const existsCE = typeof dm.findCompteEtablissementByEmail === 'function' ? dm.findCompteEtablissementByEmail(login) : null;
      if (existsCE) {
        report.duplicates.push({ type: 'compteEtablissement', key: login, action: 'ignoré (déjà présent)' });
      } else {
        const cr = dm.createCompteEtablissement(
          login,
          'Etab2026!ok',
          'BA',
          'Ibrahima',
          login,
          etab.codeInterne,
          soc1.codeInterne,
          ex1.id
        );
        try { if (cr && cr.compte) tag(cr.compte, seedRunId); } catch (_) {}
        report.created.comptesEtablissement++;
      }
    }

    // Audit + config + rappels
    setViewFieldsConfigSample(dm, seedRunId);
    addNotificationsSample();
    addCalendarRemindersSample();

    // Un-Tagger les sociétés TEST FINAXIS : même structure qu'une société "créée".
    try {
      if (soc1) stripSeedFieldsFromObject(soc1);
      if (soc2) stripSeedFieldsFromObject(soc2);
    } catch (_) {}

    markSessionForAdmin(admin);
    dm.saveToLocalStorage();

    return {
      scenario: 'complet',
      report,
      comptes: [
        { email: 'superadmin@demba.com', password: 'SuperAdmin2024!', role: admin.role },
        { email: 'user1@finaxis.example.test', password: 'User2026!ok', role: user.role },
        { email: 'etab1@finaxis.example.test', password: 'Etab2026!ok', role: 'compteEtablissement' }
      ],
      societes: [soc1.raisonSociale, soc2.raisonSociale]
    };
  }

  async function seedEdgeCases(options) {
    const seedRunId = newSeedRunId();
    registerSeedRun(seedRunId, 'cas-limites', options.merge ? 'merge' : 'overwrite');
    backupViewFieldsConfig(seedRunId);
    const dm = ensureDataManager();
    ensureClasses();
    options = options || {};
    const report = createReport(options.merge ? 'merge' : 'overwrite');

    if (!options.merge && typeof dm.clearAll === 'function') await dm.clearAll(true);
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const year = new Date().getFullYear();
    const admin = options.merge
      ? ensureAdmin(dm, {
          loginEmail: 'superadmin@demba.com',
          password: 'SuperAdmin2024!',
          role: 'super-admin',
          dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000' },
          societe: null
        }, report)
      : createAdmin(dm, {
          loginEmail: 'superadmin@demba.com',
          password: 'SuperAdmin2024!',
          role: 'super-admin',
          dirigeant: { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000' },
          societe: {
            raisonSociale: 'SOCIÉTÉ TEST LIMITES',
            siret: randomSiret('771100770000'),
            parametres: { gestionSalaries: 'Non', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
            exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
          }
        });
    tag(admin, seedRunId);
    if (!options.merge) report.created.admins = 1;

    const soc = options.merge
      ? ensureSocieteForAdmin(dm, admin, {
          raisonSociale: 'SOCIÉTÉ TEST LIMITES',
          siret: randomSiret('771100770000'),
          parametres: { gestionSalaries: 'Non', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui' },
          exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
        }, report)
      : admin.getSocieteCourante();
    tag(soc, seedRunId);
    try { const exC = soc && soc.getExerciceActif ? soc.getExerciceActif() : null; if (exC) tag(exC, seedRunId); } catch (_) {}

    const ex = soc.getExerciceActif();
    if (!options.merge) seedExerciceContent(ex, { formeJuridique: 'EURL', capitalSocial: 1, ville: 'Nanterre', codePostal: '92000', adresse: '1 Avenue des Tests', seedRunId: seedRunId });

    // Cas limites: valeurs manquantes / doublons / formats
    ex.juridique.emailContact = 'email-invalide'; // champ custom potentiellement géré par UI
    ex.social.nombreSalaries = 0;
    ex.social.nombreCDI = 0;
    ex.social.nombreCDD = 0;
    ex.fiscal.jourDepotTVA = '31';

    // S'assurer que les tableaux existent (cas merge avec données partielles)
    ex.juridique.etablissementsSecondaires = ex.juridique.etablissementsSecondaires || [];
    ex.juridique.participations = ex.juridique.participations || [];
    ex.juridique.trajets = ex.juridique.trajets || [];
    ex.juridique.trajetsParDate = ex.juridique.trajetsParDate || {};

    ex.juridique.etablissementsSecondaires.push({
      codeInterne: 'ETAB_DOUBLON',
      denomination: 'Etablissement Doublon',
      siret: ex.juridique.etablissementsSecondaires[0] ? ex.juridique.etablissementsSecondaires[0].siret : randomSiret('771100770000'),
      adresse: '',
      codePostal: '',
      ville: '',
      __seedTag: SEED_TAG,
      __seedRunId: seedRunId
    });
    ex.juridique.participations.push({
      societe: '',
      forme: '',
      siren: '000000000',
      siret: '00000000000000',
      pourcentageCapital: 0,
      pourcentageVote: 0,
      role: '',
      __seedTag: SEED_TAG,
      __seedRunId: seedRunId
    });

    // Trajet extrême (0 km, montant 0)
    ex.juridique.trajets.push({
      id: 'tr_' + ex.codeExercice + '_edge',
      date: isoDate(year, 3, 1),
      depart: '',
      arrivee: '',
      km: 0,
      motif: 'Test 0',
      vehiculeCodeInterne: (ex.juridique.vehicules[0] || {}).codeInterne || null,
      taux: 0,
      montant: 0,
      creeLe: nowIso(),
      __seedTag: SEED_TAG,
      __seedRunId: seedRunId
    });
    ex.juridique.trajetsParDate[isoDate(year, 3, 1)] = [ex.juridique.trajets[ex.juridique.trajets.length - 1]];

    setViewFieldsConfigSample(dm, seedRunId);
    addNotificationsSample();
    addCalendarRemindersSample();

    // Un-Tagger la société "SOCIÉTÉ TEST LIMITES"
    try { if (soc) stripSeedFieldsFromObject(soc); } catch (_) {}

    markSessionForAdmin(admin);
    dm.saveToLocalStorage();

    return {
      scenario: 'cas-limites',
      report,
      comptes: [{ email: 'superadmin@demba.com', password: 'SuperAdmin2024!', role: admin.role }],
      societes: [soc.raisonSociale]
    };
  }

  // ============================================================================
  // SEED DEMO — Compte demo@demo.com, jeu de données EXHAUSTIF (toutes vues + tous champs)
  // ============================================================================

  function makeAssocie(seedRunId, fields) {
    const a = new window.Associe(
      fields.titre || '',
      fields.nom || '',
      fields.prenom || '',
      fields.email || '',
      fields.telephone || '',
      fields.nombreParts || 0,
      fields.montantParts || 0,
      fields.adresse || '',
      fields.codePostal || '',
      fields.ville || '',
      fields.dateEntree || '',
      fields.dateSortie || ''
    );
    Object.assign(a, {
      etatCivil: fields.etatCivil || '',
      dateNaissance: fields.dateNaissance || '',
      lieuNaissance: fields.lieuNaissance || '',
      nationalite: fields.nationalite || '',
      typePieceIdentite: fields.typePieceIdentite || '',
      numeroPieceIdentite: fields.numeroPieceIdentite || '',
      expirationPieceIdentite: fields.expirationPieceIdentite || '',
      regimeMatrimonial: fields.regimeMatrimonial || '',
      conjointNom: fields.conjointNom || '',
      conjointPrenom: fields.conjointPrenom || '',
      pourcentageCapital: parseFloat(fields.pourcentageCapital) || 0,
      pourcentageDroitsVote: parseFloat(fields.pourcentageDroitsVote) || 0,
      valeurTotaleParts: parseFloat(fields.valeurTotaleParts) || 0,
      typeAssocie: fields.typeAssocie || 'physique',
      societeDenomination: fields.societeDenomination || '',
      societeForme: fields.societeForme || '',
      societeSIREN: fields.societeSIREN || '',
      societeSIRET: fields.societeSIRET || '',
      societeAdresse: fields.societeAdresse || '',
      societeCodePostal: fields.societeCodePostal || '',
      societeVille: fields.societeVille || '',
      representantNom: fields.representantNom || '',
      representantPrenom: fields.representantPrenom || '',
      representantFonction: fields.representantFonction || '',
      associeLiens: fields.associeLiens || [],
      associeLie: !!(fields.associeLiens && fields.associeLiens.length),
      renseignerIdConjoint: fields.renseignerIdConjoint != null ? fields.renseignerIdConjoint : true,
      documents: fields.documents || []
    });
    return tag(a, seedRunId);
  }

  function makeVehicule(seedRunId, fields) {
    const v = new window.Vehicule(fields.immatriculation || '', fields.marque || '', fields.modele || '');
    Object.assign(v, {
      typeVehicule: fields.typeVehicule || 'Voiture',
      energieVehicule: fields.energieVehicule || 'Essence',
      dateAchatVehicule: fields.dateAchatVehicule || '',
      kilometrageVehicule: parseInt(fields.kilometrageVehicule) || 0,
      proprietaireVehicule: fields.proprietaireVehicule || 'Personnel',
      usageProPourcent: parseInt(fields.usageProPourcent) || 0,
      puissanceFiscaleCV: parseInt(fields.puissanceFiscaleCV) || 0,
      dateDebutRemboursementFraisKm: fields.dateDebutRemboursementFraisKm || '',
      proprietaireAssocieCodeInterne: fields.proprietaireAssocieCodeInterne || null
    });
    v.estProprietaireDirigeant = (v.proprietaireAssocieCodeInterne === null);
    return tag(v, seedRunId);
  }

  function makeDocument(seedRunId, fields) {
    const d = new window.Document(fields.nom || '', fields.type || 'Autre', fields.date || nowIso());
    d.fileName = fields.fileName || (String(fields.nom || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '_') + '.pdf');
    d.fileSize = fields.fileSize || Math.floor(50000 + Math.random() * 500000);
    d.url = fields.url || ('https://example.test/docs/' + d.codeInterne);
    return tag(d, seedRunId);
  }

  function demoPad2(n) {
    return String(n).padStart(2, '0');
  }

  /** Aligné sur FiscalView.calculerNumeroTVAFromSiret */
  function demoNumeroTvaFromSiret(siret) {
    if (!siret || typeof siret !== 'string') return 'FR00000000000';
    const digits = siret.replace(/\D/g, '');
    if (digits.length < 9) return 'FR00000000000';
    const siren = digits.substring(0, 9);
    const sirenNum = parseInt(siren, 10);
    if (Number.isNaN(sirenNum)) return 'FR00000000000';
    const cle = (12 + 3 * sirenNum) % 97;
    const cleStr = (cle < 10 ? '0' : '') + String(cle);
    return 'FR' + cleStr + siren;
  }

  var DEMO_NDF_CATEGORIES = [
    'restauration', 'hebergement', 'transport_train', 'transport_taxi_vtc', 'fournitures',
    'telecom', 'logiciel_saas', 'publicite', 'honoraires_conseil', 'assurance_pro',
    'loyer', 'formation', 'autre'
  ];

  var DEMO_NDF_STATUTS = ['brouillon', 'soumis', 'rembourse'];
  var DEMO_NDF_BENEFICIAIRES = ['societe', 'dirigeant', 'collaborateur', 'tiers'];
  var DEMO_VEHICULE_TYPES = ['Voiture', 'Moto', 'Autre'];
  var DEMO_VEHICULE_PROPRIETAIRE = ['Personnel', 'Société', 'Location'];

  var DEMO_VILLES_FR = [
    { ville: 'Paris', cp: '75001' }, { ville: 'Lyon', cp: '69002' }, { ville: 'Marseille', cp: '13001' },
    { ville: 'Toulouse', cp: '31000' }, { ville: 'Nice', cp: '06000' }, { ville: 'Nantes', cp: '44000' },
    { ville: 'Strasbourg', cp: '67000' }, { ville: 'Montpellier', cp: '34000' }, { ville: 'Bordeaux', cp: '33000' },
    { ville: 'Lille', cp: '59000' }, { ville: 'Rennes', cp: '35000' }, { ville: 'Reims', cp: '51100' },
    { ville: 'Le Havre', cp: '76600' }, { ville: 'Saint-Étienne', cp: '42000' }, { ville: 'Toulon', cp: '83000' },
    { ville: 'Grenoble', cp: '38000' }, { ville: 'Dijon', cp: '21000' }, { ville: 'Angers', cp: '49000' },
    { ville: 'Nîmes', cp: '30000' }, { ville: 'Villeurbanne', cp: '69100' }, { ville: 'Clermont-Ferrand', cp: '63000' },
    { ville: 'Le Mans', cp: '72000' }, { ville: 'Aix-en-Provence', cp: '13100' }, { ville: 'Brest', cp: '29200' },
    { ville: 'Tours', cp: '37000' }
  ];

  var DEMO_PRENOMS_M = [
    'Thomas', 'Nicolas', 'Julien', 'Antoine', 'Pierre', 'Alexandre', 'Maxime', 'Lucas', 'Hugo', 'Romain',
    'Baptiste', 'Florian', 'Sébastien', 'Guillaume', 'David', 'Olivier', 'Vincent', 'Fabien', 'Christophe', 'Laurent'
  ];
  var DEMO_PRENOMS_F = [
    'Marie', 'Sophie', 'Camille', 'Julie', 'Laura', 'Emma', 'Léa', 'Chloé', 'Manon', 'Claire',
    'Isabelle', 'Nathalie', 'Céline', 'Valérie', 'Anne', 'Charlotte', 'Émilie', 'Pauline', 'Audrey', 'Stéphanie'
  ];
  var DEMO_NOMS_FR = [
    'Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit', 'Durand', 'Leroy', 'Moreau',
    'Simon', 'Laurent', 'Lefebvre', 'Michel', 'Garcia', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier',
    'Morel', 'Girard', 'André', 'Mercier', 'Dupont'
  ];
  var DEMO_RUES_FR = [
    'rue de Rivoli', 'avenue Victor Hugo', 'rue des Lilas', 'boulevard Haussmann', 'rue Nationale',
    'place Bellecour', 'cours Mirabeau', 'rue du Commerce', 'avenue Jean Jaurès', 'rue Pasteur',
    'rue de la République', 'avenue de la Liberté', 'rue Gambetta', 'place du Général de Gaulle',
    'rue des Écoles', 'avenue Foch', 'rue Saint-Michel', 'boulevard de la Mer', 'rue du Port',
    'avenue des Champs-Élysées', 'rue de la Paix', 'rue du Faubourg Saint-Antoine', 'rue de la Gare',
    'avenue du Général Leclerc', 'rue des Roses'
  ];
  var DEMO_HOLDINGS_FR = [
    { denomination: 'INVESTISSEMENTS LAMBERT', representantNom: 'Lambert', representantPrenom: 'Philippe', ville: 'Paris', cp: '75008' },
    { denomination: 'GESTION BERTRAND HOLDING', representantNom: 'Bertrand', representantPrenom: 'Élisabeth', ville: 'Lyon', cp: '69003' },
    { denomination: 'CAPITAL ROUSSEAU SAS', representantNom: 'Rousseau', representantPrenom: 'François', ville: 'Bordeaux', cp: '33000' },
    { denomination: 'PARTICIPATIONS FONTAINE', representantNom: 'Fontaine', representantPrenom: 'Catherine', ville: 'Nantes', cp: '44000' },
    { denomination: 'HOLDING MERCIER & FILS', representantNom: 'Mercier', representantPrenom: 'Alain', ville: 'Lille', cp: '59000' }
  ];

  function demoSlugAscii(str) {
    return normalizeForSearch(str).replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  }

  /** Utilisateurs importés en attente d’identifiants (vue Utilisateurs Ma Société). */
  function buildDemoUtilisateursEnAttente(seedRunId, year, count) {
    const out = [];
    for (let pu = 1; pu <= count; pu++) {
      const isFemme = pu % 2 === 0;
      const nom = DEMO_NOMS_FR[(pu + 3) % DEMO_NOMS_FR.length];
      const prenoms = isFemme ? DEMO_PRENOMS_F : DEMO_PRENOMS_M;
      const prenom = prenoms[(pu + 5) % prenoms.length];
      const slug = demoSlugAscii(prenom) + '.' + demoSlugAscii(nom);
      out.push(
        tag(
          {
            nom: nom,
            prenom: prenom,
            email: slug + '.' + demoPad2(pu) + '@import.demo.test',
            telephone: '090001' + String(1000 + pu).slice(-4),
            fonction: 'Collaborateur ' + prenom + ' ' + nom,
            dateImport: isoDate(year, (pu % 12) + 1, (pu % 28) + 1),
          },
          seedRunId
        )
      );
    }
    return out;
  }

  function buildDemoAssociesBulk(seedRunId, year, count) {
    const list = [];
    const partsEach = Math.max(10, Math.floor(1000 / count));
    const moraleStart = Math.max(1, count - 4);
    for (let i = 1; i <= count; i++) {
      const isMorale = i >= moraleStart;
      const dateSortie = i % 12 === 0 ? isoDate(year - 1, 6, 30) : '';
      const villeInfo = DEMO_VILLES_FR[(i - 1) % DEMO_VILLES_FR.length];
      if (isMorale) {
        const hIdx = i - moraleStart;
        const holding = DEMO_HOLDINGS_FR[hIdx % DEMO_HOLDINGS_FR.length];
        const siren = String(999111400 + i).slice(0, 9);
        const adresse = (10 + hIdx) + ' avenue de la République';
        const a = makeAssocie(seedRunId, {
          titre: 'M.', nom: holding.denomination.split(' ')[0], prenom: '',
          email: demoSlugAscii(holding.denomination) + '@example.test',
          telephone: '0142' + String(100000 + i).slice(-6),
          nombreParts: partsEach, montantParts: partsEach * 50,
          adresse: adresse, codePostal: holding.cp, ville: holding.ville,
          dateEntree: isoDate(year - 3, (i % 12) + 1, 1), dateSortie: dateSortie,
          pourcentageCapital: Math.round(100 / count), pourcentageDroitsVote: Math.round(100 / count),
          valeurTotaleParts: partsEach * 50, typeAssocie: 'morale',
          societeDenomination: holding.denomination, societeForme: 'SAS',
          societeSIREN: siren, societeSIRET: randomSiret(siren + '000'),
          societeAdresse: adresse, societeCodePostal: holding.cp, societeVille: holding.ville,
          representantNom: holding.representantNom, representantPrenom: holding.representantPrenom,
          representantFonction: 'Président',
          renseignerIdConjoint: false
        });
        a.documents = [
          makeDocument(seedRunId, { nom: 'Kbis ' + holding.denomination, type: 'Kbis', date: isoDate(year, 1, 8) }),
          makeDocument(seedRunId, { nom: 'Statuts ' + holding.denomination, type: 'Statuts', date: isoDate(year - 2, 3, 1) })
        ];
        list.push(a);
      } else {
        const isFemme = i % 2 === 0;
        const prenoms = isFemme ? DEMO_PRENOMS_F : DEMO_PRENOMS_M;
        const prenom = prenoms[(i - 1) % prenoms.length];
        const nom = DEMO_NOMS_FR[(i * 3 - 1) % DEMO_NOMS_FR.length];
        const married = i % 3 !== 0;
        const conjointPrenom = married ? DEMO_PRENOMS_F[(i * 2) % DEMO_PRENOMS_F.length] : '';
        const conjointNom = married ? DEMO_NOMS_FR[(i * 5 + 2) % DEMO_NOMS_FR.length] : '';
        const lieuNaissance = DEMO_VILLES_FR[(i * 2) % DEMO_VILLES_FR.length].ville;
        const emailBase = demoSlugAscii(prenom) + '.' + demoSlugAscii(nom);
        const a = makeAssocie(seedRunId, {
          titre: isFemme ? 'Mme' : 'M.', nom: nom, prenom: prenom,
          email: emailBase + '@example.test',
          telephone: '06' + String(10000000 + i * 7919).slice(-8),
          nombreParts: partsEach, montantParts: partsEach * 50,
          adresse: (i + 2) + ' ' + DEMO_RUES_FR[(i - 1) % DEMO_RUES_FR.length],
          codePostal: villeInfo.cp, ville: villeInfo.ville,
          dateEntree: isoDate(year - 5 + (i % 3), (i % 12) + 1, 10), dateSortie: dateSortie,
          etatCivil: married ? 'Marié(e)' : 'Célibataire',
          dateNaissance: isoDate(year - 30 - (i % 20), (i % 12) + 1, 15),
          lieuNaissance: lieuNaissance,
          nationalite: 'Française', typePieceIdentite: 'Carte nationale d\'identité',
          numeroPieceIdentite: String(12 + (i % 88)).padStart(2, '0') + 'AB' + String(10000 + i * 137).slice(-5),
          expirationPieceIdentite: isoDate(year + 4, (i % 12) + 1, 15),
          regimeMatrimonial: married ? 'Communauté réduite aux acquêts' : '',
          conjointNom: married ? conjointNom : '',
          conjointPrenom: married ? conjointPrenom : '',
          pourcentageCapital: Math.round(100 / count), pourcentageDroitsVote: Math.round(100 / count),
          valeurTotaleParts: partsEach * 50, typeAssocie: 'physique', renseignerIdConjoint: true
        });
        a.documents = [
          makeDocument(seedRunId, { nom: 'CNI ' + prenom + ' ' + nom, type: 'Justificatif', date: isoDate(year, 1, i % 28 || 1) }),
          makeDocument(seedRunId, { nom: 'Justificatif domicile ' + prenom + ' ' + nom, type: 'Justificatif', date: isoDate(year, 2, (i % 27) + 1) })
        ];
        list.push(a);
      }
    }
    return list;
  }

  function buildDemoEtablissementsBulk(ex, j, seedRunId, opts, count) {
    const year = ex && ex.dateFin ? new Date(ex.dateFin).getFullYear() : new Date().getFullYear();
    const tagReseau = opts.variantBeta === true ? ' · BÊTA' : '';
    const etabPrincipal = tag({
      codeInterne: 'ETAB_SIEGE_' + ex.codeExercice,
      denomination: j.raisonSociale + (opts.variantBeta === true ? ' — Siège social Marseille' : ' — Siège social') + tagReseau,
      siret: j.siret,
      adresse: j.adresse, codePostal: j.codePostal, ville: j.ville,
      telephone: opts.variantBeta === true ? '0491620900' : '0160897564',
      email: opts.variantBeta === true ? 'direction@marseille.demba-demo.fr' : 'direction@siege.demba-demo.fr',
      activite: opts.variantBeta === true
        ? 'Direction générale, stratégie et coordination du périmètre PACA–Corse'
        : 'Direction générale, pilotage financier et appui aux implantations nationales',
      nombreSalaries: opts.variantBeta === true ? 48 : 12,
      etablissementLie: false, etablissementLiens: [],
      dateSortie: ''
    }, seedRunId);
    const list = [etabPrincipal];
    const siretStem = opts.variantBeta === true ? '9991112' : '999111';
    const secondaires = Math.max(0, count - 1);
    for (let i = 1; i <= secondaires; i++) {
      const v = DEMO_VILLES_FR[(i - 1) % DEMO_VILLES_FR.length];
      const siretEtab = randomSiret(siretStem + String(100 + i).padStart(3, '0') + '00');
      list.push(tag({
        codeInterne: 'ETAB_DEMO_' + i + '_' + ex.codeExercice,
        denomination: 'Antenne démo ' + v.ville + ' #' + i + tagReseau,
        siret: siretEtab,
        numeroSIRET: siretEtab,
        adresse: (i * 3) + ' Rue Démo', codePostal: v.cp, ville: v.ville,
        telephone: '0' + String(100000000 + i * 111111).slice(0, 9),
        email: 'etab' + i + '@demba-demo.fr',
        activite: 'Activité fictive démo — implantation ' + v.ville + ' (site ' + i + ')',
        nombreSalaries: 3 + (i % 15),
        etablissementLie: i % 5 === 0,
        etablissementLiens: i % 5 === 0 ? [{ type: 'participation', codeInterne: 'PART_HOLD_1_' + ex.codeExercice }] : [],
        dateSortie: i % 15 === 0 ? isoDate(year - 1, 12, 31) : ''
      }, seedRunId));
    }
    return { list: list };
  }

  function buildDemoParticipationsBulk(ex, seedRunId, opts, count) {
    const tagReseau = opts.variantBeta === true ? ' · BÊTA' : '';
    const filCount = Math.ceil(count / 2);
    const holdCount = count - filCount;
    const sirenHoldBase = opts.variantBeta === true ? 788100000 : 799100000;
    const sirenFilBase = opts.variantBeta === true ? 877100000 : 888100000;
    const out = [];
    for (let hi = 1; hi <= holdCount; hi++) {
      const siren = String(sirenHoldBase + hi * 17).padStart(9, '0').slice(0, 9);
      out.push(tag({
        codeInterne: 'PART_HOLD_' + hi + '_' + ex.codeExercice,
        societe: 'Participation démo ' + demoPad2(hi) + tagReseau,
        forme: hi % 2 ? 'SAS' : 'SARL', siren: siren, siret: randomSiret(siren + '000'),
        pourcentageCapital: 3 + (hi % 5) * 2, pourcentageVote: 3 + (hi % 5) * 2,
        role: 'Participation financière démo n°' + hi + ' — sans contrôle exclusif',
        participationLie: hi % 4 === 0,
        participationLiens: hi % 4 === 0 ? [{ type: 'etablissement', codeInterne: 'ETAB_DEMO_1_' + ex.codeExercice }] : [],
        dateSortie: hi % 10 === 0 ? isoDate(new Date(ex.dateFin).getFullYear() - 1, 9, 1) : ''
      }, seedRunId));
    }
    for (let fi = 1; fi <= filCount; fi++) {
      const siren = String(sirenFilBase + fi * 13).padStart(9, '0').slice(0, 9);
      out.push(tag({
        codeInterne: 'FILIALE_' + fi + '_' + ex.codeExercice,
        societe: 'Filiale démo ' + demoPad2(fi) + tagReseau,
        forme: 'SAS', siren: siren, siret: randomSiret(siren + '000'),
        pourcentageCapital: Math.min(95, 35 + fi * 2), pourcentageVote: Math.min(95, 35 + fi * 2),
        role: 'Filiale opérationnelle démo n°' + fi + ' — périmètre consolidé',
        participationLie: fi % 3 === 0,
        participationLiens: fi % 3 === 0 ? [{ type: 'etablissement', codeInterne: 'ETAB_SIEGE_' + ex.codeExercice }] : [],
        dateSortie: fi % 11 === 0 ? isoDate(new Date(ex.dateFin).getFullYear() - 2, 3, 15) : ''
      }, seedRunId));
    }
    return { list: out };
  }

  function buildDemoVehiculesBulk(seedRunId, year, associes, count) {
    const list = [];
    const energies = ['Essence', 'Diesel', 'Hybride', 'Électrique'];
    const marquesModeles = [
      ['Renault', 'Clio'], ['Peugeot', '308'], ['Citroën', 'C3 Aircross'], ['Volkswagen', 'Golf'],
      ['Tesla', 'Model 3'], ['Toyota', 'Yaris Hybrid'], ['BMW', 'Série 3'], ['Mercedes', 'Classe A'],
      ['Dacia', 'Sandero'], ['Yamaha', 'Tracer 9'], ['Peugeot', 'e-208'], ['Ford', 'Transit Custom']
    ];
    for (let i = 1; i <= count; i++) {
      const assoc = Array.isArray(associes) && associes.length ? associes[(i - 1) % associes.length] : null;
      const immat = 'DM-' + demoPad2(i) + '-' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + ((i + 3) % 26));
      const mm = marquesModeles[(i - 1) % marquesModeles.length];
      list.push(makeVehicule(seedRunId, {
        immatriculation: immat,
        marque: mm[0], modele: mm[1],
        typeVehicule: DEMO_VEHICULE_TYPES[i % DEMO_VEHICULE_TYPES.length],
        energieVehicule: energies[i % energies.length],
        dateAchatVehicule: isoDate(year - 1 - (i % 3), (i % 12) + 1, 5),
        kilometrageVehicule: 8000 + i * 1200,
        proprietaireVehicule: DEMO_VEHICULE_PROPRIETAIRE[i % DEMO_VEHICULE_PROPRIETAIRE.length],
        usageProPourcent: 40 + (i % 6) * 5,
        puissanceFiscaleCV: 4 + (i % 8),
        dateDebutRemboursementFraisKm: isoDate(year, 1, 1),
        proprietaireAssocieCodeInterne: i === 1 ? null : (assoc && assoc.codeInterne) || null
      }));
    }
    return list;
  }

  function buildDemoTrajetsBulk(ex, seedRunId, year, vehicules, associes, count) {
    const trajetsParDate = {};
    const trajets = [];
    const villes = DEMO_VILLES_FR.map(function (v) { return v.ville; });
    for (let i = 1; i <= count; i++) {
      const month = 1 + ((i - 1) % 12);
      const day = 1 + ((i - 1) % 28);
      const dateKey = isoDate(year, month, day);
      const v = vehicules[(i - 1) % vehicules.length];
      const km = 15 + (i * 7) % 280;
      const taux = 0.5 + (i % 3) * 0.04;
      const refType = i % 3 === 0 ? 'associe' : 'dirigeant';
      const refIndex = refType === 'associe' ? (i % Math.max(1, associes.length)) : 0;
      const trajet = {
        heure: demoPad2(7 + (i % 10)) + ':' + demoPad2((i * 5) % 60),
        adresseDepart: 'Villedémo-sur-Seine',
        adresseArrivee: villes[(i - 1) % villes.length],
        distanceKm: km, type: 'pro',
        typeTrajet: i % 2 ? 'aller_retour' : 'aller_simple',
        peage: (i % 4) * 8, parking: (i % 3) * 5,
        note: 'Trajet démo n°' + i
      };
      if (!trajetsParDate[dateKey]) trajetsParDate[dateKey] = [];
      trajetsParDate[dateKey].push({ refType: refType, refIndex: refIndex, trajets: [trajet] });
      trajets.push(tag({
        id: 'tr_' + ex.codeExercice + '_' + i,
        date: dateKey,
        depart: trajet.adresseDepart,
        arrivee: trajet.adresseArrivee,
        km: km,
        motif: 'Mission démo ' + i,
        vehiculeCodeInterne: v && v.codeInterne,
        taux: taux,
        montant: Math.round(km * taux * 100) / 100,
        creeLe: nowIso()
      }, seedRunId));
    }
    return { trajetsParDate: trajetsParDate, trajets: trajets };
  }

  function mergeTrajetsParDate(target, incoming) {
    const out = target && typeof target === 'object' ? target : {};
    Object.keys(incoming || {}).forEach(function (dateKey) {
      const arr = incoming[dateKey] || [];
      if (!out[dateKey]) out[dateKey] = [];
      arr.forEach(function (entry) {
        out[dateKey].push(entry);
      });
    });
    return out;
  }

  /** Trajets IK denses : plusieurs jours ouvrés par mois (vue Frais kilométriques). */
  function buildDemoTrajetsBulkDense(ex, seedRunId, year, vehicules, associes) {
    const trajetsParDate = {};
    const trajets = [];
    const villes = DEMO_VILLES_FR.map(function (v) { return v.ville; });
    const conducteurs = [{ refType: 'dirigeant', refIndex: 0 }];
    for (let ai = 0; ai < Math.min(3, (associes || []).length); ai++) {
      conducteurs.push({ refType: 'associe', refIndex: ai });
    }
    let seq = 0;
    for (let month = 1; month <= 12; month++) {
      [5, 10, 15, 20, 25].forEach(function (day, di) {
        if (day > 28 && month === 2) return;
        const dateKey = isoDate(year, month, day);
        const v = vehicules[(month + di) % Math.max(1, vehicules.length)];
        conducteurs.forEach(function (cond, ci) {
          if (ci > 0 && di % 2 !== 0) return;
          seq += 1;
          const km = 22 + ((seq * 11) % 95);
          const trajet = {
            heure: demoPad2(8 + (ci % 4)) + ':' + demoPad2((seq * 7) % 60),
            adresseDepart: '1 Rue de la Démonstration, Villedémo-sur-Seine',
            adresseArrivee: villes[(seq + ci) % villes.length],
            distanceKm: km,
            type: 'pro',
            typeTrajet: seq % 3 === 0 ? 'aller_retour' : 'aller_simple',
            peage: seq % 5 === 0 ? 12.5 : 0,
            parking: seq % 4 === 0 ? 6 : 0,
            note: 'Trajet IK démo — ' + dateKey.slice(0, 7) + ' n°' + seq
          };
          if (!trajetsParDate[dateKey]) trajetsParDate[dateKey] = [];
          trajetsParDate[dateKey].push({
            refType: cond.refType,
            refIndex: cond.refIndex,
            trajets: [trajet]
          });
          trajets.push(tag({
            id: 'tr_dense_' + ex.codeExercice + '_' + seq,
            date: dateKey,
            depart: trajet.adresseDepart,
            arrivee: trajet.adresseArrivee,
            km: km,
            motif: 'Mission IK démo',
            vehiculeCodeInterne: v && v.codeInterne,
            taux: 0.57,
            montant: Math.round(km * 0.57 * 100) / 100,
            creeLe: nowIso()
          }, seedRunId));
        });
      });
    }
    return { trajetsParDate: trajetsParDate, trajets: trajets };
  }

  function monthTrajetsKmPro(trajetsParDate, ym, refType, refIndex) {
    let km = 0;
    Object.keys(trajetsParDate || {}).forEach(function (dateKey) {
      if (dateKey.slice(0, 7) !== ym) return;
      (trajetsParDate[dateKey] || []).forEach(function (entry) {
        if (entry.refType !== refType || String(entry.refIndex) !== String(refIndex)) return;
        (entry.trajets || []).forEach(function (t) {
          if (String(t.type || 'pro').toLowerCase() !== 'pro') return;
          const d = Number(t.distanceKm) || 0;
          const mult = String(t.typeTrajet || '') === 'aller_retour' ? 2 : 1;
          km += d * mult;
        });
      });
    });
    return Math.round(km * 100) / 100;
  }

  function buildDemoIkLignesForMonth(j, trajetsParDate, ym) {
    const lignes = [];
    const labels = [
      { refType: 'dirigeant', refIndex: 0, label: 'Dirigeant (démo)' }
    ];
    (j.associes || []).slice(0, 3).forEach(function (a, i) {
      if (!a) return;
      labels.push({
        refType: 'associe',
        refIndex: i,
        label: ((a.prenom || '') + ' ' + (a.nom || '')).trim() || ('Associé ' + (i + 1))
      });
    });
    labels.forEach(function (u) {
      const km = monthTrajetsKmPro(trajetsParDate, ym, u.refType, u.refIndex);
      if (km <= 0) return;
      const eur = Math.round(km * 0.57 * 100) / 100;
      lignes.push({
        id: 'ik_' + u.refType + '_' + u.refIndex + '_' + ym,
        designation: 'Indemnités kilométriques (pro) — ' + u.label + ' — ' + ym,
        quantite: km,
        prixUnitaireHT: km > 0 ? Math.round((eur / km) * 10000) / 10000 : 0,
        tauxTVA: 0,
        montantHT: eur,
        montantTVA: 0,
        montantTTC: eur
      });
    });
    if (!lignes.length) {
      lignes.push({
        id: 'ik_vide_' + ym,
        designation: 'Indemnités kilométriques — ' + ym + ' (démo)',
        quantite: 0,
        prixUnitaireHT: 0,
        tauxTVA: 0,
        montantHT: 0,
        montantTVA: 0,
        montantTTC: 0
      });
    }
    return lignes;
  }

  function buildDemoIkDocumentForMonth(ex, j, ym, raisonSociale) {
    const lignes = buildDemoIkLignesForMonth(j, j.trajetsParDate, ym);
    let ht = 0;
    let ttc = 0;
    lignes.forEach(function (l) {
      ht += Number(l.montantHT) || 0;
      ttc += Number(l.montantTTC) || 0;
    });
    ht = Math.round(ht * 100) / 100;
    ttc = Math.round(ttc * 100) / 100;
    const code = String(ex.codeExercice || 'EX').replace(/[^\w.-]/g, '').slice(0, 32);
    const jour = isoDate(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
    return {
      numero: 'IK-' + code + '-' + ym,
      statut: 'Validée',
      dateCreation: jour,
      dateValidation: jour,
      valideeParUserId: '',
      valideeParNom: 'DÉMO Dirigeant',
      emetteurSource: 'Société',
      documentType: 'frais_kilometriques_mois',
      objetMois: ym,
      raisonSocialeSnapshot: String(raisonSociale || j.raisonSociale || '').trim(),
      lignes: lignes,
      montantHT: ht,
      montantTVA: 0,
      montantTTC: ttc,
      cycleCommercial: {
        envoyeLe: '',
        canalEnvoi: '',
        montantAcompte: '',
        dateAcompte: '',
        acompteCloture: false,
        montantSolde: String(ttc),
        dateSolde: '',
        soldeCloture: false,
        modalitesPaiement: null
      }
    };
  }

  /**
   * Données complètes Frais kilométriques : trajets denses, mois validés / verrouillés, documents IK.
   */
  function seedDemoFraisKilometriquesOnExercice(ex, opts) {
    opts = opts || {};
    if (!ex || !ex.juridique) return;
    const j = ex.juridique;
    const year = new Date(ex.dateFin).getFullYear();
    const seedRunId = opts.seedRunId || null;
    const raisonSociale = opts.raisonSociale || j.raisonSociale || '';

    if (!Array.isArray(j.associes) || j.associes.length < 1) {
      j.associes = buildDemoAssociesBulk(seedRunId, year, Math.max(3, DEMO_BULK_COUNT));
      j.nombreAssocies = j.associes.length;
    }
    if (!Array.isArray(j.vehicules) || j.vehicules.length < 3) {
      j.vehicules = buildDemoVehiculesBulk(seedRunId, year, j.associes, DEMO_VEHICULES_COUNT);
    }
    const vDir = j.vehicules[0] || null;
    j.vehiculeUtilisateurId = vDir ? vDir.codeInterne : null;

    const densePack = buildDemoTrajetsBulkDense(ex, seedRunId, year, j.vehicules, j.associes);
    if (opts.merge && j.trajetsParDate && Object.keys(j.trajetsParDate).length > 0) {
      j.trajetsParDate = mergeTrajetsParDate(j.trajetsParDate, densePack.trajetsParDate);
      j.trajets = (Array.isArray(j.trajets) ? j.trajets : []).concat(densePack.trajets);
    } else {
      const trajetPack = buildDemoTrajetsBulk(ex, seedRunId, year, j.vehicules, j.associes, DEMO_BULK_COUNT);
      j.trajetsParDate = mergeTrajetsParDate(trajetPack.trajetsParDate, densePack.trajetsParDate);
      j.trajets = trajetPack.trajets.concat(densePack.trajets);
    }

    const moisValides = [];
    const moisVerrouilles = [];
    const docs = j.fraisKmDocumentsMois && typeof j.fraisKmDocumentsMois === 'object' ? j.fraisKmDocumentsMois : {};
    for (let m = 1; m <= 8; m++) {
      const ym = String(year) + '-' + demoPad2(m);
      let hasKm = false;
      Object.keys(j.trajetsParDate || {}).forEach(function (dk) {
        if (dk.slice(0, 7) === ym) hasKm = true;
      });
      if (!hasKm) continue;
      moisValides.push(ym);
      if (m <= 5) moisVerrouilles.push(ym);
      docs[ym] = buildDemoIkDocumentForMonth(ex, j, ym, raisonSociale);
    }
    j.fraisKmMoisValides = moisValides;
    j.fraisKmMoisVerrouilles = moisVerrouilles;
    j.fraisKmDocumentsMois = docs;

    if (vDir) {
      j.vehiculeUtilisateur = {
        immatriculation: vDir.immatriculation,
        marque: vDir.marque,
        modele: vDir.modele,
        typeVehicule: vDir.typeVehicule,
        energieVehicule: vDir.energieVehicule,
        dateAchatVehicule: vDir.dateAchatVehicule,
        kilometrageVehicule: vDir.kilometrageVehicule,
        proprietaireVehicule: vDir.proprietaireVehicule,
        usageProPourcent: vDir.usageProPourcent,
        puissanceFiscaleCV: vDir.puissanceFiscaleCV,
        dateDebutRemboursementFraisKm: vDir.dateDebutRemboursementFraisKm || isoDate(year, 1, 1)
      };
    }

    j.fraisKmDeclotureRequests = Array.isArray(j.fraisKmDeclotureRequests) ? j.fraisKmDeclotureRequests : [];
    if (moisVerrouilles.length > 0 && !j.fraisKmDeclotureRequests.some(function (r) {
      return r && String(r.id || '').indexOf('decl_demo_ik_') === 0;
    })) {
      j.fraisKmDeclotureRequests.push({
        id: 'decl_demo_ik_1',
        mois: moisVerrouilles[0],
        moisCibles: [moisVerrouilles[0]],
        motif: 'Rectification demandée après contrôle interne des frais kilométriques pour ce mois (données démo).',
        statut: 'en_attente',
        demandeLe: nowIso(),
        demandeurLabel: 'DÉMO Dirigeant'
      });
    }
  }

  function buildDemoDocumentsBulk(seedRunId, ex, year, count) {
    const types = ['Kbis', 'Statuts', 'Contrat', 'Autre', 'Justificatif'];
    const list = [];
    for (let i = 1; i <= count; i++) {
      list.push(makeDocument(seedRunId, {
        nom: 'Document démo ' + demoPad2(i) + ' — ' + ex.codeExercice,
        type: types[(i - 1) % types.length],
        date: isoDate(year - (i % 3), ((i - 1) % 12) + 1, ((i * 2) % 27) + 1),
        fileSize: 40000 + i * 12000
      }));
    }
    return list;
  }

  function seedDemoNotesDeFraisOnExercice(ex, seedRunId, year) {
    const lignes = [];
    const villes = DEMO_VILLES_FR.map(function (v) { return v.ville; });
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const ht = Math.round((25 + i * 4.75) * 100) / 100;
      const tva = Math.round(ht * 0.2 * 100) / 100;
      const ttc = Math.round((ht + tva) * 100) / 100;
      const statutLigne = DEMO_NDF_STATUTS[(i - 1) % DEMO_NDF_STATUTS.length];
      lignes.push(tag({
        id: 'ndf_l_' + ex.codeExercice + '_' + i,
        date: isoDate(year, 1 + ((i - 1) % 12), 1 + ((i - 1) % 28)),
        categorie: DEMO_NDF_CATEGORIES[(i - 1) % DEMO_NDF_CATEGORIES.length],
        libelle: 'Dépense professionnelle démo n°' + i + ' — ' + villes[(i - 1) % villes.length],
        montantHT: ht,
        montantTVA: tva,
        montantTTC: ttc,
        tauxTva: i % 4 === 0 ? 10 : 20,
        statut: statutLigne,
        beneficiaire: DEMO_NDF_BENEFICIAIRES[(i - 1) % DEMO_NDF_BENEFICIAIRES.length],
        commentaire: 'Commentaire démo ligne ' + i,
        numeroPiece: 'PIECE-NDF-' + demoPad2(i),
        fournisseur: 'Fournisseur démo ' + demoPad2(i),
        lieu: villes[(i - 1) % villes.length],
        devise: 'EUR',
        createdAt: nowIso()
      }, seedRunId));
    }
    const htTot = lignes.reduce(function (s, l) { return s + (l.montantHT || 0); }, 0);
    const tvaTot = lignes.reduce(function (s, l) { return s + (l.montantTVA || 0); }, 0);
    ex.juridique.hubNotesDeFrais = {
      version: 3,
      document: tag({
        numero: 'NDF-' + ex.codeExercice,
        statut: 'Envoyée',
        dateCreation: isoDate(year, 1, 1),
        dateValidation: isoDate(year, 2, 15),
        valideeParUserId: 'demo-dirigeant',
        valideeParNom: 'DÉMO Dirigeant',
        emetteurSource: 'Société',
        lignes: lignes,
        montantHT: Math.round(htTot * 100) / 100,
        montantTVA: Math.round(tvaTot * 100) / 100,
        montantTTC: Math.round((htTot + tvaTot) * 100) / 100,
        cycleCommercial: {
          envoyeLe: isoDate(year, 3, 1),
          canalEnvoi: 'email',
          montantAcompte: '',
          dateAcompte: '',
          acompteCloture: false,
          montantSolde: String(Math.round(htTot * 100) / 100),
          dateSolde: '',
          soldeCloture: false,
          modalitesPaiement: {
            modeReglement: 'virement',
            iban: 'FR7630001007941234567890185',
            bic: 'BNPAFRPPXXX',
            titulaireCompte: 'SOCIÉTÉ DÉMO — remboursement NDF',
            domiciliation: 'BNP Paribas Villedémo',
            delaiRemboursementJours: '30',
            referenceInterne: 'REF-NDF-' + ex.codeExercice,
            commentaire: 'Modalités de remboursement démo (données fictives).'
          }
        }
      }, seedRunId)
    };
  }

  function fillExerciceJuridiqueDemo(ex, opts) {
    opts = opts || {};
    const seedRunId = opts.seedRunId || null;
    const year = new Date(ex.dateFin).getFullYear();
    const j = ex.juridique;

    // SIREN/SIRET non-attribuables (préfixe 999) — INSEE n'utilise pas cette plage.
    j.raisonSociale = opts.raisonSociale || j.raisonSociale || 'SOCIÉTÉ DÉMO ALPHA';
    j.siret = opts.siret || j.siret || randomSiret('999111000000');
    j.formeJuridique = opts.formeJuridique || 'SARL';
    j.capitalSocial = opts.capitalSocial != null ? opts.capitalSocial : 50000;
    j.adresse = opts.adresse || '1 Rue de la Démonstration';
    j.codePostal = opts.codePostal || '75001';
    j.ville = opts.ville || 'Villedémo-sur-Seine';
    if (typeof j.setDateCreation === 'function') j.setDateCreation(opts.dateCreation || isoDate(year - 5, 6, 12));
    else j.dateCreation = opts.dateCreation || isoDate(year - 5, 6, 12);
    j.numeroRCS = opts.numeroRCS || ('RCS DÉMO ' + String(Math.floor(100000 + Math.random() * 899999)));
    j.objetSocial = opts.objetSocial || 'Activité fictive de démonstration : conseil, formation, prestations diverses (données factices à des fins de tests applicatifs).';
    j.dureeSociete = opts.dureeSociete || 99;
    if (typeof j.calculerDateFinSociete === 'function') j.calculerDateFinSociete();
    j.dateCloture = opts.dateCloture || '31/12';
    if (!j.dateFinSociete || String(j.dateFinSociete).trim() === '') {
      j.dateFinSociete = isoDate(year + (j.dureeSociete || 99), 6, 12);
    }
    j.gestionSalaries = 'Oui';
    j.enableAssocies = true;
    j.enableEtablissements = true;
    j.enableParticipations = true;

    // === Données volumétriques démo (DEMO_BULK_COUNT lignes par liste) ===
    j.associes = buildDemoAssociesBulk(seedRunId, year, DEMO_BULK_COUNT);
    j.nombreAssocies = j.associes.length;

    const etabPack = buildDemoEtablissementsBulk(ex, j, seedRunId, opts, DEMO_BULK_COUNT);
    j.etablissementsSecondaires = etabPack.list;
    j.nombreEtablissements = j.etablissementsSecondaires.length;

    const partPack = buildDemoParticipationsBulk(ex, seedRunId, opts, DEMO_BULK_COUNT);
    j.participations = partPack.list;
    j.nombreParticipations = j.participations.length;

    j.vehicules = buildDemoVehiculesBulk(seedRunId, year, j.associes, DEMO_VEHICULES_COUNT);
    const vDir = j.vehicules[0] || null;
    j.vehiculeUtilisateurId = vDir ? vDir.codeInterne : null;

    seedDemoFraisKilometriquesOnExercice(ex, {
      seedRunId: seedRunId,
      raisonSociale: j.raisonSociale,
      merge: false
    });

    j.documents = buildDemoDocumentsBulk(seedRunId, ex, year, DEMO_BULK_COUNT);
    seedDemoNotesDeFraisOnExercice(ex, seedRunId, year);

    const pendingUsers = buildDemoUtilisateursEnAttente(seedRunId, year, DEMO_BULK_COUNT);
    j.utilisateursEnAttente = pendingUsers;
    j.nombreUtilisateursEnAttente = pendingUsers.length;
    j.utilisateurs = [];
    j.nombreUtilisateurs = 0;

    // Champs personnalisés (custom fields configurés par viewFieldsConfig)
    j.numeroAG = 'AG-' + year + '-001';
    j.commentairesJuridique = 'Société fictive de démonstration créée en ' + (year - 5) + '. Ces données sont entièrement factices.';
  }

  function fillExerciceSocialDemo(ex, opts) {
    opts = opts || {};
    const year = new Date(ex.dateFin).getFullYear();
    const s = ex.social;

    // Identifiants fictifs (préfixe DEMO- pour qu'aucun ne ressemble à un vrai numéro)
    s.numeroURSSAF = 'DEMO-URSSAF-' + String(Math.floor(100000 + Math.random() * 899999));
    s.numeroSIRET = ex.juridique.siret;
    s.codeNAF = '0000Z';
    s.libelleNAF = 'Activité fictive (libellé démo)';
    s.conventionCollective = 'Convention démo (libellé fictif)';
    s.codeIDCC = '0000';
    s.dateApplicationConvention = isoDate(year - 5, 7, 1);

    s.nombreSalaries = 20;
    s.nombreCDI = 17;
    s.nombreCDD = 2;
    s.nombreTempsPlein = 18;
    s.nombreTempsPartiel = 2;
    s.nombreApprentis = 1;
    s.nombreStagiaires = 2;
    s.effectifMoyen = 19.5;

    s.masseSalarialeAnnuelle = 980000;
    s.salaireMoyenBrut = 49000;
    s.chargesSociales = 392000;
    s.tauxCharges = 40.0;

    s.caisseRetraite = 'Caisse démo Retraite';
    s.numeroCaisseRetraite = 'DEMO-CR-' + String(Math.floor(100000 + Math.random() * 899999));
    s.caissePrevoyance = 'Caisse démo Prévoyance';
    s.numeroPrevoyance = 'DEMO-PV-' + String(Math.floor(100000 + Math.random() * 899999));
    s.mutuelleSante = 'Mutuelle démo Santé';
    s.numeroMutuelle = 'DEMO-MUT-' + String(Math.floor(100000 + Math.random() * 899999));
    s.medecineduTravail = 'Service démo Médecine du Travail';
    s.numeroMedecineTravail = 'DEMO-MT-' + String(Math.floor(10000 + Math.random() * 89999));

    s.comiteEntreprise = 'Non';
    s.deleguesSyndicaux = 'Non';
    s.comiteSocieteEconomique = 'Oui';
    s.nombreRepresentants = 2;

    s.budgetFormation = 24000;
    s.nombreHeuresFormation = 320;
    s.OPCO = 'OPCO démo (libellé fictif)';
    s.numeroOPCO = 'DEMO-OPCO-' + String(Math.floor(10000 + Math.random() * 89999));

    s.documentUniqueEvaluation = 'Oui';
    s.dateDerniereDUER = isoDate(year, 1, 15);
    s.tauxAccidentTravail = 1.1;
    s.nombreAccidentsTravail = 1;
    s.numeroRisqueProfessionnel = 'DEMO-RP-0000';

    s.contratsAides = 'Oui';
    s.typeContratsAides = 'Contrats aidés démo (libellé fictif)';
    s.aidesEmploi = 'Aide démo (montant fictif)';
    s.creditImpotApprentissage = 1600;

    s.dureeTravailHebdo = 35;
    s.heuresSupplementaires = 240;
    s.joursFeries = 11;
    s.joursCongesPayes = 25;
    s.joursRTT = 12;

    s.inspectionTravail = 'Inspection démo du travail (libellé fictif)';
    s.adresseInspection = '99 Rue Démo, 75001 Villedémo-sur-Seine';
    s.dateDernierControle = isoDate(year - 1, 11, 8);
    s.observationsControle = 'Donnée fictive : aucune observation.';

    s.totalCotisationsPatronales = 312000;
    s.totalCotisationsSalariales = 215000;
    s.dateDeclarationDSN = isoDate(year, 12, 5);
    s.periodiciteDeclaration = 'Mensuelle';

    s.commentairesSocial = 'Données sociales fictives à des fins de démonstration.';
    s.observationsSocial = 'Aucune observation (données démo).';
    s.particularites = 'Aucune particularité (données démo).';

    // Champ personnalisé
    s.noteInterneRH = 'Note RH démo ' + year;
  }

  function fillExerciceFiscalDemo(ex) {
    const f = ex.fiscal;
    const siret = ex.juridique && ex.juridique.siret ? ex.juridique.siret : '';
    f.regimeFiscal = 'Réel Normal';
    f.typeImpot = 'IS';
    f.categorieRevenu = 'BIC';
    f.regimeTVA = 'Réel Mensuel';
    f.numeroTVA = demoNumeroTvaFromSiret(siret);
    f.jourDepotTVA = '19';
    f.centreImpots = 'Centre démo des Impôts — SIE Villedémo (fictif)';
    f.commentaireFiscal = 'Données fiscales fictives à des fins de démonstration. Tous les champs sont renseignés pour tests UI.';
    f.observationsFiscal = 'Aucune observation particulière (jeu démo).';
    f.referenceLiasse = 'LIASSE-' + ex.codeExercice;
  }

  function seedDemoClients(soc, seedRunId) {
    if (!soc || typeof window.Client !== 'function') return;
    const clients = [];
    const formes = ['SAS', 'SARL', 'SA', 'EURL'];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const isParticulier = i % 5 === 0;
      const siren = String(999112000 + i).slice(0, 9);
      const ville = DEMO_VILLES_FR[(i - 1) % DEMO_VILLES_FR.length];
      const siretClient = isParticulier ? '' : randomSiret(siren + '000');
      const c = new window.Client(
        'CLIENT-DEMO-' + demoPad2(i),
        isParticulier ? 'particulier' : 'entreprise',
        isParticulier ? '' : 'CLIENT DÉMO ' + demoPad2(i) + ' ' + formes[i % formes.length],
        isParticulier ? '' : formes[i % formes.length],
        isParticulier ? '' : siren,
        siretClient,
        isParticulier ? '' : 'RCS DÉMO ' + siren,
        (i % 2 ? 'M.' : 'Mme') + ' DÉMO Client-' + demoPad2(i),
        'client' + i + '@example.test',
        '090002' + String(1000 + i).slice(-4),
        i + ' Rue Démo Client',
        ville.cp,
        ville.ville,
        isParticulier ? '' : demoNumeroTvaFromSiret(siretClient || siren + '00000000'),
        i % 4,
        'Client fictif démo n°' + i + ' — fiche complète pour tests UI et gestion commerciale.'
      );
      c.contact = (i % 2 ? 'M.' : 'Mme') + ' DÉMO Client-' + demoPad2(i);
      c.nom = c.denomination || 'CLIENT-DEMO-' + demoPad2(i);
      if (i % 3 === 0) {
        c.documents = [makeDocument(seedRunId, { nom: 'Contrat client démo ' + i, type: 'Contrat', date: isoDate(new Date().getFullYear(), (i % 12) + 1, 10) })];
      }
      clients.push(tag(c, seedRunId));
    }
    soc.clients = clients;
  }

  function setViewFieldsConfigDemo(dm, seedRunId) {
    const cfg = {
      titles: { juridique: 'Juridique', social: 'Social', fiscal: 'Fiscal' },
      moduleTitles: {
        profile: 'Mon Profil',
        exercices: 'Exercices',
        diagnostic: 'Diagnostic',
        parametres: 'Paramètres',
        juridique: 'Juridique',
        associes: 'Associés',
        social: 'Social',
        fiscal: 'Fiscal',
        administration: 'Administration'
      },
      juridique: Object.assign({}, (dm && dm.viewFieldsConfig && dm.viewFieldsConfig.juridique) || null, {
        numeroAG: { id: 'viewNumeroAG', type: 'string', default: '', placeholder: 'AG-2025-001', hint: 'Numéro de l\'assemblée générale' },
        commentairesJuridique: { id: 'viewCommentairesJuridique', type: 'string', default: '', placeholder: 'Notes internes…' }
      }),
      social: Object.assign({}, (dm && dm.viewFieldsConfig && dm.viewFieldsConfig.social) || null, {
        noteInterneRH: { id: 'noteInterneRH', type: 'string', default: '', placeholder: 'Note RH', hint: 'Note interne RH' }
      }),
      fiscal: Object.assign({}, (dm && dm.viewFieldsConfig && dm.viewFieldsConfig.fiscal) || null, {
        referenceLiasse: { id: 'viewReferenceLiasse', type: 'string', default: '', placeholder: 'LIASSE-EX202512' }
      })
    };
    tag(cfg, seedRunId);
    dm.viewFieldsConfig = cfg;
    setKey('finaxis_view_fields_config', cfg);
  }

  function seedDemoNotificationsReact(adminId, soc1, soc2) {
    const now = new Date();
    const iso = (d) => new Date(d).toISOString();
    const cats = ['fiscal', 'social', 'juridique', 'general', 'bienvenue', 'anomalie'];
    const types = ['systeme', 'echeance', 'rappel', 'info'];
    const views = ['fiscal', 'social', 'juridique', 'gestionCommerciale', 'exercices', 'associes'];
    const items = [];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const soc = i % 3 === 0 && soc2 ? soc2 : soc1;
      const cat = cats[(i - 1) % cats.length];
      items.push({
        id: 'demo_notif_' + i,
        created_at: iso(new Date(now.getTime() - i * 3600000)),
        updated_at: iso(now),
        destinataire_admin_id: adminId,
        destinataire_compte_id: null,
        source_admin_id: null,
        source_compte_id: null,
        societe_id: soc?.codeInterne || null,
        exercice_id: null,
        entity_type: i % 4 === 0 ? 'echeance' : null,
        entity_id: null,
        type: types[(i - 1) % types.length],
        category: cat,
        priority: i % 5 === 0 ? 'high' : i % 3 === 0 ? 'low' : 'normal',
        title: 'Notification démo n°' + i + ' — ' + cat,
        message: 'Message fictif de test volumétrique pour analyse UI (notification ' + i + ').',
        metadata: { demo: true, index: i },
        action_view: views[(i - 1) % views.length],
        action_label: 'Ouvrir',
        action_url: '/dashboard/' + views[(i - 1) % views.length],
        action_espace_code: soc?.codeInterne || null,
        action_admin_id: null,
        read: i % 4 === 0,
        dismissed: false,
        expires_at: null,
        dedup_key: i <= 3 ? 'demo_notif_' + i : null
      });
    }
    setKey('finaxis_notifications_v4', items);
    setKey('finaxis_notif_settings', {
      enabled: true,
      categories: { fiscal: true, social: true, juridique: true, anomalie: true, info: true, general: true, bienvenue: true },
      sound: false, desktop: true, summaryDigest: 'weekly'
    });
    setKey('notifications', items.map((n) => ({ id: n.id, type: n.type, title: n.title, message: n.message, at: n.created_at, read: n.read, __seedTag: SEED_TAG })));
  }

  function seedDemoAccesExternes(adminId, soc1, soc2) {
    const now = new Date();
    const iso = (d) => new Date(d).toISOString();
    const future = new Date(now); future.setMonth(future.getMonth() + 6);
    const last = new Date(now); last.setDate(last.getDate() - 3);
    const items = [];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const useBeta = i % 4 === 0 && soc2 && soc2.codeInterne;
      const soc = useBeta ? soc2 : soc1;
      items.push({
        id: 'acc_demo_' + i,
        created_at: iso(now),
        updated_at: iso(now),
        societe_code: soc?.codeInterne || '',
        societe_siret: soc?.siret || '',
        societe_nom: soc?.raisonSociale || '',
        grantor_admin_id: adminId,
        email: 'externe' + i + '@example.test',
        nom: 'DÉMO',
        prenom: 'Externe-' + String(i).padStart(2, '0'),
        niveau: i % 2 ? 'modification' : 'consultation',
        token: 'demo_token_' + i + '_' + Math.random().toString(36).slice(2, 14),
        statut: i % 7 === 0 ? 'suspendu' : 'actif',
        expires_at: iso(future),
        derniere_connexion: i % 3 === 0 ? iso(last) : iso(now),
        note: 'Accès externe démo n°' + i + ' — données fictives.'
      });
    }
    setKey('finaxis_acces_externes_v1', items);
  }

  function seedDemoModificationHistory(adminId, soc1, ex1, soc2, ex2) {
    const now = new Date();
    const ago = (mins) => new Date(now.getTime() - mins * 60 * 1000).toISOString();
    const categories = ['juridique', 'associes', 'social', 'fiscal', 'document', 'settings', 'profile', 'exercice', 'general'];
    const events = [];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const useEx2 = i % 5 === 0 && ex2 && soc2;
      const ex = useEx2 ? ex2 : ex1;
      const soc = useEx2 ? soc2 : soc1;
      const cat = categories[(i - 1) % categories.length];
      events.push({
        id: 'h_demo_' + i,
        timestamp: ago(60 * i * 45),
        user: adminId,
        username: 'demo@demo.com',
        type: cat,
        category: cat,
        action: i % 3 === 0 ? 'create' : 'update',
        field: 'champ_demo_' + i,
        path: cat + '.demo_' + i,
        oldValue: i % 2 ? '' : 'ancien_' + i,
        newValue: 'nouveau_' + i,
        exerciceId: ex?.id || '',
        exerciceCode: ex?.codeExercice || '',
        description: 'Modification démo n°' + i + ' — ' + (soc?.raisonSociale || 'société'),
        metadata: { demo: true, index: i }
      });
    }
    setKey('modificationHistory', events);
  }

  /** Workflows globaux — entrées repérables pour la société BÊTA (vue Pilotage). */
  function seedDemoWorkflowsBeta(ex2) {
    if (!ex2 || !ex2.id) return;
    let prev = [];
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('workflows') : null;
      prev = raw ? JSON.parse(raw) : [];
    } catch (_) {
      prev = [];
    }
    const base = Array.isArray(prev) ? prev.filter(function (w) {
      return w && String(w.id || '').indexOf('wf_demo_') !== 0;
    }) : [];
    const now = Date.now();
    const codeEx = ex2.codeExercice || '';
    const statuses = ['pending', 'approved', 'rejected'];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const st = statuses[i % statuses.length];
      const entry = {
        id: 'wf_demo_' + i,
        status: st,
        type: i % 2 ? 'document' : 'field',
        description: 'Workflow démo n°' + i + ' — SOCIÉTÉ DÉMO BÊTA (fictif)',
        createdBy: i % 3 === 0 ? 'collaborateur@demo.com' : 'demo@demo.com',
        createdAt: new Date(now - i * 86400000).toISOString(),
        changes: { champ: 'valeur_demo_' + i, exerciceCode: codeEx }
      };
      if (st === 'approved') {
        entry.approvedBy = 'demo@demo.com';
        entry.approvedAt = new Date(now - i * 80000000).toISOString();
      }
      base.push(entry);
    }
    setKey('workflows', base);
  }

  function seedDemoCalendarReminders(soc1) {
    const year = new Date().getFullYear();
    const todayStr = new Date().toISOString().slice(0, 10);
    const days = (d) => Math.ceil((new Date(d) - new Date(todayStr)) / (1000 * 60 * 60 * 24));
    const types = ['fiscal', 'social', 'juridique'];
    const items = [];
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const month = 1 + ((i - 1) % 12);
      const day = 1 + ((i * 2) % 27);
      const date = isoDate(year, month, day);
      const cat = types[(i - 1) % types.length];
      items.push({
        type: cat,
        label: 'Échéance démo n°' + i + ' — ' + cat,
        date: date,
        category: cat,
        daysUntil: days(date),
        isUpcoming: days(date) >= 0,
        isOverdue: days(date) < 0,
        __seedTag: SEED_TAG
      });
    }
    void soc1;
    setKey('calendarReminders', items);
  }

  function seedDemoTaxesImpotsEcheances(soc1, soc2) {
    const bySiret = {};
    const buildEch = (siret) => [
      { id: 'ech_tva_' + siret, label: 'TVA mensuelle', category: 'fiscal', day: 19, month: null, periodicite: 'mensuel' },
      { id: 'ech_dsn_' + siret, label: 'DSN', category: 'social', day: 5, month: null, periodicite: 'mensuel' },
      { id: 'ech_urssaf_' + siret, label: 'URSSAF', category: 'social', day: 15, month: null, periodicite: 'mensuel' },
      { id: 'ech_is_' + siret, label: 'IS — Acompte trimestriel', category: 'fiscal', day: 15, month: 3, periodicite: 'trimestriel' },
      { id: 'ech_cfe_' + siret, label: 'CFE', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
      { id: 'ech_ag_' + siret, label: 'Assemblée Générale', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' }
    ];
    if (soc1?.siret) bySiret[normDigits(soc1.siret)] = buildEch(normDigits(soc1.siret));
    if (soc2?.siret) bySiret[normDigits(soc2.siret)] = buildEch(normDigits(soc2.siret));
    setKey('taxesImpotsEcheances', { bySiret });

    // Statuts (fait / en_retard) sur quelques échéances
    const year = new Date().getFullYear();
    const statuts = {
      ['TVA mensuelle|' + isoDate(year, 1, 19) + '|fiscal|fiscal']: { statut: 'fait', montantPaye: 4567.32, dateTraitement: isoDate(year, 1, 18) },
      ['TVA mensuelle|' + isoDate(year, 2, 19) + '|fiscal|fiscal']: { statut: 'fait', montantPaye: 5123.78, dateTraitement: isoDate(year, 2, 19) },
      ['DSN|' + isoDate(year, 1, 5) + '|social|social']: { statut: 'fait', montantPaye: 0, dateTraitement: isoDate(year, 1, 4) },
      ['URSSAF|' + isoDate(year, 2, 15) + '|social|social']: { statut: 'fait', montantPaye: 32450, dateTraitement: isoDate(year, 2, 15) },
      ['URSSAF|' + isoDate(year, 3, 15) + '|social|social']: { statut: 'en_retard', montantPaye: 0, dateTraitement: '' }
    };
    setKey('calendarEcheanceStatuts', statuts);
  }

  /** Articles / devis / factures démo par code exercice (un bloc par code unique — ex. N, N-1, N-2). */
  function seedDemoGestionCommerciale(exercicesListe) {
    const list = Array.isArray(exercicesListe) ? exercicesListe.filter(Boolean) : [];
    if (list.length === 0) return;
    const year = new Date().getFullYear();
    const data = {};
    const numeros = {};
    const seen = new Set();
    list.forEach(function (ex) {
      if (!ex || !ex.codeExercice) return;
      const code = ex.codeExercice;
      if (seen.has(code)) return;
      seen.add(code);
      const articles = [];
      const devis = [];
      const factures = [];
      const avoirs = [];
      const devisStatuts = ['brouillon', 'envoye', 'accepte', 'refuse'];
      const facStatuts = ['brouillon', 'envoye', 'paye', 'en_retard'];
      for (let ai = 1; ai <= DEMO_BULK_COUNT; ai++) {
        const ref = 'ART-DEMO-' + demoPad2(ai);
        const ht = Math.round((50 + ai * 37.5) * 100) / 100;
        const tva = Math.round(ht * 0.2 * 100) / 100;
        articles.push({
          reference: ref,
          designation: 'Article démo n°' + ai + ' (libellé fictif)',
          prixHT: ht,
          tauxTVA: 20,
          montantTVA: tva,
          montantTTC: Math.round((ht + tva) * 100) / 100
        });
      }
      for (let di = 1; di <= DEMO_BULK_COUNT; di++) {
        const siren = String(999113000 + di).slice(0, 9);
        const client = {
          siret: randomSiret(siren + '000'),
          denomination: 'CLIENT DÉMO GC ' + demoPad2(di)
        };
        const artRef = 'ART-DEMO-' + demoPad2((di % DEMO_BULK_COUNT) + 1);
        devis.push({
          numero: 'DEV-' + code + '-' + demoPad2(di),
          date: isoDate(year, ((di - 1) % 12) + 1, ((di * 2) % 27) + 1),
          clientSiret: client.siret,
          clientDenomination: client.denomination,
          lignes: [{
            articleRef: artRef,
            designation: 'Prestation démo devis ' + di,
            quantite: 1 + (di % 10),
            prixUnitaireHT: articles[(di - 1) % articles.length].prixHT,
            tauxTVA: 20
          }],
          statut: devisStatuts[di % devisStatuts.length]
        });
      }
      for (let fi = 1; fi <= DEMO_BULK_COUNT; fi++) {
        const siren = String(999114000 + fi).slice(0, 9);
        const client = {
          siret: randomSiret(siren + '000'),
          denomination: 'CLIENT FACTURE DÉMO ' + demoPad2(fi)
        };
        const artRef = 'ART-DEMO-' + demoPad2((fi % DEMO_BULK_COUNT) + 1);
        const entry = {
          numero: 'FAC-' + code + '-' + demoPad2(fi),
          date: isoDate(year, ((fi - 1) % 12) + 1, ((fi * 3) % 27) + 1),
          clientSiret: client.siret,
          clientDenomination: client.denomination,
          lignes: [{
            articleRef: artRef,
            designation: 'Facture démo ' + fi,
            quantite: 1 + (fi % 8),
            prixUnitaireHT: articles[(fi - 1) % articles.length].prixHT,
            tauxTVA: 20
          }],
          statut: facStatuts[fi % facStatuts.length]
        };
        if (entry.statut === 'paye') entry.dateReglement = isoDate(year, ((fi) % 12) + 1, 20);
        factures.push(entry);
      }
      for (let avi = 1; avi <= Math.min(10, DEMO_BULK_COUNT); avi++) {
        const siren = String(999115000 + avi).slice(0, 9);
        avoirs.push({
          numero: 'AV-' + code + '-' + demoPad2(avi),
          date: isoDate(year, ((avi) % 12) + 1, 15),
          clientSiret: randomSiret(siren + '000'),
          clientDenomination: 'CLIENT AVOIR DÉMO ' + demoPad2(avi),
          lignes: [{
            articleRef: 'ART-DEMO-' + demoPad2(avi),
            designation: 'Avoir démo ' + avi,
            quantite: -1,
            prixUnitaireHT: articles[(avi - 1) % articles.length].prixHT,
            tauxTVA: 20
          }],
          statut: 'emis'
        });
      }
      data[code] = { articles: articles, devis: devis, factures: factures, avoirs: avoirs };
      numeros[code] = { devis: devis.length, facture: factures.length, avoir: avoirs.length };
    });
    setKey('gestionCommerciale', data);
    setKey('gestionCommerciale_numeros', numeros);
  }

  function setFieldsInputConfigurationDemo(ex) {
    if (!ex) return;
    ex.fieldsInputConfiguration = {
      'juridique_raisonSociale': 'obligatoire',
      'juridique_formeJuridique': 'obligatoire',
      'juridique_capitalSocial': 'obligatoire',
      'juridique_siret': 'obligatoire',
      'juridique_adresse': 'obligatoire',
      'juridique_codePostal': 'obligatoire',
      'juridique_ville': 'obligatoire',
      'juridique_dateCreation': 'obligatoire',
      'juridique_numeroRCS': 'recommande',
      'juridique_objetSocial': 'recommande',
      'juridique_dureeSociete': 'optionnel',
      'social_numeroURSSAF': 'obligatoire',
      'social_codeNAF': 'obligatoire',
      'social_conventionCollective': 'recommande',
      'social_nombreSalaries': 'obligatoire',
      'social_masseSalarialeAnnuelle': 'recommande',
      'fiscal_regimeFiscal': 'obligatoire',
      'fiscal_typeImpot': 'obligatoire',
      'fiscal_regimeTVA': 'obligatoire',
      'fiscal_numeroTVA': 'obligatoire',
      'fiscal_jourDepotTVA': 'recommande',
      'fiscal_centreImpots': 'optionnel'
    };
  }

  function attachDemoCollaborateurToSocietes(userRes, soc1, soc2) {
    if (!userRes) return;
    if (!Array.isArray(userRes.societes)) userRes.societes = [];
    [soc1, soc2].forEach(function (soc) {
      if (!soc || !soc.codeInterne) return;
      var has = userRes.societes.some(function (s) {
        return s && String(s.codeInterne) === String(soc.codeInterne);
      });
      if (!has) userRes.societes.push(soc);
    });
    if (soc1 && soc1.codeInterne) {
      userRes.societeCouranteCodeInterne = soc1.codeInterne;
    }
  }

  function syncDemoCollaborateurDirigeantFromDef(userRes, def) {
    if (!userRes || !def || !def.dirigeant) return;
    var d = def.dirigeant;
    if (!userRes.dirigeant || typeof userRes.dirigeant !== 'object') {
      userRes.dirigeant = Object.assign({}, d);
      return;
    }
    var dg = userRes.dirigeant;
    if (d.titre) dg.titre = d.titre;
    if (d.nom) dg.nom = d.nom;
    if (d.prenom) dg.prenom = d.prenom;
    if (d.email) dg.email = d.email;
    if (d.telephone) dg.telephone = d.telephone;
  }

  function applyDemoCollaborateurMeta(userRes, admin, soc1, soc2, def, seedRunId) {
    tag(userRes, seedRunId);
    syncDemoCollaborateurDirigeantFromDef(userRes, def);
    userRes.createdBy = admin && admin.id != null ? String(admin.id) : null;
    userRes.permissions = Array.isArray(def.permissions) ? def.permissions.slice() : [];
    userRes.active = true;
    userRes.dateEntree = userRes.dateEntree || nowIso();
    attachDemoCollaborateurToSocietes(userRes, soc1, soc2);
    if (Array.isArray(def.linkedWorkspaceIds)) {
      userRes.linkedWorkspaceIds = def.linkedWorkspaceIds.slice();
    }
    if (typeof userRes.ajouterDroitAccesPartage === 'function') {
      if (soc1 && soc1.codeInterne) userRes.ajouterDroitAccesPartage(soc1.codeInterne, admin.id);
      if (soc2 && soc2.codeInterne) userRes.ajouterDroitAccesPartage(soc2.codeInterne, admin.id);
    }
  }

  /** Utilisateurs Ma Société rattachés au compte demo@demo.com (createdBy). */
  function seedDemoMaSocieteCollaborateurs(dm, admin, soc1, soc2, seedRunId, report) {
    const permsStandard = [
      'profile', 'juridique', 'social', 'fiscal', 'associes', 'vehicules',
      'etablissements', 'participations', 'fraisKilometriques', 'documents',
      'calendrier', 'notifications', 'gestionCommerciale'
    ];
    const permsEspaces = permsStandard.concat(['workspaceAssignment']);
    const defs = [
      {
        loginEmail: 'collaborateur@demo.com',
        password: 'Collab2026!',
        role: 'user',
        dirigeant: {
          titre: 'Mme', nom: 'RENARD', prenom: 'Chloé',
          email: 'collaborateur@demo.com', telephone: '0900000099'
        },
        permissions: permsStandard
      },
      {
        loginEmail: 'lucas.martin@demo.com',
        password: 'Demo2026!',
        role: 'user',
        dirigeant: {
          titre: 'M.', nom: 'CHEVALIER', prenom: 'Adrien',
          email: 'lucas.martin@demo.com', telephone: '0900000101'
        },
        permissions: permsStandard,
        linkedWorkspaceIds: []
      },
      {
        loginEmail: 'sophie.bernard@demo.com',
        password: 'Demo2026!',
        role: 'user',
        dirigeant: {
          titre: 'Mme', nom: 'MARCHAND', prenom: 'Margot',
          email: 'sophie.bernard@demo.com', telephone: '0900000102'
        },
        permissions: permsStandard,
        linkedWorkspaceIds: []
      },
      {
        loginEmail: 'karim.diallo@demo.com',
        password: 'Demo2026!',
        role: 'admin',
        dirigeant: {
          titre: 'M.', nom: 'BONNET', prenom: 'Rémi',
          email: 'karim.diallo@demo.com', telephone: '0900000103'
        },
        permissions: permsEspaces
      },
      {
        loginEmail: 'emma.petit@demo.com',
        password: 'Demo2026!',
        role: 'user',
        dirigeant: {
          titre: 'Mme', nom: 'LEFEVRE', prenom: 'Louise',
          email: 'emma.petit@demo.com', telephone: '0900000104'
        },
        permissions: permsStandard,
        linkedWorkspaceIds: []
      },
      {
        loginEmail: 'thomas.leroy@demo.com',
        password: 'Demo2026!',
        role: 'user',
        dirigeant: {
          titre: 'M.', nom: 'PERRIN', prenom: 'Jules',
          email: 'thomas.leroy@demo.com', telephone: '0900000105'
        },
        permissions: permsEspaces,
        linkedWorkspaceIds: []
      }
    ];
    const comptes = [];
    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      const email = normEmail(def.loginEmail || (def.dirigeant && def.dirigeant.email));
      try {
        let userRes =
          typeof dm.findAdministrateurByEmail === 'function' ? dm.findAdministrateurByEmail(email) : null;
        if (userRes) {
          report.reused.admins++;
          report.duplicates.push({ type: 'admin', key: email, action: 'mis à jour (démo)' });
        } else {
          const cr = dm.createAdministrateur(
            def.loginEmail,
            def.password,
            def.dirigeant,
            { societeRef: soc1 },
            def.role
          );
          if (!cr || !cr.success || !cr.admin) {
            throw new Error((cr && cr.error) || 'Échec createAdministrateur');
          }
          userRes = cr.admin;
          report.created.admins++;
        }
        applyDemoCollaborateurMeta(userRes, admin, soc1, soc2, def, seedRunId);
        comptes.push({ email: def.loginEmail, password: def.password, role: def.role });
      } catch (e) {
        console.warn('Seed utilisateur démo:', email, e);
        if (!report.errors) report.errors = [];
        report.errors.push(
          'Utilisateur démo ' + email + ': ' + (e && e.message ? e.message : String(e))
        );
      }
    }
    return comptes;
  }

  /** Efface stockage legacy + cache React (IndexedDB registre) avant un seed démo propre. */
  async function purgeAllStorageBeforeDemoSeed(dm) {
    try {
      if (typeof window.__finaxisPurgeAllDataForDemo === 'function') {
        await window.__finaxisPurgeAllDataForDemo();
      }
    } catch (e) {
      console.warn('Purge démo (hub React):', e);
    }
    if (typeof dm.clearAll === 'function') await dm.clearAll(true);
    try {
      [
        'adminAccounts',
        'notifications',
        'calendarReminders',
        'finaxis_view_fields_config',
        'finaxis_notifications_v4',
        'finaxis_notif_settings',
        'finaxis_acces_externes_v1',
        'modificationHistory',
        'workflows',
        'taxesImpotsEcheances',
        'calendarEcheanceStatuts',
        'gestionCommerciale',
        'gestionCommerciale_numeros',
        'history',
        'searchHistory'
      ].forEach(function (k) {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
      });
      if (typeof localStorage !== 'undefined') {
        Object.keys(localStorage).forEach(function (k) {
          if (k === DEMO_SEED_VERSION_LS_KEY) return;
          if (k.indexOf('finaxis_') === 0 || k.indexOf('backup_') === 0) localStorage.removeItem(k);
        });
      }
    } catch (_) {}
    try {
      if (window.__FINAXIS_API_CACHE__) {
        Object.keys(window.__FINAXIS_API_CACHE__).forEach(function (k) {
          delete window.__FINAXIS_API_CACHE__[k];
        });
      }
    } catch (_) {}
  }

  function beginDemoSeedLocalModeLegacy() {
    if (typeof window.__finaxisBeginDemoSeedLocalMode === 'function') {
      window.__finaxisBeginDemoSeedLocalMode();
      return;
    }
    if (typeof window !== 'undefined') {
      window.__FINAXIS_DEMO_SEED_IN_PROGRESS__ = true;
      window.__FINAXIS_API_SYNC_PENDING__ = true;
      if (window.FinaxisApiCircuit && typeof window.FinaxisApiCircuit.open === 'function') {
        window.FinaxisApiCircuit.open(300000);
      }
    }
  }

  function endDemoSeedLocalModeLegacy() {
    if (typeof window.__finaxisEndDemoSeedLocalMode === 'function') {
      window.__finaxisEndDemoSeedLocalMode();
      return;
    }
    if (typeof window !== 'undefined') {
      window.__FINAXIS_DEMO_SEED_IN_PROGRESS__ = false;
      window.__FINAXIS_API_SYNC_PENDING__ = false;
      if (window.FinaxisApiCircuit && typeof window.FinaxisApiCircuit.close === 'function') {
        window.FinaxisApiCircuit.close();
      }
    }
  }

  function assertDemoSeedPrerequisites() {
    var missing = [];
    if (typeof window.Exercice === 'undefined') missing.push('Exercice');
    if (typeof window.Administrateur === 'undefined') missing.push('Administrateur');
    if (typeof window.Societe === 'undefined') missing.push('Societe');
    if (typeof window.Vehicule === 'undefined') missing.push('Vehicule');
    if (typeof window.Associe === 'undefined') missing.push('Associe');
    if (missing.length) {
      throw new Error('Classes métier manquantes: ' + missing.join(', '));
    }
  }

  function getDemoOwnerFromDm(dm) {
    if (!dm || !Array.isArray(dm.administrateurs)) return null;
    for (var i = 0; i < dm.administrateurs.length; i++) {
      var a = dm.administrateurs[i];
      if (a && adminEmailFromRecordSeed(a) === DEMO_OWNER_EMAIL_SEED) return a;
    }
    return null;
  }

  function validateDemoSeedIntegrityLegacy(dm) {
    var issues = [];
    var metrics = {};
    if (!dm) {
      return { ok: false, issues: ['DataManager absent'], metrics: metrics };
    }

    var owner = getDemoOwnerFromDm(dm);
    if (!owner) issues.push('Dirigeant demo@demo.com absent');

    var collab = 0;
    DEMO_MA_SOCIETE_COLLAB_EMAILS_SEED.forEach(function (email) {
      for (var j = 0; j < (dm.administrateurs || []).length; j++) {
        if (adminEmailFromRecordSeed(dm.administrateurs[j]) === email) collab++;
      }
    });
    metrics.collaborateurs = collab;
    if (collab < 6) issues.push('Collaborateurs Ma Société (' + collab + '/6)');

    var societes = owner && Array.isArray(owner.societes) ? owner.societes.filter(Boolean) : [];
    metrics.societes = societes.length;
    if (societes.length < 2) issues.push('Sociétés démo (' + societes.length + '/2)');

    metrics.comptesEtablissement = Array.isArray(dm.comptesEtablissement)
      ? dm.comptesEtablissement.length
      : 0;
    if (metrics.comptesEtablissement < 1) issues.push('Compte établissement démo absent');

    var exActif = null;
    if (owner && typeof owner.getSocieteCourante === 'function') {
      var sc = owner.getSocieteCourante();
      if (sc && typeof sc.getExerciceActif === 'function') exActif = sc.getExerciceActif();
    }
    if (!exActif && societes[0] && typeof societes[0].getExerciceActif === 'function') {
      exActif = societes[0].getExerciceActif();
    }
    if (!exActif) {
      issues.push('Exercice actif ALPHA absent');
    } else {
      var jur = exActif.juridique && typeof exActif.juridique === 'object' ? exActif.juridique : {};
      metrics.vehicules = Array.isArray(jur.vehicules) ? jur.vehicules.length : 0;
      metrics.associes = Array.isArray(jur.associes) ? jur.associes.length : 0;
      metrics.etablissements = Array.isArray(jur.etablissementsSecondaires)
        ? jur.etablissementsSecondaires.length
        : 0;
      metrics.participations = Array.isArray(jur.participations) ? jur.participations.length : 0;
      if (metrics.vehicules < DEMO_VEHICULES_COUNT) {
        issues.push('Véhicules (' + metrics.vehicules + '/' + DEMO_VEHICULES_COUNT + ')');
      }
      if (metrics.associes < DEMO_BULK_COUNT) {
        issues.push('Associés (' + metrics.associes + '/' + DEMO_BULK_COUNT + ')');
      }
      if (metrics.etablissements < DEMO_BULK_COUNT) {
        issues.push('Établissements (' + metrics.etablissements + '/' + DEMO_BULK_COUNT + ')');
      }
    }

    metrics.administrateurs = Array.isArray(dm.administrateurs) ? dm.administrateurs.length : 0;
    return { ok: issues.length === 0, issues: issues, metrics: metrics };
  }

  function finalizeDemoSeedPipeline(dm) {
    var payload = buildAdminAccountsPayloadFromDm(dm);
    if (!payload || !Array.isArray(payload.administrateurs) || !payload.administrateurs.length) {
      throw new Error('Payload adminAccounts vide après seed');
    }
    repairDemoMaSocieteCreatedByInPayload(payload);
    var synced = syncAdminAccountsPayloadToReactHub(payload);
    if (!synced) {
      throw new Error('Synchronisation hub React (adminAccounts) échouée');
    }
    if (typeof window.__finaxisRepairDemoMaSociete === 'function') {
      try {
        window.__finaxisRepairDemoMaSociete();
      } catch (e) {
        console.warn('Réparation Ma Société (post-seed):', e);
      }
    }
    var validation = validateDemoSeedIntegrityLegacy(dm);
    if (!validation.ok) {
      throw new Error('Validation jeu démo: ' + validation.issues.join(' · '));
    }
    return validation;
  }

  function buildDemoTaxesEcheancesForSiret(siret) {
    return [
      { id: 'ech_tva_' + siret, label: 'TVA mensuelle', category: 'fiscal', day: 19, month: null, periodicite: 'mensuel' },
      { id: 'ech_dsn_' + siret, label: 'DSN', category: 'social', day: 5, month: null, periodicite: 'mensuel' },
      { id: 'ech_urssaf_' + siret, label: 'URSSAF', category: 'social', day: 15, month: null, periodicite: 'mensuel' },
      { id: 'ech_is_' + siret, label: 'IS — Acompte trimestriel', category: 'fiscal', day: 15, month: 3, periodicite: 'trimestriel' },
      { id: 'ech_cfe_' + siret, label: 'CFE', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
      { id: 'ech_ag_' + siret, label: 'Assemblée Générale', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' }
    ];
  }

  function seedDemoTaxesImpotsEcheancesMerge(soc) {
    if (!soc || !soc.siret) return;
    const siretKey = normDigits(soc.siret);
    let bySiret = {};
    try {
      const raw = getKey('taxesImpotsEcheances');
      const parsed = raw ? safeJsonParse(raw, {}) : {};
      bySiret = parsed && parsed.bySiret && typeof parsed.bySiret === 'object' ? parsed.bySiret : {};
    } catch (_) {}
    bySiret[siretKey] = buildDemoTaxesEcheancesForSiret(siretKey);
    setKey('taxesImpotsEcheances', { bySiret: bySiret });
    const year = new Date().getFullYear();
    let statuts = {};
    try {
      const rawS = getKey('calendarEcheanceStatuts');
      statuts = rawS ? safeJsonParse(rawS, {}) : {};
    } catch (_) {}
    Object.assign(statuts, {
      ['TVA mensuelle|' + isoDate(year, 1, 19) + '|fiscal|fiscal']: { statut: 'fait', montantPaye: 4567.32, dateTraitement: isoDate(year, 1, 18) },
      ['TVA mensuelle|' + isoDate(year, 2, 19) + '|fiscal|fiscal']: { statut: 'fait', montantPaye: 5123.78, dateTraitement: isoDate(year, 2, 19) },
      ['DSN|' + isoDate(year, 1, 5) + '|social|social']: { statut: 'fait', montantPaye: 0, dateTraitement: isoDate(year, 1, 4) },
      ['URSSAF|' + isoDate(year, 2, 15) + '|social|social']: { statut: 'fait', montantPaye: 32450, dateTraitement: isoDate(year, 2, 15) },
      ['URSSAF|' + isoDate(year, 3, 15) + '|social|social']: { statut: 'en_retard', montantPaye: 0, dateTraitement: '' }
    });
    setKey('calendarEcheanceStatuts', statuts);
  }

  function mergeGcStorageBlockLegacy(prev, next) {
    prev = prev || { articles: [], devis: [], factures: [], avoirs: [] };
    next = next || { articles: [], devis: [], factures: [], avoirs: [] };
    const refSet = {};
    (prev.articles || []).forEach(function (a) {
      if (a && a.reference) refSet[String(a.reference).toUpperCase()] = true;
    });
    const articles = (prev.articles || []).slice();
    (next.articles || []).forEach(function (a) {
      if (!a || !a.reference) return;
      const r = String(a.reference).toUpperCase();
      if (!refSet[r]) {
        articles.push(a);
        refSet[r] = true;
      }
    });
    return {
      articles: articles,
      devis: (prev.devis || []).concat(next.devis || []),
      factures: (prev.factures || []).concat(next.factures || []),
      avoirs: (prev.avoirs || []).concat(next.avoirs || [])
    };
  }

  function mergeGcNumerosLegacy(prevN, block) {
    prevN = prevN || { devis: 1, facture: 1, avoir: 1 };
    function maxNum(list, prefix) {
      var max = 0;
      (list || []).forEach(function (x) {
        var m = String(x && x.numero || '').match(new RegExp('^' + prefix + '-(\\d+)$', 'i'));
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      return max;
    }
    return {
      devis: Math.max(parseInt(prevN.devis, 10) || 1, maxNum(block.devis, 'DEV') + 1),
      facture: Math.max(parseInt(prevN.facture, 10) || 1, maxNum(block.factures, 'FAC') + 1),
      avoir: Math.max(parseInt(prevN.avoir, 10) || 1, maxNum(block.avoirs, 'AVO') + 1)
    };
  }

  function seedDemoGestionCommercialeMerge(exercicesListe) {
    const list = Array.isArray(exercicesListe) ? exercicesListe.filter(Boolean) : [];
    if (list.length === 0) return;
    let prevData = {};
    let prevNumeros = {};
    try {
      const raw = getKey('gestionCommerciale');
      prevData = raw ? safeJsonParse(raw, {}) : {};
      const rawN = getKey('gestionCommerciale_numeros');
      prevNumeros = rawN ? safeJsonParse(rawN, {}) : {};
    } catch (_) {}
    seedDemoGestionCommerciale(list);
    try {
      const raw = getKey('gestionCommerciale');
      const generated = raw ? safeJsonParse(raw, {}) : {};
      const rawN = getKey('gestionCommerciale_numeros');
      const generatedN = rawN ? safeJsonParse(rawN, {}) : {};
      const mergedData = {};
      const mergedNumeros = Object.assign({}, prevNumeros);
      const codes = {};
      Object.keys(prevData).forEach(function (k) { codes[k] = true; });
      Object.keys(generated).forEach(function (k) { codes[k] = true; });
      Object.keys(codes).forEach(function (code) {
        mergedData[code] = mergeGcStorageBlockLegacy(prevData[code], generated[code]);
        mergedNumeros[code] = mergeGcNumerosLegacy(prevNumeros[code], mergedData[code]);
      });
      setKey('gestionCommerciale', mergedData);
      setKey('gestionCommerciale_numeros', mergedNumeros);
    } catch (_) {}
  }

  function seedDemoNotificationsReactForSoc(adminId, soc) {
    const now = new Date();
    const iso = function (d) { return new Date(d).toISOString(); };
    const cats = ['fiscal', 'social', 'juridique', 'general', 'bienvenue', 'anomalie'];
    const types = ['systeme', 'echeance', 'rappel', 'info'];
    const views = ['fiscal', 'social', 'juridique', 'gestionCommerciale', 'exercices', 'associes'];
    const socCode = soc && soc.codeInterne ? soc.codeInterne : null;
    let items = [];
    try {
      const raw = getKey('finaxis_notifications_v4');
      items = raw ? safeJsonParse(raw, []) : [];
    } catch (_) {}
    if (!Array.isArray(items)) items = [];
    items = items.filter(function (n) {
      return !(n && socCode && n.societe_id === socCode && n.id && String(n.id).indexOf('enrich_notif_') === 0);
    });
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const cat = cats[(i - 1) % cats.length];
      items.push({
        id: 'enrich_notif_' + normDigits(soc.siret) + '_' + i,
        created_at: iso(new Date(now.getTime() - i * 3600000)),
        updated_at: iso(now),
        destinataire_admin_id: adminId,
        destinataire_compte_id: null,
        source_admin_id: null,
        source_compte_id: null,
        societe_id: socCode,
        exercice_id: null,
        entity_type: i % 4 === 0 ? 'echeance' : null,
        entity_id: null,
        type: types[(i - 1) % types.length],
        category: cat,
        priority: i % 5 === 0 ? 'high' : i % 3 === 0 ? 'low' : 'normal',
        title: 'Notification enrichie n°' + i + ' — ' + cat,
        message: 'Données fictives pour la société SIRET ' + normDigits(soc.siret) + ' (notification ' + i + ').',
        metadata: { enrich: true, siret: normDigits(soc.siret), index: i },
        action_view: views[(i - 1) % views.length],
        action_label: 'Ouvrir',
        action_url: '/dashboard/' + views[(i - 1) % views.length],
        action_espace_code: socCode,
        action_admin_id: null,
        read: i % 4 === 0,
        dismissed: false,
        expires_at: null,
        dedup_key: i <= 3 ? 'enrich_notif_' + i : null
      });
    }
    setKey('finaxis_notifications_v4', items);
    setKey('finaxis_notif_settings', {
      enabled: true,
      categories: { fiscal: true, social: true, juridique: true, anomalie: true, info: true, general: true, bienvenue: true },
      sound: false, desktop: true, summaryDigest: 'weekly'
    });
    setKey('notifications', items.map(function (n) {
      return { id: n.id, type: n.type, title: n.title, message: n.message, at: n.created_at, read: n.read, __seedTag: SEED_TAG };
    }));
  }

  function seedDemoAccesExternesForSoc(adminId, soc) {
    const now = new Date();
    const iso = function (d) { return new Date(d).toISOString(); };
    const future = new Date(now); future.setMonth(future.getMonth() + 6);
    const last = new Date(now); last.setDate(last.getDate() - 3);
    const siretKey = normDigits(soc && soc.siret);
    let items = [];
    try {
      const raw = getKey('finaxis_acces_externes_v1');
      items = raw ? safeJsonParse(raw, []) : [];
    } catch (_) {}
    if (!Array.isArray(items)) items = [];
    items = items.filter(function (x) {
      return !(x && x.id && String(x.id).indexOf('acc_enrich_' + siretKey) === 0);
    });
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      items.push({
        id: 'acc_enrich_' + siretKey + '_' + i,
        created_at: iso(now),
        updated_at: iso(now),
        societe_code: soc && soc.codeInterne ? soc.codeInterne : '',
        societe_siret: soc && soc.siret ? soc.siret : '',
        societe_nom: soc && soc.raisonSociale ? soc.raisonSociale : '',
        grantor_admin_id: adminId,
        email: 'externe.enrich' + i + '@example.test',
        nom: 'ENRICH',
        prenom: 'Externe-' + String(i).padStart(2, '0'),
        niveau: i % 2 ? 'modification' : 'consultation',
        token: 'enrich_token_' + siretKey + '_' + i + '_' + Math.random().toString(36).slice(2, 10),
        statut: i % 7 === 0 ? 'suspendu' : 'actif',
        expires_at: iso(future),
        derniere_connexion: i % 3 === 0 ? iso(last) : iso(now),
        note: 'Accès externe enrichi n°' + i + ' — SIRET ' + siretKey
      });
    }
    setKey('finaxis_acces_externes_v1', items);
  }

  function seedDemoModificationHistoryForSoc(adminId, soc, ex) {
    const now = new Date();
    const ago = function (mins) { return new Date(now.getTime() - mins * 60 * 1000).toISOString(); };
    const categories = ['juridique', 'associes', 'social', 'fiscal', 'document', 'settings', 'profile', 'exercice', 'general'];
    const siretKey = normDigits(soc && soc.siret);
    let events = [];
    try {
      const raw = getKey('modificationHistory');
      events = raw ? safeJsonParse(raw, []) : [];
    } catch (_) {}
    if (!Array.isArray(events)) events = [];
    events = events.filter(function (e) {
      return !(e && e.id && String(e.id).indexOf('h_enrich_' + siretKey) === 0);
    });
    const username = adminId ? String(adminId) : 'admin';
    for (let i = 1; i <= DEMO_BULK_COUNT; i++) {
      const cat = categories[(i - 1) % categories.length];
      events.push({
        id: 'h_enrich_' + siretKey + '_' + i,
        timestamp: ago(60 * i * 45),
        user: adminId,
        username: username,
        type: cat,
        category: cat,
        action: i % 3 === 0 ? 'create' : 'update',
        field: 'champ_enrich_' + i,
        path: cat + '.enrich_' + i,
        oldValue: i % 2 ? '' : 'ancien_' + i,
        newValue: 'nouveau_' + i,
        exerciceId: ex && ex.id ? ex.id : '',
        exerciceCode: ex && ex.codeExercice ? ex.codeExercice : '',
        description: 'Modification enrichie n°' + i + ' — ' + (soc && soc.raisonSociale ? soc.raisonSociale : 'société'),
        metadata: { enrich: true, siret: siretKey, index: i }
      });
    }
    setKey('modificationHistory', events);
  }

  function fillExercicesEnrichDemo(soc, siretTarget, seedRunId, report) {
    const year = new Date().getFullYear();
    const raisonSociale = soc.raisonSociale || 'SOCIÉTÉ DÉMO ALPHA';
    let ex1 = soc.getExerciceActif ? soc.getExerciceActif() : null;
    if (!ex1 && Array.isArray(soc.exercices) && soc.exercices.length) ex1 = soc.exercices[0];
    if (!ex1) {
      ex1 = ensureExercice(soc, isoDate(year, 1, 1), isoDate(year, 12, 31), 'ouvert', report);
    }
    const exPrev = ensureExercice(soc, isoDate(year - 1, 1, 1), isoDate(year - 1, 12, 31), 'cloture', report);
    const exPrev2 = ensureExercice(soc, isoDate(year - 2, 1, 1), isoDate(year - 2, 12, 31), 'cloture', report);

    function fillOne(ex, capital) {
      if (!ex) return;
      tag(ex, seedRunId);
      fillExerciceJuridiqueDemo(ex, {
        seedRunId: seedRunId,
        formeJuridique: soc.formeJuridique || 'SARL',
        capitalSocial: capital,
        raisonSociale: raisonSociale,
        siret: siretTarget
      });
      fillExerciceSocialDemo(ex, { seedRunId: seedRunId });
      fillExerciceFiscalDemo(ex);
      setFieldsInputConfigurationDemo(ex);
      if (ex.juridique) ex.juridique.siret = siretTarget;
    }

    fillOne(ex1, 50000);
    fillOne(exPrev, 25000);
    fillOne(exPrev2, 25000);
    if (exPrev && exPrev.social) {
      exPrev.social.nombreSalaries = 12;
      exPrev.social.nombreCDI = 10;
      exPrev.social.masseSalarialeAnnuelle = 588000;
    }
    if (exPrev2 && exPrev2.social) {
      exPrev2.social.nombreSalaries = 8;
      exPrev2.social.nombreCDI = 7;
      exPrev2.social.masseSalarialeAnnuelle = 392000;
    }
    if (typeof soc.setExerciceActif === 'function' && ex1 && ex1.id) soc.setExerciceActif(ex1.id);
    return { ex1: ex1, exPrev: exPrev, exPrev2: exPrev2 };
  }

  /**
   * Enrichit uniquement les Frais kilométriques pour une société (SIRET).
   * @param {{ siret?: string, merge?: boolean }} [options]
   */
  async function seedFraisKilometriquesBySiret(options) {
    options = options || {};
    const siretTarget = normSiret14(options.siret || SEED_ENRICH_DEFAULT_SIRET);
    if (!siretTarget || siretTarget === '00000000000000') {
      throw new Error('SIRET cible invalide');
    }
    const dm = ensureDataManager();
    ensureClasses();
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const ctx = findSocieteContextBySiret(dm, siretTarget);
    if (!ctx || !ctx.soc) {
      throw new Error('Société introuvable pour le SIRET ' + siretTarget);
    }
    const soc = ctx.soc;
    const seedRunId = newSeedRunId();
    const raisonSociale = soc.raisonSociale || 'SOCIÉTÉ DÉMO';
    let enriched = 0;
    const exercices = Array.isArray(soc.exercices) ? soc.exercices : [];
    const exActif = soc.getExerciceActif ? soc.getExerciceActif() : null;
    const ordered = [];
    if (exActif) ordered.push(exActif);
    exercices.forEach(function (ex) {
      if (ex && ex !== exActif) ordered.push(ex);
    });
    if (!ordered.length && exActif) ordered.push(exActif);

    ordered.forEach(function (ex) {
      if (!ex || !ex.juridique) return;
      seedDemoFraisKilometriquesOnExercice(ex, {
        seedRunId: seedRunId,
        raisonSociale: raisonSociale,
        merge: options.merge !== false
      });
      enriched += 1;
    });

    const admin = ctx.admin;
    if (admin && soc.codeInterne) {
      admin.societeCouranteCodeInterne = soc.codeInterne;
    }
    dm.saveToLocalStorage();
    invalidateReactFinaxisCacheAfterLegacySeed();

    return {
      scenario: 'frais-km',
      siret: siretTarget,
      raisonSociale: raisonSociale,
      exercicesEnrichis: enriched,
      moisValides: exActif && exActif.juridique ? (exActif.juridique.fraisKmMoisValides || []) : []
    };
  }

  /**
   * Enrichit une société existante (ou la crée) avec le jeu démo complet pour toutes les vues hub.
   * @param {{ siret?: string, raisonSociale?: string }} [options]
   */
  async function seedEnrichBySiret(options) {
    options = options || {};
    const siretTarget = normSiret14(options.siret || SEED_ENRICH_DEFAULT_SIRET);
    if (!siretTarget || siretTarget === '00000000000000') {
      throw new Error('SIRET cible invalide (14 chiffres requis)');
    }

    const seedRunId = newSeedRunId();
    registerSeedRun(seedRunId, 'enrich-siret', 'merge');
    backupViewFieldsConfig(seedRunId);

    const dm = ensureDataManager();
    ensureClasses();
    assertDemoSeedPrerequisites();
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const report = createReport('merge');
    let ctx = findSocieteContextBySiret(dm, siretTarget);
    let admin = ctx ? ctx.admin : resolveAdminForEnrich(dm);
    if (!admin) throw new Error('Aucun compte administrateur — connectez-vous ou créez un compte.');

    let soc = ctx ? ctx.soc : null;
    const year = new Date().getFullYear();
    const raisonSociale = String(options.raisonSociale || (soc && soc.raisonSociale) || 'SOCIÉTÉ DÉMO ALPHA').trim();

    if (!soc) {
      const exNew = new window.Exercice(isoDate(year, 1, 1), isoDate(year, 12, 31));
      tag(exNew, seedRunId);
      soc = createSocieteWithExercises(raisonSociale, siretTarget, [exNew]);
      soc.formeJuridique = 'SARL';
      soc.parametres = {
        gestionSalaries: 'Oui',
        etablissementsSecondaires: 'Oui',
        filialesParticipations: 'Oui',
        visualTheme: 'default'
      };
      if (typeof admin.addSociete === 'function') admin.addSociete(soc);
      else {
        admin.societes = admin.societes || [];
        admin.societes.push(soc);
        admin.societeCouranteCodeInterne = soc.codeInterne || admin.societeCouranteCodeInterne;
      }
      tag(soc, seedRunId);
      report.created.societes++;
    } else {
      soc.siret = siretTarget;
      if (!soc.raisonSociale) soc.raisonSociale = raisonSociale;
      report.reused.societes++;
    }

    soc.parametres = Object.assign({
      gestionSalaries: 'Oui',
      etablissementsSecondaires: 'Oui',
      filialesParticipations: 'Oui',
      visualTheme: (soc.parametres && soc.parametres.visualTheme) || 'default'
    }, soc.parametres || {});
    soc.formeJuridique = soc.formeJuridique || 'SARL';

    const exPack = fillExercicesEnrichDemo(soc, siretTarget, seedRunId, report);
    const ex1 = exPack.ex1;
    const exPrev = exPack.exPrev;
    const exPrev2 = exPack.exPrev2;

    seedDemoClients(soc, seedRunId);

    const etabSiege = ex1 && Array.isArray(ex1.juridique.etablissementsSecondaires)
      ? ex1.juridique.etablissementsSecondaires[0]
      : null;
    if (etabSiege && etabSiege.codeInterne && typeof dm.createCompteEtablissement === 'function') {
      const emailEtab = 'etablissement.' + siretTarget.slice(-6) + '@demo.com';
      const hasEtab = Array.isArray(dm.comptesEtablissement) && dm.comptesEtablissement.some(function (c) {
        return c && String(c.email || '').toLowerCase() === emailEtab.toLowerCase();
      });
      if (!hasEtab) {
        try {
          const cr = dm.createCompteEtablissement(
            emailEtab,
            'Etab2026!',
            'ENRICH',
            'Établissement',
            emailEtab,
            etabSiege.codeInterne,
            soc.codeInterne,
            ex1.id
          );
          if (cr && cr.compte) tag(cr.compte, seedRunId);
          report.created.comptesEtablissement++;
        } catch (_) {}
      }
    }

    setViewFieldsConfigDemo(dm, seedRunId);
    seedDemoNotificationsReactForSoc(admin.id, soc);
    seedDemoAccesExternesForSoc(admin.id, soc);
    seedDemoModificationHistoryForSoc(admin.id, soc, ex1);
    seedDemoCalendarReminders(soc);
    seedDemoTaxesImpotsEcheancesMerge(soc);
    seedDemoGestionCommercialeMerge([ex1, exPrev, exPrev2]);
    seedDemoWorkflowsBeta(ex1);

    try { stripSeedFieldsFromObject(soc); } catch (_) {}

    if (admin && soc && soc.codeInterne) {
      admin.societeCouranteCodeInterne = soc.codeInterne;
    }
    markSessionForAdmin(admin);
    dm.saveToLocalStorage();
    invalidateReactFinaxisCacheAfterLegacySeed();

    return {
      scenario: 'enrich-siret',
      siret: siretTarget,
      raisonSociale: soc.raisonSociale,
      report: report,
      societes: [soc.raisonSociale],
      created: report.created.societes > 0
    };
  }

  async function seedDemo(options) {
    options = options || {};
    beginDemoSeedLocalModeLegacy();
    const seedRunId = newSeedRunId();
    registerSeedRun(seedRunId, 'demo', 'overwrite');
    backupViewFieldsConfig(seedRunId);

    const dm = ensureDataManager();
    ensureClasses();
    assertDemoSeedPrerequisites();
    const report = createReport('overwrite');

    try {
    var purgeOk = false;
    for (var purgeTry = 0; purgeTry < 2 && !purgeOk; purgeTry++) {
      try {
        await purgeAllStorageBeforeDemoSeed(dm);
        purgeOk = true;
      } catch (purgeErr) {
        if (purgeTry >= 1) throw purgeErr;
        console.warn('Purge démo — nouvelle tentative:', purgeErr);
      }
    }
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();

    const year = new Date().getFullYear();

    // === ADMIN dirigeant DEMO (toutes données fictives) ===
    const admin = createAdmin(dm, {
      loginEmail: 'demo@demo.com',
      password: 'Demo2026!',
      role: 'super-admin',
      dirigeant: {
        titre: 'M.', nom: 'DÉMO', prenom: 'Dirigeant',
        email: 'demo@demo.com', telephone: '0900000000',
        adresse: '1 Rue de la Démonstration', codePostal: '75001', ville: 'Villedémo-sur-Seine',
        estAssocie: true
      },
      societe: {
        raisonSociale: 'SOCIÉTÉ DÉMO ALPHA',
        siret: SEED_ENRICH_DEFAULT_SIRET,
        parametres: { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui', visualTheme: 'default' },
        exercice: { dateDebut: isoDate(year, 1, 1), dateFin: isoDate(year, 12, 31) }
      }
    });
    tag(admin, seedRunId);
    report.created.admins = 1;

    // === SOCIÉTÉ 1 : SOCIÉTÉ DÉMO ALPHA (SARL) — N (actif) + N-1 (clôturé) + N-2 (clôturé) ===
    const soc1 = admin.getSocieteCourante();
    tag(soc1, seedRunId);
    soc1.formeJuridique = 'SARL';

    const ex1 = soc1.getExerciceActif();
    if (ex1) {
      tag(ex1, seedRunId);
      fillExerciceJuridiqueDemo(ex1, { seedRunId, formeJuridique: 'SARL', capitalSocial: 50000, raisonSociale: 'SOCIÉTÉ DÉMO ALPHA', siret: soc1.siret });
      fillExerciceSocialDemo(ex1, { seedRunId });
      fillExerciceFiscalDemo(ex1);
      setFieldsInputConfigurationDemo(ex1);
    }

    // Exercice N-1 (clôturé)
    const exPrev = ensureExercice(soc1, isoDate(year - 1, 1, 1), isoDate(year - 1, 12, 31), 'cloture', report);
    if (exPrev) {
      tag(exPrev, seedRunId);
      fillExerciceJuridiqueDemo(exPrev, { seedRunId, formeJuridique: 'SARL', capitalSocial: 25000, raisonSociale: 'SOCIÉTÉ DÉMO ALPHA', siret: soc1.siret });
      fillExerciceSocialDemo(exPrev, { seedRunId });
      fillExerciceFiscalDemo(exPrev);
      setFieldsInputConfigurationDemo(exPrev);
      exPrev.social.nombreSalaries = 12;
      exPrev.social.nombreCDI = 10;
      exPrev.social.masseSalarialeAnnuelle = 588000;
    }

    // Exercice N-2 (clôturé / archivé)
    const exPrev2 = ensureExercice(soc1, isoDate(year - 2, 1, 1), isoDate(year - 2, 12, 31), 'cloture', report);
    if (exPrev2) {
      tag(exPrev2, seedRunId);
      fillExerciceJuridiqueDemo(exPrev2, { seedRunId, formeJuridique: 'SARL', capitalSocial: 25000, raisonSociale: 'SOCIÉTÉ DÉMO ALPHA', siret: soc1.siret });
      fillExerciceSocialDemo(exPrev2, { seedRunId });
      fillExerciceFiscalDemo(exPrev2);
      setFieldsInputConfigurationDemo(exPrev2);
      exPrev2.social.nombreSalaries = 8;
      exPrev2.social.nombreCDI = 7;
      exPrev2.social.masseSalarialeAnnuelle = 392000;
    }

    if (soc1 && ex1 && typeof soc1.setExerciceActif === 'function') soc1.setExerciceActif(ex1.id);
    seedDemoClients(soc1, seedRunId);

    // === SOCIÉTÉ 2 : SOCIÉTÉ DÉMO BÊTA (SAS) — 1 exercice actif ===
    const ex2 = new window.Exercice(isoDate(year, 1, 1), isoDate(year, 12, 31));
    tag(ex2, seedRunId);
    const siret2 = randomSiret('999111200000');
    ex2.juridique.raisonSociale = 'SOCIÉTÉ DÉMO BÊTA';
    ex2.juridique.siret = siret2;
    fillExerciceJuridiqueDemo(ex2, {
      seedRunId, variantBeta: true, formeJuridique: 'SAS', capitalSocial: 150000, raisonSociale: 'SOCIÉTÉ DÉMO BÊTA',
      siret: siret2, ville: 'Villedémo-Sud', codePostal: '13002', adresse: '99 Avenue Démo Bêta',
      dateCreation: isoDate(year - 8, 4, 22)
    });
    fillExerciceSocialDemo(ex2, { seedRunId });
    fillExerciceFiscalDemo(ex2);
    setFieldsInputConfigurationDemo(ex2);
    ex2.social.nombreSalaries = 35;
    ex2.social.nombreCDI = 32;
    ex2.social.masseSalarialeAnnuelle = 1680000;

    const soc2 = createSocieteWithExercises('SOCIÉTÉ DÉMO BÊTA', siret2, [ex2]);
    soc2.formeJuridique = 'SAS';
    soc2.parametres = { gestionSalaries: 'Oui', etablissementsSecondaires: 'Oui', filialesParticipations: 'Oui', visualTheme: 'default' };
    admin.addSociete(soc2);
    tag(soc2, seedRunId);
    seedDemoClients(soc2, seedRunId);
    report.created.societes++;
    report.created.exercices++;

    // Exercices N-1 / N-2 (BÊTA) — même richesse que ALPHA pour les vues multi-exercices
    let exBetaPrev = ensureExercice(soc2, isoDate(year - 1, 1, 1), isoDate(year - 1, 12, 31), 'cloture', report);
    if (exBetaPrev) {
      tag(exBetaPrev, seedRunId);
      fillExerciceJuridiqueDemo(exBetaPrev, {
        seedRunId: seedRunId, variantBeta: true, formeJuridique: 'SAS', capitalSocial: 120000, raisonSociale: 'SOCIÉTÉ DÉMO BÊTA',
        siret: siret2, ville: 'Villedémo-Sud', codePostal: '13002', adresse: '99 Avenue Démo Bêta',
        dateCreation: isoDate(year - 8, 4, 22)
      });
      fillExerciceSocialDemo(exBetaPrev, { seedRunId: seedRunId });
      fillExerciceFiscalDemo(exBetaPrev);
      setFieldsInputConfigurationDemo(exBetaPrev);
      exBetaPrev.social.nombreSalaries = 28;
      exBetaPrev.social.nombreCDI = 26;
      exBetaPrev.social.masseSalarialeAnnuelle = 1340000;
    }
    let exBetaPrev2 = ensureExercice(soc2, isoDate(year - 2, 1, 1), isoDate(year - 2, 12, 31), 'cloture', report);
    if (exBetaPrev2) {
      tag(exBetaPrev2, seedRunId);
      fillExerciceJuridiqueDemo(exBetaPrev2, {
        seedRunId: seedRunId, variantBeta: true, formeJuridique: 'SAS', capitalSocial: 100000, raisonSociale: 'SOCIÉTÉ DÉMO BÊTA',
        siret: siret2, ville: 'Villedémo-Sud', codePostal: '13002', adresse: '99 Avenue Démo Bêta',
        dateCreation: isoDate(year - 8, 4, 22)
      });
      fillExerciceSocialDemo(exBetaPrev2, { seedRunId: seedRunId });
      fillExerciceFiscalDemo(exBetaPrev2);
      setFieldsInputConfigurationDemo(exBetaPrev2);
      exBetaPrev2.social.nombreSalaries = 22;
      exBetaPrev2.social.nombreCDI = 20;
      exBetaPrev2.social.masseSalarialeAnnuelle = 1050000;
    }
    if (typeof soc2.setExerciceActif === 'function' && ex2 && ex2.id) {
      soc2.setExerciceActif(ex2.id);
    }

    // === Compte établissement (rattaché au siège de soc1) ===
    const etabSiege = (ex1 && Array.isArray(ex1.juridique.etablissementsSecondaires)) ? ex1.juridique.etablissementsSecondaires[0] : null;
    if (etabSiege && etabSiege.codeInterne && typeof dm.createCompteEtablissement === 'function') {
      try {
        const cr = dm.createCompteEtablissement(
          'etablissement@demo.com',
          'Etab2026!',
          'DÉMO', 'Établissement',
          'etablissement@demo.com',
          etabSiege.codeInterne,
          soc1.codeInterne,
          ex1.id
        );
        if (cr && cr.compte) tag(cr.compte, seedRunId);
        report.created.comptesEtablissement++;
      } catch (_) {}
    }

    // === Utilisateurs Ma Société (collaborateur + 5 autres, accès partagé ALPHA / BÊTA) ===
    const demoCollaborateurs = seedDemoMaSocieteCollaborateurs(dm, admin, soc1, soc2, seedRunId, report);

    // === ViewFieldsConfig (titres + champs personnalisés) ===
    setViewFieldsConfigDemo(dm, seedRunId);

    // === Notifications React (format finaxis_notifications_v4) + paramètres ===
    seedDemoNotificationsReact(admin.id, soc1, soc2);

    // === Accès externes ===
    seedDemoAccesExternes(admin.id, soc1, soc2);

    // === Historique modifications ===
    seedDemoModificationHistory(admin.id, soc1, ex1, soc2, ex2);

    // === Calendrier (rappels + échéances + statuts) ===
    seedDemoCalendarReminders(soc1);
    seedDemoTaxesImpotsEcheances(soc1, soc2);

    // === Gestion commerciale (articles, devis, factures, avoirs) — fusion sans effacer l’existant ===
    seedDemoGestionCommercialeMerge([ex1, exPrev, exPrev2, ex2, exBetaPrev, exBetaPrev2]);

    // === Workflows (Pilotage) — lignes liées à la démo BÊTA ===
    seedDemoWorkflowsBeta(ex2);

    // Détagger les sociétés (apparaissent comme "réelles" dans la liste)
    try {
      stripSeedFieldsFromObject(soc1);
      stripSeedFieldsFromObject(soc2);
    } catch (_) {}

    markSessionForAdmin(admin);
    dm.saveToLocalStorage();
    var validation = finalizeDemoSeedPipeline(dm);
    var administrateursStockes = Array.isArray(dm.administrateurs) ? dm.administrateurs.length : 0;

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DEMO_SEED_VERSION_LS_KEY, DEMO_SEED_VERSION);
        try {
          localStorage.removeItem('finaxis_demo_seed_version');
        } catch (_) {}
      }
    } catch (_) {}

    return {
      scenario: 'demo',
      report,
      validation: validation,
      administrateursStockes: administrateursStockes,
      comptes: [
        { email: 'demo@demo.com', password: 'Demo2026!', role: 'super-admin' },
        { email: 'etablissement@demo.com', password: 'Etab2026!', role: 'compteEtablissement' }
      ].concat(demoCollaborateurs),
      societes: [soc1.raisonSociale, soc2.raisonSociale]
    };
    } catch (seedErr) {
      if (!report.errors) report.errors = [];
      report.errors.push(seedErr && seedErr.message ? seedErr.message : String(seedErr));
      throw seedErr;
    } finally {
      endDemoSeedLocalModeLegacy();
    }
  }

  async function clearAll() {
    const dm = ensureDataManager();
    if (typeof dm.clearAll === 'function') await dm.clearAll(true);
    try {
      [
        'notifications', 'calendarReminders', 'finaxis_view_fields_config',
        'finaxis_notifications_v4', 'finaxis_notif_settings',
        'finaxis_acces_externes_v1', 'modificationHistory',
        'taxesImpotsEcheances', 'calendarEcheanceStatuts',
        'gestionCommerciale', 'gestionCommerciale_numeros'
      ].forEach((k) => {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
      });
    } catch (_) {}
    return { scenario: 'clear' };
  }

  async function clearTestDataOnly(options) {
    options = options || {};
    const dm = ensureDataManager();
    const runId = options.runId || null; // null = tout
    try {
      if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();
    } catch (_) {}

    // 1) Supprimer comptes établissement taggés
    if (Array.isArray(dm.comptesEtablissement)) {
      dm.comptesEtablissement = dm.comptesEtablissement.filter((c) => !isTaggedRun(c, runId));
    }

    // 2) Supprimer sociétés/exercices taggés + nettoyer contenus taggés dans exercices restants
    const admins = Array.isArray(dm.administrateurs) ? dm.administrateurs : [];
    admins.forEach((admin) => {
      if (!admin) return;

      // supprimer les admins taggés
      // (on le fait après, pour ne pas casser l'itération)

      // nettoyer sociétés
      if (Array.isArray(admin.societes)) {
        admin.societes = admin.societes.filter((soc) => {
          // On supprime aussi les sociétés TEST même si elles n'ont plus les tags seed.
          return !(isTaggedRun(soc, runId) || isFinaxisTestSociete(soc) || isTestLimitsSociete(soc));
        });
      }

      // nettoyer droits d'accès si possible
      if (Array.isArray(admin.droitsAccesSociete) && Array.isArray(admin.societes)) {
        const keepCodes = new Set(admin.societes.map((s) => (s && s.codeInterne) || '').filter(Boolean));
        admin.droitsAccesSociete = admin.droitsAccesSociete.filter((d) => d && keepCodes.has(d.societeCodeInterne));
      }

      // pour chaque société restante, enlever exercices taggés et éléments taggés
      const societes = admin.getSocietes ? admin.getSocietes() : (admin.societes || []);
      (societes || []).forEach((soc) => {
        if (!soc) return;
        if (Array.isArray(soc.exercices)) {
          soc.exercices = soc.exercices.filter((ex) => !isTaggedRun(ex, runId));
        }
        const exActif = soc.getExerciceActif ? soc.getExerciceActif() : null;
        (soc.exercices || []).forEach((ex) => {
          if (!ex || !ex.juridique) return;
          const j = ex.juridique;
          if (Array.isArray(j.etablissementsSecondaires)) j.etablissementsSecondaires = j.etablissementsSecondaires.filter((e) => !isTagged(e));
          if (Array.isArray(j.participations)) j.participations = j.participations.filter((p) => !isTagged(p));
          if (Array.isArray(j.vehicules)) j.vehicules = j.vehicules.filter((v) => !isTagged(v));
          if (Array.isArray(j.trajets)) j.trajets = j.trajets.filter((t) => !isTagged(t));
          if (j.trajetsParDate && typeof j.trajetsParDate === 'object') {
            Object.keys(j.trajetsParDate).forEach((k) => {
              const arr = j.trajetsParDate[k];
              if (Array.isArray(arr)) j.trajetsParDate[k] = arr.filter((t) => !isTagged(t));
              if (Array.isArray(j.trajetsParDate[k]) && j.trajetsParDate[k].length === 0) delete j.trajetsParDate[k];
            });
          }
          if (Array.isArray(j.documents)) j.documents = j.documents.filter((d) => !isTagged(d));
          if (Array.isArray(j.associes)) j.associes = j.associes.filter((a) => !isTagged(a));
        });

        // clients
        if (Array.isArray(soc.clients)) soc.clients = soc.clients.filter((c) => !isTaggedRun(c, runId));

        // recaler exercice actif si nécessaire
        if (soc.exercices && soc.exercices.length > 0 && soc.exerciceActifId && !soc.exercices.find((e) => e && e.id === soc.exerciceActifId)) {
          soc.exerciceActifId = soc.exercices[0].id;
        }
        // éviter variable inutilisée
        void exActif;
      });
    });

    // 3) Supprimer admins taggés (après nettoyage)
    if (Array.isArray(dm.administrateurs)) {
      dm.administrateurs = dm.administrateurs.filter((a) => !isTaggedRun(a, runId));
    }

    // 4) Nettoyer notifications / rappels taggés
    try {
      const rawN = getKey('notifications');
      const n = rawN ? safeJsonParse(rawN, []) : [];
      if (Array.isArray(n)) setKey('notifications', n.filter((x) => !(x && x.__seedTag === SEED_TAG && (!runId || x.__seedRunId === runId))));
    } catch (_) {}
    try {
      const rawR = getKey('calendarReminders');
      const r = rawR ? safeJsonParse(rawR, []) : [];
      if (Array.isArray(r)) setKey('calendarReminders', r.filter((x) => !(x && x.__seedTag === SEED_TAG && (!runId || x.__seedRunId === runId))));
    } catch (_) {}

    // Restaurer la config champs si elle a été modifiée par ce seed run
    if (runId) restoreViewFieldsConfig(runId);

    // Mettre à jour le registre des runs
    if (runId) {
      const runs = getSeedRuns().filter((x) => x && x.id !== runId);
      saveSeedRuns(runs);
    } else {
      // suppression globale: vider le registre et les backups
      saveSeedRuns([]);
      try { setKey(SEED_VIEWFIELDS_BACKUP_KEY, {}); } catch (_) {}
    }

    // Sauvegarder
    try {
      if (typeof dm.saveToLocalStorage === 'function') dm.saveToLocalStorage();
    } catch (_) {}

    invalidateReactFinaxisCacheAfterLegacySeed();

    return { scenario: 'clear-test-only', runId: runId || 'ALL' };
  }

  function getCredentialsFromSeedResult(seedResult) {
    const items = (seedResult && seedResult.comptes) ? seedResult.comptes : [];
    return items
      .map((c) => `${c.role || 'user'} | ${c.email} | ${c.password}`)
      .join('\n');
  }

  async function run(name, options) {
    const dmReady = typeof window.dataManagerReady !== 'undefined' ? window.dataManagerReady : Promise.resolve();
    await dmReady;

    var result;
    if (name === 'minimal') result = await seedMinimal(options);
    else if (name === 'complet') result = await seedFull(options);
    else if (name === 'cas-limites') result = await seedEdgeCases(options);
    else if (name === 'demo') result = await seedDemo(options);
    else if (name === 'enrich-siret') result = await seedEnrichBySiret(options);
    else if (name === 'frais-km') result = await seedFraisKilometriquesBySiret(options);
    else if (name === 'clear') result = await clearAll();
    else throw new Error('Scénario inconnu: ' + name);

    invalidateReactFinaxisCacheAfterLegacySeed();
    return result;
  }

  /** Met à jour noms collaborateurs + utilisateurs en attente (sans réécrire tout le jeu démo). */
  function refreshMaSocieteDemoNoms(options) {
    options = options || {};
    const siretTarget = normSiret14(options.siret || SEED_ENRICH_DEFAULT_SIRET);
    const dm = ensureDataManager();
    if (typeof dm.loadFromLocalStorage === 'function') dm.loadFromLocalStorage();
    const ctx = findSocieteContextBySiret(dm, siretTarget);
    if (!ctx || !ctx.soc) {
      return { success: false, error: 'Société introuvable pour SIRET ' + siretTarget };
    }
    const seedRunId = newSeedRunId();
    const year = new Date().getFullYear();
    const collabDefs = [
      {
        loginEmail: 'collaborateur@demo.com',
        dirigeant: { titre: 'Mme', nom: 'RENARD', prenom: 'Chloé', email: 'collaborateur@demo.com', telephone: '0900000099' }
      },
      {
        loginEmail: 'lucas.martin@demo.com',
        dirigeant: { titre: 'M.', nom: 'CHEVALIER', prenom: 'Adrien', email: 'lucas.martin@demo.com', telephone: '0900000101' }
      },
      {
        loginEmail: 'sophie.bernard@demo.com',
        dirigeant: { titre: 'Mme', nom: 'MARCHAND', prenom: 'Margot', email: 'sophie.bernard@demo.com', telephone: '0900000102' }
      },
      {
        loginEmail: 'karim.diallo@demo.com',
        dirigeant: { titre: 'M.', nom: 'BONNET', prenom: 'Rémi', email: 'karim.diallo@demo.com', telephone: '0900000103' }
      },
      {
        loginEmail: 'emma.petit@demo.com',
        dirigeant: { titre: 'Mme', nom: 'LEFEVRE', prenom: 'Louise', email: 'emma.petit@demo.com', telephone: '0900000104' }
      },
      {
        loginEmail: 'thomas.leroy@demo.com',
        dirigeant: { titre: 'M.', nom: 'PERRIN', prenom: 'Jules', email: 'thomas.leroy@demo.com', telephone: '0900000105' }
      }
    ];
    let collabUpdated = 0;
    collabDefs.forEach(function (def) {
      const email = normEmail(def.loginEmail);
      const userRes =
        typeof dm.findAdministrateurByEmail === 'function' ? dm.findAdministrateurByEmail(email) : null;
      if (userRes) {
        syncDemoCollaborateurDirigeantFromDef(userRes, def);
        collabUpdated++;
      }
    });
    let exercicesUpdated = 0;
    (ctx.soc.exercices || []).forEach(function (ex) {
      if (!ex || !ex.juridique) return;
      ex.juridique.utilisateursEnAttente = buildDemoUtilisateursEnAttente(seedRunId, year, DEMO_BULK_COUNT);
      ex.juridique.nombreUtilisateursEnAttente = ex.juridique.utilisateursEnAttente.length;
      exercicesUpdated++;
    });
    dm.saveToLocalStorage();
    invalidateReactFinaxisCacheAfterLegacySeed();
    return {
      success: true,
      siret: siretTarget,
      collaborateursMisAJour: collabUpdated,
      exercicesMisAJour: exercicesUpdated
    };
  }

  window.TestDataSeeder = {
    run,
    seedMinimal,
    seedFull,
    seedEdgeCases,
    seedDemo,
    seedEnrichBySiret,
    seedFraisKilometriquesBySiret,
    refreshMaSocieteDemoNoms: refreshMaSocieteDemoNoms,
    SEED_ENRICH_DEFAULT_SIRET: SEED_ENRICH_DEFAULT_SIRET,
    DEMO_SEED_VERSION: DEMO_SEED_VERSION,
    DEMO_SEED_VERSION_LS_KEY: DEMO_SEED_VERSION_LS_KEY,
    validateDemoSeedIntegrity: validateDemoSeedIntegrityLegacy,
    finalizeDemoSeedPipeline: finalizeDemoSeedPipeline,
    /** À appeler si une écriture legacy a lieu hors `run()` — aligne le cache HUB React sans F5. */
    syncReactHubAfterLegacyWrite: invalidateReactFinaxisCacheAfterLegacySeed,
    clearAll,
    clearTestDataOnly,
    getSeedRuns: getSeedRuns,
    getLastSeedRunId: getLastSeedRunId,
    deleteSocietesBySirets: deleteSocietesBySirets,
    listTestData: listTestData,
    getCredentialsFromSeedResult,
    // debug rapide
    readStorageAdminAccounts: function () {
      const raw = getKey('adminAccounts');
      return raw ? safeJsonParse(raw, raw) : null;
    }
  };
})();

