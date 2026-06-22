/**
 * ============================================
 * 💾 SAVE MANAGER - SYSTÈME DE SAUVEGARDE CENTRALISÉ
 * ============================================
 *
 * TOUT EST GÉRÉ VIA DES TABLES (server/schema.sql, docs/MCD_TABLES_SQL_RELATIONS.md)
 * Chaque vue UI ↔ table(s) : dossierPermanent → juridique+social+fiscal,
 * associes → associe, vehicules → vehicule, etablissements → etablissement,
 * participations → participation, gestionCommerciale → client, fraisKilometriques → trajet.
 *
 * Centralise la collecte, l'application et la persistance des données
 * de toutes les vues du dashboard (Juridique, Associés, Social, Fiscal,
 * Véhicules, Frais kilométriques, Établissements, Participations).
 * Les vues Juridique, Social et Fiscal sont chacune une seule section (aperçu cartes + formulaires détaillés).
 * La vue "Dossier Permanent" regroupe ces trois sections : les champs restent juridique, social, fiscal
 * (VIEW_FIELDS) ; saveView('dossierPermanent') enregistre les trois sections en une fois.
 *
 * Toutes les sauvegardes sont faites par exercice : getExercice() retourne
 * l'exercice actif (codeExercice) et les données sont appliquées uniquement
 * à cet exercice. persist() enregistre la société entière (tous les exercices),
 * chaque exercice conservant ses propres données (juridique, social, fiscal, etc.).
 *
 * Usage:
 *   SaveManager.scheduleSaveView('juridique')        → planifie la sauvegarde (debounce) de la section juridique
 *   SaveManager.scheduleSaveView('dossierPermanent') → planifie la sauvegarde juridique + social + fiscal
 *   SaveManager.scheduleSaveView('exercices')        → planifie la persistance de l'état courant (liste exercices en mémoire)
 *   SaveManager.flushScheduledSaves()                → exécute immédiatement les sauvegardes planifiées
 *   SaveManager.saveAll()                    → sauvegarde toutes les vues pour l'exercice actif
 *   SaveManager.getExercice()                → retourne l'exercice actif
 *
 * Ajouter un nouveau champ à une vue (juridique, social, fiscal) :
 *   1. Ajouter une entrée dans VIEW_FIELDS[viewId] (clé modèle → id input ou { id, type?, default? })
 *   2. Ajouter l'input dans le HTML avec le même id (ex. viewMonChamp)
 *   Les vues Associés, Véhicules, etc. ont leur propre logique (tabsManager, listes).
 *
 * Champs personnalisés (Gestion des champs, Super-admin) :
 *   Les champs ajoutés via « Gestion des champs » sont fusionnés dans getEffectiveViewFields()
 *   et sont donc collectés (collectFromFieldMap) et appliqués (Object.assign sur exercice.juridique
 *   / social / fiscal) comme les champs standards. Leurs valeurs sont persistées avec l'exercice.
 */

(function() {
    'use strict';

    const VIEW_IDS = ['juridique', 'associes', 'social', 'fiscal', 'dossierPermanent', 'vehicules', 'fraisKilometriques', 'etablissements', 'participations', 'filiales', 'exercices', 'importExport', 'liensEtablissements'];
    const autoSaveTimers = {};

    /** Clé localStorage pour la config des champs modifiée par le super-admin (sans toucher au code). */
    const STORAGE_KEY_VIEW_FIELDS = 'finaxis_view_fields_config';

    /**
     * Configuration des champs par vue (clé modèle → id input ou { id, type: 'string'|'number'|'float', default? }).
     * Pour ajouter un champ : ajouter une ligne ici + l'input dans le HTML avec le même id.
     * Le super-admin peut surcharger cette config via l'interface "Gestion des champs" (stockée dans localStorage).
     */
    const VIEW_FIELDS = {
        juridique: {
            raisonSociale: 'viewRaisonSociale',
            formeJuridique: 'viewFormeJuridique',
            capitalSocial: { id: 'viewCapitalSocial', type: 'float', default: 0 },
            siret: 'viewSiret',
            adresse: 'viewAdresse',
            codePostal: 'viewCodePostal',
            ville: 'viewVille',
            dateCreation: 'viewDateCreation',
            objetSocial: 'viewObjetSocial',
            dureeSociete: { id: 'viewDureeSociete', type: 'number', default: 99 },
            dateCloture: 'viewDateCloture'
        },
        social: {
            numeroURSSAF: 'numeroURSSAF',
            numeroSIRET: 'numeroSIRET',
            codeNAF: 'codeNAF',
            libelleNAF: 'libelleNAF',
            conventionCollective: 'conventionCollective',
            codeIDCC: 'codeIDCC',
            dateApplicationConvention: 'dateApplicationConvention',
            nombreSalaries: { id: 'nombreSalaries', type: 'number', default: 0 },
            nombreCDI: { id: 'nombreCDI', type: 'number', default: 0 },
            nombreCDD: { id: 'nombreCDD', type: 'number', default: 0 },
            nombreTempsPlein: { id: 'nombreTempsPlein', type: 'number', default: 0 },
            nombreTempsPartiel: { id: 'nombreTempsPartiel', type: 'number', default: 0 },
            nombreApprentis: { id: 'nombreApprentis', type: 'number', default: 0 },
            nombreStagiaires: { id: 'nombreStagiaires', type: 'number', default: 0 },
            effectifMoyen: { id: 'effectifMoyen', type: 'float', default: 0 },
            masseSalarialeAnnuelle: { id: 'masseSalarialeAnnuelle', type: 'float', default: 0 },
            salaireMoyenBrut: { id: 'salaireMoyenBrut', type: 'float', default: 0 },
            chargesSociales: { id: 'chargesSociales', type: 'float', default: 0 },
            tauxCharges: { id: 'tauxCharges', type: 'float', default: 0 },
            caisseRetraite: 'caisseRetraite',
            numeroCaisseRetraite: 'numeroCaisseRetraite',
            caissePrevoyance: 'caissePrevoyance',
            numeroPrevoyance: 'numeroPrevoyance',
            mutuelleSante: 'mutuelleSante',
            numeroMutuelle: 'numeroMutuelle',
            medecineduTravail: 'medecineduTravail',
            numeroMedecineTravail: 'numeroMedecineTravail',
            comiteEntreprise: 'comiteEntreprise',
            deleguesSyndicaux: 'deleguesSyndicaux',
            comiteSocieteEconomique: 'comiteSocieteEconomique',
            nombreRepresentants: { id: 'nombreRepresentants', type: 'number', default: 0 },
            budgetFormation: { id: 'budgetFormation', type: 'float', default: 0 },
            nombreHeuresFormation: { id: 'nombreHeuresFormation', type: 'number', default: 0 },
            OPCO: 'OPCO',
            numeroOPCO: 'numeroOPCO',
            documentUniqueEvaluation: 'documentUniqueEvaluation',
            dateDerniereDUER: 'dateDerniereDUER',
            tauxAccidentTravail: { id: 'tauxAccidentTravail', type: 'float', default: 0 },
            nombreAccidentsTravail: { id: 'nombreAccidentsTravail', type: 'number', default: 0 },
            numeroRisqueProfessionnel: 'numeroRisqueProfessionnel',
            contratsAides: 'contratsAides',
            typeContratsAides: 'typeContratsAides',
            aidesEmploi: 'aidesEmploi',
            creditImpotApprentissage: { id: 'creditImpotApprentissage', type: 'float', default: 0 },
            dureeTravailHebdo: { id: 'dureeTravailHebdo', type: 'float', default: 35 },
            heuresSupplementaires: { id: 'heuresSupplementaires', type: 'number', default: 0 },
            joursFeries: { id: 'joursFeries', type: 'number', default: 0 },
            joursCongesPayes: { id: 'joursCongesPayes', type: 'number', default: 25 },
            joursRTT: { id: 'joursRTT', type: 'number', default: 0 },
            inspectionTravail: 'inspectionTravail',
            adresseInspection: 'adresseInspection',
            dateDernierControle: 'dateDernierControle',
            observationsControle: 'observationsControle',
            totalCotisationsPatronales: { id: 'totalCotisationsPatronales', type: 'float', default: 0 },
            totalCotisationsSalariales: { id: 'totalCotisationsSalariales', type: 'float', default: 0 },
            dateDeclarationDSN: 'dateDeclarationDSN',
            periodiciteDeclaration: 'periodiciteDeclaration',
            commentairesSocial: 'commentairesSocial',
            observationsSocial: 'observationsSocial',
            particularites: 'particularites'
        },
        fiscal: {
            numeroTVA: 'viewNumeroTVA',
            regimeFiscal: 'viewRegimeFiscal',
            typeImpot: 'viewTypeImpot',
            categorieRevenu: 'viewCategorieRevenu',
            regimeTVA: 'viewRegimeTVA',
            jourDepotTVA: 'viewJourDepotTVA',
            centreImpots: 'viewCentreImpots',
            commentaireFiscal: 'viewCommentaireFiscal',
            observationsFiscal: 'viewObservationsFiscal'
        }
    };

    function getValue(id) {
        const el = document.getElementById(id);
        return el ? (el.value || '') : '';
    }

    /** Titres d'affichage par défaut des vues (modifiables par le super-admin). */
    const DEFAULT_VIEW_TITLES = { juridique: 'Juridique', social: 'Social', fiscal: 'Fiscal' };

    /** Titres d'affichage par défaut des modules (menu, cartes Ma société). Modifiables par le super-admin. */
    const DEFAULT_MODULE_TITLES = {
        profile: 'Mon Profil',
        exercices: 'EXERCICES',
        diagnostic: '🔍 Diagnostic d\'Intégrité',
        parametres: '⚙️ Paramètres',
        juridique: '⚖️ Informations Juridiques',
        associes: '👥 Associés',
        social: '👷 Informations Sociales',
        fiscal: '💰 Informations Fiscales',
        administration: '👑 Administration'
    };

    /** Retourne la config des champs sauvegardée par le super-admin (ou null). */
    function getViewFieldsConfig() {
        try {
            const raw = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY_VIEW_FIELDS);
            if (!raw) return null;
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }

    /** Retourne les titres d'affichage des vues (config sauvegardée ou défaut). Utilisable partout pour afficher "Juridique", "Social", "Fiscal" ou leurs libellés personnalisés. */
    function getViewTitles() {
        const saved = getViewFieldsConfig();
        const t = (saved && saved.titles && typeof saved.titles === 'object') ? saved.titles : {};
        return {
            juridique: (t.juridique && String(t.juridique).trim()) || DEFAULT_VIEW_TITLES.juridique,
            social: (t.social && String(t.social).trim()) || DEFAULT_VIEW_TITLES.social,
            fiscal: (t.fiscal && String(t.fiscal).trim()) || DEFAULT_VIEW_TITLES.fiscal
        };
    }

    /** Retourne les titres d'affichage des modules (menu, cartes). Config sauvegardée ou défaut. À combiner avec customTitles : customTitles[key] || getModuleTitles()[key] || défaut. */
    function getModuleTitles() {
        const saved = getViewFieldsConfig();
        const m = (saved && saved.moduleTitles && typeof saved.moduleTitles === 'object') ? saved.moduleTitles : {};
        const out = {};
        Object.keys(DEFAULT_MODULE_TITLES).forEach(function(key) {
            out[key] = (m[key] != null && String(m[key]).trim() !== '') ? String(m[key]).trim() : DEFAULT_MODULE_TITLES[key];
        });
        return out;
    }

    /** Enregistre la config des champs (utilisée par l'interface Gestion des champs). Stockage global (dataManager) pour tous les comptes, plus localStorage en secours. */
    function setViewFieldsConfig(config) {
        try {
            const dm = typeof window.dataManager !== 'undefined' ? window.dataManager : null;
            if (dm) {
                dm.viewFieldsConfig = (config != null && typeof config === 'object') ? config : null;
                if (typeof dm.saveToLocalStorage === 'function') dm.saveToLocalStorage();
            }
            if (config == null) {
                if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY_VIEW_FIELDS);
                try {
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('finaxis:viewFieldsConfigChanged'));
                    }
                } catch (_) {}
                return;
            }
            if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY_VIEW_FIELDS, JSON.stringify(config));
            try {
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('finaxis:viewFieldsConfigChanged'));
                }
            } catch (_) {}
        } catch (e) {
            console.warn('SaveManager.setViewFieldsConfig:', e);
        }
    }

    /** Config effective : défaut (VIEW_FIELDS) fusionnée avec la config sauvegardée (surcharge par vue). */
    function getEffectiveViewFields() {
        const saved = getViewFieldsConfig();
        const base = VIEW_FIELDS;
        if (!saved || typeof saved !== 'object') return base;
        const out = {};
        ['juridique', 'social', 'fiscal'].forEach(function(viewId) {
            if (saved[viewId] && typeof saved[viewId] === 'object' && Object.keys(saved[viewId]).length > 0) {
                out[viewId] = saved[viewId];
            } else if (base[viewId]) {
                out[viewId] = base[viewId];
            }
        });
        if (!out.juridique && base.juridique) out.juridique = base.juridique;
        if (!out.social && base.social) out.social = base.social;
        if (!out.fiscal && base.fiscal) out.fiscal = base.fiscal;
        return out;
    }

    /** Collecte un objet à partir de la map de champs (effective = champs standards + champs personnalisés). Valeur = string sauf type number/float. */
    function collectFromFieldMap(fieldMap) {
        if (!fieldMap) return {};
        const out = {};
        Object.keys(fieldMap).forEach(function(key) {
            const desc = fieldMap[key];
            const id = typeof desc === 'string' ? desc : desc.id;
            const type = (typeof desc === 'string' ? null : desc.type) || 'string';
            const def = typeof desc === 'string' ? '' : (desc.default !== undefined ? desc.default : '');
            let val = getValue(id);
            if (type === 'number') {
                const n = parseInt(val, 10);
                out[key] = isNaN(n) ? (typeof def === 'number' ? def : 0) : n;
            } else if (type === 'float') {
                const f = parseFloat(String(val).replace(/\s/g, '').replace(',', '.'));
                out[key] = isNaN(f) ? (typeof def === 'number' ? def : 0) : f;
            } else {
                out[key] = val !== '' ? val : (def !== undefined && def !== null ? String(def) : '');
            }
        });
        return out;
    }

    function getExercice() {
        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.getContexteCourant === 'function') {
            const ctx = window.dataManager.getContexteCourant();
            if (ctx && ctx.exercice) return ctx.exercice;
        }
        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.getCurrentAdministrateur === 'function') {
            const admin = window.dataManager.getCurrentAdministrateur();
            const societe = admin && typeof admin.getSocieteCourante === 'function' ? admin.getSocieteCourante() : null;
            if (!societe) return null;
            return societe.getExerciceActif ? societe.getExerciceActif() : null;
        }
        return null;
    }

    function persist() {
        return typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage();
    }

    // ---------- JURIDIQUE ----------
    function collectJuridique() {
        const exercice = getExercice();
        if (!exercice) return null;
        if (!exercice.juridique) exercice.juridique = {};
        if (!document.getElementById('viewRaisonSociale')) return null;
        /** Inclut champs standards + champs personnalisés (getEffectiveViewFields = VIEW_FIELDS + config Gestion des champs). */
        const data = collectFromFieldMap(getEffectiveViewFields().juridique);
        const siret = (data.siret || '').trim();
        let numeroRCS = '';
        if (siret) {
            const clean = siret.replace(/\D/g, '');
            if (clean.length >= 9) numeroRCS = clean.substring(0, 9);
        }
        const rcsEl = document.getElementById('viewNumeroRCS');
        if (rcsEl) rcsEl.value = numeroRCS;
        const gestionSalariesEl = document.getElementById('paramGestionSalaries');
        data.gestionSalaries = gestionSalariesEl ? (gestionSalariesEl.value || '') : (exercice.juridique.gestionSalaries) || '';
        data.numeroRCS = numeroRCS;
        data.dateCloture = data.dateCloture || getValue('dateCloture') || (exercice.juridique.dateCloture);
        data.associes = exercice.juridique.associes || [];
        data.nombreAssocies = exercice.juridique.nombreAssocies != null ? exercice.juridique.nombreAssocies : 0;
        return data;
    }

    function applyJuridique(exercice, data) {
        if (!data) return;
        if (!exercice.juridique) exercice.juridique = {};
        if (data.raisonSociale != null) data.raisonSociale = String(data.raisonSociale).trim().toUpperCase();
        /** Tous les clés de data (standards + champs personnalisés) sont écrites sur exercice.juridique. */
        Object.assign(exercice.juridique, data);
        exercice.juridique.dateCreation = data.dateCreation;
        if (data.dateCreation && data.dureeSociete) {
            const d = new Date(data.dateCreation);
            if (!isNaN(d.getTime())) {
                const fin = new Date(d);
                fin.setFullYear(fin.getFullYear() + (parseInt(data.dureeSociete, 10) || 0));
                exercice.juridique.dateFinSociete = fin.toISOString().split('T')[0];
            }
        }
        let societe = null;
        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.getCurrentAdministrateur === 'function') {
            const admin = window.dataManager.getCurrentAdministrateur();
            societe = admin && typeof admin.getSocieteCourante === 'function' ? admin.getSocieteCourante() : null;
        }
        if (societe && data.raisonSociale) {
            societe.raisonSociale = data.raisonSociale;
        }
        // Forme juridique : société + tous les exercices (aligné React persistExerciceJuridiqueHub)
        if (data.formeJuridique != null && String(data.formeJuridique).trim() !== '') {
            const fj = String(data.formeJuridique).trim();
            if (societe) societe.formeJuridique = fj;
            const tousExFj = societe && (societe.getTousLesExercices || societe.exercices)
                ? (societe.getTousLesExercices ? societe.getTousLesExercices() : (societe.exercices || []))
                : [];
            tousExFj.forEach(function(ex) {
                if (ex.juridique) ex.juridique.formeJuridique = fj;
            });
        }
        // SIRET synchronisé partout à partir des Informations juridiques : société + tous les exercices
        if (data.siret != null && data.siret !== '') {
            const siretNorm = String(data.siret).replace(/\D/g, '');
            if (siretNorm.length === 14 && siretNorm !== '00000000000000') {
                if (societe) societe.siret = data.siret.trim();
                const tousExercices = societe && (societe.getTousLesExercices || societe.exercices) ? (societe.getTousLesExercices ? societe.getTousLesExercices() : (societe.exercices || [])) : [];
                tousExercices.forEach(function(ex) {
                    if (ex.juridique) ex.juridique.siret = data.siret.trim();
                });
            }
        }
    }

    // ---------- ASSOCIÉS ----------
    function collectAssocies() {
        if (typeof window.tabsManager === 'undefined' || !window.tabsManager.getAssociesData) return null;
        return window.tabsManager.getAssociesData();
    }

    function applyAssocies(exercice, associesSaisis) {
        if (!exercice.juridique || typeof window.Associe === 'undefined') return;
        const raw = Array.isArray(associesSaisis) ? associesSaisis : [];
        const existingAssocies = exercice.juridique.associes || [];
        const champsVehiculeDetail = ['typeVehicule', 'marqueVehicule', 'modeleVehicule', 'immatriculationVehicule', 'energieVehicule', 'dateAchatVehicule', 'kilometrageVehicule', 'proprietaireVehicule', 'usageProPourcent', 'puissanceFiscaleCV'];
        raw.forEach((a, i) => {
            const existing = existingAssocies[i];
            if (existing) {
                const ex = typeof existing.toJSON === 'function' ? existing.toJSON() : existing;
                champsVehiculeDetail.forEach(f => {
                    const v = a[f];
                    const ev = ex[f];
                    const vide = v === '' || v === undefined || v === null || (typeof v === 'number' && v === 0);
                    if (vide && ev !== undefined && ev !== '' && ev !== null) a[f] = ev;
                });
            }
        });
        const Associe = window.Associe;
        const instances = raw.map((a, i) => {
            try {
                const existing = existingAssocies[i];
                const codeInterne = (existing && (typeof existing.toJSON === 'function' ? existing.toJSON().codeInterne : existing.codeInterne)) || a.codeInterne || undefined;
                const inst = new Associe(
                    a.titre || '', a.nom || '', a.prenom || '', a.email || '', a.telephone || '',
                    a.nombreParts || 0, a.montantParts || 0, a.adresse || '', a.codePostal || '', a.ville || '',
                    a.dateEntree || '', a.dateSortie || '', a.etatCivil || '', a.utiliseVehicule || 'Non',
                    a.typeVehicule || '', a.marqueVehicule || '', a.modeleVehicule || '', a.immatriculationVehicule || '', a.energieVehicule || '',
                    a.dateAchatVehicule || '', a.kilometrageVehicule || 0, a.proprietaireVehicule || '', a.usageProPourcent || 0, a.puissanceFiscaleCV || 0,
                    a.dateNaissance || '', a.lieuNaissance || '', a.nationalite || '', a.typePieceIdentite || '', a.numeroPieceIdentite || '', a.expirationPieceIdentite || '',
                    a.regimeMatrimonial || '', a.conjointNom || '', a.conjointPrenom || '',
                    a.pourcentageCapital || 0, a.pourcentageDroitsVote || 0, a.valeurTotaleParts || 0,
                    codeInterne
                );
                if (a.typeAssocie) inst.typeAssocie = a.typeAssocie;
                if (a.societeDenomination) inst.societeDenomination = a.societeDenomination;
                if (a.societeForme) inst.societeForme = a.societeForme;
                if (a.societeSIREN) inst.societeSIREN = a.societeSIREN;
                if (a.societeSIRET) inst.societeSIRET = a.societeSIRET;
                if (a.societeAdresse) inst.societeAdresse = a.societeAdresse;
                if (a.societeCodePostal) inst.societeCodePostal = a.societeCodePostal;
                if (a.societeVille) inst.societeVille = a.societeVille;
                if (a.representantNom) inst.representantNom = a.representantNom;
                if (a.representantPrenom) inst.representantPrenom = a.representantPrenom;
                if (a.representantFonction) inst.representantFonction = a.representantFonction;
                if (a.associeLie !== undefined) inst.associeLie = a.associeLie === true || a.associeLie === 'true';
                if (Array.isArray(a.associeLiens)) inst.associeLiens = a.associeLiens.slice();
                if (a.hasOwnProperty('renseignerIdConjoint')) inst.renseignerIdConjoint = a.renseignerIdConjoint === true;
                if (existing) {
                    if (existing.associeLie === true || (typeof existing.toJSON === 'function' && existing.toJSON().associeLie)) inst.associeLie = true;
                    if (Array.isArray(existing.associeLiens) && existing.associeLiens.length > 0) inst.associeLiens = existing.associeLiens.slice();
                }
                // Lier au SIRET principal : personne morale sans SIRET → remplir avec le SIRET des Informations Juridiques
                if (inst.typeAssocie === 'morale') {
                    const siretActuel = (inst.societeSIRET || '').replace(/\D/g, '');
                    const siretPrincipal = (exercice.juridique.siret || '').replace(/\D/g, '');
                    if (siretActuel.length !== 14 && siretPrincipal.length === 14 && siretPrincipal !== '00000000000000') {
                        inst.societeSIRET = siretPrincipal;
                    }
                }
                return inst;
            } catch (e) {
                console.error('SaveManager applyAssocies', e, a);
                return null;
            }
        }).filter(Boolean);
        // À 100 % de complétude : lier automatiquement l'associé à la fiche SOCIETE (sans demande)
        const calculerCompletudeAssocie = typeof window.calculerCompletudeAssocie === 'function' ? window.calculerCompletudeAssocie : null;
        const siretSociete = (exercice.juridique.siret || '').replace(/\D/g, '');
        const denominationSociete = (exercice.juridique.raisonSociale || '').trim();
        if (calculerCompletudeAssocie && siretSociete.length === 14) {
            instances.forEach(function (inst) {
                const dejaLie = inst.associeLie === true || (Array.isArray(inst.associeLiens) && inst.associeLiens.length > 0);
                if (dejaLie) return;
                if (calculerCompletudeAssocie(inst) !== 100) return;
                if (!Array.isArray(inst.associeLiens)) inst.associeLiens = [];
                const dejaPresent = inst.associeLiens.some(function (l) { return (l.siret || '').replace(/\D/g, '') === siretSociete; });
                if (!dejaPresent) {
                    inst.associeLiens.push({ siret: exercice.juridique.siret || '', denomination: denominationSociete || 'Société' });
                    inst.associeLie = true;
                }
            });
        }
        exercice.juridique.associes = instances;
        // Ne pas écraser nombreAssocies avec la longueur : garder le max pour éviter de perdre
        // le nombre configuré dans Paramètres quand on enregistre des formulaires vides ou après actualisation
        const nombreActuel = exercice.juridique.nombreAssocies != null ? parseInt(exercice.juridique.nombreAssocies, 10) || 0 : 0;
        exercice.juridique.nombreAssocies = Math.max(nombreActuel, instances.length);
    }

    // ---------- SOCIAL ----------
    function collectSocial() {
        /** Inclut champs standards + champs personnalisés. */
        return collectFromFieldMap(getEffectiveViewFields().social);
    }

    function applySocial(exercice, data) {
        if (!data || !exercice.social) return;
        /** Tous les clés (standards + champs personnalisés) sont écrites sur exercice.social. */
        Object.assign(exercice.social, data);
    }

    // ---------- FISCAL ----------
    function collectFiscal() {
        /** Inclut champs standards + champs personnalisés. */
        return collectFromFieldMap(getEffectiveViewFields().fiscal);
    }

    function applyFiscal(exercice, data) {
        if (!data || !exercice.fiscal) return;
        /** Tous les clés (standards + champs personnalisés) sont écrites sur exercice.fiscal. */
        Object.assign(exercice.fiscal, data);
    }

    // ---------- VÉHICULES ----------
    function collectVehicules() {
        return true;
    }

    function applyVehicules(exercice) {
        if (!exercice.juridique) exercice.juridique = {};
        if (!Array.isArray(exercice.juridique.vehicules)) exercice.juridique.vehicules = [];
        const vehicules = exercice.juridique.vehicules;
        const vehList = document.getElementById('vehiculesList');
        if (!vehList) return;
        const vehCards = vehList.querySelectorAll('.card[data-vehicule-is-dirigeant]');
        const Vehicule = typeof window !== 'undefined' && window.Vehicule ? window.Vehicule : (typeof Vehicule !== 'undefined' ? Vehicule : null);
        vehCards.forEach((card, idx) => {
            const isDirigeant = card.getAttribute('data-vehicule-is-dirigeant') === '1';
            const proprietaireAssocieCode = card.getAttribute('data-proprietaire-associe-code') || null;
            const typeV = card.querySelector('.veh-type')?.value || '';
            const propV = card.querySelector('.veh-proprietaire')?.value || '';
            const usageV = parseInt(card.querySelector('.veh-usage')?.value, 10) || 0;
            const marqueV = card.querySelector('.veh-marque')?.value || '';
            const modeleV = card.querySelector('.veh-modele')?.value || '';
            const immatV = card.querySelector('.veh-immat')?.value || '';
            const cvV = parseInt(card.querySelector('.veh-cv')?.value, 10) || 0;
            const energieV = card.querySelector('.veh-energie')?.value || '';
            const dateAchatV = card.querySelector('.veh-dateachat')?.value || '';
            const kmV = parseInt(card.querySelector('.veh-km')?.value, 10) || 0;
            const dateDebutRembFraisKm = card.querySelector('.veh-date-debut-remb-frais-km')?.value || '';
            let v = vehicules[idx];
            if (v && typeof v === 'object') {
                v.typeVehicule = typeV; v.proprietaireVehicule = propV; v.usageProPourcent = usageV;
                v.marque = marqueV; v.modele = modeleV; v.immatriculation = immatV;
                v.puissanceFiscaleCV = cvV; v.energieVehicule = energieV; v.dateAchatVehicule = dateAchatV; v.kilometrageVehicule = kmV;
                v.dateDebutRemboursementFraisKm = dateDebutRembFraisKm;
            } else if (Vehicule) {
                v = new Vehicule(immatV, marqueV, modeleV);
                v.typeVehicule = typeV; v.proprietaireVehicule = propV; v.usageProPourcent = usageV;
                v.puissanceFiscaleCV = cvV; v.energieVehicule = energieV; v.dateAchatVehicule = dateAchatV; v.kilometrageVehicule = kmV;
                v.dateDebutRemboursementFraisKm = dateDebutRembFraisKm;
                v.proprietaireAssocieCodeInterne = isDirigeant ? null : (proprietaireAssocieCode || null);
                vehicules.push(v);
            }
        });
        exercice.juridique.vehiculeUtilisateur = null;
        const dirigeantVeh = vehicules.find(function (v) { return v && v.proprietaireAssocieCodeInterne == null; });
        if (dirigeantVeh) {
            exercice.juridique.vehiculeUtilisateur = {
                utiliseVehicule: (dirigeantVeh.marque || dirigeantVeh.modele || dirigeantVeh.immatriculation) ? 'Oui' : 'Non',
                typeVehicule: dirigeantVeh.typeVehicule, proprietaireVehicule: dirigeantVeh.proprietaireVehicule, usageProPourcent: dirigeantVeh.usageProPourcent,
                marqueVehicule: dirigeantVeh.marque, modeleVehicule: dirigeantVeh.modele, immatriculationVehicule: dirigeantVeh.immatriculation,
                puissanceFiscaleCV: dirigeantVeh.puissanceFiscaleCV, energieVehicule: dirigeantVeh.energieVehicule, dateAchatVehicule: dirigeantVeh.dateAchatVehicule, kilometrageVehicule: dirigeantVeh.kilometrageVehicule,
                dateDebutRemboursementFraisKm: dirigeantVeh.dateDebutRemboursementFraisKm || ''
            };
        }
    }

    // ---------- FRAIS KILOMÉTRIQUES ----------
    // Données par jour (calendrier) : trajetsParDate mis à jour en temps réel par FraisKilometriquesManager.
    // exercice.juridique.trajets n'est plus alimenté (vue Synthèse supprimée).
    function collectFraisKilometriques() {
        return true;
    }

    function applyFraisKilometriques(exercice) {
        if (!exercice.juridique) return;
        exercice.juridique.trajets = [];
    }

    // ---------- ÉTABLISSEMENTS ----------
    function genererCodeInterneEntite() {
        if (typeof DataManager !== 'undefined' && DataManager.genererCodeInterneEntite) {
            return DataManager.genererCodeInterneEntite();
        }
        const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let r = '';
        for (let i = 0; i < 50; i++) r += c.charAt(Math.floor(Math.random() * c.length));
        return r;
    }

    function collectEtablissements() {
        const cards = document.querySelectorAll('#etablissementsViewContainer .card');
        return Array.from(cards).map(card => {
            const codeInterne = card.querySelector('.etab-view-code-interne')?.value?.trim() || '';
            return {
                denomination: card.querySelector('.etab-view-denom')?.value || '',
                siret: card.querySelector('.etab-view-siret')?.value || '',
                adresse: card.querySelector('.etab-view-adresse')?.value || '',
                codePostal: card.querySelector('.etab-view-cp')?.value || '',
                ville: card.querySelector('.etab-view-ville')?.value || '',
                telephone: card.querySelector('.etab-view-telephone')?.value || '',
                email: card.querySelector('.etab-view-email')?.value || '',
                activite: card.querySelector('.etab-view-activite')?.value || '',
                nombreSalaries: parseInt(card.querySelector('.etab-view-salaries')?.value) || 0,
                codeInterne: codeInterne || undefined
            };
        }).filter(e => e.denomination || e.siret || e.adresse);
    }

    function applyEtablissements(exercice, data) {
        if (!exercice.juridique) return;
        const raw = Array.isArray(data) ? data : [];
        const existing = exercice.juridique.etablissementsSecondaires || [];
        // Si aucune carte n’est dans le DOM (ex. vue « Liens » ou onglet non rendu), ne pas écraser la mémoire (sinon perte des liens SIRET).
        if (raw.length === 0 && existing.length > 0) {
            return;
        }
        const list = raw.map((e, i) => {
            const codeInterne = (existing[i] && existing[i].codeInterne) || e.codeInterne ||
                (e.codeInterne && typeof e.codeInterne === 'string' && e.codeInterne.length === 50 ? e.codeInterne : null);
            const item = {
                denomination: e.denomination || '',
                siret: e.siret || '',
                adresse: e.adresse || '',
                codePostal: e.codePostal || '',
                ville: e.ville || '',
                telephone: e.telephone || '',
                email: e.email || '',
                activite: e.activite || '',
                nombreSalaries: parseInt(e.nombreSalaries) || 0
            };
            item.codeInterne = codeInterne && codeInterne.length === 50 ? codeInterne : genererCodeInterneEntite();
            if (existing[i]) {
                if (existing[i].etablissementLie !== undefined) item.etablissementLie = existing[i].etablissementLie === true || existing[i].etablissementLie === 'true';
                if (Array.isArray(existing[i].etablissementLiens) && existing[i].etablissementLiens.length > 0) item.etablissementLiens = existing[i].etablissementLiens.slice();
            }
            if (item.etablissementLie === undefined) item.etablissementLie = false;
            if (!Array.isArray(item.etablissementLiens)) item.etablissementLiens = [];
            return item;
        });
        exercice.juridique.etablissementsSecondaires = list;
        // Préserver le paramètre "Nombre de formulaires à générer" saisi dans Paramètres : ne pas écraser par list.length
        const nombreActuel = exercice.juridique.nombreEtablissements || 0;
        exercice.juridique.nombreEtablissements = Math.max(nombreActuel, list.length);
    }

    // ---------- PARTICIPATIONS ----------
    function collectParticipations() {
        const slides = document.querySelectorAll('#participationsViewContainer .participation-form-slide');
        return Array.from(slides).map(slide => {
            const card = slide.querySelector('.card');
            if (!card) return null;
            const roleSelect = card.querySelector('.part-view-role');
            let role = '';
            if (roleSelect) role = roleSelect.value || '';
            const codeInterne = card.querySelector('.part-view-code-interne')?.value?.trim() || '';
            const p = {
                societe: card.querySelector('.part-view-societe')?.value || '',
                forme: card.querySelector('.part-view-forme')?.value || '',
                siren: card.querySelector('.part-view-siren')?.value || '',
                siret: card.querySelector('.part-view-siret')?.value || '',
                pourcentageCapital: parseFloat(card.querySelector('.part-view-pct-cap')?.value) || 0,
                pourcentageVote: parseFloat(card.querySelector('.part-view-pct-vote')?.value) || 0,
                role: role,
                codeInterne: codeInterne || undefined
            };
            return p;
        }).filter(p => p && (p.societe || p.siren || p.siret));
    }

    function applyParticipations(exercice, data) {
        if (!exercice.juridique) return;
        const raw = Array.isArray(data) ? data : [];
        const existing = exercice.juridique.participations || [];
        const list = raw.map((p, i) => {
            const codeInterne = (existing[i] && existing[i].codeInterne) || p.codeInterne ||
                (p.codeInterne && typeof p.codeInterne === 'string' && p.codeInterne.length === 50 ? p.codeInterne : null);
            const item = {
                societe: p.societe || '',
                forme: p.forme || '',
                siren: p.siren || '',
                siret: p.siret || '',
                pourcentageCapital: parseFloat(p.pourcentageCapital) || 0,
                pourcentageVote: parseFloat(p.pourcentageVote) || 0,
                role: p.role || ''
            };
            item.codeInterne = codeInterne && codeInterne.length === 50 ? codeInterne : genererCodeInterneEntite();
            if (existing[i]) {
                if (existing[i].participationLie !== undefined) item.participationLie = existing[i].participationLie === true || existing[i].participationLie === 'true';
                if (Array.isArray(existing[i].participationLiens) && existing[i].participationLiens.length > 0) item.participationLiens = existing[i].participationLiens.slice();
            }
            if (item.participationLie === undefined) item.participationLie = false;
            if (!Array.isArray(item.participationLiens)) item.participationLiens = [];
            return item;
        });
        exercice.juridique.participations = list;
        // Préserver le paramètre "Nombre de formulaires à générer" saisi dans Paramètres : ne pas écraser par list.length
        const nombreActuel = exercice.juridique.nombreParticipations || 0;
        exercice.juridique.nombreParticipations = Math.max(nombreActuel, list.length);
    }

    // ---------- EXERCICES ----------
    /** Pas de formulaire à collecter : la vue Exercices gère la liste en mémoire. */
    function collectExercices() {
        return true;
    }

    /** Aucune application : la liste des exercices est gérée ailleurs ; persist() enregistre l'état. */
    function applyExercices(ex) {
        (void ex);
    }

    /**
     * Import / Export : pas de champs exercice à collecter via SaveManager (Excel, exports, etc. gèrent leur persistance).
     * Enregistrée pour que l’auto-sauvegarde globale (getViewIdFromElement → importExport) ne log pas « vue inconnue ».
     */
    function collectImportExport() {
        return true;
    }

    function applyImportExport(ex) {
        (void ex);
    }

    function collectLiensEtablissements() {
        return true;
    }

    function applyLiensEtablissements(ex) {
        (void ex);
    }

    // ---------- DISPATCH ----------
    const collectors = {
        juridique: collectJuridique,
        associes: collectAssocies,
        social: collectSocial,
        fiscal: collectFiscal,
        vehicules: collectVehicules,
        fraisKilometriques: collectFraisKilometriques,
        etablissements: collectEtablissements,
        participations: collectParticipations,
        exercices: collectExercices,
        importExport: collectImportExport,
        liensEtablissements: collectLiensEtablissements
    };

    const appliers = {
        juridique: applyJuridique,
        associes: applyAssocies,
        social: applySocial,
        fiscal: applyFiscal,
        vehicules: function(ex) { applyVehicules(ex); },
        fraisKilometriques: function(ex) { applyFraisKilometriques(ex); },
        etablissements: applyEtablissements,
        participations: applyParticipations,
        filiales: applyParticipations,
        exercices: function(ex) { applyExercices(ex); },
        importExport: function(ex) { applyImportExport(ex); },
        liensEtablissements: function(ex) { applyLiensEtablissements(ex); }
    };

    function saveView(viewId) {
        if (!VIEW_IDS.includes(viewId)) {
            console.warn('SaveManager.saveView: vue inconnue', viewId);
            return false;
        }
        const exercice = getExercice();
        if (!exercice) return false;
        const hasAccessFn = (typeof window !== 'undefined' && typeof window.hasAccessToView === 'function')
            ? window.hasAccessToView
            : null;

        // Garde anti-écriture non autorisée.
        // En complément côté UI, on protège les appels de sauvegarde (dossierPermanent gère des sous-sections).
        if (hasAccessFn) {
            if (viewId === 'dossierPermanent') {
                if (!hasAccessFn('dossierPermanent')) return false;
            } else if (viewId === 'filiales') {
                if (!hasAccessFn('filiales')) return false;
            } else {
                if (!hasAccessFn(viewId)) return false;
            }
        }
        try {
            if (viewId === 'dossierPermanent') {
                let anyApplied = false;
                ['juridique', 'social', 'fiscal'].forEach(function(sectionId) {
                    try {
                        if (hasAccessFn && !hasAccessFn(sectionId)) return;
                        var data = collectors[sectionId]();
                        if (sectionId === 'juridique' && data && (data.siret || '').replace(/\D/g, '') === '00000000000000') return;
                        if (data !== undefined && data !== null) {
                            appliers[sectionId](exercice, data);
                            anyApplied = true;
                        }
                    } catch (e) {
                        console.warn('SaveManager.saveView(dossierPermanent)', sectionId, e);
                    }
                });
                if (!anyApplied) return false;
                var ok = persist();
                if (ok && window.currentAdmin !== undefined && window.dataManager !== undefined) {
                    window.currentAdmin = window.dataManager.getCurrentAdministrateur();
                }
                return ok;
            }
            var data = collectors[viewId]();
            if (viewId === 'associes' && !data) return false;
            if (viewId === 'juridique' && data && (data.siret || '').replace(/\D/g, '') === '00000000000000') return false;
            if (viewId === 'vehicules' || viewId === 'fraisKilometriques') {
                appliers[viewId](exercice);
            } else if (data !== undefined && data !== null) {
                appliers[viewId](exercice, data);
            }
            var ok = persist();
            if (ok && window.currentAdmin !== undefined && window.dataManager !== undefined) {
                window.currentAdmin = window.dataManager.getCurrentAdministrateur();
            }
            return ok;
        } catch (e) {
            console.error('SaveManager.saveView', viewId, e);
            return false;
        }
    }

    function getAutoSaveDelayMs(viewId, customDelayMs) {
        if (typeof customDelayMs === 'number' && customDelayMs >= 0) return customDelayMs;
        const d = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
        if (viewId === 'dossierPermanent') return d.autoSaveDelayDossierPermanentMs || 5000;
        if (viewId === 'gestionChamps') return d.autoSaveDelayGestionChampsMs || 1500;
        return d.autoSaveDelayMs || 1500;
    }

    /**
     * Planifie une sauvegarde debounce centralisée via SaveManager.
     * @param {string} viewId - Vue à sauvegarder (ex: 'juridique', 'dossierPermanent', etc.)
     * @param {{ delayMs?: number, onSaved?: Function }} options
     * @returns {boolean} true si planifié
     */
    function scheduleSaveView(viewId, options) {
        options = options || {};
        if (!VIEW_IDS.includes(viewId)) {
            console.warn('SaveManager.scheduleSaveView: vue inconnue', viewId);
            return false;
        }
        const delay = getAutoSaveDelayMs(viewId, options.delayMs);
        if (autoSaveTimers[viewId]) clearTimeout(autoSaveTimers[viewId]);
        autoSaveTimers[viewId] = setTimeout(function() {
            autoSaveTimers[viewId] = null;
            const ok = saveView(viewId);
            if (typeof options.onSaved === 'function') {
                try { options.onSaved(!!ok, viewId); } catch (_) {}
            }
        }, delay);
        return true;
    }

    function cancelScheduledSave(viewId) {
        if (viewId && autoSaveTimers[viewId]) {
            clearTimeout(autoSaveTimers[viewId]);
            autoSaveTimers[viewId] = null;
            return true;
        }
        return false;
    }

    function flushScheduledSaves() {
        let hasAny = false;
        Object.keys(autoSaveTimers).forEach(function(viewId) {
            if (autoSaveTimers[viewId]) {
                clearTimeout(autoSaveTimers[viewId]);
                autoSaveTimers[viewId] = null;
                hasAny = true;
                saveView(viewId);
            }
        });
        return hasAny;
    }

    /**
     * Applique des données précollectées (juridique, social, fiscal) et persiste.
     * Utilisé par : Données incomplètes, Validation, Calendrier, etc.
     * @param {Object} sectionData - { juridique?: {}, social?: {}, fiscal?: {} }
     * @returns {{ success: boolean, error?: string }}
     */
    function saveFromData(sectionData) {
        const exercice = getExercice();
        if (!exercice) {
            return { success: false, error: 'Aucun exercice actif' };
        }
        const hasAccessFn = (typeof window !== 'undefined' && typeof window.hasAccessToView === 'function')
            ? window.hasAccessToView
            : null;
        try {
            let anyApplied = false;
            if (sectionData.juridique && (!hasAccessFn || hasAccessFn('juridique'))) {
                appliers.juridique(exercice, sectionData.juridique);
                anyApplied = true;
            }
            if (sectionData.social && (!hasAccessFn || hasAccessFn('social'))) {
                appliers.social(exercice, sectionData.social);
                anyApplied = true;
            }
            if (sectionData.fiscal && (!hasAccessFn || hasAccessFn('fiscal'))) {
                appliers.fiscal(exercice, sectionData.fiscal);
                anyApplied = true;
            }
            if (!anyApplied) {
                return { success: false, error: 'Accès refusé (aucune section autorisée)' };
            }
            const ok = persist();
            if (ok && typeof window !== 'undefined' && window.currentAdmin !== undefined && typeof window.dataManager !== 'undefined') {
                window.currentAdmin = window.dataManager.getCurrentAdministrateur();
            }
            return { success: !!ok };
        } catch (e) {
            console.error('SaveManager.saveFromData:', e);
            return { success: false, error: (e && e.message) || String(e) };
        }
    }

    function saveAll() {
        const exercice = getExercice();
        if (!exercice) return false;
        const hasAccessFn = (typeof window !== 'undefined' && typeof window.hasAccessToView === 'function')
            ? window.hasAccessToView
            : null;
        const viewIdsToCollect = ['juridique', 'associes', 'social', 'fiscal', 'vehicules', 'fraisKilometriques', 'etablissements', 'participations', 'exercices'];
        let anyApplied = false;
        viewIdsToCollect.forEach(viewId => {
            try {
                if (hasAccessFn && !hasAccessFn(viewId)) return;
                const data = collectors[viewId]();
                if (viewId === 'vehicules' || viewId === 'fraisKilometriques' || viewId === 'exercices') {
                    appliers[viewId](exercice);
                    anyApplied = true;
                } else if (data !== undefined && data !== null) {
                    appliers[viewId](exercice, data);
                    anyApplied = true;
                }
            } catch (e) {
                console.warn('SaveManager.saveAll', viewId, e);
            }
        });
        if (!anyApplied) return false;
        const ok = persist();
        if (ok && window.currentAdmin !== undefined && window.dataManager !== undefined) {
            window.currentAdmin = window.dataManager.getCurrentAdministrateur();
        }
        return ok;
    }

    /**
     * Synchronise les valeurs des formulaires (DOM) vers le modèle en mémoire (exercice)
     * sans persister. Utile pour que la vue "Données incomplètes" reflète les dernières
     * saisies même non enregistrées.
     */
    function syncFormToModel() {
        const exercice = getExercice();
        if (!exercice) return false;
        VIEW_IDS.forEach(function(viewId) {
            try {
                if (viewId === 'dossierPermanent') {
                    ['juridique', 'social', 'fiscal'].forEach(function(sectionId) {
                        var data = collectors[sectionId]();
                        if (data !== undefined && data !== null) appliers[sectionId](exercice, data);
                    });
                    return;
                }
                if (!collectors[viewId]) return;
                var data = collectors[viewId]();
                if (viewId === 'vehicules' || viewId === 'fraisKilometriques') {
                    appliers[viewId](exercice);
                } else if (data !== undefined && data !== null) {
                    appliers[viewId](exercice, data);
                }
            } catch (e) {
                console.warn('SaveManager.syncFormToModel', viewId, e);
            }
        });
        return true;
    }

    window.SaveManager = {
        VIEW_IDS,
        VIEW_FIELDS,
        STORAGE_KEY_VIEW_FIELDS,
        DEFAULT_VIEW_TITLES,
        getViewFieldsConfig,
        setViewFieldsConfig,
        getViewTitles,
        getModuleTitles,
        DEFAULT_MODULE_TITLES,
        getEffectiveViewFields,
        getExercice,
        getValue,
        collectFromFieldMap,
        persist,
        saveView,
        scheduleSaveView,
        cancelScheduledSave,
        flushScheduledSaves,
        saveAll,
        saveFromData,
        syncFormToModel,
        collect: function(viewId) {
            if (!VIEW_IDS.includes(viewId)) return undefined;
            if (viewId === 'dossierPermanent') {
                return {
                    juridique: collectors.juridique ? collectors.juridique() : null,
                    social: collectors.social ? collectors.social() : null,
                    fiscal: collectors.fiscal ? collectors.fiscal() : null
                };
            }
            return collectors[viewId] ? collectors[viewId]() : undefined;
        },
        apply: function(viewId, data) {
            var ex = getExercice();
            if (!ex || !VIEW_IDS.includes(viewId)) return;
            if (viewId === 'dossierPermanent' && data && typeof data === 'object') {
                if (data.juridique != null && appliers.juridique) appliers.juridique(ex, data.juridique);
                if (data.social != null && appliers.social) appliers.social(ex, data.social);
                if (data.fiscal != null && appliers.fiscal) appliers.fiscal(ex, data.fiscal);
                return;
            }
            if (!appliers[viewId]) return;
            if (viewId === 'vehicules' || viewId === 'fraisKilometriques' || viewId === 'exercices') appliers[viewId](ex);
            else appliers[viewId](ex, data);
        }
    };

    console.log('✅ SaveManager (sauvegarde centralisée) chargé');
})();
