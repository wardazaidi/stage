/**
 * ============================================
 * 🔄 MIGRATION HELPER
 * Gestion de la migration des données
 * ============================================
 */

class MigrationHelper {
    constructor() {
        this.version = '1.0.0';
        this.migrations = [];
        this.compatScopedStorageVersion = 'v1';
    }

    /**
     * Vérifier si une migration est nécessaire
     */
    verifierMigration() {
        console.log('🔍 Vérification migration...');

        const admins = dataManager.getAllAdministrateurs();
        let needsMigration = false;
        const comptesAMigrer = [];

        admins.forEach(admin => {
            if (this.adminNeedsMigration(admin)) {
                needsMigration = true;
                comptesAMigrer.push(admin);
            }
        });

        if (needsMigration) {
            console.log('⚠️ Migration nécessaire pour', comptesAMigrer.length, 'compte(s)');
            return {
                needsMigration: true,
                comptes: comptesAMigrer
            };
        }

        console.log('✅ Aucune migration nécessaire');
        return {
            needsMigration: false,
            comptes: []
        };
    }

    /**
     * Vérifier si un admin a besoin de migration
     */
    adminNeedsMigration(admin) {
        // Vérifier l'ancien format (societe sans exercices)
        if (admin.societe) {
            // Si la propriété exercices n'existe pas ou est vide
            if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
                // Mais qu'il y a des données dans l'ancien format
                if (admin.societe.juridique || admin.societe.social || admin.societe.fiscal) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Migrer un compte administrateur
     */
    migrerAdmin(admin) {
        console.log('🔄 Migration du compte:', admin.username);

        try {
            // Vérifier l'ancien format
            if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
                // Déterminer les dates de l'exercice par défaut
                let dateDebut, dateFin;
                
                // Pour le premier exercice, toujours utiliser l'année civile (1er janvier - 31 décembre)
                // Même si une date de clôture existe, le premier exercice doit être en année civile
                const anneeCourante = new Date().getFullYear();
                dateDebut = new Date(anneeCourante, 0, 1); // 1er janvier
                dateFin = new Date(anneeCourante, 11, 31); // 31 décembre
                
                console.log('📅 Premier exercice - Utilisation année civile (1er janvier - 31 décembre)');

                const exerciceDefaut = new Exercice(
                    dateDebut.toISOString().split('T')[0],
                    dateFin.toISOString().split('T')[0]
                );

                // Copier les anciennes données
                if (admin.societe.juridique) {
                    exerciceDefaut.juridique = Juridique.fromJSON(admin.societe.juridique);
                    console.log('✅ Données juridiques migrées');
                }
                if (admin.societe.social) {
                    exerciceDefaut.social = Social.fromJSON(admin.societe.social);
                    console.log('✅ Données sociales migrées');
                }
                if (admin.societe.fiscal) {
                    exerciceDefaut.fiscal = Fiscal.fromJSON(admin.societe.fiscal);
                    console.log('✅ Données fiscales migrées');
                }

                // Créer la nouvelle structure
                const nouvelleSociete = new Societe(
                    admin.societe.raisonSociale || '',
                    admin.societe.siret || ''
                );

                nouvelleSociete.ajouterExercice(exerciceDefaut);

                // Remplacer l'ancienne structure
                admin.societe = nouvelleSociete;

                console.log('✅ Migration réussie pour:', admin.username);
                console.log('📊 Exercice créé:', exerciceDefaut.codeExercice);
                console.log('📅 Période:', 
                    this.formatDate(dateDebut.toISOString().split('T')[0]), 
                    '→', 
                    this.formatDate(dateFin.toISOString().split('T')[0])
                );
                
                return true;
            }

            return false;

        } catch (error) {
            console.error('❌ Erreur migration:', error);
            return false;
        }
    }

    /**
     * Formater une date pour l'affichage
     */
    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }

    /**
     * Migrer tous les comptes présents (parcourt tous les admins, migre ceux en ancien format).
     */
    migrerTous() {
        console.log('🔄 Migration des comptes présents...');

        if (typeof dataManager === 'undefined' || typeof dataManager.getAllAdministrateurs !== 'function') {
            return { success: true, migratedCount: 0, errorCount: 0 };
        }

        const admins = dataManager.getAllAdministrateurs();
        if (!admins || admins.length === 0) {
            console.log('ℹ️ Aucun compte à traiter');
            return { success: true, migratedCount: 0, errorCount: 0 };
        }

        let migratedCount = 0;
        let errorCount = 0;

        admins.forEach(admin => {
            if (!admin || !admin.societe) return;
            if (this.migrerAdmin(admin)) {
                migratedCount++;
            } else if (this.adminNeedsMigration(admin)) {
                errorCount++;
            }
        });

        if (migratedCount > 0) {
            if (typeof dataManager.saveToLocalStorage === 'function') {
                dataManager.saveToLocalStorage();
            }
            console.log(`✅ Migration terminée : ${migratedCount} compte(s) migré(s)`);
        } else if (errorCount === 0) {
            console.log('ℹ️ Tous les comptes sont déjà à jour');
        }

        if (errorCount > 0) {
            console.warn(`⚠️ ${errorCount} erreur(s) lors de la migration`);
        }

        return {
            success: errorCount === 0,
            migratedCount,
            errorCount
        };
    }

    /**
     * Migration automatique au chargement
     */
    migrationAuto() {
        console.log('🔄 Migration automatique...');

        const result = this.verifierMigration();
        
        if (result.needsMigration) {
            console.log('⚠️ Migration automatique détectée');
            
            // Effectuer la migration
            const migrationResult = this.migrerTous();
            
            if (migrationResult.success) {
                console.log('✅ Migration automatique réussie');
                return true;
            } else {
                console.error('❌ Échec migration automatique');
                return false;
            }
        }

        return true; // Pas de migration nécessaire
    }

    /**
     * Migrer les comptes déjà présents : pour chaque admin marqué associé, synchroniser sa fiche associé,
     * puis fusionner les doublons dans la liste des associés de chaque société.
     */
    migrerComptesAssocies() {
        if (typeof dataManager === 'undefined' || typeof dataManager.getAllAdministrateurs !== 'function') return 0;
        const admins = dataManager.getAllAdministrateurs();
        if (!admins || admins.length === 0) return 0;
        let count = 0;
        admins.forEach(admin => {
            if (admin.dirigeant && admin.dirigeant.estAssocie === true && admin.societe) {
                if (typeof window.creerOuMettreAJourFicheAssocieUtilisateur === 'function') {
                    window.creerOuMettreAJourFicheAssocieUtilisateur(admin);
                    count++;
                }
            }
            const exercice = admin.societe && typeof admin.societe.getExerciceActif === 'function'
                ? admin.societe.getExerciceActif() : null;
            if (exercice && typeof window.fusionnerDoublonsAssocies === 'function') {
                window.fusionnerDoublonsAssocies(exercice);
            }
        });
        if (count > 0 && typeof dataManager.saveToLocalStorage === 'function') {
            dataManager.saveToLocalStorage();
        }
        return count;
    }

    /**
     * Migrer les données importées (en attente) pour qu'elles aient tous les champs du schéma actuel.
     * Garantit la cohérence quand les champs des vues sont modifiés.
     */
    migrerDonneesImport() {
        if (typeof excelImportManager !== 'undefined' && typeof excelImportManager.migrateImportDataInExercice === 'function') {
            const admins = dataManager?.getAllAdministrateurs?.() || [];
            let changed = false;
            admins.forEach(admin => {
                const societe = admin?.societe;
                if (!societe?.exercices) return;
                societe.exercices.forEach(ex => {
                    excelImportManager.migrateImportDataInExercice(ex);
                    changed = true;
                });
            });
            if (changed && typeof dataManager?.saveToLocalStorage === 'function') {
                dataManager.saveToLocalStorage();
            }
            return changed;
        }
        // Fallback si excelImportManager pas chargé : migration minimale via Associe
        try {
            const admins = dataManager?.getAllAdministrateurs?.() || [];
            let changed = false;
            const associeSchema = typeof Associe !== 'undefined' ? (() => {
                const e = new Associe('', '', '', '', '', 0, 0, '', '', '', '', '', '', '', '', '', '', '', '', '', 0, '', 0, '', '', '', '', '', '', '', '', '', '', 0, 0, 0);
                return e.toJSON ? Object.keys(e.toJSON()) : [];
            })() : [];
            const etabSchema = ['denomination', 'siret', 'adresse', 'codePostal', 'ville', 'telephone', 'email', 'activite', 'nombreSalaries'];
            const partSchema = ['societe', 'forme', 'siren', 'siret', 'pourcentageCapital', 'pourcentageVote', 'role'];
            admins.forEach(admin => {
                (admin?.societe?.exercices || []).forEach(ex => {
                    if (!ex?.juridique) return;
                    ['associesEnAttente', 'etablissementsEnAttente', 'participationsEnAttente'].forEach(key => {
                        const arr = ex.juridique[key];
                        if (!Array.isArray(arr)) return;
                        const schema = key === 'associesEnAttente' ? associeSchema : key === 'etablissementsEnAttente' ? etabSchema : partSchema;
                        arr.forEach(item => {
                            schema.forEach(f => {
                                if (item[f] === undefined) {
                                    item[f] = '';
                                    changed = true;
                                }
                            });
                        });
                    });
                });
            });
            if (changed && typeof dataManager?.saveToLocalStorage === 'function') dataManager.saveToLocalStorage();
            return changed;
        } catch (e) {
            console.warn('Migration données import:', e);
            return false;
        }
    }

    /**
     * Migration de compatibilité non destructive :
     * duplique les clés globales legacy vers des clés contextualisées
     * (société + exercice) pour préparer la transition multi-sociétés.
     */
    migrerCompatStockageContextualise() {
        try {
            if (typeof localStorage === 'undefined') return false;
            const markerKey = 'finaxis_scoped_storage_migration_version';
            const already = localStorage.getItem(markerKey);
            if (already === this.compatScopedStorageVersion) return false;

            const admins = dataManager?.getAllAdministrateurs?.() || [];
            if (!Array.isArray(admins) || admins.length === 0) {
                localStorage.setItem(markerKey, this.compatScopedStorageVersion);
                return false;
            }

            const legacyKeys = [
                'associes',
                'calendarReminders',
                'documentTemplates',
                'gestionCommerciale',
                'gestionCommerciale_numeros'
            ];

            const makeScopedKey = (societeCode, exerciceCode, legacyKey) => {
                const soc = String(societeCode || '__NOSOC__').trim() || '__NOSOC__';
                const exo = String(exerciceCode || '__NOEX__').trim() || '__NOEX__';
                return 'finaxis_scoped::' + soc + '::' + exo + '::' + legacyKey;
            };

            let writes = 0;
            admins.forEach((admin) => {
                const societes = admin?.societes || (admin?.societe ? [admin.societe] : []);
                if (!Array.isArray(societes) || societes.length === 0) return;

                societes.forEach((societe) => {
                    if (!societe) return;
                    const societeCode = societe.codeInterne || societe.siret || societe.id || '__NOSOC__';
                    const exercices = Array.isArray(societe.exercices) && societe.exercices.length > 0
                        ? societe.exercices
                        : [null];

                    exercices.forEach((exercice) => {
                        const exerciceCode = exercice?.codeExercice || exercice?.id || '__NOEX__';
                        legacyKeys.forEach((legacyKey) => {
                            let legacyRaw = null;
                            try { legacyRaw = localStorage.getItem(legacyKey); } catch (_) {}
                            if (legacyRaw == null) return;

                            const scopedKey = makeScopedKey(societeCode, exerciceCode, legacyKey);
                            try {
                                if (localStorage.getItem(scopedKey) != null) return;
                                localStorage.setItem(scopedKey, legacyRaw);
                                writes++;
                            } catch (_) {}
                        });
                    });
                });
            });

            localStorage.setItem(markerKey, this.compatScopedStorageVersion);
            if (writes > 0) {
                console.log('✅ Migration compat stockage contextualisé :', writes, 'clé(s) dupliquée(s)');
            }
            return writes > 0;
        } catch (e) {
            console.warn('Migration compat stockage contextualisé:', e);
            return false;
        }
    }

    /**
     * Nettoyage & dédoublonnage assisté (imports en attente).
     * - Dédoublonne les listes *EnAttente* (associés/établissements/participations) par clé d'identité.
     * - Dédoublonne aussi `juridique.utilisateurs` (imports utilisateurs en attente) par email ou nom|prénom.
     * - Recalcule les compteurs `nombre*EnAttente`.
     *
     * Objectif: stabiliser l'affichage et éviter l'accumulation de doublons après imports successifs.
     */
    migrerNettoyageDedoublonnageAssiste() {
        try {
            const admins = (typeof dataManager !== 'undefined' && typeof dataManager.getAllAdministrateurs === 'function')
                ? (dataManager.getAllAdministrateurs() || [])
                : [];
            if (!admins || admins.length === 0) return false;

            const norm = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
            const keyAssocie = (a) => {
                if (!a) return '';
                const adr = [norm(a.adresse), norm(a.codePostal), norm(a.ville)].filter(Boolean).join(' ');
                return [norm(a.nom), norm(a.prenom), norm(a.dateNaissance), norm(a.lieuNaissance), adr].join('|');
            };
            const keyEtab = (e) => {
                if (!e) return '';
                return [norm(e.siret), norm(e.denomination), norm(e.adresse), norm(e.ville)].join('|');
            };
            const keyPart = (p) => {
                if (!p) return '';
                return [norm(p.siret), norm(p.societe || p.denomination), norm(p.forme)].join('|');
            };
            const keyUser = (u) => {
                if (!u) return '';
                const email = norm(u.email);
                if (email) return 'e:' + email;
                const k = (norm(u.prenom) + '|' + norm(u.nom)).trim();
                return k ? 'n:' + k : '';
            };

            const dedupeByKey = (arr, buildKey) => {
                if (!Array.isArray(arr) || arr.length === 0) return { list: Array.isArray(arr) ? arr : [], removed: 0 };
                const seen = new Set();
                const out = [];
                let removed = 0;
                arr.forEach(item => {
                    const k = buildKey(item);
                    if (!k) return; // ignore entrées vides
                    if (seen.has(k)) { removed++; return; }
                    seen.add(k);
                    out.push(item);
                });
                return { list: out, removed };
            };

            let changed = false;
            let removedTotal = 0;

            admins.forEach(admin => {
                const societe = admin?.societe;
                const exercices = societe?.exercices || [];
                if (!Array.isArray(exercices) || exercices.length === 0) return;

                exercices.forEach(ex => {
                    const j = ex?.juridique;
                    if (!j || typeof j !== 'object') return;
                    let exChanged = false;

                    // Assurer la structure d'audit (utile pour debug/évolutions)
                    if (!j.nettoyageDedoublonnageAssiste || typeof j.nettoyageDedoublonnageAssiste !== 'object') {
                        j.nettoyageDedoublonnageAssiste = { version: this.version, lastRun: null, removed: {} };
                        exChanged = true;
                    }

                    const rA = dedupeByKey(j.associesEnAttente || [], keyAssocie);
                    if (rA.removed > 0 || (Array.isArray(j.associesEnAttente) && rA.list.length !== j.associesEnAttente.length)) {
                        j.associesEnAttente = rA.list;
                        j.nombreAssociesEnAttente = rA.list.length;
                        exChanged = true;
                        removedTotal += rA.removed;
                        j.nettoyageDedoublonnageAssiste.removed.associesEnAttente = (j.nettoyageDedoublonnageAssiste.removed.associesEnAttente || 0) + rA.removed;
                    } else {
                        j.nombreAssociesEnAttente = Array.isArray(j.associesEnAttente) ? j.associesEnAttente.length : 0;
                    }

                    const rE = dedupeByKey(j.etablissementsEnAttente || [], keyEtab);
                    if (rE.removed > 0 || (Array.isArray(j.etablissementsEnAttente) && rE.list.length !== j.etablissementsEnAttente.length)) {
                        j.etablissementsEnAttente = rE.list;
                        j.nombreEtablissementsEnAttente = rE.list.length;
                        exChanged = true;
                        removedTotal += rE.removed;
                        j.nettoyageDedoublonnageAssiste.removed.etablissementsEnAttente = (j.nettoyageDedoublonnageAssiste.removed.etablissementsEnAttente || 0) + rE.removed;
                    } else {
                        j.nombreEtablissementsEnAttente = Array.isArray(j.etablissementsEnAttente) ? j.etablissementsEnAttente.length : 0;
                    }

                    const rP = dedupeByKey(j.participationsEnAttente || [], keyPart);
                    if (rP.removed > 0 || (Array.isArray(j.participationsEnAttente) && rP.list.length !== j.participationsEnAttente.length)) {
                        j.participationsEnAttente = rP.list;
                        j.nombreParticipationsEnAttente = rP.list.length;
                        exChanged = true;
                        removedTotal += rP.removed;
                        j.nettoyageDedoublonnageAssiste.removed.participationsEnAttente = (j.nettoyageDedoublonnageAssiste.removed.participationsEnAttente || 0) + rP.removed;
                    } else {
                        j.nombreParticipationsEnAttente = Array.isArray(j.participationsEnAttente) ? j.participationsEnAttente.length : 0;
                    }

                    // Utilisateurs importés (en attente): dédoublonnage par email ou nom|prénom, et suppression entrées vides.
                    const uList = (j.utilisateursEnAttente && j.utilisateursEnAttente.length) ? j.utilisateursEnAttente : (j.utilisateurs || []);
                    const rU = dedupeByKey(uList, keyUser);
                    if (rU.removed > 0 || rU.list.length !== uList.length) {
                        j.utilisateursEnAttente = rU.list;
                        j.utilisateurs = [];
                        j.nombreUtilisateursEnAttente = rU.list.length;
                        j.nombreUtilisateurs = rU.list.length;
                        exChanged = true;
                        removedTotal += rU.removed;
                        j.nettoyageDedoublonnageAssiste.removed.utilisateursEnAttente = (j.nettoyageDedoublonnageAssiste.removed.utilisateursEnAttente || 0) + rU.removed;
                    }

                    if (exChanged) {
                        j.nettoyageDedoublonnageAssiste.lastRun = new Date().toISOString();
                        changed = true;
                    }
                });

                if (changed && typeof dataManager.updateAdministrateur === 'function') {
                    dataManager.updateAdministrateur(admin);
                }
            });

            if (changed && typeof dataManager.saveToLocalStorage === 'function') {
                dataManager.saveToLocalStorage();
            }

            if (removedTotal > 0) {
                console.log(`🧹 Nettoyage & dédoublonnage assisté: ${removedTotal} doublon(s) supprimé(s) dans les imports en attente.`);
            }
            return changed;
        } catch (e) {
            console.warn('Migration nettoyage/dédoublonnage assisté:', e);
            return false;
        }
    }

    /**
     * Migration : activer les structures de sécurité (double validation opérations sensibles)
     * et initialiser les paramètres de versioning (annulation / restauration versions précédentes).
     *
     * - Ajoute des paramètres par société (societe.parametres) pour éviter de casser la rétrocompatibilité.
     * - Ne change pas le comportement à lui seul (le comportement est géré par les managers),
     *   mais garantit que les données existantes ont les flags attendus.
     */
    migrerDoubleValidationEtVersioning() {
        try {
            const admins = dataManager?.getAllAdministrateurs?.() || [];
            if (!Array.isArray(admins) || admins.length === 0) return false;

            let changed = false;
            admins.forEach(admin => {
                const societes = admin?.societes || (admin?.societe ? [admin.societe] : []);
                if (!Array.isArray(societes) || societes.length === 0) return;
                societes.forEach(s => {
                    if (!s) return;
                    if (!s.parametres || typeof s.parametres !== 'object') s.parametres = {};

                    // Sécurité : double validation pour opérations sensibles (suppression/clôture)
                    if (s.parametres.doubleValidationSensitiveOps === undefined) {
                        s.parametres.doubleValidationSensitiveOps = true;
                        changed = true;
                    }

                    // Versioning : snapshots légers pour annulation/restauration
                    if (s.parametres.versioningEnabled === undefined) {
                        s.parametres.versioningEnabled = true;
                        changed = true;
                    }
                    if (s.parametres.versioningMaxSnapshots === undefined) {
                        s.parametres.versioningMaxSnapshots = 20;
                        changed = true;
                    }
                });
                if (changed && typeof dataManager.updateAdministrateur === 'function') {
                    dataManager.updateAdministrateur(admin);
                }
            });

            if (changed && typeof dataManager?.saveToLocalStorage === 'function') dataManager.saveToLocalStorage();
            return changed;
        } catch (e) {
            console.warn('Migration double validation/versioning:', e);
            return false;
        }
    }

    /**
     * Exporter les données avant migration (backup)
     */
    creerBackup() {
        console.log('💾 Création backup...');

        try {
            const data = localStorage.getItem('adminAccounts');
            if (data) {
                const backup = {
                    version: this.version,
                    date: new Date().toISOString(),
                    data: data
                };

                localStorage.setItem('adminAccounts_backup', JSON.stringify(backup));
                console.log('✅ Backup créé');
                return true;
            }
            return false;
        } catch (error) {
            console.error('❌ Erreur création backup:', error);
            return false;
        }
    }

    /**
     * Restaurer depuis le backup
     */
    restaurerBackup() {
        console.log('🔄 Restauration backup...');

        try {
            const backupData = localStorage.getItem('adminAccounts_backup');
            if (backupData) {
                const backup = JSON.parse(backupData);
                localStorage.setItem('adminAccounts', backup.data);
                console.log('✅ Backup restauré');
                
                // Recharger les données
                dataManager.loadFromLocalStorage();
                return true;
            }
            console.log('ℹ️ Aucun backup trouvé');
            return false;
        } catch (error) {
            console.error('❌ Erreur restauration backup:', error);
            return false;
        }
    }

    /**
     * Nettoyer les anciens champs après migration
     */
    nettoyerAnciennesStructures() {
        console.log('🧹 Nettoyage anciennes structures...');

        const admins = dataManager.getAllAdministrateurs();
        let cleaned = false;

        admins.forEach(admin => {
            if (admin.societe) {
                // Supprimer les anciennes propriétés si présentes
                if (admin.societe.juridique && admin.societe.exercices && admin.societe.exercices.length > 0) {
                    delete admin.societe.juridique;
                    cleaned = true;
                }
                if (admin.societe.social && admin.societe.exercices && admin.societe.exercices.length > 0) {
                    delete admin.societe.social;
                    cleaned = true;
                }
                if (admin.societe.fiscal && admin.societe.exercices && admin.societe.exercices.length > 0) {
                    delete admin.societe.fiscal;
                    cleaned = true;
                }
            }
        });

        if (cleaned) {
            // Sauvegarde automatique globale
            console.log('✅ Nettoyage effectué');
        } else {
            console.log('ℹ️ Rien à nettoyer');
        }

        return cleaned;
    }

    /**
     * Obtenir les informations de version
     */
    getVersionInfo() {
        return {
            version: this.version,
            lastMigration: localStorage.getItem('lastMigration'),
            hasBackup: localStorage.getItem('adminAccounts_backup') !== null
        };
    }

    /**
     * Marquer la migration comme effectuée
     */
    marquerMigrationEffectuee() {
        localStorage.setItem('lastMigration', new Date().toISOString());
        localStorage.setItem('migrationVersion', this.version);
    }

    /**
     * Corriger tous les codes exercices
     * Basé sur la DATE DE CLÔTURE (dateFin)
     */
    corrigerCodesExercices() {
        console.log('🔧 Correction des codes exercices...');

        const admins = dataManager.getAllAdministrateurs();
        let nbExercicesCorriges = 0;
        let nbTotalExercices = 0;

        admins.forEach(admin => {
            if (!admin.societe || !admin.societe.exercices) return;

            admin.societe.exercices.forEach(exercice => {
                nbTotalExercices++;

                // Recalculer le code au format EX (EX + année + mois, ex. EX202512)
                if (exercice.dateFin) {
                    const nouveauCode = typeof exercice.genererCodeExercice === 'function'
                        ? exercice.genererCodeExercice(exercice.dateFin)
                        : (() => {
                            const str = (exercice.dateFin && typeof exercice.dateFin === 'string') ? exercice.dateFin.trim() : '';
                            const m = str.match(/^(\d{4})-(\d{2})/);
                            return m ? `EX${m[1]}${m[2]}` : `EX${exercice.dateFin}`;
                        })();
                    if (exercice.codeExercice !== nouveauCode) {
                        console.log(`  ✏️ Correction: ${exercice.codeExercice} → ${nouveauCode}`);
                        exercice.codeExercice = nouveauCode;
                        nbExercicesCorriges++;
                    }
                }
            });

            // Sauvegarder
            if (nbExercicesCorriges > 0) {
                dataManager.updateAdministrateur(admin);
            }
        });

        console.log(`✅ Correction terminée: ${nbExercicesCorriges}/${nbTotalExercices} exercice(s) corrigé(s)`);

        return {
            total: nbTotalExercices,
            corriges: nbExercicesCorriges
        };
    }

    /**
     * Migrer les champs Titre manquants
     */
    migrerTitres() {
        console.log('🔧 Migration des titres...');

        let nbMigres = 0;
        try {
            const admins = dataManager.getAllAdministrateurs();
            if (!Array.isArray(admins)) {
                console.log('✅ Migration titres terminée: 0 compte(s) mis à jour');
                return 0;
            }

            admins.forEach(admin => {
                try {
                    if (!admin || typeof admin !== 'object') return;
                    let needsUpdate = false;

                    // Dirigeant (objet uniquement)
                    if (admin.dirigeant && typeof admin.dirigeant === 'object' && admin.dirigeant.titre == null) {
                        admin.dirigeant.titre = '';
                        needsUpdate = true;
                    }

                    // Associés dans tous les exercices
                    const societe = admin.societe;
                    if (societe && Array.isArray(societe.exercices)) {
                        societe.exercices.forEach(exercice => {
                            if (!exercice || typeof exercice !== 'object') return;
                            const jur = exercice.juridique;
                            if (!jur || typeof jur !== 'object') return;
                            const associes = jur.associes;
                            if (!Array.isArray(associes)) return;

                            associes.forEach(associe => {
                                if (!associe || typeof associe !== 'object') return;
                                if (associe.titre != null && associe.titre !== '') return;
                                associe.titre = '';
                                associe.adresse = associe.adresse || '';
                                associe.codePostal = associe.codePostal || '';
                                associe.ville = associe.ville || '';
                                associe.dateEntree = associe.dateEntree || '';
                                associe.dateSortie = associe.dateSortie || '';
                                associe.etatCivil = associe.etatCivil || '';
                                needsUpdate = true;
                            });
                        });
                    }

                    if (needsUpdate && typeof dataManager.updateAdministrateur === 'function') {
                        dataManager.updateAdministrateur(admin);
                        nbMigres++;
                    }
                } catch (perAdminErr) {
                    console.warn('⚠️ Migration titres — compte ignoré:', perAdminErr && perAdminErr.message ? perAdminErr.message : perAdminErr);
                }
            });
        } catch (e) {
            console.warn('⚠️ Migration titres interrompue:', e && e.message ? e.message : e);
        }

        console.log(`✅ Migration titres terminée: ${nbMigres} compte(s) mis à jour`);
        return nbMigres;
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const migrationHelper = new MigrationHelper();
window.migrationHelper = migrationHelper;

console.log('✅ MigrationHelper initialisé');

// ============================================
// EXÉCUTION AUTOMATIQUE
// ============================================

// Exécution automatique : déléguée au MigrationManager si disponible
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
        if (typeof window.MigrationManager !== 'undefined' && typeof window.MigrationManager.runMigrationHelperMigrations === 'function') {
            var result = window.MigrationManager.runMigrationHelperMigrations(window.migrationHelper);
            if (result.report && result.report.needsMigration && result.report.migratedCount > 0) {
                console.log('');
                console.log('╔═══════════════════════════════════════════╗');
                console.log('║   📊 RAPPORT DE MIGRATION AUTOMATIQUE    ║');
                console.log('╠═══════════════════════════════════════════╣');
                console.log('║  ✅ Comptes migrés : ' + result.report.migratedCount + ' (via MigrationManager)'.padEnd(44) + '║');
                console.log('╚═══════════════════════════════════════════╝');
                if (typeof alerteManager !== 'undefined' && localStorage.getItem('isLoggedIn') === 'true') {
                    setTimeout(function() {
                        alerteManager.afficherInfo('✅ ' + result.report.migratedCount + ' compte(s) migré(s) avec succès !', 5000);
                    }, 2000);
                }
            }
        } else {
            // Fallback sans MigrationManager
            migrationHelper.creerBackup();
            var verificationResult = migrationHelper.verifierMigration();
            if (verificationResult.needsMigration) {
                var migrationResult = migrationHelper.migrerTous();
                if (migrationResult.migratedCount > 0) {
                    migrationHelper.nettoyerAnciennesStructures();
                    migrationHelper.marquerMigrationEffectuee();
                }
            }
            migrationHelper.corrigerCodesExercices();
            migrationHelper.migrerTitres();
            migrationHelper.migrerComptesAssocies();
            migrationHelper.migrerDonneesImport();
            migrationHelper.migrerCompatStockageContextualise();
        }
    }, 1500);
});

// ============================================
// COMMANDES DEBUG
// ============================================

// Exposer des commandes pour le debug (MigrationManager + MigrationHelper)
window.migration = {
    verifier: function() { return migrationHelper.verifierMigration(); },
    migrer: function() { return migrationHelper.migrerTous(); },
    migrerComptesAssocies: function() { return migrationHelper.migrerComptesAssocies(); },
    backup: function() { return migrationHelper.creerBackup(); },
    restaurer: function() { return migrationHelper.restaurerBackup(); },
    nettoyer: function() { return migrationHelper.nettoyerAnciennesStructures(); },
    info: function() { return migrationHelper.getVersionInfo(); },
    corrigerCodes: function() { return migrationHelper.corrigerCodesExercices(); },
    migrerTitres: function() { return migrationHelper.migrerTitres(); },
    migrerImport: function() { return migrationHelper.migrerDonneesImport(); },
    migrerCompatStockageContextualise: function() { return migrationHelper.migrerCompatStockageContextualise(); },
    migrerNettoyageDedoublonnage: function() { return migrationHelper.migrerNettoyageDedoublonnageAssiste(); },
    migrerDoubleValidationVersioning: function() { return migrationHelper.migrerDoubleValidationEtVersioning(); },
    list: function() { return typeof window.MigrationManager !== 'undefined' ? window.MigrationManager.list() : null; },
    status: function() { return typeof window.MigrationManager !== 'undefined' ? window.MigrationManager.getStatus() : null; },
    runAll: function() { return typeof window.MigrationManager !== 'undefined' ? window.MigrationManager.runAll() : null; }
};

console.log('💡 Commandes: window.migration.{verifier, migrer, backup, list, status, runAll} | MigrationManager.list(), .getStatus(), .runAll()');

