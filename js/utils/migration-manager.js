/**
 * ============================================
 * 🛠️ MIGRATION MANAGER
 * Gestion centralisée de toutes les migrations
 * ============================================
 *
 * - Registre unique des migrations (dataManager + migrationHelper)
 * - Exécution ordonnée, rapport et commandes debug
 *
 * Usage:
 *   MigrationManager.runDataManagerMigrations(dataManager)  — migrations DataManager (à l’init)
 *   MigrationManager.runMigrationHelperMigrations()         — migrations MigrationHelper (DOMContentLoaded)
 *   MigrationManager.runAll()                              — tout (si dataManager + migrationHelper prêts)
 *   MigrationManager.list()                                — liste des migrations
 *   MigrationManager.getStatus()                           — dernière exécution, version
 */

(function() {
    'use strict';

    var VERSION = '1.0.0';
    var STORAGE_KEY_LAST_RUN = 'finaxis_migration_manager_last_run';
    var STORAGE_KEY_VERSION = 'finaxis_migration_manager_version';

    /** Ordre des migrations DataManager (appelées sur l’instance dataManager) */
    var DATA_MANAGER_MIGRATIONS = [
        { id: 'multiSocietes', name: 'Multi-sociétés (societes[])' },
        { id: 'utilisateursMaSociete', name: 'Utilisateurs Ma Société / partage' },
        { id: 'codesInternes', name: 'Codes internes (sociétés, associés, etc.)' },
        { id: 'premierExerciceAnneeCivile', name: 'Premier exercice → année civile' },
        { id: 'codeExerciceFormat', name: 'Code exercice → format EX (EX202512)' },
        { id: 'supprimerSocietesInvalides', name: 'Suppression sociétés invalides' },
        { id: 'viewFieldsConfigVersGlobal', name: 'Config Gestion des champs → tous les comptes' },
        { id: 'sessionLastViewHubMaSociete', name: 'lastView → hub Ma société (sortie espace privé société)' },
        { id: 'juridiqueDepuisEtablissementLiee', name: 'Juridique / social ← fiche établissement (lien SIRET)' }
    ];

    /** Méthodes DataManager réelles (nom de la fonction) */
    var DATA_MANAGER_METHODS = [
        'migrerMultiSocietes',
        'migrerUtilisateursMaSocieteSocietePartagee',
        'migrerCodesInternes',
        'migrerPremierExerciceAnneeCivile',
        'migrerCodeExerciceFormat',
        'migrerSupprimerSocietesInvalides',
        'migrerViewFieldsConfigVersGlobal',
        'migrerSessionLastViewVersHubMaSociete',
        'migrerJuridiqueDepuisFicheEtablissementLiee'
    ];

    /** Étapes MigrationHelper (à exécuter dans cet ordre) */
    var MIGRATION_HELPER_STEPS = [
        { id: 'backup', name: 'Backup pré-migration', fn: 'creerBackup' },
        { id: 'verifier', name: 'Vérification besoin migration', fn: 'verifierMigration' },
        { id: 'migrerTous', name: 'Migration globale (comptes)', fn: 'migrerTous', optional: true },
        { id: 'nettoyer', name: 'Nettoyage anciennes structures', fn: 'nettoyerAnciennesStructures', optional: true },
        { id: 'marquer', name: 'Marquer migration effectuée', fn: 'marquerMigrationEffectuee', optional: true },
        { id: 'corrigerCodes', name: 'Correction codes exercices', fn: 'corrigerCodesExercices' },
        { id: 'migrerTitres', name: 'Migration titres', fn: 'migrerTitres' },
        { id: 'migrerComptesAssocies', name: 'Migration comptes associés (fiches + doublons)', fn: 'migrerComptesAssocies' },
        { id: 'migrerImport', name: 'Migration données import', fn: 'migrerDonneesImport' },
        { id: 'migrerCompatStockageContextualise', name: 'Migration compat stockage contextualisé', fn: 'migrerCompatStockageContextualise', optional: true },
        { id: 'nettoyageDedoublonnage', name: 'Nettoyage & dédoublonnage assisté (imports en attente)', fn: 'migrerNettoyageDedoublonnageAssiste', optional: true },
        { id: 'doubleValidationVersioning', name: 'Double validation (ops sensibles) & versioning (annulation)', fn: 'migrerDoubleValidationEtVersioning', optional: true }
    ];

    function getLogger() {
        if (typeof logger !== 'undefined' && logger.migration) return logger;
        return null;
    }

    function log(msg) {
        var l = getLogger();
        if (l) l.migration(msg);
        else console.log(msg);
    }

    function logError(msg, err) {
        if (typeof logger !== 'undefined' && logger.migration) logger.migration(msg);
        else console.error(msg, err || '');
    }

    /**
     * Exécute toutes les migrations DataManager dans l’ordre.
     * @param {Object} dataManager - Instance dataManager (this depuis initialize)
     * @returns {{ success: boolean, run: string[], errors: Array }}
     */
    function runDataManagerMigrations(dataManager) {
        if (!dataManager || !Array.isArray(DATA_MANAGER_METHODS)) {
            return { success: false, run: [], errors: ['DataManager ou registre manquant'] };
        }
        var run = [];
        var errors = [];
        for (var i = 0; i < DATA_MANAGER_METHODS.length; i++) {
            var methodName = DATA_MANAGER_METHODS[i];
            var meta = DATA_MANAGER_MIGRATIONS[i] || { id: methodName, name: methodName };
            try {
                if (typeof dataManager[methodName] === 'function') {
                    dataManager[methodName].call(dataManager);
                    run.push(meta.id);
                } else {
                    logError('Migration DataManager manquante: ' + methodName);
                    errors.push({ step: meta.id, message: 'Fonction manquante: ' + methodName });
                }
            } catch (e) {
                logError('Erreur migration ' + meta.id, e);
                errors.push({ step: meta.id, message: (e && e.message) || String(e) });
            }
        }
        if (errors.length === 0 && run.length > 0) {
            try {
                setLastRun('dataManager', run);
            } catch (_) {}
        }
        return { success: errors.length === 0, run: run, errors: errors };
    }

    /**
     * Exécute le flux MigrationHelper (backup, vérif, migrations, codes, titres, import).
     * À appeler après DOMContentLoaded, quand migrationHelper est disponible.
     * @param {Object} [helper] - Instance migrationHelper (window.migrationHelper si absent)
     * @returns {{ success: boolean, run: string[], report: Object, errors: Array }}
     */
    function runMigrationHelperMigrations(helper) {
        helper = helper || (typeof window !== 'undefined' && window.migrationHelper);
        if (!helper) {
            log('MigrationManager: migrationHelper non disponible, étape MigrationHelper ignorée.');
            return { success: true, run: [], report: {}, errors: [] };
        }
        var run = [];
        var errors = [];
        var report = { needsMigration: false, migratedCount: 0, errorCount: 0 };

        try {
            // Backup
            if (typeof helper.creerBackup === 'function') {
                helper.creerBackup();
                run.push('backup');
            }

            // Vérification (info uniquement)
            var verificationResult = typeof helper.verifierMigration === 'function'
                ? helper.verifierMigration()
                : { needsMigration: false, comptes: [] };
            report.needsMigration = verificationResult.needsMigration === true;

            // Toujours migrer les comptes présents (migrerTous parcourt tous les admins)
            if (typeof helper.migrerTous === 'function') {
                var migrationResult = helper.migrerTous();
                report.migratedCount = migrationResult.migratedCount || 0;
                report.errorCount = migrationResult.errorCount || 0;
                run.push('migrerTous');
                if (report.migratedCount > 0) {
                    if (typeof helper.nettoyerAnciennesStructures === 'function') {
                        helper.nettoyerAnciennesStructures();
                        run.push('nettoyer');
                    }
                    if (typeof helper.marquerMigrationEffectuee === 'function') {
                        helper.marquerMigrationEffectuee();
                        run.push('marquer');
                    }
                }
            }

            // Toujours exécuter
            if (typeof helper.corrigerCodesExercices === 'function') {
                helper.corrigerCodesExercices();
                run.push('corrigerCodes');
            }
            if (typeof helper.migrerTitres === 'function') {
                helper.migrerTitres();
                run.push('migrerTitres');
            }
            if (typeof helper.migrerComptesAssocies === 'function') {
                helper.migrerComptesAssocies();
                run.push('migrerComptesAssocies');
            }
            if (typeof helper.migrerDonneesImport === 'function') {
                helper.migrerDonneesImport();
                run.push('migrerImport');
            }
            if (typeof helper.migrerCompatStockageContextualise === 'function') {
                helper.migrerCompatStockageContextualise();
                run.push('migrerCompatStockageContextualise');
            }
            if (typeof helper.migrerNettoyageDedoublonnageAssiste === 'function') {
                helper.migrerNettoyageDedoublonnageAssiste();
                run.push('nettoyageDedoublonnage');
            }
            if (typeof helper.migrerDoubleValidationEtVersioning === 'function') {
                helper.migrerDoubleValidationEtVersioning();
                run.push('doubleValidationVersioning');
            }
        } catch (e) {
            logError('Erreur MigrationHelper', e);
            errors.push({ step: 'migrationHelper', message: (e && e.message) || String(e) });
        }

        try {
            setLastRun('migrationHelper', run);
        } catch (_) {}
        return {
            success: errors.length === 0,
            run: run,
            report: report,
            errors: errors
        };
    }

    /**
     * Exécute toutes les migrations (DataManager puis MigrationHelper).
     * À appeler quand dataManager est initialisé et (optionnel) migrationHelper chargé.
     */
    function runAll() {
        var dm = typeof window !== 'undefined' && window.dataManager;
        var resultDM = { success: true, run: [], errors: [] };
        if (dm) resultDM = runDataManagerMigrations(dm);
        var resultHelper = runMigrationHelperMigrations();
        return {
            dataManager: resultDM,
            migrationHelper: resultHelper,
            success: resultDM.success && resultHelper.success
        };
    }

    /**
     * Liste des migrations enregistrées (pour affichage / debug).
     */
    function list() {
        return {
            dataManager: DATA_MANAGER_MIGRATIONS.map(function(m, i) {
                return { id: m.id, name: m.name, method: DATA_MANAGER_METHODS[i] };
            }),
            migrationHelper: MIGRATION_HELPER_STEPS.map(function(s) {
                return { id: s.id, name: s.name, fn: s.fn };
            })
        };
    }

    /**
     * Statut : dernière exécution, version.
     */
    function getStatus() {
        try {
            var lastRun = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_LAST_RUN) : null;
            var version = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_VERSION) : null;
            var info = typeof window.migrationHelper !== 'undefined' && window.migrationHelper.getVersionInfo
                ? window.migrationHelper.getVersionInfo()
                : {};
            return {
                version: VERSION,
                storageVersion: version,
                lastRun: lastRun ? (function() { try { return JSON.parse(lastRun); } catch (_) { return lastRun; } })() : null,
                hasBackup: info.hasBackup === true,
                lastMigration: info.lastMigration || null
            };
        } catch (_) {
            return { version: VERSION, lastRun: null };
        }
    }

    function setLastRun(category, run) {
        if (typeof localStorage === 'undefined') return;
        var payload = { category: category, run: run, at: new Date().toISOString() };
        localStorage.setItem(STORAGE_KEY_LAST_RUN, JSON.stringify(payload));
        localStorage.setItem(STORAGE_KEY_VERSION, VERSION);
    }

    /** Exécuter une seule migration DataManager par id (pour debug). */
    function runOneDataManager(dataManager, id) {
        var idx = -1;
        for (var i = 0; i < DATA_MANAGER_MIGRATIONS.length; i++) {
            if (DATA_MANAGER_MIGRATIONS[i].id === id) { idx = i; break; }
        }
        if (idx < 0 || !dataManager || typeof dataManager[DATA_MANAGER_METHODS[idx]] !== 'function') return false;
        dataManager[DATA_MANAGER_METHODS[idx]].call(dataManager);
        return true;
    }

    window.MigrationManager = {
        VERSION: VERSION,
        runDataManagerMigrations: runDataManagerMigrations,
        runMigrationHelperMigrations: runMigrationHelperMigrations,
        runAll: runAll,
        list: list,
        getStatus: getStatus,
        runOneDataManager: runOneDataManager
    };

    if (typeof console !== 'undefined') {
        console.log('✅ MigrationManager (v' + VERSION + ') – migrations centralisées');
    }
})();
