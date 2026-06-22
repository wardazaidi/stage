/**
 * ============================================
 * 🔍 DIAGNOSTIC D'INTÉGRITÉ (EXERCICES)
 * Détection et réparation des anomalies de liaison aux EXERCICES
 * ============================================
 */

// ============================================
// CLASSE DIAGNOSTICEXERCICES
// ============================================

class DiagnosticExercices {
    constructor() {
        this.anomalies = [];
        this.verifications = []; // Toutes les vérifications (OK et anomalies)
        this.stats = {
            totalComptes: 0,
            totalExercices: 0,
            totalUtilisateurs: 0,
            totalUtilisateursEnAttente: 0,
            anomaliesDetectees: 0,
            anomaliesCritiques: 0,
            anomaliesAvertissement: 0,
            donneesOrphelines: 0,
            verificationsOK: 0
        };
    }

    /**
     * Lancer un diagnostic complet pour l'utilisateur actuel uniquement
     * @param {function(string): void} [onProgress] - Callback optionnel appelé avec le libellé de l'étape en cours
     */
    lancerDiagnostic(onProgress) {
        const step = (label) => { if (typeof onProgress === 'function') onProgress(label); };
        console.log('🔍 Lancement du diagnostic pour votre espace personnel...');

        this.anomalies = [];
        this.verifications = [];
        this.resetStats();

        const currentAdmin = dataManager.getCurrentAdministrateur();

        if (!currentAdmin) {
            console.error('❌ Aucun utilisateur connecté');
            return {
                anomalies: [],
                verifications: [],
                stats: this.stats,
                error: 'Aucun utilisateur connecté'
            };
        }

        this.stats.totalComptes = 1;
        step('Structure et société...');
        this.diagnostiquerAdmin(currentAdmin);
        step('Modules critiques & contrôles internes...');
        this.verifierModulesCritiques();
        step('Vérification stockage...');
        this.verifierTailleStockage();
        step('Terminé');

        console.log('✅ Diagnostic terminé pour votre espace personnel');
        console.log(`   📊 ${this.stats.anomaliesDetectees} anomalie(s) détectée(s)`);
        console.log(`   ✅ ${this.stats.verificationsOK} vérification(s) OK`);
        console.log(`   🔴 ${this.stats.anomaliesCritiques} critique(s)`);
        console.log(`   🟡 ${this.stats.anomaliesAvertissement} avertissement(s)`);

        return {
            anomalies: this.anomalies,
            verifications: this.verifications,
            stats: this.stats
        };
    }

    /**
     * Vérifier la présence et le bon câblage des modules critiques (SaveManager, DataManager, MigrationManager, Validation)
     * Ces contrôles sont purement internes (aucune écriture de données) et alimentent le diagnostic d'intégrité.
     */
    verifierModulesCritiques() {
        // DataManager
        const hasDataManager = typeof window !== 'undefined' && typeof window.dataManager !== 'undefined';
        this.ajouterVerification({
            statut: hasDataManager ? 'ok' : 'anomalie',
            type: hasDataManager ? undefined : 'critique',
            code: hasDataManager ? 'DATAMANAGER_OK' : 'DATAMANAGER_ABSENT',
            message: hasDataManager
                ? 'DataManager initialisé (window.dataManager présent).'
                : 'DataManager non initialisé : les données ne peuvent pas être lues/écrites correctement.',
            categorie: 'modules',
            reparable: false
        });

        // SaveManager
        const hasSaveManager = typeof window !== 'undefined'
            && typeof window.SaveManager !== 'undefined'
            && window.SaveManager
            && typeof window.SaveManager.saveView === 'function';
        this.ajouterVerification({
            statut: hasSaveManager ? 'ok' : 'anomalie',
            type: hasSaveManager ? undefined : 'critique',
            code: hasSaveManager ? 'SAVEMANAGER_OK' : 'SAVEMANAGER_ABSENT',
            message: hasSaveManager
                ? 'SaveManager disponible (saveView prêt pour les sauvegardes par vue).'
                : 'SaveManager non disponible : les sauvegardes centralisées par vue ne peuvent pas être exécutées.',
            categorie: 'modules',
            reparable: false
        });

        // MigrationManager (registre de migrations)
        const hasMigrationManager = typeof window !== 'undefined'
            && typeof window.MigrationManager !== 'undefined'
            && window.MigrationManager
            && typeof window.MigrationManager.runAll === 'function';
        this.ajouterVerification({
            statut: hasMigrationManager ? 'ok' : 'anomalie',
            type: hasMigrationManager ? undefined : 'avertissement',
            code: hasMigrationManager ? 'MIGRATIONMANAGER_OK' : 'MIGRATIONMANAGER_ABSENT',
            message: hasMigrationManager
                ? 'MigrationManager disponible (migrations centralisées prêtes à être exécutées).'
                : 'MigrationManager non disponible : les migrations centralisées ne sont pas orchestrées automatiquement.',
            categorie: 'modules',
            reparable: false
        });

        // Validation (vue validation) — on ne signale un problème que si la vue est présente dans le DOM
        const domHasValidationView = typeof document !== 'undefined' && document.getElementById('validationView');
        const hasValidationViewManager = typeof window !== 'undefined'
            && typeof window.validationViewManager !== 'undefined';
        if (domHasValidationView) {
            this.ajouterVerification({
                statut: hasValidationViewManager ? 'ok' : 'anomalie',
                type: hasValidationViewManager ? undefined : 'avertissement',
                code: hasValidationViewManager ? 'VALIDATION_VIEW_OK' : 'VALIDATION_VIEW_ABSENTE',
                message: hasValidationViewManager
                    ? 'ValidationViewManager chargé (vue Validation disponible).'
                    : 'ValidationViewManager non chargé alors que la vue Validation est présente.',
                categorie: 'modules',
                reparable: false
            });
        }
    }

    /**
     * Vérifier la taille du stockage localStorage (quota)
     */
    verifierTailleStockage() {
        try {
            if (typeof localStorage === 'undefined') return;
            let total = 0;
            const keys = Object.keys(localStorage);
            for (let i = 0; i < keys.length; i++) {
                total += (localStorage.getItem(keys[i]) || '').length * 2;
            }
            const totalMo = (total / (1024 * 1024)).toFixed(2);
            const seuilAvertissement = 4.5; // Mo (quota souvent 5 Mo)
            if (total > seuilAvertissement * 1024 * 1024) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'STOCKAGE_PLEIN',
                    message: `Stockage local : ${totalMo} Mo utilisés. Approche de la limite (5 Mo). Pensez à exporter ou nettoyer.`,
                    categorie: 'test_auto',
                    reparable: false
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'STOCKAGE_OK',
                    message: `Stockage local : ${totalMo} Mo utilisés`,
                    categorie: 'test_auto'
                });
            }
        } catch (e) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'STOCKAGE_ERREUR',
                message: 'Impossible de vérifier le stockage : ' + (e.message || 'erreur'),
                categorie: 'test_auto',
                reparable: false
            });
        }
    }

    /**
     * Réinitialiser les statistiques
     */
    resetStats() {
        this.stats = {
            totalComptes: 0,
            totalExercices: 0,
            totalUtilisateurs: 0,
            totalUtilisateursEnAttente: 0,
            anomaliesDetectees: 0,
            anomaliesCritiques: 0,
            anomaliesAvertissement: 0,
            donneesOrphelines: 0,
            verificationsOK: 0
        };
    }

    /**
     * Diagnostiquer un administrateur
     */
    diagnostiquerAdmin(admin) {
        // Vérifier la structure de base
        if (!admin.societe) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'SOCIETE_MANQUANTE',
                message: `Votre compte n'a pas de société associée`,
                categorie: 'structure',
                admin: admin.username,
                reparable: false
            });
            return;
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'SOCIETE_PRESENTE',
                message: `Société associée au compte`,
                categorie: 'structure'
            });
        }

        if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'AUCUN_EXERCICE',
                message: `Votre société n'a aucun EXERCICE`,
                categorie: 'exercices',
                admin: admin.username,
                reparable: true,
                reparation: 'creerExerciceDefaut'
            });
            return;
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'EXERCICES_PRESENTS',
                message: `${admin.societe.exercices.length} EXERCICE(s) présent(s)`,
                categorie: 'exercices'
            });
        }

        // Compter les exercices
        this.stats.totalExercices += admin.societe.exercices.length;

        // Vérifier chaque exercice
        admin.societe.exercices.forEach((exercice, index) => {
            this.diagnostiquerExercice(admin, exercice, index);
        });

        // Vérifier l'exercice actif
        this.verifierExerciceActif(admin);

        // Vérifications poussées : cohérence multi-exercices
        this.verifierCoherenceExercices(admin);

        // Vérification migration : structure EXERCICES (juridique, social, fiscal par exercice)
        this.verifierMigrationExercices(admin);

        // Vérifier si l'exercice actif est déjà clôturé (date fin dans le passé)
        this.verifierExerciceActifCloture(admin);

        // Vérifier les données orphelines (anciennes structures)
        this.verifierDonneesOrphelines(admin);

        // Vérifier les utilisateurs Ma Société et en attente
        this.verifierUtilisateurs(admin);

        // Vérifier la structure des tables (MCD / schéma relationnel)
        this.verifierStructureTables(admin);
        // Vérifier la conformité des nouvelles contraintes d'intégrité
        this.verifierConformiteContraintes(admin);

        // Test automatique intégré : stockage et complétude des données
        this.verifierTestAutomatique(admin);
    }

    /**
     * Vérifications alignées avec les contraintes SQL récentes.
     */
    verifierConformiteContraintes(admin) {
        const societe = admin && admin.societe ? admin.societe : null;
        if (!societe) return;

        const toDate = (s) => {
            const d = new Date(s);
            return Number.isNaN(d.getTime()) ? null : d;
        };

        // 1) SOCIETE : statut/radiation cohérents
        const statut = String(societe.statutSociete || '').trim().toLowerCase();
        const dateRadiation = String(societe.dateRadiation || '').trim();
        const statutValide = !statut || ['active', 'radiee', 'suspendue', 'en_sommeil'].includes(statut);
        this.ajouterVerification({
            statut: statutValide ? 'ok' : 'anomalie',
            ...(statutValide ? {} : { type: 'critique' }),
            code: statutValide ? 'SOCIETE_STATUT_OK' : 'SOCIETE_STATUT_INVALIDE',
            message: statutValide
                ? 'Société : statut conforme au référentiel.'
                : `Société : statut invalide "${societe.statutSociete}".`,
            categorie: 'structure',
            reparable: false
        });
        const radiationCoherente = (statut === 'radiee' && !!dateRadiation) || (statut !== 'radiee' && !dateRadiation) || !statut;
        this.ajouterVerification({
            statut: radiationCoherente ? 'ok' : 'anomalie',
            ...(radiationCoherente ? {} : { type: 'avertissement' }),
            code: radiationCoherente ? 'SOCIETE_RADIATION_OK' : 'SOCIETE_RADIATION_INCOHERENTE',
            message: radiationCoherente
                ? 'Société : cohérence statut/radiation validée.'
                : 'Société : incohérence entre statutSociete et dateRadiation.',
            categorie: 'structure',
            reparable: false
        });

        // 2) EXERCICE : périodes non chevauchantes
        const exercices = Array.isArray(societe.exercices) ? societe.exercices : [];
        const exDates = exercices
            .map((ex) => ({ ex, debut: toDate(ex.dateDebut), fin: toDate(ex.dateFin) }))
            .filter((x) => x.debut && x.fin)
            .sort((a, b) => a.debut - b.debut);
        let hasOverlap = false;
        for (let i = 0; i < exDates.length - 1; i++) {
            if (exDates[i].fin >= exDates[i + 1].debut) {
                hasOverlap = true;
                break;
            }
        }
        this.ajouterVerification({
            statut: hasOverlap ? 'anomalie' : 'ok',
            ...(hasOverlap ? { type: 'critique' } : {}),
            code: hasOverlap ? 'EXERCICE_OVERLAP' : 'EXERCICE_NO_OVERLAP',
            message: hasOverlap
                ? 'Exercices : chevauchement de périodes détecté.'
                : 'Exercices : aucune période chevauchante détectée.',
            categorie: 'exercices',
            reparable: false
        });

        // 3) DIRIGEANT : période de mandat
        const d = admin.dirigeant || {};
        const mandatDebut = toDate(d.dateDebutMandat);
        const mandatFin = toDate(d.dateFinMandat);
        const mandatOK = !(mandatDebut && mandatFin) || mandatFin >= mandatDebut;
        this.ajouterVerification({
            statut: mandatOK ? 'ok' : 'anomalie',
            ...(mandatOK ? {} : { type: 'avertissement' }),
            code: mandatOK ? 'MANDAT_DIRIGEANT_OK' : 'MANDAT_DIRIGEANT_INCOHERENT',
            message: mandatOK
                ? 'Dirigeant : période de mandat cohérente.'
                : 'Dirigeant : dateFinMandat antérieure à dateDebutMandat.',
            categorie: 'juridique',
            reparable: false
        });

        // 4) VEHICULE : XOR propriétaire (associe ou dirigeant)
        const vehicules = exercices.flatMap(ex => (ex && ex.juridique && Array.isArray(ex.juridique.vehicules)) ? ex.juridique.vehicules : []);
        const invalidVehicules = vehicules.filter((v) => {
            const hasAssocie = !!(v && v.proprietaireAssocieCodeInterne);
            const isDirigeant = v && v.estProprietaireDirigeant === true;
            return (hasAssocie && isDirigeant) || (!hasAssocie && !isDirigeant);
        });
        this.ajouterVerification({
            statut: invalidVehicules.length === 0 ? 'ok' : 'anomalie',
            ...(invalidVehicules.length === 0 ? {} : { type: 'critique' }),
            code: invalidVehicules.length === 0 ? 'VEHICULE_XOR_OK' : 'VEHICULE_XOR_INVALIDE',
            message: invalidVehicules.length === 0
                ? `Véhicules : contrainte XOR propriétaire respectée (${vehicules.length} véhicule(s)).`
                : `Véhicules : ${invalidVehicules.length} véhicule(s) en violation XOR propriétaire.`,
            categorie: 'tables',
            reparable: false
        });

        // 5) PARTICIPATION : bornes et somme <= 100 par exercice/société mère
        const participations = exercices.flatMap(ex => {
            const list = ex && ex.juridique && Array.isArray(ex.juridique.participations) ? ex.juridique.participations : [];
            return list.map(p => ({ ex, p }));
        });
        const outOfRange = participations.filter(({ p }) => {
            const n = Number(p && p.pourcentageCapital);
            return Number.isFinite(n) && (n < 0 || n > 100);
        });
        this.ajouterVerification({
            statut: outOfRange.length === 0 ? 'ok' : 'anomalie',
            ...(outOfRange.length === 0 ? {} : { type: 'critique' }),
            code: outOfRange.length === 0 ? 'PARTICIPATION_BORNES_OK' : 'PARTICIPATION_BORNES_INVALIDE',
            message: outOfRange.length === 0
                ? 'Participations : pourcentageCapital dans [0..100].'
                : `Participations : ${outOfRange.length} valeur(s) hors bornes [0..100].`,
            categorie: 'tables',
            reparable: false
        });

        const totals = new Map();
        participations.forEach(({ ex, p }) => {
            const key = `${ex && ex.id ? ex.id : 'NA'}::${String((p && p.societe) || (p && p.societeMere) || 'NA').trim().toLowerCase()}`;
            const cur = totals.get(key) || 0;
            const n = Number(p && p.pourcentageCapital);
            totals.set(key, cur + (Number.isFinite(n) ? n : 0));
        });
        const depassements = Array.from(totals.values()).filter(v => v > 100.00001).length;
        this.ajouterVerification({
            statut: depassements === 0 ? 'ok' : 'anomalie',
            ...(depassements === 0 ? {} : { type: 'critique' }),
            code: depassements === 0 ? 'PARTICIPATION_SOMME_OK' : 'PARTICIPATION_SOMME_GT_100',
            message: depassements === 0
                ? 'Participations : somme par exercice/société mère <= 100%.'
                : `Participations : ${depassements} groupe(s) avec somme > 100%.`,
            categorie: 'tables',
            reparable: false
        });

        // 6) ECHEANCE : architecture unique (calculée)
        const hasPersistedEcheances = exercices.some(ex => {
            const j = ex && ex.juridique ? ex.juridique : {};
            return Array.isArray(j.echeances) || (j.echeances && typeof j.echeances === 'object');
        });
        this.ajouterVerification({
            statut: hasPersistedEcheances ? 'anomalie' : 'ok',
            ...(hasPersistedEcheances ? { type: 'avertissement' } : {}),
            code: hasPersistedEcheances ? 'ECHEANCE_ARCHI_MIXTE' : 'ECHEANCE_CALCULEE_OK',
            message: hasPersistedEcheances
                ? 'Echéances : détection de données persistées ; architecture mixte (calculée + persistée) à éviter.'
                : 'Echéances : architecture calculée uniquement (conforme).',
            categorie: 'test_auto',
            reparable: false
        });
    }

    /**
     * Vérifier la structure des données par rapport au modèle relationnel (tables MCD)
     * Schéma : server/schema.sql | docs/MCD_TABLES_SQL_RELATIONS.md
     */
    verifierStructureTables(admin) {
        const societe = admin.societe;
        if (!societe) return;

        // Table ADMINISTRATEUR
        const hasAdminId = admin.id && String(admin.id).trim() !== '';
        this.ajouterVerification({
            statut: hasAdminId ? 'ok' : 'anomalie',
            ...(hasAdminId ? {} : { type: 'avertissement' }),
            code: hasAdminId ? 'TABLE_ADMIN_ID' : 'TABLE_ADMIN_ID_MANQUANT',
            message: hasAdminId ? 'administrateur : ID présent' : 'administrateur : ID manquant (prévu pour migration SQL)',
            categorie: 'tables',
            reparable: false
        });

        // Table SOCIÉTÉ
        const hasSocieteId = societe.id && String(societe.id).trim() !== '';
        const hasCodeInterne = societe.codeInterne && String(societe.codeInterne).trim() !== '';
        this.ajouterVerification({
            statut: hasSocieteId ? 'ok' : 'anomalie',
            ...(hasSocieteId ? {} : { type: 'avertissement' }),
            code: hasSocieteId ? 'TABLE_SOCIETE_ID' : 'TABLE_SOCIETE_ID_MANQUANT',
            message: hasSocieteId ? 'societe : ID présent' : 'societe : ID manquant (prévu pour migration SQL)',
            categorie: 'tables',
            reparable: false
        });
        this.ajouterVerification({
            statut: hasCodeInterne ? 'ok' : 'anomalie',
            ...(hasCodeInterne ? {} : { type: 'avertissement' }),
            code: hasCodeInterne ? 'TABLE_SOCIETE_CODE' : 'TABLE_SOCIETE_CODE_MANQUANT',
            message: hasCodeInterne ? 'societe : code_interne présent' : 'societe : code_interne manquant',
            categorie: 'tables',
            reparable: false
        });

        // Tables EXERCICE, JURIDIQUE, SOCIAL, FISCAL (1:1)
        const exercices = societe.exercices || societe.getTousLesExercices?.() || [];
        let tablesOk = 0;
        exercices.forEach((ex, idx) => {
            const label = ex.codeExercice || `EX ${idx + 1}`;
            const hasExId = ex.id && String(ex.id).trim() !== '';
            const hasJuridique = ex.juridique && typeof ex.juridique === 'object';
            const hasSocial = ex.social && typeof ex.social === 'object';
            const hasFiscal = ex.fiscal && typeof ex.fiscal === 'object';

            if (hasExId && hasJuridique && hasSocial && hasFiscal) tablesOk++;

            if (!hasExId) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'TABLE_EXERCICE_ID_MANQUANT',
                    message: `${label} : exercice sans ID (prévu pour FK societe_id)`,
                    categorie: 'tables',
                    exerciceId: ex.id,
                    reparable: false
                });
            }
            if (!hasJuridique || !hasSocial || !hasFiscal) {
                const manquants = [];
                if (!hasJuridique) manquants.push('juridique');
                if (!hasSocial) manquants.push('social');
                if (!hasFiscal) manquants.push('fiscal');
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'critique',
                    code: 'TABLE_EXERCICE_LIAISONS',
                    message: `${label} : liaison 1:1 manquante (${manquants.join(', ')})`,
                    categorie: 'tables',
                    exerciceId: ex.id,
                    reparable: true,
                    reparation: 'creerDonneesJuridiques'
                });
            }
        });

        if (exercices.length > 0 && tablesOk === exercices.length) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'TABLES_EXERCICE_OK',
                message: `${exercices.length} exercice(s) : IDs et liaisons 1:1 (juridique, social, fiscal) conformes`,
                categorie: 'tables'
            });
        }

        // Tables 1:n : ASSOCIÉ, VÉHICULE, ÉTABLISSEMENT, PARTICIPATION (filiales), CLIENT (gestion commerciale)
        let totalAssocies = 0, totalVehicules = 0, totalEtablissements = 0, totalParticipations = 0;
        const totalClients = (societe.clients || []).length;

        exercices.forEach((ex) => {
            if (ex.juridique) {
                const associes = ex.juridique.associes || [];
                totalAssocies += associes.length;
                const vehicules = ex.juridique.vehicules || [];
                totalVehicules += vehicules.length;
                const etablissements = ex.juridique.etablissementsSecondaires || [];
                totalEtablissements += etablissements.length;
                const participations = ex.juridique.participations || [];
                totalParticipations += participations.length;
            }
        });

        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLE_CLIENT',
            message: `Table client (gestion commerciale) : ${totalClients} client(s) — FK societe_id`,
            categorie: 'tables'
        });

        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLE_ETABLISSEMENT',
            message: `Table etablissement : ${totalEtablissements} établissement(s) — FK exercice_id`,
            categorie: 'tables'
        });

        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLE_PARTICIPATION',
            message: `Table participation (filiales) : ${totalParticipations} participation(s) — FK exercice_id`,
            categorie: 'tables'
        });

        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLE_VEHICULE',
            message: `Table vehicule : ${totalVehicules} véhicule(s) — FK exercice_id, proprietaire_associe_id`,
            categorie: 'tables'
        });

        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLE_ASSOCIE',
            message: `Table associe : ${totalAssocies} associé(s) — FK exercice_id`,
            categorie: 'tables'
        });

        // Résumé tables
        const tablesCount = 18; // administrateur, dirigeant, societe, admin_societe, exercice, juridique, social, fiscal, associe, vehicule, etablissement, participation, document, trajet, client, compte_etablissement, evenement_audit, kv_store
        this.ajouterVerification({
            statut: 'ok',
            code: 'TABLES_SCHEMA',
            message: `Modèle relationnel : ${tablesCount} tables (PK/FK) — server/schema.sql, docs/MCD_TABLES_SQL_RELATIONS.md`,
            categorie: 'tables'
        });
    }

    /**
     * Test automatique des données (intégré au diagnostic)
     * Vérifie : stockage localStorage, backup, complétude social/fiscal
     */
    verifierTestAutomatique(admin) {
        try {
            // 1. Résumé du stockage localStorage
            if (typeof localStorage !== 'undefined') {
                const keys = Object.keys(localStorage);
                const echeanceKeys = keys.filter(k => k.startsWith('echeanceRetardSent_'));
                const hasBackup = localStorage.getItem('adminAccounts_backup') !== null;

                this.ajouterVerification({
                    statut: 'ok',
                    code: 'TEST_STOCKAGE',
                    message: `Stockage : ${echeanceKeys.length} clé(s) d'échéances, adminAccounts ${keys.includes('adminAccounts') ? 'présent' : 'absent'}`,
                    categorie: 'test_auto'
                });

                this.ajouterVerification({
                    statut: hasBackup ? 'ok' : 'anomalie',
                    ...(hasBackup ? {} : { type: 'avertissement' }),
                    code: hasBackup ? 'BACKUP_PRESENT' : 'BACKUP_ABSENT',
                    message: hasBackup
                        ? 'Sauvegarde adminAccounts_backup disponible'
                        : 'Aucune sauvegarde adminAccounts_backup (recommandé avant modifications importantes)',
                    categorie: 'test_auto',
                    reparable: false
                });
            }

            // 2. Complétude des données par exercice (social, fiscal)
            const exercices = admin.societe?.exercices || [];
            exercices.forEach((ex, idx) => {
                const label = ex.codeExercice || `EXERCICE ${idx + 1}`;
                const hasSocialData = ex.social && Object.values(ex.social).some(v => v !== '' && v !== null && v !== undefined && (typeof v !== 'number' || v > 0));
                const hasFiscalData = ex.fiscal && Object.values(ex.fiscal).some(v => v !== '' && v !== null && v !== undefined && (typeof v !== 'number' || v > 0));

                this.ajouterVerification({
                    statut: hasSocialData ? 'ok' : 'anomalie',
                    ...(hasSocialData ? {} : { type: 'avertissement' }),
                    code: hasSocialData ? 'SOCIAL_COMPLET' : 'SOCIAL_VIDE',
                    message: hasSocialData
                        ? `${label} : Données sociales renseignées`
                        : `${label} : Données sociales vides (à compléter dans la vue Social)`,
                    categorie: 'test_auto',
                    exerciceId: ex.id,
                    reparable: false
                });

                this.ajouterVerification({
                    statut: hasFiscalData ? 'ok' : 'anomalie',
                    ...(hasFiscalData ? {} : { type: 'avertissement' }),
                    code: hasFiscalData ? 'FISCAL_COMPLET' : 'FISCAL_VIDE',
                    message: hasFiscalData
                        ? `${label} : Données fiscales renseignées`
                        : `${label} : Données fiscales vides (à compléter dans la vue Fiscal)`,
                    categorie: 'test_auto',
                    exerciceId: ex.id,
                    reparable: false
                });
            });

            if (exercices.length === 0) {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'TEST_AUTO_EXERCICES',
                    message: 'Test automatique : aucun EXERCICE à analyser',
                    categorie: 'test_auto'
                });
            }
        } catch (e) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'TEST_AUTO_ERREUR',
                message: `Test automatique : erreur (${e.message || 'inconnue'})`,
                categorie: 'test_auto',
                reparable: false
            });
        }
    }

    /**
     * Valider le format SIRET (14 chiffres) et clé de contrôle Luhn
     */
    _validerSIRET(siret) {
        if (!siret || typeof siret !== 'string') return { valide: false, raison: 'SIRET manquant' };
        const s = siret.replace(/\D/g, '');
        if (s.length !== 14) return { valide: false, raison: 'Le SIRET doit contenir exactement 14 chiffres' };
        if (s === '00000000000000') return { valide: false, raison: 'Le SIRET ne peut pas être égal à 00000000000000' };
        // Algorithme de Luhn sur les 14 chiffres
        let sum = 0;
        for (let i = 0; i < 14; i++) {
            let d = parseInt(s[i], 10);
            if (i % 2 === 0) {
                d *= 2;
                if (d > 9) d -= 9;
            }
            sum += d;
        }
        if (sum % 10 !== 0) return { valide: false, raison: 'Clé de contrôle SIRET invalide (Luhn)' };
        return { valide: true };
    }

    /**
     * Diagnostiquer un exercice
     */
    diagnostiquerExercice(admin, exercice, index) {
        const exerciceLabel = `EXERCICE ${index + 1}${exercice.codeExercice ? ` (${exercice.codeExercice})` : ' (SANS_CODE)'}`;

        // Vérifier le code exercice
        if (!exercice.codeExercice) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'CODE_EXERCICE_MANQUANT',
                message: `${exerciceLabel} : Code EXERCICE manquant`,
                categorie: 'exercices',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: true,
                reparation: 'genererCodeExercice'
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'CODE_EXERCICE_PRESENT',
                message: `${exerciceLabel} : Code EXERCICE présent (${exercice.codeExercice})`,
                categorie: 'exercices',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });
        }

        // Vérifier les dates
        if (!exercice.dateDebut) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'DATE_DEBUT_MANQUANTE',
                message: `${exerciceLabel} : Date de début manquante`,
                categorie: 'exercices',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: false
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'DATE_DEBUT_PRESENTE',
                message: `${exerciceLabel} : Date de début présente (${new Date(exercice.dateDebut).toLocaleDateString('fr-FR')})`,
                categorie: 'exercices',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });
        }

        if (!exercice.dateFin) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'DATE_FIN_MANQUANTE',
                message: `${exerciceLabel} : Date de fin manquante`,
                categorie: 'exercices',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: false
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'DATE_FIN_PRESENTE',
                message: `${exerciceLabel} : Date de fin présente (${new Date(exercice.dateFin).toLocaleDateString('fr-FR')})`,
                categorie: 'exercices',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });
        }

        // Vérifier la cohérence des dates
        if (exercice.dateDebut && exercice.dateFin) {
            const debut = new Date(exercice.dateDebut);
            const fin = new Date(exercice.dateFin);
            
            if (debut >= fin) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'critique',
                    code: 'DATES_INCOHERENTES',
                    message: `${exerciceLabel} : Date de début >= Date de fin`,
                    categorie: 'exercices',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: false
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'DATES_COHERENTES',
                    message: `${exerciceLabel} : Dates cohérentes (${new Date(exercice.dateDebut).toLocaleDateString('fr-FR')} → ${new Date(exercice.dateFin).toLocaleDateString('fr-FR')})`,
                    categorie: 'exercices',
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel
                });
            }
        }

        // Vérifier la cohérence du code exercice avec la date de fin (format EX202512)
        if (exercice.codeExercice && exercice.dateFin) {
            const codeAttendu = typeof exercice.genererCodeExercice === 'function'
                ? exercice.genererCodeExercice(exercice.dateFin)
                : (() => {
                    const str = (exercice.dateFin && typeof exercice.dateFin === 'string') ? exercice.dateFin.trim() : '';
                    const m = str.match(/^(\d{4})-(\d{2})/);
                    return m ? `EX${m[1]}${m[2]}` : '';
                })();

            if (codeAttendu && exercice.codeExercice !== codeAttendu) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'CODE_EXERCICE_INCORRECT',
                    message: `${exerciceLabel} : Code incorrect (attendu: ${codeAttendu})`,
                    categorie: 'exercices',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: true,
                    reparation: 'corrigerCodeExercice'
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'CODE_EXERCICE_CORRECT',
                    message: `${exerciceLabel} : Code EXERCICE cohérent avec la date de fin`,
                    categorie: 'exercices',
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel
                });
            }
        }

        // Vérifier la présence des données juridique, social, fiscal
        if (!exercice.juridique) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'JURIDIQUE_MANQUANT',
                message: `${exerciceLabel} : Données juridiques manquantes`,
                categorie: 'juridique',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: true,
                reparation: 'creerDonneesJuridiques'
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'JURIDIQUE_PRESENT',
                message: `${exerciceLabel} : Données juridiques présentes`,
                categorie: 'juridique',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });

            // Vérifier la cohérence RCS/SIRET (RCS = 9 premiers chiffres du SIRET)
            const juridique = exercice.juridique;
            if (juridique.siret && juridique.numeroRCS) {
                const siretClean = juridique.siret.replace(/\D/g, ''); // Supprimer tout sauf les chiffres
                const rcsAttendu = siretClean.length >= 9 ? siretClean.substring(0, 9) : '';
                
                if (rcsAttendu && juridique.numeroRCS !== rcsAttendu) {
                    this.ajouterVerification({
                        statut: 'anomalie',
                        type: 'critique',
                        code: 'RCS_SIRET_INCOHERENT',
                        message: `${exerciceLabel} : Le numéro RCS (${juridique.numeroRCS}) ne correspond pas aux 9 premiers chiffres du SIRET (${juridique.siret}). RCS attendu: ${rcsAttendu}`,
                        categorie: 'juridique',
                        admin: admin.username,
                        exerciceId: exercice.id,
                        exerciceLabel: exerciceLabel,
                        reparable: true,
                        reparation: 'corrigerRCS'
                    });
                } else if (rcsAttendu) {
                    this.ajouterVerification({
                        statut: 'ok',
                        code: 'RCS_SIRET_COHERENT',
                        message: `${exerciceLabel} : Le numéro RCS correspond aux 9 premiers chiffres du SIRET`,
                        categorie: 'juridique',
                        exerciceId: exercice.id,
                        exerciceLabel: exerciceLabel
                    });
                }
            } else if (juridique.siret && !juridique.numeroRCS) {
                // SIRET présent mais RCS manquant
                const siretClean = juridique.siret.replace(/\D/g, '');
                const rcsAttendu = siretClean.length >= 9 ? siretClean.substring(0, 9) : '';
                if (rcsAttendu) {
                    this.ajouterVerification({
                        statut: 'anomalie',
                        type: 'critique',
                        code: 'RCS_MANQUANT',
                        message: `${exerciceLabel} : Le numéro RCS est manquant alors que le SIRET est présent. RCS attendu: ${rcsAttendu}`,
                        categorie: 'juridique',
                        admin: admin.username,
                        exerciceId: exercice.id,
                        exerciceLabel: exerciceLabel,
                        reparable: true,
                        reparation: 'corrigerRCS'
                    });
                }
            }

            // Diagnostic poussé : raison sociale
            const raisonSociale = (juridique.raisonSociale || '').trim();
            if (!raisonSociale) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'critique',
                    code: 'RAISON_SOCIALE_VIDE',
                    message: `${exerciceLabel} : Raison sociale manquante ou vide`,
                    categorie: 'juridique',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: false
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'RAISON_SOCIALE_PRESENTE',
                    message: `${exerciceLabel} : Raison sociale renseignée (${raisonSociale.length} caractères)`,
                    categorie: 'juridique',
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel
                });
            }

            // Diagnostic poussé : SIRET (format 14 chiffres + Luhn)
            if (juridique.siret) {
                const siretVal = this._validerSIRET(juridique.siret);
                if (!siretVal.valide) {
                    this.ajouterVerification({
                        statut: 'anomalie',
                        type: 'critique',
                        code: 'SIRET_INVALIDE',
                        message: `${exerciceLabel} : SIRET invalide — ${siretVal.raison}`,
                        categorie: 'juridique',
                        admin: admin.username,
                        exerciceId: exercice.id,
                        exerciceLabel: exerciceLabel,
                        reparable: false
                    });
                } else {
                    this.ajouterVerification({
                        statut: 'ok',
                        code: 'SIRET_VALIDE',
                        message: `${exerciceLabel} : SIRET valide (14 chiffres, clé Luhn OK)`,
                        categorie: 'juridique',
                        exerciceId: exercice.id,
                        exerciceLabel: exerciceLabel
                    });
                }
            } else {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'critique',
                    code: 'SIRET_MANQUANT',
                    message: `${exerciceLabel} : SIRET manquant`,
                    categorie: 'juridique',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: false
                });
            }

            // Diagnostic poussé : adresse / siège (avertissement si vide)
            const adresse = (juridique.adresse || '').trim();
            const codePostal = (juridique.codePostal || '').trim();
            const ville = (juridique.ville || '').trim();
            if (!adresse || !codePostal || !ville) {
                const manquants = [];
                if (!adresse) manquants.push('adresse');
                if (!codePostal) manquants.push('code postal');
                if (!ville) manquants.push('ville');
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'SIEGE_INCOMPLET',
                    message: `${exerciceLabel} : Siège social incomplet (${manquants.join(', ')} manquant(s))`,
                    categorie: 'juridique',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: false
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'SIEGE_COMPLET',
                    message: `${exerciceLabel} : Siège social renseigné (adresse, CP, ville)`,
                    categorie: 'juridique',
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel
                });
            }

            // Test automatique : forme juridique
            const formeJuridique = (juridique.formeJuridique || '').trim();
            if (!formeJuridique) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'FORME_JURIDIQUE_VIDE',
                    message: `${exerciceLabel} : Forme juridique non renseignée`,
                    categorie: 'juridique',
                    admin: admin.username,
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel,
                    reparable: false
                });
            } else {
                this.ajouterVerification({
                    statut: 'ok',
                    code: 'FORME_JURIDIQUE_PRESENTE',
                    message: `${exerciceLabel} : Forme juridique renseignée (${formeJuridique})`,
                    categorie: 'juridique',
                    exerciceId: exercice.id,
                    exerciceLabel: exerciceLabel
                });
            }
        }

        if (!exercice.social) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'SOCIAL_MANQUANT',
                message: `${exerciceLabel} : Données sociales manquantes`,
                categorie: 'social',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: true,
                reparation: 'creerDonneesSociales'
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'SOCIAL_PRESENT',
                message: `${exerciceLabel} : Données sociales présentes`,
                categorie: 'social',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });
        }

        if (!exercice.fiscal) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'FISCAL_MANQUANT',
                message: `${exerciceLabel} : Données fiscales manquantes`,
                categorie: 'fiscal',
                admin: admin.username,
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel,
                reparable: true,
                reparation: 'creerDonneesFiscales'
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'FISCAL_PRESENT',
                message: `${exerciceLabel} : Données fiscales présentes`,
                categorie: 'fiscal',
                exerciceId: exercice.id,
                exerciceLabel: exerciceLabel
            });
        }
    }

    /**
     * Vérifier l'exercice actif
     */
    verifierExerciceActif(admin) {
        if (!admin.societe.exerciceActifId) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'EXERCICE_ACTIF_MANQUANT',
                message: `Aucun EXERCICE actif défini pour votre société`,
                categorie: 'exercices',
                admin: admin.username,
                reparable: true,
                reparation: 'definirExerciceActif'
            });
            return;
        }

        // Vérifier que l'exercice actif existe
        const exerciceActif = admin.societe.exercices.find(ex => ex.id === admin.societe.exerciceActifId);
        if (!exerciceActif) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'EXERCICE_ACTIF_INTROUVABLE',
                message: `L'EXERCICE actif défini n'existe plus dans votre liste d'EXERCICES`,
                categorie: 'exercices',
                admin: admin.username,
                reparable: true,
                reparation: 'definirExerciceActif'
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'EXERCICE_ACTIF_VALIDE',
                message: `EXERCICE actif défini et valide (${exerciceActif.codeExercice || 'SANS_CODE'})`,
                categorie: 'exercices',
                exerciceId: exerciceActif.id
            });
        }
    }

    /**
     * Vérifier la cohérence multi-exercices : ordre chronologique, chevauchements, IDs uniques
     */
    verifierCoherenceExercices(admin) {
        const exercices = admin.societe.exercices || [];
        if (exercices.length < 2) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'COHERENCE_EXERCICES',
                message: exercices.length === 1 ? 'Un seul EXERCICE : pas de vérification d\'ordre nécessaire' : 'Aucun EXERCICE',
                categorie: 'exercices'
            });
            return;
        }

        // IDs uniques
        const ids = exercices.map(ex => ex.id).filter(Boolean);
        const idsUniques = new Set(ids);
        if (idsUniques.size !== ids.length) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'IDS_EXERCICES_DOUBLONS',
                message: `Doublons d'IDs d'EXERCICES détectés (${ids.length} EXERCICES, ${idsUniques.size} IDs uniques)`,
                categorie: 'exercices',
                admin: admin.username,
                reparable: false
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'IDS_EXERCICES_UNIQUES',
                message: `Tous les IDs d'EXERCICES sont uniques (${exercices.length} EXERCICES)`,
                categorie: 'exercices'
            });
        }

        // Ordre chronologique et chevauchements
        const exAvecDates = exercices
            .filter(ex => ex.dateDebut && ex.dateFin)
            .map(ex => ({
                id: ex.id,
                code: ex.codeExercice,
                debut: new Date(ex.dateDebut).getTime(),
                fin: new Date(ex.dateFin).getTime()
            }))
            .sort((a, b) => a.debut - b.debut);

        let ordreOK = true;
        let chevauchement = false;
        for (let i = 0; i < exAvecDates.length - 1; i++) {
            const curr = exAvecDates[i];
            const next = exAvecDates[i + 1];
            if (curr.fin > next.debut) {
                chevauchement = true;
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'critique',
                    code: 'EXERCICES_CHEVAUCHEMENT',
                    message: `Chevauchement de périodes : ${curr.code || curr.id} (fin ${new Date(curr.fin).toLocaleDateString('fr-FR')}) et ${next.code || next.id} (début ${new Date(next.debut).toLocaleDateString('fr-FR')})`,
                    categorie: 'exercices',
                    admin: admin.username,
                    reparable: false
                });
            }
        }
        if (!chevauchement && exAvecDates.length >= 2) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'EXERCICES_PAS_DE_CHEVAUCHEMENT',
                message: `Aucun chevauchement de périodes entre les ${exAvecDates.length} EXERCICES`,
                categorie: 'exercices'
            });
        }

        // Ordre chronologique (dateFin i <= dateDebut i+1)
        for (let i = 0; i < exAvecDates.length - 1; i++) {
            const curr = exAvecDates[i];
            const next = exAvecDates[i + 1];
            const ecartJours = (next.debut - curr.fin) / (1000 * 60 * 60 * 24);
            if (ecartJours < 0) {
                ordreOK = false;
                break;
            }
        }
        if (ordreOK && exAvecDates.length >= 2) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'EXERCICES_ORDRE_CHRONOLOGIQUE',
                message: `Ordre chronologique respecté pour les ${exAvecDates.length} EXERCICES`,
                categorie: 'exercices'
            });
        }
    }

    /**
     * Vérification migration : chaque EXERCICE doit avoir la structure attendue
     * (juridique, social, fiscal) pour que les modules soient bien reliés à la table EXERCICES.
     */
    verifierMigrationExercices(admin) {
        const exercices = admin.societe?.exercices || (admin.societe?.getTousLesExercices ? admin.societe.getTousLesExercices() : []);
        if (!exercices.length) return;

        let tousConformes = true;
        const manquants = [];
        exercices.forEach((ex, idx) => {
            const label = ex.codeExercice || `EXERCICE ${idx + 1}`;
            if (!ex.id) {
                manquants.push(`${label}: id manquant`);
                tousConformes = false;
            }
            if (!ex.juridique || typeof ex.juridique !== 'object') {
                manquants.push(`${label}: juridique manquant`);
                tousConformes = false;
            }
            if (!ex.social || typeof ex.social !== 'object') {
                manquants.push(`${label}: social manquant`);
                tousConformes = false;
            }
            if (!ex.fiscal || typeof ex.fiscal !== 'object') {
                manquants.push(`${label}: fiscal manquant`);
                tousConformes = false;
            }
        });

        if (tousConformes) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'MIGRATION_EXERCICES_OK',
                message: `Tous les EXERCICES (${exercices.length}) ont la structure attendue (juridique, social, fiscal). Données bien reliées.`,
                categorie: 'exercices'
            });
        } else {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'critique',
                code: 'MIGRATION_EXERCICES_INCOMPLETE',
                message: `Structure EXERCICES incomplète après migration : ${manquants.join(' ; ')}`,
                categorie: 'exercices',
                admin: admin.username,
                reparable: false
            });
        }
    }

    /**
     * Vérifier si l'exercice actif est déjà clôturé (date de fin dans le passé)
     */
    verifierExerciceActifCloture(admin) {
        const exerciceActif = admin.societe.exercices?.find(ex => ex.id === admin.societe.exerciceActifId);
        if (!exerciceActif || !exerciceActif.dateFin) return;

        const dateFin = new Date(exerciceActif.dateFin);
        const aujourdhui = new Date();
        aujourdhui.setHours(0, 0, 0, 0);
        dateFin.setHours(0, 0, 0, 0);

        if (dateFin < aujourdhui) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'EXERCICE_ACTIF_CLOTURE',
                message: `L'EXERCICE actif (${exerciceActif.codeExercice || exerciceActif.id}) est déjà clôturé (date de fin : ${dateFin.toLocaleDateString('fr-FR')}). Pensez à créer un nouvel EXERCICE ou à changer d'EXERCICE actif.`,
                categorie: 'exercices',
                admin: admin.username,
                exerciceId: exerciceActif.id,
                reparable: false
            });
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'EXERCICE_ACTIF_OUVERT',
                message: `L'EXERCICE actif (${exerciceActif.codeExercice || exerciceActif.id}) est encore ouvert (date de fin : ${dateFin.toLocaleDateString('fr-FR')})`,
                categorie: 'exercices',
                exerciceId: exerciceActif.id
            });
        }
    }

    /**
     * Vérifier les données orphelines (anciennes structures)
     */
    verifierDonneesOrphelines(admin) {
        // Vérifier si des données juridiques/social/fiscal existent au niveau société
        // (ancien format avant multi-exercices)
        
        if (admin.societe.juridique || admin.societe.social || admin.societe.fiscal) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'DONNEES_ORPHELINES',
                message: `Données détectées au niveau société (ancien format). Elles peuvent être migrées vers l'EXERCICE actif`,
                categorie: 'structure',
                admin: admin.username,
                reparable: true,
                reparation: 'migrerDonneesOrphelines'
            });
            this.stats.donneesOrphelines++;
        } else {
            this.ajouterVerification({
                statut: 'ok',
                code: 'AUCUNE_DONNEE_ORPHELINE',
                message: `Aucune donnée orpheline détectée au niveau société`,
                categorie: 'structure'
            });
        }
    }

    /**
     * Vérifier les utilisateurs Ma Société et en attente
     */
    verifierUtilisateurs(admin) {
        const mySociete = admin.societe;
        const myCodeInterne = mySociete && mySociete.codeInterne ? mySociete.codeInterne : null;

        // Utilisateurs Ma Société (avec compte)
        const allAdmins = (typeof dataManager !== 'undefined' && dataManager.getAllAdministrateurs) ? dataManager.getAllAdministrateurs() : [];
        const usersMaSociete = allAdmins.filter(u => {
            if (u.role === 'super-admin' || u.isSuperAdmin?.()) return false;
            if (u.id === admin.id) return true;
            if (u.createdBy === admin.id) return true;
            if (!u.societe) return false;
            if (mySociete && u.societe === mySociete) return true;
            if (myCodeInterne && u.societe && u.societe.codeInterne === myCodeInterne) return true;
            return false;
        });

        this.stats.totalUtilisateurs = usersMaSociete.length;

        this.ajouterVerification({
            statut: 'ok',
            code: 'UTILISATEURS_MA_SOCIETE',
            message: `${usersMaSociete.length} utilisateur(s) Ma Société avec compte`,
            categorie: 'utilisateurs'
        });

        // Vérifier les utilisateurs avec email manquant
        const sansEmail = usersMaSociete.filter(u => !(u.dirigeant?.email || '').trim());
        if (sansEmail.length > 0) {
            this.ajouterVerification({
                statut: 'anomalie',
                type: 'avertissement',
                code: 'UTILISATEURS_SANS_EMAIL',
                message: `${sansEmail.length} utilisateur(s) sans email renseigné`,
                categorie: 'utilisateurs',
                reparable: false
            });
        }

        // Utilisateurs en attente (Import Excel sans compte)
        const exercice = mySociete && mySociete.getExerciceActif ? mySociete.getExerciceActif() : null;
        const juridique = exercice && exercice.juridique ? exercice.juridique : null;
        let importes = (juridique && juridique.utilisateursEnAttente && juridique.utilisateursEnAttente.length)
            ? juridique.utilisateursEnAttente
            : [];
        if ((!importes || importes.length === 0) && juridique && Array.isArray(juridique.utilisateurs) && juridique.utilisateurs.length > 0) {
            importes = juridique.utilisateurs;
        }
        const emailsAdmins = new Set(usersMaSociete.map(a => (a.dirigeant?.email || '').trim().toLowerCase()).filter(Boolean));
        const seen = new Set();
        const enAttente = (Array.isArray(importes) ? importes : []).filter(u => {
            const email = (u.email || '').trim().toLowerCase();
            const nom = (u.nom || '').trim();
            const prenom = (u.prenom || '').trim();
            const hasEmail = !!email;
            const hasNomPrenom = !!(nom || prenom);
            if (!hasEmail && !hasNomPrenom) return false;
            if (hasEmail && emailsAdmins.has(email)) return false;
            const dedupKey = hasEmail ? email : ((prenom + '|' + nom).toLowerCase() || 'inconnu');
            if (seen.has(dedupKey)) return false;
            seen.add(dedupKey);
            return true;
        });

        this.stats.totalUtilisateursEnAttente = enAttente.length;

        if (enAttente.length > 0) {
            this.ajouterVerification({
                statut: 'ok',
                code: 'UTILISATEURS_EN_ATTENTE',
                message: `${enAttente.length} utilisateur(s) en attente de génération des identifiants`,
                categorie: 'utilisateurs'
            });
            const sansEmailEnAttente = enAttente.filter(u => !(u.email || '').trim());
            if (sansEmailEnAttente.length > 0) {
                this.ajouterVerification({
                    statut: 'anomalie',
                    type: 'avertissement',
                    code: 'EN_ATTENTE_SANS_EMAIL',
                    message: `${sansEmailEnAttente.length} utilisateur(s) en attente sans email (création de compte impossible sans email)`,
                    categorie: 'utilisateurs',
                    reparable: false
                });
            }
        }
    }

    /**
     * Ajouter une vérification (OK ou anomalie)
     */
    ajouterVerification(verification) {
        const verif = {
            ...verification,
            timestamp: new Date().toISOString(),
            id: this.genererIdAnomalie(),
            statut: verification.statut || (verification.type ? 'anomalie' : 'ok')
        };

        this.verifications.push(verif);

        if (verif.statut === 'ok') {
            this.stats.verificationsOK++;
        } else {
            // C'est une anomalie
            this.anomalies.push(verif);
            this.stats.anomaliesDetectees++;

            if (verif.type === 'critique') {
                this.stats.anomaliesCritiques++;
            } else if (verif.type === 'avertissement') {
                this.stats.anomaliesAvertissement++;
            }
        }
    }

    /**
     * Ajouter une anomalie (méthode de compatibilité)
     */
    ajouterAnomalie(anomalie) {
        this.ajouterVerification({
            ...anomalie,
            statut: 'anomalie'
        });
    }

    /**
     * Générer un ID unique pour l'anomalie
     */
    genererIdAnomalie() {
        return 'ANOM_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    }

    /**
     * Réparer toutes les anomalies réparables
     */
    reparerTout() {
        console.log('🔧 Réparation de toutes les anomalies...');

        let nbReparees = 0;
        let nbEchecs = 0;

        this.anomalies.forEach(anomalie => {
            if (anomalie.reparable) {
                const resultat = this.reparerAnomalie(anomalie);
                if (resultat.success) {
                    nbReparees++;
                } else {
                    nbEchecs++;
                }
            }
        });

        console.log(`✅ Réparation terminée: ${nbReparees} réussie(s), ${nbEchecs} échec(s)`);

        // Relancer le diagnostic pour vérifier
        return this.lancerDiagnostic();
    }

    /**
     * Réparer une anomalie spécifique
     */
    reparerAnomalie(anomalie) {
        console.log(`🔧 Réparation: ${anomalie.code} pour ${anomalie.admin}`);

        try {
            const admin = dataManager.findAdministrateurByUsername(anomalie.admin);
            if (!admin) {
                return { success: false, error: 'Administrateur introuvable' };
            }

            switch (anomalie.reparation) {
                case 'creerExerciceDefaut':
                    return this.creerExerciceDefaut(admin);
                
                case 'genererCodeExercice':
                    return this.genererCodeExercice(admin, anomalie.exerciceId);
                
                case 'corrigerCodeExercice':
                    return this.corrigerCodeExercice(admin, anomalie.exerciceId);
                
                case 'creerDonneesJuridiques':
                    return this.creerDonneesJuridiques(admin, anomalie.exerciceId);
                
                case 'creerDonneesSociales':
                    return this.creerDonneesSociales(admin, anomalie.exerciceId);
                
                case 'creerDonneesFiscales':
                    return this.creerDonneesFiscales(admin, anomalie.exerciceId);
                
                case 'definirExerciceActif':
                    return this.definirExerciceActif(admin);
                
                case 'migrerDonneesOrphelines':
                    return this.migrerDonneesOrphelines(admin);
                
                case 'corrigerRCS':
                    return this.corrigerRCS(admin, anomalie.exerciceId);
                
                default:
                    return { success: false, error: 'Type de réparation inconnu' };
            }
        } catch (error) {
            console.error('❌ Erreur réparation:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Créer un exercice par défaut
     */
    creerExerciceDefaut(admin) {
        // Vérifier qu'une société existe - PAS DE CRÉATION D'EXERCICE SI PAS DE SOCIÉTÉ
        if (!admin.societe) {
            console.error('❌ Aucune société associée - Pas de création d\'exercice si pas de société');
            return { success: false, error: 'Pas de création d\'exercice si pas de société. Veuillez d\'abord créer une société.' };
        }

        const aujourdhui = new Date();
        const dateDebut = new Date(aujourdhui.getFullYear(), 0, 1);
        const dateFin = new Date(aujourdhui.getFullYear(), 11, 31);

        const exercice = new Exercice(
            dateDebut.toISOString().split('T')[0],
            dateFin.toISOString().split('T')[0]
        );

        if (!admin.societe.exercices) {
            admin.societe.exercices = [];
        }

        // Utiliser ajouterExercice pour pré-remplir automatiquement la raison sociale et le SIRET
        admin.societe.ajouterExercice(exercice);
        admin.societe.exerciceActifId = exercice.id;

            // Sauvegarde automatique globale

        console.log(`✅ Exercice par défaut créé pour ${admin.username} avec raison sociale auto - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Générer un code exercice manquant
     */
    genererCodeExercice(admin, exerciceId) {
        const exercice = admin.societe.exercices.find(ex => ex.id === exerciceId);
        if (!exercice || !exercice.dateFin) {
            return { success: false, error: 'Exercice ou date de fin manquant' };
        }

        if (typeof exercice.genererCodeExercice === 'function') {
            exercice.codeExercice = exercice.genererCodeExercice(exercice.dateFin);
        } else {
            const str = (exercice.dateFin && typeof exercice.dateFin === 'string') ? exercice.dateFin.trim() : '';
            const match = str.match(/^(\d{4})-(\d{2})/);
            exercice.codeExercice = match ? `EX${match[1]}${match[2]}` : `EX${exercice.dateFin}`;
        }

            // Sauvegarde automatique globale

        console.log(`✅ Code exercice généré: ${exercice.codeExercice} - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Corriger un code exercice incorrect
     */
    corrigerCodeExercice(admin, exerciceId) {
        return this.genererCodeExercice(admin, exerciceId);
    }

    /**
     * Créer des données juridiques manquantes
     */
    creerDonneesJuridiques(admin, exerciceId) {
        const exercice = admin.societe.exercices.find(ex => ex.id === exerciceId);
        if (!exercice) {
            return { success: false, error: 'Exercice introuvable' };
        }

        exercice.juridique = new Juridique();

            // Sauvegarde automatique globale

        console.log(`✅ Données juridiques créées - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Créer des données sociales manquantes
     */
    creerDonneesSociales(admin, exerciceId) {
        const exercice = admin.societe.exercices.find(ex => ex.id === exerciceId);
        if (!exercice) {
            return { success: false, error: 'Exercice introuvable' };
        }

        exercice.social = new Social();

            // Sauvegarde automatique globale

        console.log(`✅ Données sociales créées - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Créer des données fiscales manquantes
     */
    creerDonneesFiscales(admin, exerciceId) {
        const exercice = admin.societe.exercices.find(ex => ex.id === exerciceId);
        if (!exercice) {
            return { success: false, error: 'Exercice introuvable' };
        }

        exercice.fiscal = new Fiscal();

        dataManager.saveToLocalStorage();

        console.log(`✅ Données fiscales créées - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Définir un exercice actif
     */
    definirExerciceActif(admin) {
        // Vérifier qu'une société existe - PAS D'EXERCICE ACTIF SI PAS DE SOCIÉTÉ
        if (!admin.societe) {
            console.error('❌ Aucune société associée - Pas d\'exercice actif si pas de société');
            return { success: false, error: 'Pas d\'exercice actif si pas de société. Veuillez d\'abord créer une société.' };
        }

        if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
            return { success: false, error: 'Aucun exercice disponible' };
        }

        // Prendre le dernier exercice
        const dernierExercice = admin.societe.exercices[admin.societe.exercices.length - 1];
        admin.societe.exerciceActifId = dernierExercice.id;

            // Sauvegarde automatique globale

        console.log(`✅ Exercice actif défini: ${dernierExercice.codeExercice} - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Migrer les données orphelines vers l'exercice actif
     */
    migrerDonneesOrphelines(admin) {
        const exerciceActif = admin.societe.getExerciceActif();
        if (!exerciceActif) {
            return { success: false, error: 'Aucun exercice actif' };
        }

        // Migrer juridique
        if (admin.societe.juridique && !exerciceActif.juridique) {
            exerciceActif.juridique = admin.societe.juridique;
            delete admin.societe.juridique;
        }

        // Migrer social
        if (admin.societe.social && !exerciceActif.social) {
            exerciceActif.social = admin.societe.social;
            delete admin.societe.social;
        }

        // Migrer fiscal
        if (admin.societe.fiscal && !exerciceActif.fiscal) {
            exerciceActif.fiscal = admin.societe.fiscal;
            delete admin.societe.fiscal;
        }

            // Sauvegarde automatique globale

        console.log(`✅ Données orphelines migrées vers exercice actif - SAUVEGARDÉ`);
        return { success: true };
    }

    /**
     * Corriger le numéro RCS à partir du SIRET
     */
    corrigerRCS(admin, exerciceId) {
        const exercice = admin.societe.exercices.find(ex => ex.id === exerciceId);
        if (!exercice || !exercice.juridique) {
            return { success: false, error: 'Exercice ou données juridiques introuvables' };
        }

        const juridique = exercice.juridique;
        if (!juridique.siret) {
            return { success: false, error: 'SIRET manquant' };
        }

        // Calculer le RCS à partir du SIRET (9 premiers chiffres)
        const siretClean = juridique.siret.replace(/\D/g, ''); // Supprimer tout sauf les chiffres
        if (siretClean.length >= 9) {
            juridique.numeroRCS = siretClean.substring(0, 9);
                // Sauvegarde automatique globale
            console.log(`✅ RCS corrigé: ${juridique.numeroRCS} (à partir du SIRET ${juridique.siret}) - SAUVEGARDÉ`);
            return { success: true };
        } else {
            return { success: false, error: 'SIRET invalide (moins de 9 chiffres)' };
        }
    }

    /**
     * Obtenir un rapport détaillé
     */
    obtenirRapport() {
        const rapport = {
            date: new Date().toISOString(),
            stats: this.stats,
            anomaliesCritiques: this.anomalies.filter(a => a.type === 'critique'),
            anomaliesAvertissement: this.anomalies.filter(a => a.type === 'avertissement'),
            anomaliesReparables: this.anomalies.filter(a => a.reparable),
            anomaliesNonReparables: this.anomalies.filter(a => !a.reparable)
        };

        return rapport;
    }

    /**
     * Export CSV du diagnostic (pour rapport imprimable / Excel)
     */
    getExportCSV() {
        const sep = ';';
        const escape = (v) => {
            const s = (v == null ? '' : String(v)).replace(/"/g, '""');
            return s.indexOf(sep) !== -1 || s.indexOf('\n') !== -1 ? '"' + s + '"' : s;
        };
        const lines = [
            ['Statut', 'Type', 'Code', 'Catégorie', 'Message', 'Réparable', 'Timestamp'].join(sep),
            ...(this.verifications || []).map((v) =>
                [
                    v.statut === 'ok' ? 'OK' : (v.type === 'critique' ? 'Critique' : 'Avertissement'),
                    v.type || '-',
                    v.code || '',
                    v.categorie || '',
                    (v.message || '').replace(/\r?\n/g, ' '),
                    v.reparable ? 'Oui' : 'Non',
                    v.timestamp || ''
                ].map(escape).join(sep)
            )
        ];
        return '\uFEFF' + lines.join('\r\n'); // BOM UTF-8 pour Excel
    }

    /**
     * Résumé texte court pour copier dans le presse-papiers
     */
    getSummaryText() {
        const s = this.stats;
        const total = (s.verificationsOK || 0) + (s.anomaliesCritiques || 0) + (s.anomaliesAvertissement || 0) || 1;
        const score = Math.round((100 * (s.verificationsOK || 0)) / total);
        let out = `Diagnostic d'intégrité — ${new Date().toLocaleString('fr-FR')}\n`;
        out += `Score : ${score}% | OK : ${s.verificationsOK || 0} | Critiques : ${s.anomaliesCritiques || 0} | Avertissements : ${s.anomaliesAvertissement || 0}\n`;
        if (this.anomalies && this.anomalies.length > 0) {
            out += '\nAnomalies :\n';
            this.anomalies.forEach((a) => {
                out += `  ${a.type === 'critique' ? '🔴' : '🟡'} [${a.code}] ${(a.message || '').replace(/\n/g, ' ')}\n`;
            });
        }
        return out;
    }

    /**
     * Vérifier un compte spécifique lors de la création
     */
    verifierCompteCreation(admin) {
        console.log(`🔍 Vérification compte: ${admin.username}`);

        const anomaliesLocales = [];

        // Vérifications essentielles
        if (!admin.societe) {
            anomaliesLocales.push('Société manquante');
        }

        if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
            anomaliesLocales.push('Aucun exercice');
        }

        if (!admin.societe.exerciceActifId) {
            anomaliesLocales.push('Exercice actif non défini');
        }

        // Vérifier chaque exercice
        if (admin.societe.exercices) {
            admin.societe.exercices.forEach((ex, i) => {
                if (!ex.codeExercice) {
                    anomaliesLocales.push(`Exercice ${i + 1}: Code manquant`);
                }
                if (!ex.dateDebut || !ex.dateFin) {
                    anomaliesLocales.push(`Exercice ${i + 1}: Dates manquantes`);
                }
                if (!ex.juridique) {
                    anomaliesLocales.push(`Exercice ${i + 1}: Données juridiques manquantes`);
                }
            });
        }

        if (anomaliesLocales.length > 0) {
            console.error('❌ Anomalies détectées:', anomaliesLocales);
            return {
                valide: false,
                anomalies: anomaliesLocales
            };
        }

        console.log('✅ Compte valide');
        return {
            valide: true,
            anomalies: []
        };
    }
}

// ============================================
// EXPORT ET INITIALISATION
// ============================================

const diagnosticExercices = new DiagnosticExercices();

// Export global
window.diagnosticExercices = diagnosticExercices;

// Commandes debug
window.diagnostic = {
    lancer: () => diagnosticExercices.lancerDiagnostic(),
    reparer: () => diagnosticExercices.reparerTout(),
    rapport: () => diagnosticExercices.obtenirRapport(),
    stats: () => diagnosticExercices.stats
};

console.log('✅ Module diagnostic-exercices.js chargé');
console.log('💡 Commandes: window.diagnostic.{lancer, reparer, rapport, stats}');

